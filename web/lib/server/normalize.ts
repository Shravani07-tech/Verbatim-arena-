/**
 * Text normalization that remembers where every character came from.
 *
 * The gate matches quotes on normalized text, but the UI highlights the *original* source text. Normalizing
 * changes lengths (NFKC, whitespace collapse), so offsets found in normalized text are mapped back through
 * indexMap. Offsets are UTF-16 indices, the same units as JS string slicing.
 */
import { isAlnum, isDigit, isSpace } from "./text";

const TRANSLATE = new Map<string, string>();
for (const c of "\u2018\u2019\u201a\u201b\u2032`\u00b4") TRANSLATE.set(c, "'");
for (const c of "\u201c\u201d\u201e\u201f\u2033\u00ab\u00bb") TRANSLATE.set(c, '"');
for (const c of "\u2010\u2011\u2012\u2013\u2014\u2015\u2212") TRANSLATE.set(c, "-");
const DROP = new Set([..."\u00ad\u200b\u200c\u200d\u2060\ufeff"]);

export function normalizeWithMap(text: string): [string, number[]] {
  const out: string[] = [];
  const indexMap: number[] = [];
  let prevSpace = true; // also strips leading whitespace
  let i = 0;
  for (const ch of text) {
    if (!DROP.has(ch)) {
      for (const raw of ch.normalize("NFKC")) {
        for (let c of (TRANSLATE.get(raw) ?? raw).toLowerCase()) {
          if (isSpace(c)) {
            if (prevSpace) continue;
            c = " ";
            prevSpace = true;
          } else {
            prevSpace = false;
          }
          for (let k = 0; k < c.length; k++) {
            out.push(c[k]);
            indexMap.push(i);
          }
        }
      }
    }
    i += ch.length;
  }
  if (out.length && out[out.length - 1] === " ") {
    out.pop();
    indexMap.pop();
  }
  return [out.join(""), indexMap];
}

export const normalize = (text: string) => normalizeWithMap(text)[0];

/** Map a [start, end) span in normalized text back to the original text. */
export function toOriginalSpan(indexMap: number[], start: number, end: number, original?: string): [number, number] {
  const last = indexMap[end - 1];
  // an emoji or other astral character takes two UTF-16 units: never cut one in half
  const width = original && (original.codePointAt(last) ?? 0) > 0xffff ? 2 : 1;
  return [indexMap[start], last + width];
}

function keepLoose(s: string, i: number): boolean {
  const c = s[i];
  if (isAlnum(c) || c === " ") return true;
  // keep '.' and ',' inside numbers so 8.2 never collapses into 82
  return (c === "." || c === ",") && i > 0 && i < s.length - 1 && isDigit(s[i - 1]) && isDigit(s[i + 1]);
}

/** Drop punctuation (except inside numbers) from already-normalized text, keeping the map. */
export function loosenWithMap(norm: string, indexMap: number[]): [string, number[]] {
  const out: string[] = [];
  const outMap: number[] = [];
  let prevSpace = true;
  for (let i = 0; i < norm.length; i++) {
    let c = norm[i];
    if (c === "'") continue; // "World's" and "Worlds" compare equal
    if (!keepLoose(norm, i)) c = " ";
    if (c === " ") {
      if (prevSpace) continue;
      prevSpace = true;
    } else {
      prevSpace = false;
    }
    out.push(c);
    outMap.push(indexMap[i]);
  }
  if (out.length && out[out.length - 1] === " ") {
    out.pop();
    outMap.pop();
  }
  return [out.join(""), outMap];
}

export const NEGATIONS = new Set(["not", "no", "never", "none", "nor", "neither", "without", "cannot", "nobody", "nothing"]);

export function negationCount(norm: string): number {
  const words = norm.match(/[a-z]+(?:'[a-z]+)?/g) ?? [];
  return words.filter((w) => NEGATIONS.has(w) || w.endsWith("n't")).length;
}
