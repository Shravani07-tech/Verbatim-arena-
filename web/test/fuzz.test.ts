import { describe, expect, it } from "vitest";
import cases from "./fixtures/fuzz.json";
import { partialRatio, partialRatioAlignment, ratio, tokenSetRatio, tokenSortRatio } from "@/lib/server/fuzz";

type Case = { a: string; b: string; pra: number[] | null; tset: number; tsort: number; ratio: number; pr: number };
const close = (x: number, y: number) => Math.abs(x - y) < 1e-9;

describe("parity with rapidfuzz", () => {
  for (const [i, c] of (cases as Case[]).entries()) {
    it(`case ${i}`, () => {
      expect(close(ratio(c.a, c.b), c.ratio)).toBe(true);
      expect(close(tokenSortRatio(c.a, c.b), c.tsort)).toBe(true);
      expect(close(tokenSetRatio(c.a, c.b), c.tset)).toBe(true);
      expect(close(partialRatio(c.a, c.b), c.pr)).toBe(true);
      const al = partialRatioAlignment(c.a, c.b);
      if (c.pra) expect([al!.score, al!.srcStart, al!.srcEnd, al!.destStart, al!.destEnd].map((x, j) => j === 0 ? Math.round(x * 1e9) : x))
        .toEqual(c.pra.map((x, j) => (j === 0 ? Math.round(x * 1e9) : x)));
    });
  }
});
