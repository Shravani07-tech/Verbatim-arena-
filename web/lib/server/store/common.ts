/** Row conversions shared by both stores. */
import type { GateResult, Judgment, Source, Verdict } from "../models";
import type { VerdictRow } from "./types";

export function verdictRow(claimId: string, j: Judgment, r: GateResult, cached: boolean, latency_ms: number): VerdictRow {
  return {
    claim_id: claimId, model_verdict: r.model_verdict, final_verdict: r.final_verdict, source_sid: r.source_sid,
    quote: j.quote, evidence: r.evidence, explanation: j.explanation, gate_passed: r.gate_passed,
    match_type: r.match_type, score: r.score, span_start: r.span_start, span_end: r.span_end, gate_reason: r.reason,
    num_check: r.num_check, entity_check: r.entity_check, relevance: r.relevance, cached, latency_ms,
    corroboration: r.corroboration,
  };
}

export function fromVerdictRow(v: VerdictRow): [Judgment, GateResult] {
  const verdict = v.model_verdict as Verdict;
  const j: Judgment = { verdict, source_id: v.source_sid || "", quote: v.quote || "", explanation: v.explanation || "" };
  const g: GateResult = {
    model_verdict: verdict, final_verdict: v.final_verdict as Verdict, gate_passed: Boolean(v.gate_passed),
    match_type: v.match_type as GateResult["match_type"], score: v.score || 0, source_sid: v.source_sid || "",
    span_start: v.span_start, span_end: v.span_end, evidence: v.evidence || "",
    num_check: v.num_check as GateResult["num_check"], entity_check: v.entity_check,
    relevance: v.relevance as GateResult["relevance"], reason: v.gate_reason || "",
    corroboration: (v.corroboration ?? []).map((c) => ({ sid: c.sid, url: c.url, title: c.title ?? "", sentence: c.sentence })),
  };
  return [j, g];
}

export const sortSources = (rows: Source[]) =>
  Object.fromEntries([...rows].sort((a, b) => (a.sid < b.sid ? -1 : a.sid > b.sid ? 1 : 0)).map((s) => [s.sid, s]));
