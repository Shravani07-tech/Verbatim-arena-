/**
 * Pipeline runner: one background job per session.
 *
 * Segments are extracted in order (each sees the previous two as context); claim checks run concurrently, three at
 * a time, to stay inside API rate limits. Any failure marks that claim ERROR. Nothing is ever filled in with a
 * made-up verdict. All state lives in the store, so any server instance can serve the session's events.
 */
import type { LLMClient, SearchClient, SpeechClient } from "./clients/base";
import { cacheKey, findCached } from "./cache";
import { checkClaim } from "./check";
import { extractClaims } from "./extract";
import { groupPieces, splitTranscript, type Seg } from "./ingest";
import { segmentsFromLink, type CaptionFetcher } from "./links";
import { ValueError } from "./models";
import { claimView } from "./store/views";
import type { Store } from "./store/types";
import { cpSlice, pyStrip } from "./text";

export const CONCURRENCY = 5;

export interface Deps {
  store: Store;
  llm: LLMClient;
  search: SearchClient;
  speech: SpeechClient;
  captions?: CaptionFetcher; // tests replace YouTube
  linkClaimLimit?: number; // tests lower MAX_LINK_CLAIMS
}

export const errText = (exc: unknown) =>
  cpSlice(exc instanceof Error ? `${exc.name}: ${exc.message}` : `Error: ${String(exc)}`, 300);

class Semaphore {
  private queue: (() => void)[] = [];
  constructor(private free: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.free > 0) this.free--;
    else await new Promise<void>((r) => this.queue.push(r));
    try {
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.free++;
    }
  }
}

/** One-at-a-time lock per key, inside this server process. */
const chains = new Map<string, Promise<unknown>>();
export function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const tail = next.catch(() => undefined);
  chains.set(key, tail);
  void tail.then(() => chains.get(key) === tail && chains.delete(key));
  return next;
}

export class SessionRunner {
  factual = 0;
  readonly tasks: Promise<void>[] = [];
  private sem = new Semaphore(CONCURRENCY);

  /** maxClaims: stop after this many factual claims (links: protects the free quota). */
  constructor(readonly d: Deps, readonly sid: string, readonly maxClaims: number | null = null) {}

  async emitClaim(claimId: string, type = "claim"): Promise<void> {
    const b = await this.d.store.claimBundle(claimId);
    if (b) await this.d.store.emit(this.sid, type, claimView(b), claimId);
  }

  async check(claimId: string, text: string): Promise<void> {
    const db = this.d.store;
    await this.sem.run(async () => {
      try {
        const t0 = performance.now();
        const hit = await withLock("claim-cache", async () => findCached(text, await db.cacheEntries()));
        const cached = hit ? await db.getJudgmentAndResult(hit) : null;
        if (cached && hit) {
          const [judgment, result] = cached;
          await db.saveSources(claimId, await db.getSources(hit));
          await db.saveVerdict(claimId, judgment, result, { cached: true, latency_ms: Math.trunc(performance.now() - t0) });
        } else {
          const out = await checkClaim(text, this.d.llm, this.d.search);
          await db.saveSources(claimId, out.sources);
          await db.saveVerdict(claimId, out.judgment, out.result, { cached: false, latency_ms: out.latency_ms });
          await withLock("claim-cache", () => db.cachePut(cacheKey(text), claimId));
        }
      } catch (exc) {
        console.error(`claim ${claimId} failed`, exc);
        await db.setClaimStatus(claimId, "error", errText(exc));
      }
      await this.emitClaim(claimId, "verdict");
    });
  }

  get full(): boolean {
    return this.maxClaims !== null && this.factual >= this.maxClaims;
  }

  /** Store one segment, extract its claims, and start checking them (checks run in the background). */
  async processSegment(idx: number, s: Seg, context: string[]): Promise<void> {
    const db = this.d.store;
    const seg = await db.addSegment(this.sid, idx, s.text, s.start_s, s.end_s, s.speaker);
    await db.emit(this.sid, "segment", { ...seg });
    let claims: Awaited<ReturnType<typeof extractClaims>> = [];
    try {
      claims = await extractClaims(s.text, context, this.d.llm, s.speaker);
    } catch (exc) {
      console.error(`extraction failed for segment ${seg.id}`, exc);
      await db.emit(this.sid, "segment_error", { segment_id: seg.id, error: errText(exc) });
    }
    for (const c of claims) {
      if (this.full) break;
      const cid = await db.addClaim(this.sid, seg.id, c.text, cacheKey(c.text), c.type, c.speaker);
      await this.emitClaim(cid);
      if (c.type === "factual") {
        this.factual++;
        this.tasks.push(this.check(cid, c.text));
      }
    }
  }

  async processSegments(segs: Seg[]): Promise<void> {
    const context: string[] = [];
    for (const [idx, s] of segs.entries()) {
      if (this.full) break;
      await this.processSegment(idx, s, context);
      context.push(s.text);
    }
  }

  async finish(): Promise<void> {
    await Promise.all(this.tasks);
    await this.d.store.setSession(this.sid, { status: "done" });
    await this.d.store.emit(this.sid, "done", { session_id: this.sid });
  }

  async fail(exc: unknown): Promise<void> {
    // let checks already started finish (each ends as a verdict or an honest ERROR); never leave them "checking"
    await Promise.allSettled(this.tasks);
    await this.d.store.setSession(this.sid, { status: "error", error: errText(exc) });
    await this.d.store.emit(this.sid, "error", { error: errText(exc) });
  }
}

async function guarded(r: SessionRunner, body: () => Promise<void>): Promise<void> {
  try {
    await body();
    await r.finish();
  } catch (exc) {
    console.error(`session ${r.sid} failed`, exc);
    await r.fail(exc);
  }
}

export async function runTranscript(deps: Deps, sessionId: string, text: string): Promise<void> {
  const r = new SessionRunner(deps, sessionId);
  await deps.store.setSession(sessionId, { status: "running", source_type: "transcript" });
  await guarded(r, () => r.processSegments(splitTranscript(text)));
}

export async function runAudio(deps: Deps, sessionId: string, filename: string, data: Uint8Array): Promise<void> {
  const r = new SessionRunner(deps, sessionId);
  await deps.store.setSession(sessionId, { status: "transcribing", source_type: "audio" });
  await guarded(r, async () => {
    await deps.store.emit(sessionId, "status", { status: "transcribing" });
    const pieces = await deps.speech.transcribe(filename, data);
    if (!pieces.length) throw new ValueError("no speech found in the audio");
    await deps.store.setSession(sessionId, { status: "running" });
    await deps.store.emit(sessionId, "status", { status: "running" });
    await r.processSegments(groupPieces(pieces));
  });
}

// Whisper invents these on silence or noise; a live chunk of nothing but this is dropped.
const SILENCE_PHRASES = new Set(["thank you", "thanks for watching", "thank you for watching", "you", "bye", "okay"]);
export const LIVE_CONTEXT_SEGMENTS = 4;
export const LIVE_FINISH_WAIT_MS = 280_000;

function stripChars(s: string, chars: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && chars.includes(s[a])) a++;
  while (b > a && chars.includes(s[b - 1])) b--;
  return s.slice(a, b);
}

export function isNoise(text: string): boolean {
  const t = stripChars(pyStrip(text).toLowerCase(), ".!?, ");
  return [...t].length < 3 || SILENCE_PHRASES.has(t);
}

/**
 * One short, complete audio file from a live recording. Chunks are transcribed and checked in the order they
 * arrive (one at a time, so segment order and speaker context hold). The caller has counted it as pending.
 */
export async function runLiveChunk(deps: Deps, sessionId: string, filename: string, data: Uint8Array, offsetS: number): Promise<void> {
  const r = new SessionRunner(deps, sessionId);
  try {
    await withLock(`live:${sessionId}`, async () => {
      let pieces;
      try {
        pieces = await deps.speech.transcribe(filename, data);
      } catch (exc) {
        console.error(`live chunk failed in session ${sessionId}`, exc);
        await deps.store.emit(sessionId, "segment_error", { segment_id: null, error: errText(exc) });
        return;
      }
      const done = await deps.store.getSegments(sessionId);
      let idx = done.length;
      const context = done.map((s) => s.text);
      for (const seg of groupPieces(pieces)) {
        if (isNoise(seg.text)) continue;
        if (seg.start_s !== null) seg.start_s += offsetS;
        if (seg.end_s !== null) seg.end_s += offsetS;
        await r.processSegment(idx, seg, context.slice(-LIVE_CONTEXT_SEGMENTS));
        context.push(seg.text);
        idx++;
      }
    });
    await Promise.all(r.tasks); // claim checks, outside the lock
  } finally {
    await deps.store.livePending(sessionId, -1);
  }
}

/** End a live session once every chunk is transcribed and every claim is checked. */
export async function finishLive(deps: Deps, sessionId: string, waitMs = LIVE_FINISH_WAIT_MS, pollMs = 1000): Promise<void> {
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    const pending = await deps.store.livePending(sessionId, 0);
    const checking = await deps.store.countClaims(sessionId, "checking");
    if (pending === 0 && checking === 0) break;
    await new Promise((res) => setTimeout(res, pollMs));
  }
  await deps.store.setSession(sessionId, { status: "done" });
  await deps.store.emit(sessionId, "done", { session_id: sessionId });
}

export const MAX_LINK_CLAIMS = 12;

export async function runLink(deps: Deps, sessionId: string, url: string): Promise<void> {
  const limit = deps.linkClaimLimit ?? MAX_LINK_CLAIMS;
  const r = new SessionRunner(deps, sessionId, limit);
  await deps.store.setSession(sessionId, { status: "reading", source_type: "link", meta: { url } });
  await guarded(r, async () => {
    await deps.store.emit(sessionId, "status", { status: "reading" });
    const [kind, title, segs] = deps.captions
      ? await segmentsFromLink(url, deps.search, deps.captions)
      : await segmentsFromLink(url, deps.search);
    await deps.store.setSession(sessionId, { status: "running", meta: { url, kind, page_title: title } });
    await deps.store.emit(sessionId, "status", { status: "running" });
    await r.processSegments(segs);
    if (r.full) {
      await deps.store.setSession(sessionId, { meta: { url, kind, page_title: title, claim_limit: limit } });
    }
  });
}

/** Vercel stops a function at maxDuration (300 s); stop a little earlier so the session can end honestly. */
export const DEADLINE_MS = 280_000;
export const DEADLINE_ERROR =
  "Stopped after almost 5 minutes, the time limit on this server. Claims checked so far are kept; try a shorter text or fewer rounds.";

/**
 * Run a session's job, but if it is still going after `ms`, end the session with a clear error instead of leaving
 * it "running" forever when the platform kills the function. Claims still being checked become ERROR.
 */
export async function withDeadline(deps: Deps, sessionId: string, job: () => Promise<void>, ms = DEADLINE_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((res) => (timer = setTimeout(() => res("timeout"), ms)));
  try {
    if ((await Promise.race([job().then(() => "ok" as const), timeout])) === "ok") return;
  } finally {
    clearTimeout(timer);
  }
  const row = await deps.store.getSessionRow(sessionId);
  if (!row || row.status === "done" || row.status === "error") return;
  const b = await deps.store.sessionBundle(sessionId);
  for (const c of b?.claims ?? []) {
    if (c.claim.status === "checking") await deps.store.setClaimStatus(c.claim.id, "error", DEADLINE_ERROR);
  }
  await deps.store.setSession(sessionId, { status: "error", error: DEADLINE_ERROR });
  await deps.store.emit(sessionId, "error", { error: DEADLINE_ERROR });
}
