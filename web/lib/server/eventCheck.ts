/**
 * Event check: a quote that matches the claim's number but describes a different event.
 *
 * "The Berlin Wall was built in 1989" with the quote "The Berlin Wall fell in 1989" passes the number check
 * but is about the wrong event. Deliberately narrow: it fires only when the quote names an event from a
 * different group AND none from the claim's own group. A quote with no event words is left alone.
 */
import { B, escapeRe } from "./text";

export const EVENT_GROUPS: Record<string, string[]> = {
  built: ["built", "constructed", "erected", "construction began", "began construction", "raised"],
  fell: ["fell", "fall of", "torn down", "demolished", "dismantled", "came down", "opened the border"],
  completed: ["completed", "finished", "inaugurated", "opened to the public", "unveiled"],
  founded: ["founded", "established", "set up", "formed", "incorporated"],
  born: ["born", "birth"],
  died: ["died", "death", "passed away", "killed", "assassinated"],
  launched: ["launched", "launch", "lifted off", "blasted off"],
  landed: ["landed", "landing", "touched down", "soft-landed", "soft-lands"],
  won: ["won", "winning", "victory", "champions", "title"],
  lost: ["lost", "defeated by", "runner-up", "runners-up"],
};
const PATTERNS = Object.entries(EVENT_GROUPS).map(
  ([g, ws]) => [g, new RegExp(`${B}(?:${ws.map(escapeRe).join("|")})${B}`, "iu")] as const,
);

export function eventsIn(text: string): Set<string> {
  return new Set(PATTERNS.filter(([, rx]) => rx.test(text)).map(([g]) => g));
}

/** True if the claim names an event and the quote names only other events. */
export function eventConflict(claim: string, evidence: string): boolean {
  const claimed = eventsIn(claim);
  if (!claimed.size) return false;
  const quoted = eventsIn(evidence);
  return quoted.size > 0 && ![...quoted].some((q) => claimed.has(q));
}
