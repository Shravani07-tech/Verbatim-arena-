/**
 * Verbatim Arena: two AI agents debate; every sentence goes through the same gated pipeline.
 *
 * No new checking code: each turn is a segment (speaker PRO or CON) fed to the same extract -> retrieve -> judge
 * -> gate stages. The scoreboard rewards checked claims and penalizes contradicted or unbacked ones, so it measures
 * honesty, not persuasion.
 */
import { seg } from "./ingest";
import { ValidationError } from "./models";
import { SessionRunner, type Deps } from "./run";
import { cpLen, pyStrip } from "./text";

export const SCORES: Record<string, number> = { SUPPORTED: 2, UNVERIFIABLE: -1, CONTRADICTED: -3 };
export const SIDES: Record<string, string> = { PRO: "FOR", CON: "AGAINST" };

export const SYSTEM = `You are a debater in a live, fact-checked debate.
Argue your assigned side in 2-3 sentences with at most 3 factual claims. Use specific facts: numbers, years, named organisations or studies.
Respond to your opponent's last point if there is one. Every factual sentence you say will be checked against
web sources: checked facts score points, contradicted or unverifiable ones lose points.
Reply with JSON only: {"text": "your 2-3 sentences"}`;

export function parseTurn(data: unknown): { text: string } {
  const t = (data as { text?: unknown } | null)?.text;
  if (typeof t !== "string") throw new ValidationError("text must be a string");
  if (cpLen(t) < 20 || cpLen(t) > 1500) throw new ValidationError("text must be 20-1500 characters");
  return { text: t };
}

type ClaimLike = { speaker?: string | null; status?: string; verdict?: { final_verdict: string } | null };

/** Honesty score per speaker from claim views (opinions and errors score 0). */
export function score(claims: ClaimLike[]): Record<string, number> {
  const totals: Record<string, number> = Object.fromEntries(Object.keys(SIDES).map((s) => [s, 0]));
  for (const c of claims) {
    const v = c.verdict;
    if (c.speaker && c.speaker in totals && c.status === "done" && v) totals[c.speaker] += SCORES[v.final_verdict];
  }
  return totals;
}

export async function runArena(deps: Deps, sessionId: string, topic: string, rounds: number): Promise<void> {
  const r = new SessionRunner(deps, sessionId);
  await deps.store.setSession(sessionId, { status: "running", source_type: "arena" });
  const transcript: string[] = [];
  try {
    let idx = 0;
    for (let rnd = 1; rnd <= rounds; rnd++) {
      for (const [side, stance] of Object.entries(SIDES)) {
        const soFar = transcript.slice(-6).join("\n") || "(you speak first)";
        const user = `TOPIC: ${topic}\nYOUR SIDE: ${side} (argue ${stance} the topic)\nROUND ${rnd} of ${rounds}\n\nDEBATE SO FAR:\n${soFar}`;
        const turn = await deps.llm.chatJson(SYSTEM, user, parseTurn, { temperature: 0.7 });
        const text = pyStrip(turn.text);
        await r.processSegment(idx, seg(text, side), transcript.slice(-2));
        transcript.push(`${side}: ${text}`);
        idx++;
      }
    }
    await r.finish();
  } catch (exc) {
    console.error(`arena ${sessionId} failed`, exc);
    await r.fail(exc);
  }
}
