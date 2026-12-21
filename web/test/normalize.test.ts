import { expect, test } from "vitest";
import { loosenWithMap, negationCount, normalize, normalizeWithMap, toOriginalSpan } from "@/lib/server/normalize";

test("curly quotes, dashes and case", () => {
  expect(normalize("It\u2019s \u201cBIG\u201d \u2014 really")).toBe("it's \"big\" - really");
});

test("whitespace collapsed and trimmed", () => {
  expect(normalize("  a \n\t b   c  ")).toBe("a b c");
});

test("NFKC and invisible characters", () => {
  expect(normalize("\ufb01ne\u00a0caf\u00e9\u200b!")).toBe("fine caf\u00e9!");
  expect(normalize("soft\u00adhyphen")).toBe("softhyphen");
});

test("index map points back to the original", () => {
  const original = "Hello,\n\n   \u201cWorld\u201d  wide";
  const [norm, idx] = normalizeWithMap(original);
  const start = norm.indexOf('"world"');
  const [s, e] = toOriginalSpan(idx, start, start + '"world"'.length);
  expect(original.slice(s, e)).toBe("\u201cWorld\u201d");
});

test("an emoji at the end of a span is never cut in half", () => {
  const original = "Go team \u{1F3CF}!";
  const [norm, idx] = normalizeWithMap(original);
  const [s, e] = toOriginalSpan(idx, 0, norm.length - 1, original);
  expect(original.slice(s, e)).toBe("Go team \u{1F3CF}");
});

test("loosen keeps decimal points inside numbers", () => {
  const [norm, idx] = normalizeWithMap("GDP grew 8.2%, (est.) in U.S.A.");
  expect(loosenWithMap(norm, idx)[0]).toBe("gdp grew 8.2 est in u s a");
});

test("negation count", () => {
  expect(negationCount("it is not true and it isn't false")).toBe(2);
  expect(negationCount("it is true")).toBe(0);
});
