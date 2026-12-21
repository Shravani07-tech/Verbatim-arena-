/** In-memory store: local development without a database, and tests. Data is lost on restart. */
import type { GateResult, Judgment, Source } from "../models";
import { fromVerdictRow, sortSources, verdictRow } from "./common";
import {
  newId, nowIso,
  type ClaimBundle, type ClaimRow, type Meta, type SegmentRow, type SessionPatch, type SessionRow,
  type SessionSummaryRow, type SourceRow, type Store, type StoredEvent, type VerdictRow,
} from "./types";

const clone = <T>(x: T): T => structuredClone(x);

export class MemoryStore implements Store {
  private sessions = new Map<string, SessionRow & { n: number; pending: number }>();
  private segments: SegmentRow[] = [];
  private claims = new Map<string, ClaimRow & { n: number }>();
  private sources: (Source & { claim_id: string })[] = [];
  private verdicts = new Map<string, VerdictRow>();
  private cache = new Map<string, string>();
  private events = new Map<string, StoredEvent[]>();
  private waiters = new Map<string, Set<() => void>>();
  private rateLimits = new Map<string, { count: number; resetAt: number }>();
  private counter = 0;

  async createSession(title: string, sourceType = "transcript", meta: Meta = {}): Promise<string> {
    const id = newId();
    this.sessions.set(id, { id, title, source_type: sourceType, status: "created", error: null, meta: clone(meta), created_at: nowIso(), n: ++this.counter, pending: 0 });
    return id;
  }

  async claimStart(sessionId: string, status = "queued"): Promise<boolean> {
    const s = this.sessions.get(sessionId);
    if (!s || s.status !== "created") return false;
    s.status = status;
    return true;
  }

  async setSession(sessionId: string, patch: SessionPatch): Promise<void> {
    const s = this.sessions.get(sessionId);
    if (!s) return;
    if (patch.meta !== undefined) s.meta = clone(patch.meta);
    if (patch.status) s.status = patch.status;
    if (patch.source_type) s.source_type = patch.source_type;
    if (patch.error !== undefined && patch.error !== null) s.error = patch.error;
  }

  async getSessionRow(sessionId: string): Promise<SessionRow | null> {
    const s = this.sessions.get(sessionId);
    if (!s) return null;
    const { n, pending, ...row } = s;
    void n; void pending;
    return clone(row);
  }

  async listSessions(limit = 50): Promise<SessionSummaryRow[]> {
    return [...this.sessions.values()]
      .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.n - a.n))
      .slice(0, limit)
      .map((s) => {
        const cs = [...this.claims.values()].filter((c) => c.session_id === s.id);
        const fv = (v: string) => cs.filter((c) => this.verdicts.get(c.id)?.final_verdict === v).length;
        return { id: s.id, title: s.title, source_type: s.source_type, status: s.status, created_at: s.created_at,
          n_claims: cs.length, n_supported: fv("SUPPORTED"), n_contradicted: fv("CONTRADICTED") };
      });
  }

  async addSegment(sessionId: string, idx: number, text: string, start_s: number | null = null, end_s: number | null = null, speaker: string | null = null) {
    const seg: SegmentRow = { id: newId(), session_id: sessionId, idx, start_s, end_s, speaker, text };
    this.segments.push(seg);
    return clone(seg);
  }

  async getSegments(sessionId: string): Promise<SegmentRow[]> {
    return clone(this.segments.filter((s) => s.session_id === sessionId).sort((a, b) => a.idx - b.idx));
  }

  async addClaim(sessionId: string, segmentId: string, text: string, normText: string, ctype: string, speaker: string | null) {
    const id = newId();
    const status = ctype === "factual" ? "checking" : "opinion";
    this.claims.set(id, { id, session_id: sessionId, segment_id: segmentId, text, norm_text: normText, type: ctype, speaker, status, error: null, created_at: nowIso(), n: ++this.counter });
    return id;
  }

  async setClaimStatus(claimId: string, status: string, error: string | null = null) {
    const c = this.claims.get(claimId);
    if (c) Object.assign(c, { status, error });
  }

  async countClaims(sessionId: string, status: string) {
    return [...this.claims.values()].filter((c) => c.session_id === sessionId && c.status === status).length;
  }

  async saveSources(claimId: string, sources: Record<string, Source>) {
    for (const s of Object.values(sources)) this.sources.push({ ...clone(s), claim_id: claimId });
  }

  async getSources(claimId: string) {
    return sortSources(this.sources.filter((s) => s.claim_id === claimId).map(({ claim_id, ...s }) => (void claim_id, clone(s))));
  }

  async saveVerdict(claimId: string, judgment: Judgment, result: GateResult, { cached, latency_ms }: { cached: boolean; latency_ms: number }) {
    this.verdicts.set(claimId, clone(verdictRow(claimId, judgment, result, cached, latency_ms)));
    await this.setClaimStatus(claimId, "done");
  }

  async cachePut(normText: string, claimId: string) {
    this.cache.delete(normText); // INSERT OR REPLACE moves the row to the end
    this.cache.set(normText, claimId);
  }

  async cacheEntries(): Promise<[string, string][]> {
    return [...this.cache.entries()];
  }

  async getJudgmentAndResult(claimId: string) {
    const v = this.verdicts.get(claimId);
    return v ? fromVerdictRow(clone(v)) : null;
  }

  private bundle(c: ClaimRow & { n: number }): ClaimBundle {
    const { n, ...claim } = c;
    void n;
    const verdict = this.verdicts.get(c.id) ?? null;
    let source: SourceRow | null = null;
    if (verdict?.source_sid) {
      const s = this.sources.find((x) => x.claim_id === c.id && x.sid === verdict.source_sid);
      if (s) source = { claim_id: c.id, sid: s.sid, url: s.url, title: s.title, raw_text: s.raw_text };
    }
    return clone({ claim, verdict, source });
  }

  async claimBundle(claimId: string) {
    const c = this.claims.get(claimId);
    return c ? this.bundle(c) : null;
  }

  async sessionBundle(sessionId: string) {
    const session = await this.getSessionRow(sessionId);
    if (!session) return null;
    const claims = [...this.claims.values()]
      .filter((c) => c.session_id === sessionId)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.n - b.n))
      .map((c) => this.bundle(c));
    return { session, segments: await this.getSegments(sessionId), claims };
  }

  async emit(sessionId: string, type: string, data: Record<string, unknown>, claimId: string | null = null) {
    const log = this.events.get(sessionId) ?? [];
    this.events.set(sessionId, log);
    const seq = log.length + 1;
    log.push({ seq, type, claim_id: claimId, data: clone(data) });
    for (const wake of this.waiters.get(sessionId) ?? []) wake();
    this.waiters.delete(sessionId);
    return seq;
  }

  async eventsAfter(sessionId: string, after: number) {
    return clone((this.events.get(sessionId) ?? []).slice(after));
  }

  waitForEvents(sessionId: string, timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      const set = this.waiters.get(sessionId) ?? new Set();
      this.waiters.set(sessionId, set);
      const done = () => {
        clearTimeout(t);
        set.delete(done);
        resolve();
      };
      const t = setTimeout(done, timeoutMs);
      set.add(done);
    });
  }

  async livePending(sessionId: string, delta: number) {
    const s = this.sessions.get(sessionId);
    if (!s) return 0;
    s.pending += delta;
    return s.pending;
  }

  async hitRateLimit(key: string, windowMs: number, nowMs = Date.now()) {
    const cur = this.rateLimits.get(key);
    if (!cur || cur.resetAt <= nowMs) {
      const next = { count: 1, resetAt: nowMs + windowMs };
      this.rateLimits.set(key, next);
      return { ...next };
    }
    cur.count += 1;
    return { ...cur };
  }
}
