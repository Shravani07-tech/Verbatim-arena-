// Used only by server code (link previews).
import type { SessionView } from "./types";

// On the server (link previews), Docker needs the API's internal address; the browser uses the public one.
const BASE = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export async function fetchSession(id: string): Promise<SessionView | null> {
  try {
    const res = await fetch(`${BASE}/sessions/${encodeURIComponent(id)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    return res.ok ? ((await res.json()) as SessionView) : null;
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
