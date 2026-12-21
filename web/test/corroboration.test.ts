import { expect, test } from "vitest";
import { gate } from "@/lib/server/gate";
import type { Source } from "@/lib/server/models";
import { MemoryStore } from "@/lib/server/store/memory";
import { claimView } from "@/lib/server/store/views";
import { jud, src } from "./helpers";

const MAIN = "The Eiffel Tower was completed on 31 March 1889 for the World's Fair in Paris.";

function sources(...extra: [string, string][]): Record<string, Source> {
  const out: Record<string, Source> = { S1: src("S1", MAIN, { url: "https://www.toureiffel.paris/en/history", title: "History" }) };
  extra.forEach(([url, text], i) => (out[`S${i + 2}`] = src(`S${i + 2}`, text, { url, title: `Page ${i + 2}` })));
  return out;
}
const g = (s: Record<string, Source>, claim = "The Eiffel Tower was completed in 1889.") =>
  gate(jud({ verdict: "SUPPORTED", source_id: "S1", quote: MAIN }), s, claim);

test("other sites with the same fact corroborate", () => {
  const r = g(sources(
    ["https://www.britannica.com/eiffel", "Some intro. The Eiffel Tower was completed in 1889 by Gustave Eiffel's firm."],
    ["https://en.wikipedia.org/wiki/Eiffel_Tower", "Construction finished in 1889, and the Eiffel Tower opened for the fair."],
  ));
  expect(r.final_verdict).toBe("SUPPORTED");
  expect(r.corroboration.map((c) => c.sid)).toEqual(["S2", "S3"]);
  expect(r.corroboration[0].sentence).toContain("1889");
});

test("a wrong number or the same site does not corroborate", () => {
  const r = g(sources(
    ["https://www.britannica.com/eiffel", "The Eiffel Tower was completed in 1890 after delays."],
    ["https://www.toureiffel.paris/en/other", "The Eiffel Tower was completed in 1889, the official site says."],
  ));
  expect(r.corroboration).toEqual([]);
});

test("UNVERIFIABLE gets no corroboration", () => {
  const r = gate(jud({ verdict: "UNVERIFIABLE" }), sources(["https://b.com", "The Eiffel Tower was completed in 1889."]), "The Eiffel Tower was completed in 1889.");
  expect(r.corroboration).toEqual([]);
});

test("corroboration is saved and shown", async () => {
  const db = new MemoryStore();
  const sid = await db.createSession("t");
  const seg = await db.addSegment(sid, 0, "x");
  const cid = await db.addClaim(sid, seg.id, "The Eiffel Tower was completed in 1889.", "eiffel", "factual", null);
  const srcs = sources(["https://www.britannica.com/eiffel", "The Eiffel Tower was completed in 1889 by Eiffel's firm."]);
  await db.saveSources(cid, srcs);
  await db.saveVerdict(cid, jud({ verdict: "SUPPORTED", source_id: "S1", quote: MAIN }), g(srcs), { cached: false, latency_ms: 5 });
  const v = claimView((await db.claimBundle(cid))!).verdict as { corroboration: { tier: string }[] };
  expect(v.corroboration[0].tier).toBe("reference");
  expect((await db.getJudgmentAndResult(cid))![1].corroboration[0].sid).toBe("S2");
});
