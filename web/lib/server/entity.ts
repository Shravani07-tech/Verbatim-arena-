/**
 * Entity anchor check: the evidence must mention at least one named thing from the claim.
 * Plain deterministic code. No LLM calls. An approximate check, documented as such in the README.
 */
import { partialRatio } from "./fuzz";
import { normalize } from "./normalize";
import { B, escapeRe, WS_CHARS } from "./text";

export const STOP = new Set([
  "a", "an", "the", "in", "on", "at", "of", "for", "to", "by", "from", "with", "and", "or", "but", "as", "is", "are",
  "was", "were", "be", "been", "it", "its", "this", "that", "these", "those", "there", "their", "they", "he", "she",
  "we", "you", "i", "his", "her", "our", "my", "your", "according", "after", "before", "during", "since", "while",
  "when", "if", "though", "although", "however", "also", "about", "over", "under", "than", "more", "most", "less",
  "some", "many", "all", "every", "each", "both", "no", "not", "yes", "today", "yesterday", "tomorrow", "january",
  "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "celsius", "fahrenheit", "kelvin",
]); // units are not subjects
// common sentence-start subjects that are not names
export const GENERIC = new Set([
  "scientists", "researchers", "studies", "study", "experts", "people", "humans", "children", "doctors", "women",
  "men", "water", "research", "data", "reports", "report", "most", "nearly", "around", "almost", "every", "global",
  "world", "earth", "sun", "moon", "government",
]);
const CONNECTORS = new Set(["of", "the", "and", "de", "for", "&"]);

const TOKEN = new RegExp(`[^${WS_CHARS},;:()[\\]"!?]+`, "gu");
const ACRONYM = /^(?:[A-Z]{2,}[0-9]*(?:-[0-9]+)?|[A-Z](?:\.[A-Z])+\.?|[A-Z]+[0-9]+[A-Z]*)$/;
const POSSESSIVE = /['\u2019]s?$/;

function rstrip(s: string, chars: string): string {
  let end = s.length;
  while (end > 0 && chars.includes(s[end - 1])) end--;
  return s.slice(0, end);
}

/** Strip trailing punctuation and possessives. Returns [word, hadPossessive]. */
function clean(tok: string): [string, boolean] {
  tok = tok.normalize("NFKC");
  const hadPos = /['\u2019]s$/.test(tok);
  tok = tok.replace(POSSESSIVE, "");
  if (!ACRONYM.test(tok)) tok = rstrip(tok, ".'\u2019-");
  return [tok, hadPos];
}

export const isAcronym = (word: string) => ACRONYM.test(word);
const isCap = (word: string) => word.length >= 2 && /^\p{Lu}/u.test(word) && !STOP.has(word.toLowerCase());

/**
 * Capitalized word runs and acronyms. The first word of the sentence counts only when it is clearly a name:
 * an acronym, a possessive ("India's GDP") or part of a run ("New Delhi ...").
 */
export function properNouns(claim: string): string[] {
  const toks = (claim.match(TOKEN) ?? []).map(clean);
  const ents: string[] = [];
  let firstWord = "";
  const run: string[] = [];
  const flush = () => {
    while (run.length && CONNECTORS.has(run[run.length - 1].toLowerCase())) run.pop();
    if (run.length) ents.push(run.join(" "));
    run.length = 0;
  };
  toks.forEach(([w, hadPos], i) => {
    if (!w) return flush();
    if (isAcronym(w)) {
      flush();
      if (!/^FY\d+$/.test(w)) ents.push(w); // fiscal years are numbers, not names
      return;
    }
    if (isCap(w)) {
      if (i === 0 && !hadPos && !/\p{Nd}/u.test(w)) {
        // "Chandrayaan-3" is a name even first
        const nxt = toks.length > 1 ? toks[1][0] : "";
        if (!(isCap(nxt) && !isAcronym(nxt))) {
          firstWord = w;
          return;
        }
      }
      run.push(w);
      if (hadPos) flush();
    } else if (run.length && CONNECTORS.has(w.toLowerCase()) && i + 1 < toks.length && isCap(toks[i + 1][0])) {
      run.push(w.toLowerCase());
    } else {
      flush();
    }
  });
  flush();
  // "Saturn has 95 moons": with no other name, the first word is the subject
  if (!ents.length && firstWord && !GENERIC.has(firstWord.toLowerCase())) ents.push(firstWord);
  return [...new Set(ents)];
}

function present(ent: string, hayNorm: string, hayRaw: string): boolean {
  if (isAcronym(ent)) {
    // case-sensitive whole word, so "US" does not match "us" or "thus"
    const bare = ent.replace(/\./g, "");
    return new RegExp(`(?<![A-Za-z])${escapeRe(bare)}(?![a-z])`).test(hayRaw.replace(/\./g, ""));
  }
  const e = normalize(ent);
  if (new RegExp(`${B}${escapeRe(e)}${B}`, "u").test(hayNorm)) return true;
  // "Narendra Modi" is anchored by "Modi"; "India" by "Indian"
  const parts = e.split(" ").filter((p) => p.length >= 4 && !STOP.has(p));
  if (parts.some((p) => new RegExp(`${B}${escapeRe(p)}`, "u").test(hayNorm))) return true;
  return e.length >= 5 && partialRatio(e, hayNorm) >= 90;
}

/** True if anchored, False if not, null if the claim names nothing (check skipped). */
export function entityCheck(claim: string, evidence: string, title = ""): boolean | null {
  const ents = properNouns(claim);
  if (!ents.length) return null;
  const hayRaw = `${evidence} ${title}`.normalize("NFKC");
  const hayNorm = normalize(hayRaw);
  return ents.some((e) => present(e, hayNorm, hayRaw));
}
