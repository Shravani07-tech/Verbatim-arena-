import { expect, test } from "vitest";
import { cacheKey, findCached, isSameClaim } from "@/lib/server/cache";

test("similar claims hit", () => {
  expect(isSameClaim("India's GDP grew 8.2% in FY24.", "india's gdp grew 8.2% in FY24")).toBe(true);
  expect(isSameClaim("The Eiffel Tower was completed in 1889", "The Eiffel Tower was completed in 1889.")).toBe(true);
  expect(isSameClaim("In 1889 the Eiffel Tower was completed", "The Eiffel Tower was completed in 1889")).toBe(true);
});

test("different numbers never hit", () => {
  expect(isSameClaim("India's GDP grew 8.2% in FY24", "India's GDP grew 7.2% in FY24")).toBe(false);
  expect(isSameClaim("India's GDP grew 8.2% in FY24", "India's GDP grew 8.2% in FY23")).toBe(false);
});

test("negation never hits", () => {
  // token_set_ratio would score these 100 because one is a subset of the other
  expect(isSameClaim("The Great Wall is visible from space", "The Great Wall is not visible from space")).toBe(false);
});

test("different claims miss", () => {
  expect(isSameClaim("Mars has two moons", "Jupiter has 95 moons")).toBe(false);
});

test("findCached returns the best entry", () => {
  const entries: [string, string][] = [[cacheKey("Mars has two moons"), "c1"], [cacheKey("India's GDP grew 8.2% in FY24"), "c2"]];
  expect(findCached("India's GDP grew 8.2 % in FY24.", entries)).toBe("c2");
  expect(findCached("India's GDP grew 9% in FY24", entries)).toBeNull();
});

test("cache key keeps decimals", () => {
  expect(cacheKey("It grew 8.2%, fast!")).toBe("it grew 8.2% fast");
});
