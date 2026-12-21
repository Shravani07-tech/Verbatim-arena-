/**
 * LLM judge: proposes a verdict and copies one exact supporting sentence.
 * Its output is only a proposal. The gate decides what the user sees.
 */
import type { LLMClient } from "./clients/base";
import { parseJudgment, type Judgment, type Source } from "./models";
import { renderForJudge } from "./retrieve";

// Byte-identical to the Python prompt: the benchmark cache is keyed on it.
export const SYSTEM = `You are a careful fact-checker. You receive a CLAIM and numbered SOURCES (S1, S2, ...).

Decide one verdict:
- SUPPORTED: a source sentence clearly states the claim is true.
- CONTRADICTED: a source sentence clearly states something that makes the claim false.
- UNVERIFIABLE: no sentence clearly supports or contradicts the claim.

Rules:
1. The "quote" MUST be copied exactly, character for character, from ONE source's text. Copy one or two
   consecutive full sentences. Do not paraphrase, shorten, fix typos, join distant sentences or use "...".
2. Prefer a quote that contains the claim's subject and the same numbers or dates as the claim.
3. If no sentence clearly supports or contradicts the claim, return UNVERIFIABLE with an empty quote and
   empty source_id. Abstaining is better than guessing.

Reply with JSON only:
{"verdict": "SUPPORTED" | "CONTRADICTED" | "UNVERIFIABLE", "source_id": "S1", "quote": "...", "explanation": "1-2 sentences"}`;

export async function judge(claim: string, sources: Record<string, Source>, llm: LLMClient): Promise<Judgment> {
  if (!Object.keys(sources).length) {
    return { verdict: "UNVERIFIABLE", source_id: "", quote: "", explanation: "No sources were retrieved for this claim." };
  }
  const user = `CLAIM: ${claim}\n\nSOURCES:\n${renderForJudge(sources, claim)}`;
  return llm.chatJson(SYSTEM, user, parseJudgment, { temperature: 0.1 });
}
