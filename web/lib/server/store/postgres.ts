/** Postgres store (Neon serverless driver over HTTP). Used on Vercel, where there is no lasting disk. */
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { Corroboration, GateResult, Judgment, Source } from "../models";
import { fromVerdictRow, sortSources, verdictRow } from "./common";
import {
  newId, nowIso,
  type ClaimBundle, type ClaimRow, type Meta, type SegmentRow, type SessionPatch, type SessionRow,
  type SessionSummaryRow, type SourceRow, type Store, type StoredEvent, type VerdictRow,
} from "./types";

// One statement, run under an advisory lock: when several cold starts hit a new database at once, plain
// CREATE TABLE IF NOT EXISTS can race and fail with a duplicate-key error.
const SCHEMA = `DO $$ BEGIN
  PERFORM pg_advisory_xact_lock(727274);
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, title TEXT, source_type TEXT, status TEXT, error TEXT, meta JSONB NOT NULL DEFAULT '{}',
    created_at TEXT, n BIGSERIAL, event_seq INT NOT NULL DEFAULT 0, live_pending INT NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS segments (
    id TEXT PRIMARY KEY, session_id TEXT, idx INT, start_s DOUBLE PRECISION, end_s DOUBLE PRECISION, speaker TEXT, text TEXT);
  CREATE TABLE IF NOT EXISTS claims (
    id TEXT PRIMARY KEY, session_id TEXT, segment_id TEXT, text TEXT, norm_text TEXT, type TEXT, speaker TEXT,
    status TEXT, error TEXT, created_at TEXT, n BIGSERIAL);
  CREATE TABLE IF NOT EXISTS sources (
    id TEXT PRIMARY KEY, claim_id TEXT, sid TEXT, url TEXT, title TEXT, snippet TEXT, raw_text TEXT);
  CREATE TABLE IF NOT EXISTS verdicts (
    claim_id TEXT PRIMARY KEY, model_verdict TEXT, final_verdict TEXT, source_sid TEXT, quote TEXT, evidence TEXT,
    explanation TEXT, gate_passed BOOLEAN, match_type TEXT, score DOUBLE PRECISION, span_start INT, span_end INT,
    gate_reason TEXT, num_check TEXT, entity_check BOOLEAN, relevance TEXT, cached BOOLEAN, latency_ms INT,
    corroboration JSONB NOT NULL DEFAULT '[]');
  CREATE TABLE IF NOT EXISTS claim_cache (norm_text TEXT PRIMARY KEY, claim_id TEXT, created_at TEXT, n BIGSERIAL);
  CREATE TABLE IF NOT EXISTS events (
    session_id TEXT, seq INT, type TEXT, claim_id TEXT, data JSONB, PRIMARY KEY (session_id, seq));
  CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY, count INT NOT NULL, reset_at BIGINT NOT NULL);
  CREATE INDEX IF NOT EXISTS ix_segments_session ON segments(session_id, idx);
  CREATE INDEX IF NOT EXISTS ix_claims_session ON claims(session_id, created_at);
  CREATE INDEX IF NOT EXISTS ix_sources_claim ON sources(claim_id);
END $$`;

const POLL_MS = 1000;
const CLAIM_COLS = "c.id, c.session_id, c.segment_id, c.text, c.norm_text, c.type, c.speaker, c.status, c.error, c.created_at";
const VERDICT_COLS = `v.claim_id, v.model_verdict, v.final_verdict, v.source_sid, v.quote, v.evidence, v.explanation,
  v.gate_passed, v.match_type, v.score, v.span_start, v.span_end, v.gate_reason, v.num_check, v.entity_check,
  v.relevance, v.cached, v.latency_ms, v.corroboration`;

export type Row = Record<string, unknown>;

/** Runs one SQL statement with $1.. parameters and returns its rows. */
export type QueryFn = (text: string, params: unknown[]) => Promise<Row[]>;

export function neonQuery(url: string): QueryFn {
  const sql: NeonQueryFunction<false, false> = neon(url);
  return async (text, params) => (await sql.query(text, params)) as Row[];
}

export class PostgresStore implements Store {
  private run: QueryFn;
  private ready: Promise<void> | null = null;

  /** A database URL (Neon), or any query function (tests use an in-process Postgres). */
  constructor(urlOrQuery: string | QueryFn) {
    this.run = typeof urlOrQuery === "string" ? neonQuery(urlOrQuery) : urlOrQuery;
  }

  private async q(text: string, params: unknown[] = []): Promise<Row[]> {
    this.ready ??= (async () => {
      await this.run(SCHEMA, []);
    })().catch((e) => {
      this.ready = null;
      throw e;
    });
    await this.ready;
    return this.run(text, params);
  }

  async createSession(title: string, sourceType = "transcript", meta: Meta = {}) {
    const id = newId();
    await this.q("INSERT INTO sessions (id, title, source_type, status, error, meta, created_at) VALUES ($1,$2,$3,'created',NULL,$4,$5)",
      [id, title, sourceType, JSON.stringify(meta), nowIso()]);
    return id;
  }

  async claimStart(sessionId: string, status = "queued") {
    const rows = await this.q("UPDATE sessions SET status=$2 WHERE id=$1 AND status='created' RETURNING id", [sessionId, status]);
    return rows.length > 0;
  }

  async setSession(sessionId: string, patch: SessionPatch) {
    const sets: string[] = [];
    const params: unknown[] = [sessionId];
    const add = (col: string, v: unknown) => {
      params.push(v);
      sets.push(`${col}=$${params.length}`);
    };
    if (patch.meta !== undefined) add("meta", JSON.stringify(patch.meta));
    if (patch.status) add("status", patch.status);
    if (patch.source_type) add("source_type", patch.source_type);
    if (patch.error !== undefined && patch.error !== null) add("error", patch.error);
    if (sets.length) await this.q(`UPDATE sessions SET ${sets.join(", ")} WHERE id=$1`, params);
  }

  async getSessionRow(sessionId: string) {
    const rows = await this.q("SELECT id, title, source_type, status, error, meta, created_at FROM sessions WHERE id=$1", [sessionId]);
    return rows.length ? (rows[0] as unknown as SessionRow) : null;
  }

  async listSessions(limit = 50) {
    const rows = await this.q(
      `SELECT s.id, s.title, s.source_type, s.status, s.created_at,
              COUNT(c.id)::int AS n_claims,
              COALESCE(SUM(CASE WHEN v.final_verdict='SUPPORTED' THEN 1 ELSE 0 END), 0)::int AS n_supported,
              COALESCE(SUM(CASE WHEN v.final_verdict='CONTRADICTED' THEN 1 ELSE 0 END), 0)::int AS n_contradicted
       FROM sessions s LEFT JOIN claims c ON c.session_id=s.id LEFT JOIN verdicts v ON v.claim_id=c.id
       GROUP BY s.id ORDER BY s.created_at DESC, s.n DESC LIMIT $1`, [limit]);
    return rows as unknown as SessionSummaryRow[];
  }

  async addSegment(sessionId: string, idx: number, text: string, start_s: number | null = null, end_s: number | null = null, speaker: string | null = null) {
    const seg: SegmentRow = { id: newId(), session_id: sessionId, idx, start_s, end_s, speaker, text };
    await this.q("INSERT INTO segments VALUES ($1,$2,$3,$4,$5,$6,$7)", [seg.id, sessionId, idx, start_s, end_s, speaker, text]);
    return seg;
  }

  async getSegments(sessionId: string) {
    return (await this.q("SELECT id, session_id, idx, start_s, end_s, speaker, text FROM segments WHERE session_id=$1 ORDER BY idx, start_s NULLS FIRST", [sessionId])) as unknown as SegmentRow[];
  }

  async addClaim(sessionId: string, segmentId: string, text: string, normText: string, ctype: string, speaker: string | null) {
    const id = newId();
    await this.q("INSERT INTO claims (id, session_id, segment_id, text, norm_text, type, speaker, status, error, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULL,$9)",
      [id, sessionId, segmentId, text, normText, ctype, speaker, ctype === "factual" ? "checking" : "opinion", nowIso()]);
    return id;
  }

  async setClaimStatus(claimId: string, status: string, error: string | null = null) {
    await this.q("UPDATE claims SET status=$2, error=$3 WHERE id=$1", [claimId, status, error]);
  }

  async countClaims(sessionId: string, status: string) {
    const rows = await this.q("SELECT COUNT(*)::int AS n FROM claims WHERE session_id=$1 AND status=$2", [sessionId, status]);
    return Number(rows[0].n);
  }

  async saveSources(claimId: string, sources: Record<string, Source>) {
    const list = Object.values(sources);
    if (!list.length) return;
    const params: unknown[] = [];
    const values = list.map((s) => {
      params.push(newId(), claimId, s.sid, s.url, s.title, s.snippet, s.raw_text);
      const b = params.length - 7;
      return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7})`;
    });
    await this.q(`INSERT INTO sources VALUES ${values.join(",")}`, params);
  }

  async getSources(claimId: string) {
    const rows = await this.q("SELECT sid, url, title, snippet, raw_text FROM sources WHERE claim_id=$1", [claimId]);
    return sortSources(rows as unknown as Source[]);
  }

  async saveVerdict(claimId: string, judgment: Judgment, result: GateResult, { cached, latency_ms }: { cached: boolean; latency_ms: number }) {
    const v = verdictRow(claimId, judgment, result, cached, latency_ms);
    await this.q(
      `INSERT INTO verdicts (claim_id, model_verdict, final_verdict, source_sid, quote, evidence, explanation, gate_passed,
         match_type, score, span_start, span_end, gate_reason, num_check, entity_check, relevance, cached, latency_ms, corroboration)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (claim_id) DO UPDATE SET model_verdict=EXCLUDED.model_verdict, final_verdict=EXCLUDED.final_verdict,
         source_sid=EXCLUDED.source_sid, quote=EXCLUDED.quote, evidence=EXCLUDED.evidence, explanation=EXCLUDED.explanation,
         gate_passed=EXCLUDED.gate_passed, match_type=EXCLUDED.match_type, score=EXCLUDED.score,
         span_start=EXCLUDED.span_start, span_end=EXCLUDED.span_end, gate_reason=EXCLUDED.gate_reason,
         num_check=EXCLUDED.num_check, entity_check=EXCLUDED.entity_check, relevance=EXCLUDED.relevance,
         cached=EXCLUDED.cached, latency_ms=EXCLUDED.latency_ms, corroboration=EXCLUDED.corroboration`,
      [v.claim_id, v.model_verdict, v.final_verdict, v.source_sid, v.quote, v.evidence, v.explanation, v.gate_passed,
        v.match_type, v.score, v.span_start, v.span_end, v.gate_reason, v.num_check, v.entity_check, v.relevance,
        v.cached, v.latency_ms, JSON.stringify(v.corroboration)]);
    await this.setClaimStatus(claimId, "done");
  }

  async cachePut(normText: string, claimId: string) {
    await this.q(`INSERT INTO claim_cache (norm_text, claim_id, created_at) VALUES ($1,$2,$3)
      ON CONFLICT (norm_text) DO UPDATE SET claim_id=EXCLUDED.claim_id, created_at=EXCLUDED.created_at`, [normText, claimId, nowIso()]);
  }

  async cacheEntries(): Promise<[string, string][]> {
    const rows = await this.q("SELECT norm_text, claim_id FROM claim_cache ORDER BY n");
    return rows.map((r) => [String(r.norm_text), String(r.claim_id)]);
  }

  async getJudgmentAndResult(claimId: string) {
    const rows = await this.q(`SELECT ${VERDICT_COLS} FROM verdicts v WHERE v.claim_id=$1`, [claimId]);
    return rows.length ? fromVerdictRow(rows[0] as unknown as VerdictRow) : null;
  }

  private async bundles(where: string, params: unknown[]): Promise<ClaimBundle[]> {
    const rows = await this.q(
      `SELECT ${CLAIM_COLS}, row_to_json(v) AS verdict,
              CASE WHEN s.sid IS NULL THEN NULL ELSE json_build_object('claim_id', s.claim_id, 'sid', s.sid, 'url', s.url, 'title', s.title, 'raw_text', s.raw_text) END AS source
       FROM claims c
       LEFT JOIN (SELECT ${VERDICT_COLS} FROM verdicts v) v ON v.claim_id = c.id
       LEFT JOIN LATERAL (SELECT * FROM sources s WHERE s.claim_id = c.id AND s.sid = v.source_sid LIMIT 1) s ON true
       WHERE ${where} ORDER BY c.created_at, c.n`, params);
    return rows.map((r) => {
      const { verdict, source, ...claim } = r;
      const v = verdict as VerdictRow | null;
      if (v) v.corroboration = (v.corroboration ?? []) as Corroboration[];
      return { claim: claim as unknown as ClaimRow, verdict: v, source: (source as SourceRow | null) ?? null };
    });
  }

  async claimBundle(claimId: string) {
    const b = await this.bundles("c.id=$1", [claimId]);
    return b[0] ?? null;
  }

  async sessionBundle(sessionId: string) {
    const session = await this.getSessionRow(sessionId);
    if (!session) return null;
    const [segments, claims] = await Promise.all([this.getSegments(sessionId), this.bundles("c.session_id=$1", [sessionId])]);
    return { session, segments, claims };
  }

  async emit(sessionId: string, type: string, data: Record<string, unknown>, claimId: string | null = null) {
    // the session row lock gives each event the next number, in commit order, across server instances
    const rows = await this.q(
      `WITH s AS (UPDATE sessions SET event_seq = event_seq + 1 WHERE id=$1 RETURNING event_seq)
       INSERT INTO events (session_id, seq, type, claim_id, data) SELECT $1, event_seq, $2, $3, $4 FROM s RETURNING seq`,
      [sessionId, type, claimId, JSON.stringify(data)]);
    return rows.length ? Number(rows[0].seq) : 0;
  }

  async eventsAfter(sessionId: string, after: number) {
    const rows = await this.q("SELECT seq, type, claim_id, data FROM events WHERE session_id=$1 AND seq>$2 ORDER BY seq", [sessionId, after]);
    return rows as unknown as StoredEvent[];
  }

  waitForEvents(_sessionId: string, timeoutMs: number) {
    return new Promise<void>((r) => setTimeout(r, Math.min(POLL_MS, timeoutMs)));
  }

  async livePending(sessionId: string, delta: number) {
    const rows = await this.q("UPDATE sessions SET live_pending = GREATEST(0, live_pending + $2) WHERE id=$1 RETURNING live_pending", [sessionId, delta]);
    return rows.length ? Number(rows[0].live_pending) : 0;
  }

  async hitRateLimit(key: string, windowMs: number, nowMs = Date.now()) {
    const nextReset = nowMs + windowMs;
    const rows = await this.q(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES ($1, 1, $2)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= $3 THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= $3 THEN $2 ELSE rate_limits.reset_at END
       RETURNING count, reset_at`,
      [key, nextReset, nowMs],
    );
    return { count: Number(rows[0].count), resetAt: Number(rows[0].reset_at) };
  }
}
