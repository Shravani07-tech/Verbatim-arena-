import { describe, expect, test } from "vitest";
import { extractNumbers, numberCheck } from "@/lib/server/numbers";

const kinds = (s: string) => extractNumbers(s).map((n) => [n.kind, n.value]);

test("percent variants", () => {
  expect(kinds("grew 8.2%")).toEqual([["percent", 8.2]]);
  expect(kinds("grew 8.2 per cent")).toEqual([["percent", 8.2]]);
  expect(kinds("grew 8.2 percent")).toEqual([["percent", 8.2]]);
});

test("years and fiscal years", () => {
  expect(kinds("in 2024")).toEqual([["year", 2024]]);
  expect(kinds("in FY24")).toEqual([["year", 2024]]);
  expect(kinds("in FY 2023-24")).toEqual([["year", 2024]]);
  expect(kinds("during 2023-24")).toEqual([["year", 2023], ["year", 2024]]);
});

test("commas and scale words", () => {
  expect(kinds("1,400 people")).toEqual([["plain", 1400]]);
  expect(kinds("3.5 million")).toEqual([["plain", 3_500_000]]);
  expect(kinds("3,500,000")).toEqual([["plain", 3_500_000]]);
});

test("lakh and crore", () => {
  expect(kinds("1,40,000 people")).toEqual([["plain", 140_000]]);
  expect(kinds("5 lakh")).toEqual([["plain", 500_000]]);
  expect(kinds("\u20b95 crore")).toEqual([["money", 50_000_000]]);
  expect(kinds("2 lakh crore")).toEqual([["plain", 2e12]]);
});

test("money", () => {
  expect(kinds("$12 billion")).toEqual([["money", 12e9]]);
  expect(kinds("12 billion dollars")).toEqual([["money", 12e9]]);
});

test("hyphenated names are not numbers", () => {
  expect(kinds("COVID-19 spread")).toEqual([]);
});

test("match across formats", () => {
  expect(numberCheck("3.5 million people", "a total of 3,500,000 people")).toBe("match");
  expect(numberCheck("India's GDP grew 8.2% in FY24", "GDP grew 8.2 per cent in 2023-24")).toBe("match");
});

test("one percent rounding tolerance", () => {
  expect(numberCheck("1.4 billion people", "1,428,627,663 people")).toBe("match");
  expect(numberCheck("revenue was $100 million", "revenue was $100.9 million")).toBe("match");
  expect(numberCheck("grew 8.2%", "grew 8.3%")).toBe("mismatch");
});

test("mismatch vs absent", () => {
  expect(numberCheck("grew 8.2% in FY22", "grew 8.2% in FY24")).toBe("mismatch");
  expect(numberCheck("grew 8.2%", "growth was strong")).toBe("absent");
  expect(numberCheck("Paris is in France", "anything")).toBe("n/a");
});

test("per-number checking ignores extra numbers", () => {
  expect(numberCheck("grew 8.2%", "grew 8.2%, up from 7% a year earlier")).toBe("match");
});

test("a year can come from nearby context", () => {
  expect(numberCheck("grew 8.2% in 2024", "grew 8.2%", "In 2024, the economy grew 8.2%.")).toBe("match");
  expect(numberCheck("grew 8.2% in 2024", "grew 8.2%")).toBe("absent");
});

// unit-aware comparison (README failure #6)
describe("units convert before comparing", () => {
  test.each([
    ["Light travels at about 299,792 kilometres per second.", "In vacuum, exactly 299,792,458 m/s.", "match"],
    ["Light travels at 300,000 km/s.", "The speed of light is 299,792,458 m/s.", "match"],
    ["Light travels at 150,000 km/s.", "The speed of light is 299,792,458 m/s.", "mismatch"],
    ["Everest is 8,849 metres tall.", "Its height is 8.849 km above sea level.", "match"],
    ["Everest is 8,849 metres tall.", "It rises 29,032 ft above sea level.", "match"],
    ["Everest is 9,500 metres tall.", "It rises 29,032 ft above sea level.", "mismatch"],
    ["Water boils at 100 degrees Celsius.", "Water boils at 212 \u00b0F at sea level.", "match"],
    ["Water boils at 90 degrees Celsius.", "At sea level, water boils at 100\u00b0C.", "mismatch"],
    ["A blue whale weighs up to 150 tonnes.", "Blue whales can weigh 150,000 kg.", "match"],
    ["The car tops out at 200 km/h.", "Its top speed is 124 mph.", "match"],
  ])("%s / %s", (claim, evidence, expected) => {
    expect(numberCheck(claim, evidence)).toBe(expected);
  });
});

test("different dimensions never compare", () => {
  // a length is not evidence about a speed
  expect(numberCheck("It travels at 300 km/s.", "The track is 300 km long.")).toBe("absent");
});

test("$5m is million, not metres", () => {
  const ns = extractNumbers("$5m");
  expect(ns).toHaveLength(1);
  expect(ns[0].value).toBe(5e6);
  expect(ns[0].dim).toBe("");
});

test("plain numbers unchanged", () => {
  expect(numberCheck("India's GDP grew 8.2% in FY24", "GDP grew 8.2 per cent in 2023-24")).toBe("match");
  expect(numberCheck("Mars has 2 moons", "Mars has two small moons, Phobos and Deimos, 2 in total")).toBe("match");
});
