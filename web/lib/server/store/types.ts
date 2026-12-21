/** Storage interface. MemoryStore for local runs and tests, PostgresStore (Neon) on Vercel. */
import type { Corroboration, GateResult, Judgment, Source } from "../models";

export type Meta = Record<string, unknown>;

export interface SessionRow {
  id: string;
  title: string;
  source_type: string;
  status: string;
  error: string | null;
  meta: Meta;
  created_at: string;
}

export interface SegmentRow {
  id: string;
  session_id: string;
  idx: number;
  start_s: number | null;
  end_s: number | null;
  speaker: string | null;
  text: string;
}

export interface ClaimRow {
  id: string;
  session_id: string;
  segment_id: string;
  text: string;
  norm_text: string;
  type: string;
  speaker: string | null;
  status: string;
  error: string | null;
  created_at: string;
}

export interface VerdictRow {
  claim_id: string;
  model_verdict: string;
  final_verdict: string;
  source_sid: string | null;
  quote: string | null;
  evidence: string | null;
  explanation: string | null;
  gate_passed: boolean;
  match_type: string | null;
  score: number | null;
  span_start: number | null;
  span_end: number | null;
  gate_reason: string | null;
  num_check: string | null;
  entity_check: boolean | null;
  relevance: string | null;
  cached: boolean;
  latency_ms: number | null;
  corroboration: Corroboration[];
}

export interface SourceRow {
  claim_id: string;
  sid: string;
  url: string;
  title: string;
  raw_text: string;
}

export interface SessionSummaryRow {
  id: string;
  title: string;
  source_type: string;
  status: string;
  created_at: string;
  n_claims: number;
  n_supported: number;
  n_contradicted: number;
}

export interface StoredEvent {
  seq: number;
  type: string;
  claim_id: string | null;
  data: Record<string, unknown>;
}

/** Everything a claim view needs: the claim, its verdict and the cited source (if any). */
export interface ClaimBundle {
  claim: ClaimRow;
  verdict: VerdictRow | null;
  source: SourceRow | null;
}

export interface SessionPatch {
  status?: string;
  source_type?: string;
  error?: string;
  meta?: Meta;
}

export interface Store {
  createSession(title: string, sourceType?: string, meta?: Meta): Promise<string>;
  /** Atomically move a session from "created" to "queued". False if it was not "created". */
  claimStart(sessionId: string, status?: string): Promise<boolean>;
  setSession(sessionId: string, patch: SessionPatch): Promise<void>;
  getSessionRow(sessionId: string): Promise<SessionRow | null>;
  listSessions(limit?: number): Promise<SessionSummaryRow[]>;

  addSegment(sessionId: string, idx: number, text: string, start_s?: number | null, end_s?: number | null, speaker?: string | null): Promise<SegmentRow>;
  /** Segments in order: live sessions continue the numbering and context from here. */
  getSegments(sessionId: string): Promise<SegmentRow[]>;
  addClaim(sessionId: string, segmentId: string, text: string, normText: string, ctype: string, speaker: string | null): Promise<string>;
  setClaimStatus(claimId: string, status: string, error?: string | null): Promise<void>;
  countClaims(sessionId: string, status: string): Promise<number>;

  saveSources(claimId: string, sources: Record<string, Source>): Promise<void>;
  getSources(claimId: string): Promise<Record<string, Source>>;
  saveVerdict(claimId: string, judgment: Judgment, result: GateResult, opts: { cached: boolean; latency_ms: number }): Promise<void>;
  cachePut(normText: string, claimId: string): Promise<void>;
  cacheEntries(): Promise<[string, string][]>;
  getJudgmentAndResult(claimId: string): Promise<[Judgment, GateResult] | null>;

  claimBundle(claimId: string): Promise<ClaimBundle | null>;
  sessionBundle(sessionId: string): Promise<{ session: SessionRow; segments: SegmentRow[]; claims: ClaimBundle[] } | null>;

  emit(sessionId: string, type: string, data: Record<string, unknown>, claimId?: string | null): Promise<number>;
  eventsAfter(sessionId: string, after: number): Promise<StoredEvent[]>;
  /** Resolves when a new event may be there (memory store), or after the poll interval (Postgres). */
  waitForEvents(sessionId: string, timeoutMs: number): Promise<void>;

  /** Live sessions: chunks still being transcribed, across server instances. */
  livePending(sessionId: string, delta: number): Promise<number>;

  /** Atomically increment a fixed-window rate-limit counter. Returns the new count and window reset epoch ms. */
  hitRateLimit(key: string, windowMs: number, nowMs?: number): Promise<{ count: number; resetAt: number }>;
}

export const nowIso = () => new Date().toISOString().replace("Z", "+00:00");
export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);
