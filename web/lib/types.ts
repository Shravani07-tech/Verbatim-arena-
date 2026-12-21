export type Verdict = "SUPPORTED" | "CONTRADICTED" | "UNVERIFIABLE";
export type ClaimStatus = "checking" | "done" | "opinion" | "error";

export interface VerdictView {
  model_verdict: Verdict;
  final_verdict: Verdict;
  explanation: string;
  model_quote: string;
  evidence: string;
  gate_passed: boolean;
  match_type: "exact" | "loose" | "fuzzy" | "none" | "abstain";
  score: number;
  reason: string;
  num_check: "match" | "mismatch" | "absent" | "n/a" | null;
  entity_check: boolean | null;
  relevance: "code-checked" | "LLM-judged" | null;
  cached: boolean;
  latency_ms: number;
  corroboration?: { sid: string; url: string; title: string; sentence: string; tier?: string }[];
}

export interface SourceView {
  sid: string;
  url: string;
  title: string;
  tier?: "official" | "research" | "news" | "reference" | "other";
  before: string;
  evidence: string;
  after: string;
}

export interface ClaimView {
  id: string;
  session_id: string;
  segment_id: string;
  text: string;
  type: "factual" | "opinion";
  speaker: string | null;
  status: ClaimStatus;
  error: string | null;
  created_at: string;
  verdict: VerdictView | null;
  source: SourceView | null;
}

export interface Segment {
  id: string;
  idx: number;
  start_s: number | null;
  end_s: number | null;
  speaker: string | null;
  text: string;
}

export interface SessionView {
  id: string;
  title: string;
  source_type: string;
  status: string;
  error: string | null;
  meta?: { topic?: string; rounds?: number; url?: string; kind?: "article" | "youtube"; page_title?: string; claim_limit?: number };
  created_at: string;
  segments: Segment[];
  claims: ClaimView[];
}

export interface SessionSummary {
  id: string;
  title: string;
  source_type: string;
  status: string;
  created_at: string;
  n_claims: number;
  n_supported: number | null;
  n_contradicted: number | null;
}

export interface Health {
  status: string;
  keys_configured: boolean;
  speech_configured: boolean;
  llm_model: string;
  llm_providers: string[];
  stt_model: string;
}

export interface StreamEvent {
  type: string;
  claim_id: string | null;
  data: Record<string, unknown>;
}
