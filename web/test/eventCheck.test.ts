import { expect, test } from "vitest";
import { eventConflict } from "@/lib/server/eventCheck";
import { gate } from "@/lib/server/gate";
import { jud, src } from "./helpers";

test("relation trap is caught", () => {
  expect(eventConflict("The Berlin Wall was built in 1989.", "The Berlin Wall fell on 9 November 1989.")).toBe(true);
});

test("same event in other words passes", () => {
  expect(eventConflict("The Eiffel Tower was completed in 1889.", "The tower was finished in March 1889.")).toBe(false);
  expect(eventConflict("Chandrayaan-3 landed in 2023.", "Vikram touched down on 23 August 2023.")).toBe(false);
});

test("a quote without event words is left alone", () => {
  expect(eventConflict("The Berlin Wall was built in 1961.", "1961: the Berlin Wall.")).toBe(false);
});

test("a claim without event words is left alone", () => {
  expect(eventConflict("Mount Everest is 8,849 metres tall.", "Everest was first climbed in 1953.")).toBe(false);
});

test("gate downgrades SUPPORTED on a different event", () => {
  const text = "The Berlin Wall fell on 9 November 1989, opening the border between East and West Berlin.";
  const r = gate(jud({ verdict: "SUPPORTED", source_id: "S1", quote: "The Berlin Wall fell on 9 November 1989" }),
    { S1: src("S1", text, { title: "History" }) }, "The Berlin Wall was built in 1989.");
  expect(r.num_check).toBe("match");
  expect(r.final_verdict).toBe("UNVERIFIABLE");
  expect(r.reason).toContain("different event");
});
