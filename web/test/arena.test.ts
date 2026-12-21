import { expect, test } from "vitest";
import { runArena, score } from "@/lib/server/arena";
import { sessionView } from "@/lib/server/store/views";
import { extractHandler, fakeDeps, judgeHandler } from "./fixtures";

test("the arena runs rounds through the same pipeline", async () => {
  const d = fakeDeps();
  const turns = ["Mars has two moons, Phobos and Deimos, as NASA confirms.", "The Eiffel Tower was finished in 1925, which proves my point."];
  let n = 0;
  d.llm.handlers = { parseTurn: () => ({ text: turns[n++ % 2] }), parseExtractedClaims: extractHandler, parseJudgment: judgeHandler };
  const sid = await d.store.createSession("Arena: test", "arena", { topic: "test", rounds: 2 });
  await runArena(d, sid, "test", 2);

  const view = sessionView((await d.store.sessionBundle(sid))!);
  expect(view.status).toBe("done");
  expect(view.meta.topic).toBe("test");
  expect(view.segments.map((s) => s.speaker)).toEqual(["PRO", "CON", "PRO", "CON"]);
  const claims = view.claims as { speaker: string; status: string; verdict: { final_verdict: string } | null }[];
  expect(claims.every((c) => ["PRO", "CON"].includes(c.speaker))).toBe(true);
  // PRO: two SUPPORTED claims (+2 each). CON: invented quotes downgraded to UNVERIFIABLE (-1 each).
  expect(score(claims)).toEqual({ PRO: 4, CON: -2 });
});

test("the score ignores opinions and errors", () => {
  expect(score([
    { speaker: "PRO", status: "done", verdict: { final_verdict: "CONTRADICTED" } },
    { speaker: "PRO", status: "opinion", verdict: null },
    { speaker: "CON", status: "error", verdict: null },
  ])).toEqual({ PRO: -3, CON: 0 });
});
