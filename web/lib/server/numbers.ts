/**
 * Number check: if the claim states numbers, the evidence must state the same ones.
 * Plain deterministic code. No LLM calls.
 */
import { B, pyRe } from "./text";

export type Kind = "percent" | "year" | "money" | "plain";

export const SCALE: Record<string, number> = {
  thousand: 1e3,
  million: 1e6, mn: 1e6,
  billion: 1e9, bn: 1e9,
  trillion: 1e12, tn: 1e12,
  lakh: 1e5, lakhs: 1e5,
  crore: 1e7, crores: 1e7,
};

const W = "[\\p{L}\\p{N}_]";
const CUR = `(?<cur>[$\\u20b9\\u20ac\\u00a3\\u00a5]|${B}(?:rs\\.?|inr|usd|us\\$|eur|gbp)\\s?)`;
const NUM = "(?<num>\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)";
const SCALES = `(?<scale>(?:\\s*(?:thousand|million|billion|trillion|lakhs?|crores?|bn|mn|tn)${B})*)`;
const PCT = `(?<pct>\\s*%|\\s*per\\s?cent${B}|\\s*pct${B})?`;
const MONEY_WORD = `(?<mw>\\s*(?:dollars|rupees|euros|pounds)${B})?`;

// Units, converted to one base per dimension before comparing ("299,792 km/s" == "299,792,458 m/s").
// Longest spellings first so "km/s" wins over "km".
const PER_S = "(?:/\\s?s(?:ec)?|\\s?per\\s?second|ps)";
const PER_H = "(?:/\\s?h(?:r|our)?|\\s?per\\s?hour|ph)";
export const UNITS: [string, string, number][] = [
  [`(?:km|kilomet(?:er|re)s?)${PER_S}`, "speed", 1000],
  [`(?:m|met(?:er|re)s?)${PER_S}`, "speed", 1],
  [`(?:km|kilomet(?:er|re)s?)${PER_H}|kmph`, "speed", 1000 / 3600],
  [`(?:mi|miles?)${PER_H}|mph`, "speed", 1609.344 / 3600],
  ["km|kilomet(?:er|re)s?", "length", 1000],
  ["cm|centimet(?:er|re)s?", "length", 0.01],
  ["mm|millimet(?:er|re)s?", "length", 0.001],
  ["met(?:er|re)s?|m", "length", 1],
  ["mi|miles?", "length", 1609.344],
  ["ft|feet|foot", "length", 0.3048],
  ["kg|kilo(?:gram)?s?", "mass", 1000],
  ["g|grams?", "mass", 1],
  ["tonnes?|metric\\s+tons?", "mass", 1e6],
  ["lbs?|pounds?", "mass", 453.59237],
  ["(?:\\u00b0\\s?|degrees?\\s+)c(?:elsius)?", "tempC", 1],
  ["(?:\\u00b0\\s?|degrees?\\s+)f(?:ahrenheit)?", "tempF", 1],
  ["km2|sq(?:uare)?\\.?\\s?(?:km|kilomet(?:er|re)s?)", "area", 1e6],
];
const UNIT = `(?<unit>\\s*(?:${UNITS.map(([u]) => `(?:${u})`).join("|")})(?![A-Za-z0-9]))?`;
const UNIT_RES: [RegExp, string, number][] = UNITS.map(([u, d, f]) => [new RegExp(pyRe(`^\\s*(?:${u})$`), "iu"), d, f]);
const NUM_SRC = `${CUR}?(?<![${W.slice(1, -1)}.])(?<![A-Za-z]-)${NUM}(?![\\d])${SCALES}${PCT}${MONEY_WORD}${UNIT}`;
const numRe = () => new RegExp(pyRe(NUM_SRC), "giu");

// FY24, FY 2023-24, FY2024 -> the fiscal year's end year
const FY_SRC = `${B}FY\\s?'?(\\d{4}|\\d{2})(?:\\s?[-/]\\s?(\\d{2,4}))?${B}`;
// 2023-24 -> 2023 and 2024
const RANGE_SRC = "(?<![\\d.,])(1[5-9]\\d\\d|20\\d\\d)\\s?-\\s?(\\d{2})(?![\\d%])";

export interface Num {
  value: number;
  kind: Kind;
  decimals: number;
  scale: number;
  raw: string;
  dim: string; // physical dimension after unit conversion ("length", "speed", ...); "" if no unit
  factor: number; // multiply value by this for base units
}

const num = (value: number, kind: Kind, o: Partial<Num> = {}): Num => ({
  value, kind, decimals: 0, scale: 1, raw: "", dim: "", factor: 1, ...o,
});

function unitOf(text: string): [string, number] {
  for (const [rx, dim, f] of UNIT_RES) if (rx.test(text)) return [dim, f];
  return ["", 1];
}

/** Value in the dimension's base unit. Temperatures go to Celsius. */
export function base(n: Num): number {
  if (n.dim === "tempF") return ((n.value - 32) * 5) / 9;
  return n.value * n.factor;
}

const dimOf = (n: Num) => (n.dim === "tempC" || n.dim === "tempF" ? "temp" : n.dim);
const yearOf = (s: string) => {
  const y = parseInt(s, 10);
  return y < 100 ? 2000 + y : y;
};
const prep = (s: string) => s.normalize("NFKC").replace(/[\u2010-\u2015\u2212]/g, "-");
const mask = (m: string) => " ".repeat(m.length);

export function extractNumbers(text: string): Num[] {
  let s = prep(text);
  const found: Num[] = [];
  for (const m of s.matchAll(new RegExp(pyRe(FY_SRC), "giu"))) found.push(num(yearOf(m[2] ?? m[1]), "year", { raw: m[0] }));
  s = s.replace(new RegExp(pyRe(FY_SRC), "giu"), mask);
  for (const m of s.matchAll(new RegExp(pyRe(RANGE_SRC), "gu"))) {
    const start = parseInt(m[1], 10);
    const end = Math.floor(start / 100) * 100 + parseInt(m[2], 10);
    found.push(num(start, "year", { raw: m[0] }), num(end, "year", { raw: m[0] }));
  }
  s = s.replace(new RegExp(pyRe(RANGE_SRC), "gu"), mask);

  for (const m of s.matchAll(numRe())) {
    const g = m.groups!;
    const n = g.num;
    let scale = (g.scale.match(/[a-z]+/gi) ?? []).reduce((p, w) => p * SCALE[w.toLowerCase()], 1);
    let value = parseFloat(n.replace(/,/g, "")) * scale;
    const decimals = n.includes(".") ? n.split(".")[1].length : 0;
    let kind: Kind;
    if (g.pct) kind = "percent";
    else if (g.cur || g.mw) kind = "money";
    else if (scale === 1 && !n.includes(",") && !n.includes(".") && value >= 1500 && value <= 2100) kind = "year";
    else kind = "plain";
    const unit = (g.unit ?? "").trim();
    let dim = "";
    let factor = 1;
    if (kind === "money" && unit.toLowerCase() === "m") {
      // "$5m" is five million, not five metres
      value *= 1e6;
      scale *= 1e6;
    } else if (unit && kind === "plain") {
      [dim, factor] = unitOf(unit);
    }
    found.push(num(value, kind, { decimals, scale, raw: m[0].trim(), dim, factor }));
  }
  return found;
}

/** Same kind of number. Money and plain compare; two numbers with units compare only in the same dimension. */
export function comparable(a: Num, b: Num): boolean {
  if (a.dim && b.dim && dimOf(a) !== dimOf(b)) return false;
  return a.kind === b.kind || (a.kind !== b.kind && [a.kind, b.kind].every((k) => k === "money" || k === "plain"));
}

const round = (x: number) => Math.floor(x + 0.5);

export function same(a: Num, b: Num): boolean {
  if (!comparable(a, b)) return false;
  if (a.kind === "year" || b.kind === "year") return a.value === b.value;
  if (a.dim && b.dim) {
    const x = base(a);
    const y = base(b);
    if (Math.abs(x - y) <= 0.01 * Math.max(Math.abs(x), Math.abs(y), 1e-9)) return true;
    const step = a.scale * a.factor * 10 ** -a.decimals;
    return a.dim !== "tempC" && a.dim !== "tempF" && round(x / step) === round(y / step);
  }
  if (Math.abs(a.value - b.value) <= 0.01 * Math.max(Math.abs(a.value), Math.abs(b.value), 1e-9)) return true;
  // rounding: a claim of "1.4 billion" matches 1,428,627,663 at the claim's own precision
  const unit = a.scale * 10 ** -a.decimals;
  return round(a.value / unit) === round(b.value / unit);
}

export type NumCheck = "match" | "mismatch" | "absent" | "n/a";

export function numberCheck(claim: string, evidence: string, context = ""): NumCheck {
  const claimed = extractNumbers(claim);
  if (!claimed.length) return "n/a";
  const ev = extractNumbers(evidence);
  const ctx = context ? extractNumbers(context) : [];
  const statuses = claimed.map((x) => {
    if (ev.some((y) => same(x, y))) return "match";
    if (ev.some((y) => comparable(x, y))) return "mismatch";
    if (x.kind === "year" && ctx.some((y) => same(x, y))) return "match";
    return "absent";
  });
  if (statuses.includes("mismatch")) return "mismatch";
  if (statuses.includes("absent")) return "absent";
  return "match";
}

/** True if the evidence states a same-kind figure that differs from every claimed one of that kind. */
export function hasConflictingNumber(claim: string, evidence: string): boolean {
  const claimed = extractNumbers(claim);
  return extractNumbers(evidence).some((y) =>
    claimed.some((x) => comparable(x, y) && !claimed.some((c) => comparable(c, y) && same(c, y))),
  );
}
