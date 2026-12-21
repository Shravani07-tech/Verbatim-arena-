/**
 * Reuse verdicts for claims already checked.
 *
 * The spec's token_set_ratio >= 92 is unsafe: "X is Y" and "X is not Y" score 100 (one is a subset of the
 * other), and "grew 8.2%" vs "grew 7.2%" scores ~96. So a cache hit also requires the same numbers and negations.
 */
import { tokenSortRatio } from "./fuzz";
import { negationCount, normalize } from "./normalize";
import { extractNumbers } from "./numbers";
import { pyStrip, WS, WS_CHARS } from "./text";

const THRESHOLD = 92.0;

/** Lowercase, strip punctuation (but keep decimal points), collapse spaces. */
export function cacheKey(claim: string): string {
  let s = normalize(claim);
  s = s.replace(/(?<!\p{Nd})[.,]|[.,](?!\p{Nd})/gu, " ");
  s = s.replace(new RegExp(`[^\\p{L}\\p{N}_${WS_CHARS}.%$-]`, "gu"), " ");
  return pyStrip(s.replace(new RegExp(`${WS}+`, "gu"), " "));
}

function numbers(s: string): string {
  return extractNumbers(s)
    .map((n) => [n.kind, Math.round(n.value * 1e6) / 1e6] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]))
    .map(([k, v]) => `${k}:${v}`)
    .join("|");
}

export function isSameClaim(a: string, b: string): boolean {
  const ka = cacheKey(a);
  const kb = cacheKey(b);
  if (ka === kb) return true;
  if (tokenSortRatio(ka, kb) < THRESHOLD) return false;
  return numbers(a) === numbers(b) && negationCount(ka) === negationCount(kb);
}

/** entries: [cacheKey, claimId]. Returns the claim id of a cached equivalent claim. */
export function findCached(claim: string, entries: [string, string][]): string | null {
  const key = cacheKey(claim);
  let best: [number, string] | null = null;
  for (const [norm, claimId] of entries) {
    if (!isSameClaim(key, norm)) continue;
    const score = tokenSortRatio(key, norm);
    if (best === null || score > best[0]) best = [score, claimId];
  }
  return best ? best[1] : null;
}
