/** Extract checkable claims from a transcript segment. */
import type { LLMClient } from "./clients/base";
import { parseExtractedClaims, type ExtractedClaim } from "./models";
import { normalize } from "./normalize";
import { pyStrip } from "./text";

export const SYSTEM = `You extract factual claims from a transcript of live speech.

For the CURRENT segment only (earlier segments are context for resolving references):
- List each distinct claim about the world, rewritten as ONE self-contained sentence with no pronouns
  ("India's GDP grew 8.2% in FY24", not "it grew 8.2% that year").
- type "factual" = can be checked against public sources (statistics, dates, events, science).
  type "opinion" = a value judgment, prediction or preference.
- Skip greetings, questions, filler and claims about the speakers themselves.
- Keep numbers, dates and names exactly as spoken. Do not add facts that were not said.
- If there are no claims, return an empty list.

Reply with JSON only: {"claims": [{"text": "...", "type": "factual" | "opinion", "speaker": null}]}
Set "speaker" only to a name written in the segment itself (like "Asha:"); otherwise null.`;

export const MAX_CLAIMS_PER_SEGMENT = 6;

/**
 * The transcript's own label always wins. A name from the model is kept only if it is written in the segment,
 * so a model can't invent a speaker or copy a placeholder like "S1" from the prompt.
 */
export function speakerFor(fromModel: string | null, known: string | null, segment: string): string | null {
  if (known) return known;
  const name = pyStrip(fromModel ?? "");
  return name && segment.toLowerCase().includes(name.toLowerCase()) ? name : null;
}

export async function extractClaims(segment: string, context: string[], llm: LLMClient, speaker: string | null = null): Promise<ExtractedClaim[]> {
  const ctx = context.slice(-2).join("\n") || "(none)";
  const who = speaker ? ` (speaker: ${speaker})` : "";
  const user = `EARLIER CONTEXT:\n${ctx}\n\nCURRENT SEGMENT${who}:\n${segment}`;
  const result = await llm.chatJson(SYSTEM, user, parseExtractedClaims, { temperature: 0.1 });
  const seen = new Set<string>();
  const claims: ExtractedClaim[] = [];
  for (const c of result) {
    const key = normalize(c.text);
    if (seen.has(key)) continue;
    seen.add(key);
    claims.push({ ...c, speaker: speakerFor(c.speaker, speaker, segment) });
  }
  return claims.slice(0, MAX_CLAIMS_PER_SEGMENT);
}
