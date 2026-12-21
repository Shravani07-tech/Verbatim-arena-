/**
 * The Verbatim Gate: deterministic code that checks the LLM judge's evidence.
 *
 * 1. Existence: the quoted sentence must really be in the cited source.
 * 2. Entity anchor: the evidence must mention something named in the claim.
 * 3. Numbers: the evidence must state the claim's numbers.
 *
 * The gate never upgrades a verdict. It keeps it or downgrades it to UNVERIFIABLE. No LLM calls here.
 */
import { entityCheck } from "./entity";
import { eventConflict } from "./eventCheck";
import { partialRatioAlignment, tokenSetRatio } from "./fuzz";
import type { Corroboration, GateResult, Judgment, MatchType, NumCheck, Relevance, Source, Verdict } from "./models";
import { loosenWithMap, negationCount, normalize, normalizeWithMap, toOriginalSpan } from "./normalize";
import { hasConflictingNumber, numberCheck } from "./numbers";
import { cpLen, isAlnum, pyRe, pyStrip } from "./text";

export const MIN_QUOTE_CHARS = 25;
export const FUZZY_THRESHOLD = 95.0;
export const CONTEXT_CHARS = 300;
export type GateMode = "existence" | "full";

const DIGITS = /\d+(?:[.,]\d+)*/g;
const digitsOf = (s: string) => (s.match(DIGITS) ?? []).join("\u0000");
export const SENT_SPLIT = new RegExp(pyRe("(?<=[.!?])\\s+|\\n+"), "u");

export interface Existence {
  match_type: MatchType;
  score: number;
  span: [number, number] | null; // offsets in the ORIGINAL source text
}

/** First occurrence that does not start or end inside a word ("possible" must not match "impossible"). */
export function findWholeWords(hay: string, needle: string): number {
  let idx = hay.indexOf(needle);
  while (idx >= 0) {
    const end = idx + needle.length;
    const startsOk = idx === 0 || !(isAlnum(hay[idx - 1]) && isAlnum(needle[0]));
    const endsOk = end === hay.length || !(isAlnum(hay[end]) && isAlnum(needle[needle.length - 1]));
    if (startsOk && endsOk) return idx;
    idx = hay.indexOf(needle, idx + 1);
  }
  return -1;
}

/**
 * Locate the quote in the source. Tiers, strictest first:
 *   exact  identical after normalization (case, unicode quotes/dashes, whitespace)
 *   loose  identical after also ignoring punctuation (numbers keep their '.' and ',')
 *   fuzzy  alignment >= 95, AND the matched span has exactly the same digits and the same number of negation
 *          words, so a near-match can never change a figure or flip "is" into "is not"
 */
export function findQuote(quote: string, sourceText: string): Existence {
  const [hay, hayMap] = normalizeWithMap(sourceText);
  const needle = normalize(quote);
  if (!needle || !hay) return { match_type: "none", score: 0, span: null };

  let idx = findWholeWords(hay, needle);
  if (idx >= 0) return { match_type: "exact", score: 100, span: toOriginalSpan(hayMap, idx, idx + needle.length, sourceText) };

  const [looseHay, looseMap] = loosenWithMap(hay, hayMap);
  const [looseNeedle] = loosenWithMap(needle, [...needle].map((_, i) => i));
  if (looseNeedle) {
    idx = findWholeWords(looseHay, looseNeedle);
    if (idx >= 0) {
      return { match_type: "loose", score: 100, span: toOriginalSpan(looseMap, idx, idx + looseNeedle.length, sourceText) };
    }
  }

  const al = partialRatioAlignment(needle, hay);
  if (!al) return { match_type: "none", score: 0, span: null };
  const score = al.score;
  if (score >= FUZZY_THRESHOLD && al.destEnd > al.destStart) {
    const [start, end] = snap(hay, al.destStart, al.destEnd);
    const matched = hay.slice(start, end);
    const sameDigits = digitsOf(matched) === digitsOf(needle);
    const sameNegation = negationCount(matched) === negationCount(needle);
    if (end > start && sameDigits && sameNegation) {
      return { match_type: "fuzzy", score, span: toOriginalSpan(hayMap, start, end, sourceText) };
    }
  }
  return { match_type: "none", score, span: null };
}

/** Snap a fuzzy alignment to readable edges: whole words, no stray punctuation or sentence tails. */
function snap(hay: string, start: number, end: number): [number, number] {
  // drop a leading ". " left over from the previous sentence
  while (start < end && !isAlnum(hay[start]) && !"\"'".includes(hay[start])) start++;
  // drop a short tail after the sentence end: "... 3 km away. Fro" -> "... 3 km away."
  const tail = hay.slice(start, end);
  for (let i = tail.length - 1; i > Math.max(tail.length - 8, 0) - 1; i--) {
    if (".!?".includes(tail[i]) && (i + 1 >= tail.length || tail[i + 1] === " ")) {
      end = start + i + 1;
      break;
    }
  }
  // never cut inside a word
  while (start > 0 && isAlnum(hay[start - 1]) && isAlnum(hay[start])) start--;
  while (end < hay.length && isAlnum(hay[end - 1]) && isAlnum(hay[end])) end++;
  while (end > start && hay[end - 1] === " ") end--;
  return [start, end];
}

/** Section 7b decision table, applied after the existence check passed. Entity anchor first, then numbers. */
export function decide(
  model: Verdict,
  num: NumCheck,
  entity: boolean | null,
  counterEvidence = false,
  otherEvent = false,
): [Verdict, Relevance | null, string] {
  if (entity === false) return ["UNVERIFIABLE", null, "quote isn't about the claim's subject"];
  if (model === "SUPPORTED") {
    if (otherEvent) return ["UNVERIFIABLE", null, "quote describes a different event"];
    if (num === "mismatch") return ["UNVERIFIABLE", null, "numbers disagree: possible contradiction"];
    if (num === "absent") return ["UNVERIFIABLE", null, "quote doesn't contain the claimed figure"];
    return ["SUPPORTED", num === "match" ? "code-checked" : "LLM-judged", "all checks passed"];
  }
  if (model === "CONTRADICTED") {
    if (num === "match") {
      // A denial often repeats the claimed figure ("built in 1961 ... fell in 1989"). Keep it only if the quote
      // also states a different same-kind figure or negates; otherwise the quote simply agrees with the claim.
      if (counterEvidence) {
        return ["CONTRADICTED", "LLM-judged", "quote repeats the claimed figure but denies or replaces it"];
      }
      return ["UNVERIFIABLE", null, "quote agrees with the claim's numbers"];
    }
    if (num === "mismatch") return ["CONTRADICTED", "code-checked", "all checks passed"];
    return ["CONTRADICTED", "LLM-judged", "all checks passed"];
  }
  return ["UNVERIFIABLE", null, "model abstained"];
}

export const MAX_CORROBORATION = 3;
const CORROBORATION_SIMILARITY = 60; // token_set_ratio between claim and sentence, on top of the code checks
const CORROBORATION_SIMILARITY_NO_NUMBERS = 80;

export function site(url: string): string {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h.startsWith("www.") ? h.slice(4) : h;
  } catch {
    return "";
  }
}

/**
 * Sentences on OTHER websites that pass the same code checks as the main quote.
 * SUPPORTED: same subject, every claimed number matches (or, with no numbers, near-identical wording and the same
 * negation). CONTRADICTED: same subject and a conflicting same-kind number; claims without numbers are not
 * corroborated. Shown as extra evidence only; it never changes a verdict.
 */
export function corroborate(claim: string, final: Verdict, main: Source, sources: Record<string, Source>): Corroboration[] {
  const hasNumbers = numberCheck(claim, "") !== "n/a";
  if (final === "CONTRADICTED" && !hasNumbers) return [];
  const claimNorm = normalize(claim);
  const found: Corroboration[] = [];
  const seenSites = new Set([site(main.url)]);
  for (const s of Object.values(sources)) {
    const st = site(s.url);
    if (s.sid === main.sid || seenSites.has(st)) continue;
    let best: [number, string] | null = null;
    for (let sent of s.raw_text.split(SENT_SPLIT)) {
      sent = pyStrip(sent);
      if (cpLen(sent) < 30 || cpLen(sent) > 400 || entityCheck(claim, sent, "") === false || eventConflict(claim, sent)) {
        continue;
      }
      const sentNorm = normalize(sent);
      const sim = tokenSetRatio(claimNorm, sentNorm);
      const num = numberCheck(claim, sent);
      let ok: boolean;
      if (final === "SUPPORTED") {
        ok = hasNumbers
          ? num === "match" && sim >= CORROBORATION_SIMILARITY
          : sim >= CORROBORATION_SIMILARITY_NO_NUMBERS && negationCount(sentNorm) === negationCount(claimNorm);
      } else {
        ok = num === "mismatch" && sim >= CORROBORATION_SIMILARITY;
      }
      if (ok && (best === null || sim > best[0])) best = [sim, sent];
    }
    if (best) {
      seenSites.add(st);
      found.push({ sid: s.sid, url: s.url, title: s.title, sentence: best[1] });
    }
    if (found.length >= MAX_CORROBORATION) break;
  }
  return found;
}

/** The quote plus the one sentence before it and the one after it, from the source itself. */
export function neighbourSentences(text: string, start: number, end: number, reach = 400): string {
  const before = text.slice(Math.max(0, start - reach), start).split(SENT_SPLIT).filter((x) => pyStrip(x));
  const after = text.slice(end, end + reach).split(SENT_SPLIT).filter((x) => pyStrip(x));
  return [before.length ? before[before.length - 1] : "", text.slice(start, end), after.length ? after[0] : ""].join(" ");
}

/** Python's f"{x:.0f}": round half to even. */
export function fmt0(x: number): string {
  const f = Math.floor(x);
  const r = x - f === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(x);
  return String(r);
}

export function emptyResult(model: Verdict): GateResult {
  return {
    model_verdict: model, final_verdict: "UNVERIFIABLE", gate_passed: false, match_type: "none", score: 0,
    source_sid: "", span_start: null, span_end: null, evidence: "", num_check: null, entity_check: null,
    relevance: null, reason: "", corroboration: [],
  };
}

export function gate(judgment: Judgment, sources: Record<string, Source>, claim: string, mode: GateMode = "full"): GateResult {
  const model = judgment.verdict;
  const base = emptyResult(model);
  if (model === "UNVERIFIABLE") return { ...base, gate_passed: true, match_type: "abstain", reason: "model abstained" };

  const sid = pyStrip(judgment.source_id);
  const src = Object.prototype.hasOwnProperty.call(sources, sid) ? sources[sid] : undefined;
  if (!src) return { ...base, reason: `cited source '${judgment.source_id}' does not exist` };
  if (cpLen(pyStrip(judgment.quote)) < MIN_QUOTE_CHARS) return { ...base, source_sid: src.sid, reason: "quote too short" };

  const found = findQuote(judgment.quote, src.raw_text);
  if (!found.span) {
    return { ...base, source_sid: src.sid, score: found.score, reason: `quote not found in source (best match ${fmt0(found.score)})` };
  }
  const [start, end] = found.span;
  const evidence = src.raw_text.slice(start, end);
  const passed: GateResult = {
    ...base, gate_passed: true, match_type: found.match_type, score: found.score, source_sid: src.sid,
    span_start: start, span_end: end, evidence,
  };
  if (mode === "existence") return { ...passed, final_verdict: model, reason: "quote exists (relevance not checked)" };

  const context = src.raw_text.slice(Math.max(0, start - CONTEXT_CHARS), end + CONTEXT_CHARS);
  const num = numberCheck(claim, evidence, context);
  let ent = entityCheck(claim, evidence, src.title);
  if (ent === false) {
    // the subject is often named one sentence away; code still has to find it, right next to the quote
    ent = entityCheck(claim, neighbourSentences(src.raw_text, start, end), src.title) || false;
  }
  const counter = hasConflictingNumber(claim, evidence) || negationCount(normalize(evidence)) > 0;
  const [final, relevance, reason] = decide(model, num, ent, counter, eventConflict(claim, evidence));
  if (model !== final && final !== "UNVERIFIABLE") throw new Error("gate must never upgrade or flip a verdict");
  return {
    ...passed,
    corroboration: final !== "UNVERIFIABLE" ? corroborate(claim, final, src, sources) : [],
    final_verdict: final, num_check: num, entity_check: ent, relevance, reason,
  };
}
