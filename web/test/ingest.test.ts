import { expect, test } from "vitest";
import { groupPieces, splitTranscript } from "@/lib/server/ingest";

test("split transcript keeps speakers and groups sentences", () => {
  const segs = splitTranscript("Alice: One. Two. Three. Four.\n\nBob: Mars has two moons and that is a fact.");
  expect(segs.map((s) => [s.speaker, s.text])).toEqual([["Alice", "One. Two. Three. Four."], ["Bob", "Mars has two moons and that is a fact."]]);
});

test("group pieces into 30 s segments", () => {
  const segs = groupPieces(Array.from({ length: 7 }, (_, i) => ({ start: i * 10, end: i * 10 + 10, text: `p${i}` })));
  expect(segs.map((s) => s.text)).toEqual(["p0 p1 p2", "p3 p4 p5", "p6"]);
  expect([segs[1].start_s, segs[1].end_s]).toEqual([30, 60]);
});
