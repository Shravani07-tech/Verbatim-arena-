/**
 * String similarity with the same results as rapidfuzz (ratio, partial_ratio, partial_ratio_alignment,
 * token_sort_ratio, token_set_ratio). Parity is tested against rapidfuzz output in test/fixtures/fuzz.json.
 *
 * Similarity is the Indel ratio: 100 * 2*LCS / (len1 + len2). LCS uses Hyyrö's bit-parallel algorithm on
 * 32-bit words, so scanning a 20,000-character page for a 300-character quote stays fast.
 */

export interface Alignment {
  score: number;
  srcStart: number;
  srcEnd: number;
  destStart: number;
  destEnd: number;
}

/** Bit masks of where each character occurs in the pattern, one Uint32 word per 32 characters. */
class Pattern {
  readonly words: number;
  private readonly masks = new Map<number, Uint32Array>();
  private static readonly EMPTY = new Uint32Array(0);

  constructor(readonly text: string) {
    this.words = Math.max(1, Math.ceil(text.length / 32));
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      let m = this.masks.get(c);
      if (!m) this.masks.set(c, (m = new Uint32Array(this.words)));
      m[i >>> 5] |= 1 << (i & 31);
    }
  }

  has(c: number): boolean {
    return this.masks.has(c);
  }

  mask(c: number): Uint32Array {
    return this.masks.get(c) ?? Pattern.EMPTY;
  }
}

/** Length of the longest common subsequence of the pattern and text[start:end]. */
function lcs(p: Pattern, text: string, start = 0, end = text.length): number {
  const m = p.text.length;
  if (m === 0 || end <= start) return 0;
  const w = p.words;
  const S = new Uint32Array(w).fill(0xffffffff);
  for (let j = start; j < end; j++) {
    const M = p.mask(text.charCodeAt(j));
    if (M.length === 0) continue; // no match: S + 0 | S - 0 = S
    let carry = 0;
    for (let k = 0; k < w; k++) {
      const s = S[k];
      const u = s & M[k];
      const sum = s + (u >>> 0) + carry; // (S + u) with carry across words
      carry = sum > 0xffffffff ? 1 : 0;
      S[k] = ((sum >>> 0) | (s & ~u)) >>> 0; // (S + u) | (S - u); u ⊆ S, so S - u = S & ~u
    }
  }
  // zero bits among the first m bits = LCS length
  let ones = 0;
  for (let k2 = 0; k2 < w; k2++) {
    let x = S[k2];
    if (k2 === w - 1 && m % 32 !== 0) x |= ~((1 << m % 32) - 1);
    x = ~x >>> 0;
    while (x) {
      x &= x - 1;
      ones++;
    }
  }
  return ones;
}

function indelRatio(lcsLen: number, len1: number, len2: number): number {
  // same float formula as rapidfuzz, (1 - dist / lensum) * 100: equal-looking scores must compare equal
  const total = len1 + len2;
  return total === 0 ? 100 : (1 - (total - 2 * lcsLen) / total) * 100;
}

export function ratio(a: string, b: string): number {
  if (!a && !b) return 100;
  return indelRatio(lcs(new Pattern(a), b), a.length, b.length);
}

/**
 * rapidfuzz's partial_ratio_impl (C++), assuming s1.length <= s2.length. Full-length windows are searched by
 * recursive halving with a lower bound, then prefix and suffix windows; the first strictly better window wins.
 * The visiting order decides which of several equally good windows is returned, so it is copied exactly.
 */
function partialImpl(s1: string, s2: string): Alignment {
  const len1 = s1.length;
  const len2 = s2.length;
  const p = new Pattern(s1);
  const res: Alignment = { score: 0, srcStart: 0, srcEnd: len1, destStart: 0, destEnd: len1 };

  if (len2 > len1) {
    const maximum = len1 * 2;
    let cutoffDist = maximum + 1; // exclusive bound; with no cutoff every window qualifies
    let bestDist = Infinity;
    const scores = new Array<number>(len2 - len1).fill(-1);
    let windows: [number, number][] = [[0, len2 - len1 - 1]];
    const dist = (start: number) => maximum - 2 * lcs(p, s2, start, start + len1);
    const visit = (start: number): boolean => {
      if (scores[start] !== -1) return false;
      scores[start] = dist(start);
      if (scores[start] < cutoffDist) {
        cutoffDist = bestDist = scores[start];
        res.destStart = start;
        res.destEnd = start + len1;
        if (bestDist === 0) return true;
      }
      return false;
    };
    while (windows.length) {
      const next: [number, number][] = [];
      for (const [first, second] of windows) {
        if (visit(first) || visit(second)) return { ...res, score: 100 };
        const cellDiff = second - first;
        if (cellDiff === 1) continue;
        const knownEdits = Math.abs(scores[first] - scores[second]);
        const half = Math.floor(knownEdits / 2);
        // unsigned arithmetic in the original: a negative value wraps to "huge", which always splits
        const improvement = cellDiff >= half ? Math.floor((cellDiff - half) / 2) * 2 : Infinity;
        const minScore = Math.min(scores[first], scores[second]) - improvement;
        if (minScore < cutoffDist) {
          const center = Math.floor(cellDiff / 2);
          next.push([first, first + center], [first + center, second]);
        }
      }
      windows = next;
    }
    if (bestDist !== Infinity) res.score = 100 * (1 - bestDist / maximum);
  }

  const consider = (start: number, end: number): boolean => {
    const r = indelRatio(lcs(p, s2, start, end), len1, end - start);
    if (r > res.score) {
      res.score = r;
      res.destStart = start;
      res.destEnd = end;
      if (r === 100) return true;
    }
    return false;
  };
  // prefixes from the longest down; for len2 > len1 the full-length prefix was a window already
  for (let i = len2 > len1 ? len1 - 1 : len1; i > 0; i--) {
    if (consider(0, i)) return res;
  }
  // suffixes; for len1 == len2 the whole string was checked as a prefix
  for (let i = len2 > len1 ? len2 - len1 : 1; i < len2; i++) {
    if (consider(i, len2)) return res;
  }
  return res;
}

export function partialRatioAlignment(s1: string, s2: string): Alignment | null {
  if (!s1 && !s2) return { score: 100, srcStart: 0, srcEnd: 0, destStart: 0, destEnd: 0 };
  const len1 = s1.length;
  const len2 = s2.length;
  if (!len1 || !len2) return { score: 0, srcStart: 0, srcEnd: 0, destStart: 0, destEnd: 0 };
  const swap = (r: Alignment): Alignment => ({
    score: r.score, srcStart: r.destStart, srcEnd: r.destEnd, destStart: r.srcStart, destEnd: r.srcEnd,
  });
  if (len1 > len2) return swap(partialRatioAlignment(s2, s1)!);
  const res = partialImpl(s1, s2);
  if (res.score !== 100 && len1 === len2) {
    const res2 = partialImpl(s2, s1);
    if (res2.score > res.score) return swap(res2);
  }
  return res;
}

export function partialRatio(a: string, b: string): number {
  return partialRatioAlignment(a, b)?.score ?? 0;
}

const tokens = (s: string) => s.split(/\s+/).filter(Boolean);
const sortJoin = (t: Iterable<string>) => [...t].sort().join(" ");

export function tokenSortRatio(a: string, b: string): number {
  return ratio(sortJoin(tokens(a)), sortJoin(tokens(b)));
}

export function tokenSetRatio(a: string, b: string): number {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (!ta.size || !tb.size) return 0;
  const inter = [...ta].filter((t) => tb.has(t));
  const diffAb = [...ta].filter((t) => !tb.has(t));
  const diffBa = [...tb].filter((t) => !ta.has(t));
  if (inter.length && (!diffAb.length || !diffBa.length)) return 100;
  const ab = sortJoin(diffAb);
  const ba = sortJoin(diffBa);
  const sectLen = sortJoin(inter).length;
  const sep = sectLen !== 0 ? 1 : 0;
  const sectAbLen = sectLen + sep + ab.length;
  const sectBaLen = sectLen + sep + ba.length;
  const dist = ab.length + ba.length - 2 * (ab ? lcs(new Pattern(ab), ba) : 0);
  const norm = (d: number, total: number) => (total ? 100 - (100 * d) / total : 100);
  const result = norm(dist, sectAbLen + sectBaLen);
  if (!sectLen) return result;
  return Math.max(result, norm(sep + ab.length, sectLen + sectAbLen), norm(sep + ba.length, sectLen + sectBaLen));
}
