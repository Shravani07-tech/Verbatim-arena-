/** HTTP helper with bounded retries. Error messages never include API keys. */
const RETRYABLE = new Set([408, 409, 429, 500, 502, 503, 504]);
const MAX_WAIT_S = 30.0;

/** An external service failed after retries. The claim becomes ERROR, never a fake verdict. */
export class ExternalAPIError extends Error {
  override name = "ExternalAPIError";
}
/** HTTP 429 with a long reset (e.g. a daily quota) or 402: waiting won't help, try another model. */
export class RateLimitedError extends ExternalAPIError {
  override name = "RateLimitedError";
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function retryAfter(resp: Response): number {
  const v = parseFloat(resp.headers.get("retry-after") ?? "0");
  return Number.isFinite(v) ? v : 0;
}

function waitSeconds(resp: Response | null, attempt: number): number {
  const header = resp?.headers.get("retry-after");
  if (header) {
    const v = parseFloat(header);
    if (Number.isFinite(v)) return Math.min(v, MAX_WAIT_S);
  }
  return Math.min(2 ** (attempt + 1), MAX_WAIT_S);
}

export interface RetryOptions {
  service: string;
  retries?: number;
  timeoutMs?: number;
  /** On HTTP 429, fail immediately with RateLimitedError so the caller can switch models without sleeping. */
  fastFail429?: boolean;
  /** test hook: replaces sleeping between attempts */
  wait?: (ms: number) => Promise<void>;
}

export async function requestWithRetry(url: string, init: RequestInit, opts: RetryOptions): Promise<Response> {
  const { service, retries = 2, timeoutMs = 90_000, fastFail429 = false, wait = sleep } = opts;
  for (let attempt = 0; attempt <= retries; attempt++) {
    let resp: Response | null = null;
    let reason: string;
    try {
      resp = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (exc) {
      resp = null;
      reason = exc instanceof Error ? exc.name : "TransportError";
    }
    if (resp) {
      if (resp.status < 400) return resp;
      if (resp.status === 402) throw new RateLimitedError(`${service} has no credits left (HTTP 402)`);
      if (!RETRYABLE.has(resp.status)) {
        const text = (await resp.text().catch(() => "")).slice(0, 300);
        throw new ExternalAPIError(`${service} returned HTTP ${resp.status}: ${text}`);
      }
      reason = `HTTP ${resp.status}`;
      if (resp.status === 429 && (fastFail429 || retryAfter(resp) > MAX_WAIT_S)) {
        const waitHint = retryAfter(resp) > MAX_WAIT_S ? `, resets in ${Math.round(retryAfter(resp))}s` : "";
        throw new RateLimitedError(`${service} rate-limited (HTTP 429${waitHint})`);
      }
    }
    if (attempt === retries) {
      if (reason! === "HTTP 429") {
        throw new RateLimitedError(`${service} rate-limited after ${retries + 1} attempts (HTTP 429)`);
      }
      throw new ExternalAPIError(`${service} failed after ${retries + 1} attempts (${reason!})`);
    }
    const w = waitSeconds(resp, attempt);
    console.warn(`${service} ${reason!}, retrying in ${w.toFixed(1)}s`);
    await wait(w * 1000);
  }
  throw new Error("unreachable");
}
