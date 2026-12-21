import { expect, test } from "vitest";
import { metrics, scoreModes, strictInSource, type Row } from "../../eval/run";
import { jud, src } from "./helpers";

const SRC = { S1: src("S1", "Mars has two small moons, Phobos and Deimos. It is red.", { title: "Mars" }) };

test("the strict checker only forgives whitespace, case and quote style", () => {
  expect(strictInSource("MARS has  two small moons, Phobos and Deimos.", SRC.S1.raw_text)).toBe(true);
  expect(strictInSource("Mars has two moons, Phobos and Deimos.", SRC.S1.raw_text)).toBe(false);
  expect(strictInSource("", SRC.S1.raw_text)).toBe(false);
});

test("the baseline counts an invented quote as made up, and the gate does not show it", () => {
  const modes = scoreModes("Mars has three moons", jud({ verdict: "CONTRADICTED", source_id: "S1", quote: "NASA says Mars has exactly three moons in total." }), SRC);
  expect([modes.A.final, modes.A.evidence_real]).toEqual(["CONTRADICTED", false]);
  expect([modes.C.final, modes.C.evidence_real]).toEqual(["UNVERIFIABLE", null]);
});

const row = (label: string, a: string, c: string, real = true): Row => ({
  id: "x", claim: "c", label, kind: "true", note: "", judgment: {}, latency_ms: 0, error: "",
  modes: {
    A: { final: a, evidence: "", reason: "", evidence_real: a !== "UNVERIFIABLE" ? real : null },
    C: { final: c, evidence: "", reason: "", evidence_real: c !== "UNVERIFIABLE" ? true : null },
  },
});

test("abstaining on everything does not win", () => {
  const rows = [row("SUPPORTED", "SUPPORTED", "UNVERIFIABLE"), row("CONTRADICTED", "CONTRADICTED", "UNVERIFIABLE"),
    row("UNVERIFIABLE", "SUPPORTED", "UNVERIFIABLE", false)];
  const a = metrics(rows, "A");
  const c = metrics(rows, "C");
  expect([a.made_up_evidence_rate, a.accuracy_overall]).toEqual([33.3, 66.7]);
  expect([c.abstention_rate, c.accuracy_overall, c.made_up_evidence_rate]).toEqual([100, 33.3, 0]);
});
