import { expect, test } from "vitest";
import { entityCheck, properNouns } from "@/lib/server/entity";

test("acronyms", () => {
  expect(properNouns("ISRO launched a probe")).toEqual(["ISRO"]);
  expect(properNouns("India's GDP grew")).toContain("GDP");
  expect(properNouns("The U.S. has 50 states")).toEqual(["U.S."]);
});

test("multi-word names", () => {
  expect(properNouns("He met Narendra Modi in New Delhi")).toEqual(["Narendra Modi", "New Delhi"]);
  expect(properNouns("The Bank of England raised rates")).toEqual(["Bank of England"]);
});

test("sentence-start words ignored unless clearly a name", () => {
  expect(properNouns("Scientists found water on Mars")).toEqual(["Mars"]);
  expect(properNouns("India's GDP grew 8.2% in FY24")).toEqual(["India", "GDP"]);
  expect(properNouns("New Delhi is the capital")).toEqual(["New Delhi"]);
  expect(properNouns("The economy grew fast")).toEqual([]);
  expect(properNouns("Saturn has 146 moons")).toEqual(["Saturn"]);
  expect(properNouns("Scientists say water boils at 100 C")).toEqual([]);
});

test("title fallback", () => {
  expect(entityCheck("ISRO launched a probe", "The agency launched it in 2023.", "ISRO - Wikipedia")).toBe(true);
});

test("anchor by surname and adjective", () => {
  expect(entityCheck("Narendra Modi won in 2014", "Modi won a landslide.", "")).toBe(true);
  expect(entityCheck("India's GDP grew", "The Indian economy expanded.", "")).toBe(true);
});

test("acronyms are case-sensitive", () => {
  expect(entityCheck("The US economy grew", "growth in the US was strong", "")).toBe(true);
  expect(entityCheck("The US economy grew", "thus it grew for all of us", "")).toBe(false);
});

test("unrelated evidence fails; no entities skips", () => {
  expect(entityCheck("Mars has two moons", "Jupiter has 95 known moons.", "Jupiter")).toBe(false);
  expect(entityCheck("the economy grew fast", "anything", "")).toBeNull();
});

test("units are not entities", () => {
  expect(properNouns("Water boils at 90 degrees Celsius at sea level")).toEqual([]);
});

test("a first word with a digit is a name", () => {
  expect(properNouns("Chandrayaan-3 landed near the Moon's south pole in August 2023.")).toContain("Chandrayaan-3");
});
