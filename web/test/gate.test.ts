import { describe, expect, test } from "vitest";
import { decide, findQuote, gate } from "@/lib/server/gate";
import type { NumCheck, Verdict } from "@/lib/server/models";
import { jud, src } from "./helpers";

const TEXT = "The Eiffel Tower was completed in 1889 for the World's Fair. "
  + "It is located on the Champ de Mars in Paris, France. "
  + "The tower is 330 metres tall and is not the tallest structure in France.";
const SOURCES = { S1: src("S1", TEXT, { url: "https://example.org/eiffel", title: "Eiffel Tower - Paris" }) };
const CLAIM = "The Eiffel Tower in Paris was completed in 1889.";
const j = (o: { verdict?: Verdict; quote?: string; sid?: string } = {}) =>
  jud({ verdict: o.verdict ?? "SUPPORTED", source_id: o.sid ?? "S1", quote: o.quote ?? "The Eiffel Tower was completed in 1889 for the World's Fair.", explanation: "x" });

test("exact match passes and the span points at the source", () => {
  const r = gate(j(), SOURCES, CLAIM);
  expect(r.gate_passed && r.match_type === "exact").toBe(true);
  expect(r.final_verdict).toBe("SUPPORTED");
  expect(TEXT.slice(r.span_start!, r.span_end!)).toBe(r.evidence);
  expect(r.evidence.startsWith("The Eiffel Tower was completed")).toBe(true);
});

test("curly quotes and whitespace are still exact", () => {
  const r = gate(j({ quote: "The  Eiffel Tower was completed in 1889\nfor the World\u2019s Fair." }), SOURCES, CLAIM);
  expect([r.match_type, r.final_verdict]).toEqual(["exact", "SUPPORTED"]);
});

test("punctuation differences match loose", () => {
  const r = gate(j({ quote: "The Eiffel Tower was completed in 1889 for the Worlds Fair" }), SOURCES, CLAIM);
  expect(r.match_type).toBe("loose");
  expect(r.gate_passed).toBe(true);
});

test("fuzzy passes at 95 and the evidence is the source's text", () => {
  const r = findQuote("It is located on the Champ de Mar in Paris, France.", TEXT);
  expect(r.match_type).toBe("fuzzy");
  expect(r.score).toBeGreaterThanOrEqual(95);
  const [s, e] = r.span!;
  expect(TEXT.slice(s, e)).toContain("Champ de Mars");
});

test("fuzzy fails on an invented sentence", () => {
  const r = gate(j({ quote: "The Eiffel Tower was built by Napoleon as a military radio mast." }), SOURCES, CLAIM);
  expect(r.gate_passed).toBe(false);
  expect(r.final_verdict).toBe("UNVERIFIABLE");
  expect(r.reason).toContain("not found");
});

test("fuzzy never changes a number", () => {
  expect(findQuote("The tower is 331 metres tall and is not the tallest structure in France.", TEXT).span).toBeNull();
});

test("fuzzy never drops a negation", () => {
  expect(findQuote("The tower is 330 metres tall and is the tallest structure in France.", TEXT).span).toBeNull();
});

test("quote too short", () => {
  const r = gate(j({ quote: "in 1889" }), SOURCES, CLAIM);
  expect([r.final_verdict, r.reason]).toEqual(["UNVERIFIABLE", "quote too short"]);
});

test("missing source id", () => {
  const r = gate(j({ sid: "S9" }), SOURCES, CLAIM);
  expect(r.final_verdict).toBe("UNVERIFIABLE");
  expect(r.reason).toContain("does not exist");
});

test("an abstention passes through", () => {
  const r = gate(j({ verdict: "UNVERIFIABLE", quote: "", sid: "" }), SOURCES, CLAIM);
  expect([r.final_verdict, r.match_type, r.gate_passed]).toEqual(["UNVERIFIABLE", "abstain", true]);
});

test("existence mode skips the relevance checks", () => {
  const r = gate(j(), SOURCES, "Mars has two moons.", "existence");
  expect(r.final_verdict).toBe("SUPPORTED");
  expect(r.num_check).toBeNull();
});

describe("never upgrade", () => {
  const verdicts: Verdict[] = ["SUPPORTED", "CONTRADICTED", "UNVERIFIABLE"];
  const quotes = [
    "The Eiffel Tower was completed in 1889 for the World's Fair.",
    "The tower is 330 metres tall and is not the tallest structure in France.",
    "Completely invented sentence that appears nowhere in the text.",
    "",
  ];
  const claims = [CLAIM, "The Eiffel Tower was completed in 1925.", "Paris is in France."];
  for (const verdict of verdicts) for (const quote of quotes) for (const claim of claims) {
    test(`${verdict} | ${quote.slice(0, 20)} | ${claim}`, () => {
      expect([verdict, "UNVERIFIABLE"]).toContain(gate(j({ verdict, quote }), SOURCES, claim).final_verdict);
    });
  }
});

test("a fuzzy span snaps to whole words and sentences", () => {
  const text = "Earlier growth challenges as real GDP grew by 8.2 percent in FY 24, beating forecasts. From then on it slowed.";
  const [s, e] = findQuote("challenges as real GDP grew by 8.2 percent in FY 24 beating forecast.", text).span!;
  expect(text.slice(s, e).startsWith("challenges")).toBe(true);
  expect(text.slice(s, e).endsWith("forecasts")).toBe(true);
});

test("an exact match never starts or ends inside a word", () => {
  const text = "Seeing the wall from orbit is impossible to see without a lens for most astronauts.";
  const r = findQuote("possible to see without a lens for most astronauts.", text);
  expect(["exact", "loose"]).not.toContain(r.match_type);
});

const VIKRAM = "On 23 August 2023 the Vikram lander touched down softly near the lunar south pole.";
const CH3 = "Chandrayaan-3 landed near the Moon's south pole in August 2023.";

test("a subject named in the neighbouring sentence counts", () => {
  const text = "Chandrayaan-3 was launched from Sriharikota in July 2023. " + VIKRAM + " The rover then explored the surface.";
  const r = gate(jud({ verdict: "SUPPORTED", source_id: "S1", quote: VIKRAM }), { S1: src("S1", text, { title: "Space news" }) }, CH3);
  expect(r.entity_check).toBe(true);
  expect(r.final_verdict).toBe("SUPPORTED");
});

test("a subject far away still fails", () => {
  const text = "Chandrayaan-3 was launched in July 2023. " + "Filler sentence about something else. ".repeat(30) + VIKRAM;
  const r = gate(jud({ verdict: "SUPPORTED", source_id: "S1", quote: VIKRAM }), { S1: src("S1", text, { title: "Space news" }) }, CH3);
  expect(r.entity_check).toBe(false);
  expect(r.final_verdict).toBe("UNVERIFIABLE");
});

// one test per row of the section 7b decision table, end to end through gate()
describe("decision table", () => {
  const T = "India's GDP grew 8.2% in FY24, according to official estimates. "
    + "In FY22, India's GDP grew 9.1% as the economy recovered. "
    + "Jupiter has 95 officially recognised moons orbiting the planet. "
    + "The Indian economy is the fifth largest economy in the world today.";
  const SRC = { S1: src("S1", T, { url: "https://example.org", title: "Economy report" }) };
  const run = (verdict: Verdict, claim: string, quote: string) => gate(jud({ verdict, source_id: "S1", quote }), SRC, claim);
  const Q_82 = "India's GDP grew 8.2% in FY24, according to official estimates.";
  const Q_NO_NUM = "The Indian economy is the fifth largest economy in the world today.";
  const Q_JUPITER = "Jupiter has 95 officially recognised moons orbiting the planet.";

  test("row 1: SUPPORTED, match, pass", () => {
    const r = run("SUPPORTED", "India's GDP grew 8.2% in FY24", Q_82);
    expect([r.final_verdict, r.num_check, r.entity_check, r.relevance]).toEqual(["SUPPORTED", "match", true, "code-checked"]);
  });
  test("row 1: SUPPORTED, n/a, pass", () => {
    const r = run("SUPPORTED", "India is the fifth largest economy in the world", Q_NO_NUM);
    expect([r.final_verdict, r.num_check, r.relevance]).toEqual(["SUPPORTED", "n/a", "LLM-judged"]);
  });
  test("row 2: SUPPORTED with a mismatch is the trap", () => {
    const r = run("SUPPORTED", "India's GDP grew 8.2% in FY22", Q_82);
    expect([r.final_verdict, r.num_check]).toEqual(["UNVERIFIABLE", "mismatch"]);
    expect(r.reason).toContain("numbers disagree");
  });
  test("row 3: SUPPORTED, absent", () => {
    const r = run("SUPPORTED", "India's GDP grew 7% in FY23", Q_NO_NUM);
    expect([r.final_verdict, r.num_check]).toEqual(["UNVERIFIABLE", "absent"]);
    expect(r.reason).toContain("doesn't contain the claimed figure");
  });
  test("row 4: CONTRADICTED, mismatch, pass", () => {
    const r = run("CONTRADICTED", "India's GDP grew 6% in FY24", Q_82);
    expect([r.final_verdict, r.num_check, r.relevance]).toEqual(["CONTRADICTED", "mismatch", "code-checked"]);
  });
  test("row 4: CONTRADICTED, n/a, pass", () => {
    const r = run("CONTRADICTED", "India is the largest economy in the world", Q_NO_NUM);
    expect([r.final_verdict, r.num_check]).toEqual(["CONTRADICTED", "n/a"]);
  });
  test("row 5: CONTRADICTED but the numbers agree", () => {
    const r = run("CONTRADICTED", "India's GDP grew 8.2% in FY24", Q_82);
    expect(r.final_verdict).toBe("UNVERIFIABLE");
    expect(r.reason).toContain("agrees with the claim's numbers");
  });
  test("row 6: CONTRADICTED, absent, pass is LLM-judged", () => {
    const r = run("CONTRADICTED", "India's GDP shrank by 3% in 2019", Q_NO_NUM);
    expect([r.final_verdict, r.num_check, r.relevance]).toEqual(["CONTRADICTED", "absent", "LLM-judged"]);
  });
  test("row 7: an entity failure downgrades any verdict", () => {
    for (const v of ["SUPPORTED", "CONTRADICTED"] as Verdict[]) {
      const r = run(v, "Saturn has 95 moons", Q_JUPITER);
      expect([r.final_verdict, r.entity_check]).toEqual(["UNVERIFIABLE", false]);
      expect(r.reason).toContain("isn't about the claim's subject");
    }
  });
  for (const model of ["SUPPORTED", "CONTRADICTED", "UNVERIFIABLE"] as Verdict[]) {
    for (const num of ["match", "mismatch", "absent", "n/a"] as NumCheck[]) {
      for (const ent of [true, false, null]) {
        test(`decide never upgrades: ${model} ${num} ${ent}`, () => {
          expect([model, "UNVERIFIABLE"]).toContain(decide(model, num, ent)[0]);
        });
      }
    }
  }
  test("row 5 exception: a denial that repeats the figure stays CONTRADICTED", () => {
    const text = "The Berlin Wall was built in 1961 and fell in 1989. There is no evidence that humans use only 10% of their brains.";
    const s = { S1: src("S1", text, { title: "History" }) };
    let r = gate(jud({ verdict: "CONTRADICTED", source_id: "S1", quote: "The Berlin Wall was built in 1961 and fell in 1989." }), s, "The Berlin Wall was built in 1989.");
    expect([r.final_verdict, r.num_check]).toEqual(["CONTRADICTED", "match"]);
    r = gate(jud({ verdict: "CONTRADICTED", source_id: "S1", quote: "There is no evidence that humans use only 10% of their brains." }), s, "Humans use only 10% of their brains.");
    expect(r.final_verdict).toBe("CONTRADICTED");
  });
});
