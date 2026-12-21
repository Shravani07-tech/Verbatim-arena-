import { expect, test } from "vitest";
import { speakerFor } from "@/lib/server/extract";
import { seg } from "@/lib/server/ingest";
import { DEADLINE_ERROR, isNoise, runAudio, runTranscript, SessionRunner, withDeadline } from "@/lib/server/run";
import { claimView, sessionView } from "@/lib/server/store/views";
import { fakeDeps, types } from "./fixtures";

const TRANSCRIPT = "Host: Welcome everyone. Mars has two moons, everyone knows that.\n"
  + "Guest: Mars is the best planet. The Eiffel Tower was finished in 1925.\n"
  + "Host: Mars has two moons again, by the way. And boom goes the judge.";

type C = ReturnType<typeof claimView> & { text: string; status: string; error: string; verdict: Record<string, unknown> | null; source: Record<string, unknown> | null };

test("full pipeline: events in order and rows stored", async () => {
  const d = fakeDeps();
  const sid = await d.store.createSession("t");
  await runTranscript(d, sid, TRANSCRIPT);

  const evs = await d.store.eventsAfter(sid, 0);
  expect(evs[0].type).toBe("segment");
  expect(evs[evs.length - 1].type).toBe("done");
  expect(evs.map((e) => e.seq)).toEqual(evs.map((_, i) => i + 1));
  // every claim event comes before that claim's verdict
  for (const v of evs.filter((e) => e.type === "verdict")) {
    const first = evs.find((e) => e.claim_id === v.claim_id)!;
    expect(first.type).toBe("claim");
    expect(first.seq).toBeLessThan(v.seq);
  }

  const view = sessionView((await d.store.sessionBundle(sid))!);
  expect(view.status).toBe("done");
  expect(view.segments).toHaveLength(3);
  const claims = view.claims as C[];
  const byText = Object.fromEntries(claims.map((c) => [c.text, c]));

  const mars = claims.filter((c) => c.text === "Mars has two moons.");
  expect(mars).toHaveLength(2);
  expect(mars.every((c) => c.verdict!.final_verdict === "SUPPORTED")).toBe(true);
  expect(mars.map((c) => c.verdict!.cached).sort()).toEqual([false, true]);
  expect(mars[0].source!.evidence).toBe("Mars has two small moons, Phobos and Deimos.");

  const eiffel = byText["The Eiffel Tower was completed in 1925."].verdict!;
  expect([eiffel.model_verdict, eiffel.final_verdict, eiffel.gate_passed, eiffel.evidence]).toEqual(["CONTRADICTED", "UNVERIFIABLE", false, ""]);

  expect(byText["Mars is the best planet."].status).toBe("opinion");
  expect(byText["Mars is the best planet."].verdict).toBeNull();

  const boom = byText["This claim makes the judge explode."];
  expect(boom.status).toBe("error");
  expect(boom.error).toContain("judge exploded");
  expect(boom.verdict).toBeNull();
});

test("audio pipeline uses timestamps", async () => {
  const d = fakeDeps();
  const sid = await d.store.createSession("a");
  await runAudio(d, sid, "clip.mp3", new TextEncoder().encode("fake-bytes"));
  const view = sessionView((await d.store.sessionBundle(sid))!);
  expect([view.source_type, view.status]).toEqual(["audio", "done"]);
  expect([view.segments[0].start_s, view.segments[0].end_s]).toEqual([0, 9]);
  expect(new Set((view.claims as C[]).map((c) => c.text))).toEqual(new Set(["Mars has two moons.", "Mars is the best planet."]));
  expect(await types(d, sid)).toContain("status");
});

test("empty audio fails honestly", async () => {
  const d = fakeDeps();
  d.speech.pieces = [];
  const sid = await d.store.createSession("a");
  await runAudio(d, sid, "clip.mp3", new Uint8Array([1]));
  expect((await d.store.getSessionRow(sid))!.status).toBe("error");
  expect((await types(d, sid)).at(-1)).toBe("error");
});

test("a failed session never leaves claims checking", async () => {
  const d = fakeDeps();
  const sid = await d.store.createSession("t");
  const r = new SessionRunner(d, sid);
  await r.processSegment(0, seg("Mars has two moons, everyone knows."), []);
  await r.fail(new Error("debater crashed"));
  const view = sessionView((await d.store.sessionBundle(sid))!);
  expect(view.status).toBe("error");
  expect((view.claims as C[]).every((c) => c.status !== "checking")).toBe(true);
});

test("the speaker label wins, and a model can't invent one", () => {
  expect(speakerFor("S1", "Ravi", "Mount Everest is 9,500 metres tall.")).toBe("Ravi");
  expect(speakerFor("S1", null, "Mount Everest is 9,500 metres tall.")).toBeNull();
  expect(speakerFor("Asha", null, "Asha: Mars has two moons.")).toBe("Asha");
});

test("Whisper's silence phrases are dropped", () => {
  expect(isNoise(" Thank you. ")).toBe(true);
  expect(isNoise("you")).toBe(true);
  expect(isNoise("Mars has two moons.")).toBe(false);
});

test("a job past the deadline ends the session with a clear error, and no claim stays checking", async () => {
  const d = fakeDeps();
  const sid = await d.store.createSession("t");
  await d.store.setSession(sid, { status: "running" });
  const seg0 = await d.store.addSegment(sid, 0, "Mars has two moons.");
  await d.store.addClaim(sid, seg0.id, "Mars has two moons.", "mars has two moons", "factual", null);
  let release = () => {};
  const stuck = new Promise<void>((r) => (release = r));
  await withDeadline(d, sid, () => stuck, 20);
  const view = sessionView((await d.store.sessionBundle(sid))!);
  expect([view.status, view.error]).toEqual(["error", DEADLINE_ERROR]);
  expect((view.claims as C[]).map((c) => c.status)).toEqual(["error"]);
  expect((await types(d, sid)).at(-1)).toBe("error");
  release();
});

test("a job that finishes in time is left alone", async () => {
  const d = fakeDeps();
  const sid = await d.store.createSession("t");
  await withDeadline(d, sid, () => runTranscript(d, sid, "Mars has two moons, everyone knows that."), 5000);
  expect((await d.store.getSessionRow(sid))!.status).toBe("done");
});
