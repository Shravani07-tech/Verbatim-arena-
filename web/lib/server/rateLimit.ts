/** Store-backed per-IP and per-session rate limiting so users cannot exhaust external AI/search/STT quotas. */
import { HttpError } from "./api";
import { getDeps } from "./deps";

export type RateLimitKind = "session" | "run" | "chunk";

interface WindowRule {
  suffix: string;
  windowMs: number;
  limit: number;
  label: string;
}

const TEN_MIN_MS = 10 * 60_000;
const DAY_MS = 24 * 3600_000;
export const DEFAULT_MAX_LIVE_CHUNKS = 30;

function envLimit(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function rulesFor(kind: RateLimitKind): WindowRule[] {
  if (kind === "session") {
    return [
      { suffix: "10m", windowMs: TEN_MIN_MS, limit: envLimit("RATE_LIMIT_SESSION_10M", 15), label: "10 minutes" },
      { suffix: "day", windowMs: DAY_MS, limit: envLimit("RATE_LIMIT_SESSION_DAY", 60), label: "24 hours" },
    ];
  }
  if (kind === "chunk") {
    return [
      { suffix: "10m", windowMs: TEN_MIN_MS, limit: envLimit("RATE_LIMIT_CHUNK_10M", 36), label: "10 minutes" },
      { suffix: "day", windowMs: DAY_MS, limit: envLimit("RATE_LIMIT_CHUNK_DAY", 120), label: "24 hours" },
    ];
  }
  return [
    { suffix: "10m", windowMs: TEN_MIN_MS, limit: envLimit("RATE_LIMIT_RUN_10M", 5), label: "10 minutes" },
    { suffix: "day", windowMs: DAY_MS, limit: envLimit("RATE_LIMIT_RUN_DAY", 20), label: "24 hours" },
  ];
}

/** Extract the client IP from proxy headers (Vercel sets x-real-ip and x-forwarded-for). */
export function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (real || fwd || "local").slice(0, 64);
}

function waitText(retryAfterS: number): string {
  if (retryAfterS >= 3600) return `${Math.ceil(retryAfterS / 3600)} hour(s)`;
  if (retryAfterS >= 60) return `${Math.ceil(retryAfterS / 60)} minute(s)`;
  return `${retryAfterS} second(s)`;
}

/**
 * Enforce rate limits for a request, throwing HTTP 429 with Retry-After when exceeded.
 * Uses the configured Store (Neon Postgres in production across serverless instances, MemoryStore locally).
 */
export async function enforceRateLimit(req: Request, kind: RateLimitKind, sessionId?: string): Promise<void> {
  const store = getDeps().store;
  const ip = clientIp(req);
  const now = Date.now();

  if (kind === "chunk" && sessionId) {
    const maxChunks = envLimit("MAX_LIVE_CHUNKS", DEFAULT_MAX_LIVE_CHUNKS);
    const s = await store.hitRateLimit(`live-session:${sessionId}`, DAY_MS, now);
    if (s.count > maxChunks) {
      throw new HttpError(
        429,
        `Live session limit reached (${maxChunks} chunks). Finish this session to view the report.`,
        { "Retry-After": "60" },
      );
    }
  }

  for (const r of rulesFor(kind)) {
    const res = await store.hitRateLimit(`rl:${kind}:${r.suffix}:${ip}`, r.windowMs, now);
    if (res.count > r.limit) {
      const retryAfterS = Math.max(1, Math.ceil((res.resetAt - now) / 1000));
      throw new HttpError(
        429,
        `Rate limit reached (max ${r.limit} per ${r.label}). Try again in ${waitText(retryAfterS)}.`,
        { "Retry-After": String(retryAfterS) },
      );
    }
  }
}
