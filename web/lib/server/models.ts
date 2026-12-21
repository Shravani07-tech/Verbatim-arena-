/** Typed data shared by the pipeline, API and eval harness. */
export type Verdict = "SUPPORTED" | "CONTRADICTED" | "UNVERIFIABLE";
export type NumCheck = "match" | "mismatch" | "absent" | "n/a";
export type MatchType = "exact" | "loose" | "fuzzy" | "none" | "abstain";
export type Relevance = "code-checked" | "LLM-judged";
export const VERDICTS: Verdict[] = ["SUPPORTED", "CONTRADICTED", "UNVERIFIABLE"];

export interface Source {
  sid: string;
  url: string;
  title: string;
  snippet: string;
  raw_text: string;
}

/** What the LLM judge proposes. Never trusted until the gate checks it. */
export interface Judgment {
  verdict: Verdict;
  source_id: string;
  quote: string;
  explanation: string;
}

/** A sentence from another website that code found backing the same verdict. */
export interface Corroboration {
  sid: string;
  url: string;
  title: string;
  sentence: string;
}

/** The gate's decision plus every check it ran, for UI badges and the benchmark. */
export interface GateResult {
  model_verdict: Verdict;
  final_verdict: Verdict;
  gate_passed: boolean; // existence check: the quote really is in the cited source
  match_type: MatchType;
  score: number;
  source_sid: string;
  span_start: number | null; // offsets into Source.raw_text (original, not normalized)
  span_end: number | null;
  evidence: string; // the source's own text at the span, never the model's paraphrase
  num_check: NumCheck | null;
  entity_check: boolean | null; // null = claim has no named entity, check skipped
  relevance: Relevance | null;
  reason: string;
  corroboration: Corroboration[]; // other sites saying the same thing (never changes the verdict)
}

export interface ExtractedClaim {
  text: string;
  type: "factual" | "opinion";
  speaker: string | null;
}

export class ValidationError extends Error {
  override name = "ValidationError";
}
/** Python's ValueError, so error messages read the same as before. */
export class ValueError extends Error {
  override name = "ValueError";
}

const str = (v: unknown) => (v === null || v === undefined ? "" : v);

/** Same rules as the pydantic model: verdict upper-cased, nulls become "", wrong types are rejected. */
export function parseJudgment(data: unknown): Judgment {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new ValidationError("judgment is not an object");
  const d = data as Record<string, unknown>;
  const verdict = typeof d.verdict === "string" ? d.verdict.trim().toUpperCase() : d.verdict;
  if (!VERDICTS.includes(verdict as Verdict)) throw new ValidationError(`invalid verdict: ${JSON.stringify(d.verdict)}`);
  const out = { verdict: verdict as Verdict, source_id: str(d.source_id), quote: str(d.quote), explanation: str(d.explanation) };
  for (const k of ["source_id", "quote", "explanation"] as const) {
    if (typeof out[k] !== "string") throw new ValidationError(`${k} must be a string`);
  }
  return out as Judgment;
}

/** pydantic ExtractedClaims: {"claims": [{text (3+ chars), type factual|opinion, speaker}]} */
export function parseExtractedClaims(data: unknown): ExtractedClaim[] {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new ValidationError("claims payload is not an object");
  const raw = (data as Record<string, unknown>).claims ?? [];
  if (!Array.isArray(raw)) throw new ValidationError("claims must be a list");
  return raw.map((c) => {
    if (!c || typeof c !== "object") throw new ValidationError("claim is not an object");
    const o = c as Record<string, unknown>;
    if (typeof o.text !== "string" || o.text.length < 3) throw new ValidationError("claim text too short");
    const type = o.type === undefined ? "factual" : typeof o.type === "string" ? o.type.trim().toLowerCase() : o.type;
    if (type !== "factual" && type !== "opinion") throw new ValidationError(`invalid claim type: ${String(o.type)}`);
    if (o.speaker !== undefined && o.speaker !== null && typeof o.speaker !== "string") {
      throw new ValidationError("speaker must be a string");
    }
    return { text: o.text, type, speaker: (o.speaker as string | null | undefined) ?? null };
  });
}
