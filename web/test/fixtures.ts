import type { Deps } from "@/lib/server/run";
import { MemoryStore } from "@/lib/server/store/memory";
import { FakeLLM, FakeSearch, FakeSpeech, result } from "./fakes";

export const PAGE = "Mars is the fourth planet from the Sun. Mars has two small moons, Phobos and Deimos. "
  + "Jupiter has 95 officially recognised moons. The Eiffel Tower was completed in 1889.";

export function extractHandler(user: string) {
  const segment = user.split("CURRENT SEGMENT").slice(1).join("CURRENT SEGMENT");
  const claims: { text: string; type: string }[] = [];
  if (segment.includes("moons")) claims.push({ text: "Mars has two moons.", type: "factual" });
  if (segment.includes("Eiffel")) claims.push({ text: "The Eiffel Tower was completed in 1925.", type: "factual" });
  if (segment.includes("best")) claims.push({ text: "Mars is the best planet.", type: "opinion" });
  if (segment.includes("boom")) claims.push({ text: "This claim makes the judge explode.", type: "factual" });
  return { claims };
}

export function judgeHandler(user: string) {
  const claim = user.split("CLAIM:")[1].split("\n")[0];
  if (claim.includes("explode")) throw new Error("judge exploded");
  if (claim.includes("Mars")) {
    return { verdict: "SUPPORTED", source_id: "S1", quote: "Mars has two small moons, Phobos and Deimos.", explanation: "stated" };
  }
  // invents a quote: the gate must reject it
  return { verdict: "CONTRADICTED", source_id: "S1", quote: "The Eiffel Tower opened to the public in 1925 only.", explanation: "made up" };
}

export interface TestDeps extends Deps {
  store: MemoryStore;
  llm: FakeLLM;
  search: FakeSearch;
  speech: FakeSpeech;
}

export function fakeDeps(): TestDeps {
  return {
    store: new MemoryStore(),
    llm: new FakeLLM({ parseExtractedClaims: extractHandler, parseJudgment: judgeHandler }),
    search: new FakeSearch([result({ url: "https://example.org/space", title: "Space facts", content: "s", raw_content: PAGE })]),
    speech: new FakeSpeech([{ start: 0, end: 5, text: "Mars has two moons, you know." }, { start: 5, end: 9, text: "And Mars is the best planet." }]),
  };
}

export const types = async (d: Deps, sid: string) => (await d.store.eventsAfter(sid, 0)).map((e) => e.type);
