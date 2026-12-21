/** The JSON the browser receives for a claim and a session (same shape the Python API returned). */
import { tier } from "../credibility";
import { cpLen, pyStrip } from "../text";
import type { ClaimBundle, SegmentRow, SessionRow } from "./types";

export const CONTEXT_CHARS = 600;
const MIN_PROSE_LINE = 40;

/** Keep only the prose next to the quote: stop at short lines (menus, buttons, page chrome). */
export function proseContext(chunk: string, { before }: { before: boolean }): string {
  const lines = chunk.split("\n");
  if (before) lines.reverse();
  const kept = [lines[0]]; // the partial line touching the quote always stays
  for (const line of lines.slice(1)) {
    if (cpLen(pyStrip(line)) < MIN_PROSE_LINE) break;
    kept.push(line);
  }
  if (before) kept.reverse();
  return kept.join("\n");
}

export function claimView({ claim: c, verdict: v, source: s }: ClaimBundle): Record<string, unknown> {
  const view: Record<string, unknown> = {
    id: c.id, session_id: c.session_id, segment_id: c.segment_id, text: c.text, type: c.type, speaker: c.speaker,
    status: c.status, error: c.error, created_at: c.created_at, verdict: null, source: null,
  };
  if (!v) return view;
  view.verdict = {
    model_verdict: v.model_verdict, final_verdict: v.final_verdict, explanation: v.explanation, model_quote: v.quote,
    evidence: v.evidence, gate_passed: v.gate_passed, match_type: v.match_type, score: v.score, reason: v.gate_reason,
    num_check: v.num_check, entity_check: v.entity_check, relevance: v.relevance, cached: v.cached,
    latency_ms: v.latency_ms, corroboration: (v.corroboration ?? []).map((x) => ({ ...x, tier: tier(x.url) })),
  };
  if (v.source_sid && s) {
    const text = s.raw_text ?? "";
    const a = v.span_start;
    const b = v.span_end;
    const src: Record<string, unknown> = { sid: s.sid, url: s.url, title: s.title, tier: tier(s.url) };
    if (a !== null && b !== null) {
      Object.assign(src, {
        before: proseContext(text.slice(Math.max(0, a - CONTEXT_CHARS), a), { before: true }),
        evidence: text.slice(a, b),
        after: proseContext(text.slice(b, b + CONTEXT_CHARS), { before: false }),
        span_start: a, span_end: b,
      });
    } else {
      Object.assign(src, { before: "", evidence: "", after: text.slice(0, CONTEXT_CHARS) });
    }
    view.source = src;
  }
  return view;
}

export function sessionView(b: { session: SessionRow; segments: SegmentRow[]; claims: ClaimBundle[] }) {
  return { ...b.session, segments: b.segments, claims: b.claims.map(claimView) };
}
