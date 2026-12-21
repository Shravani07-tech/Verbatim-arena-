// Used only by server code (link previews): reads the store directly, no HTTP call.
import { getStore } from "./server/store";
import { sessionView } from "./server/store/views";
import type { SessionView } from "./types";

export async function fetchSession(id: string): Promise<SessionView | null> {
  try {
    const timeout = new Promise<null>((r) => setTimeout(() => r(null), 2500));
    const b = await Promise.race([getStore().sessionBundle(id), timeout]);
    return b ? (sessionView(b) as unknown as SessionView) : null;
  } catch {
    return null; // a preview is a nice-to-have; never block the page on it
  }
}

export function summarize(s: SessionView) {
  const factual = s.claims.filter((c) => c.type === "factual");
  const count = (v: string) => factual.filter((c) => c.verdict?.final_verdict === v).length;
  const heading = s.source_type === "arena" ? String(s.meta?.topic ?? s.title) : s.title;
  return {
    heading,
    total: factual.length,
    supported: count("SUPPORTED"),
    contradicted: count("CONTRADICTED"),
    unverifiable: count("UNVERIFIABLE"),
  };
}
