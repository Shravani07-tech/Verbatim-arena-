/** The same contract for both stores. Postgres runs in-process (PGlite), so the real SQL is tested. */
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, test, vi } from "vitest";
import { gate } from "@/lib/server/gate";
import { MemoryStore } from "@/lib/server/store/memory";
import { PostgresStore } from "@/lib/server/store/postgres";
import type { Store } from "@/lib/server/store/types";
import { claimView, sessionView } from "@/lib/server/store/views";
import { jud, src } from "./helpers";

// PGlite (Postgres compiled to WebAssembly) takes a few seconds to start when every test file runs at once
vi.setConfig({ testTimeout: 60_000 });

async function pg(): Promise<Store> {
  const db = new PGlite();
  return new PostgresStore(async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows);
}

const TEXT = "Menu\nHome\nMars is the fourth planet from the Sun and it is a fine planet indeed.\nMars has two small moons, Phobos and Deimos, which orbit very close to it.";

describe.each([["memory", async () => new MemoryStore() as Store], ["postgres", pg]])("%s store", (_name, make) => {
  test("sessions, segments, claims, verdicts and views", async () => {
    const db = await make();
    const sid = await db.createSession("Debate", "transcript", { a: 1 });
    expect(await db.claimStart(sid)).toBe(true);
    expect(await db.claimStart(sid)).toBe(false); // only once
    await db.setSession(sid, { status: "running", meta: { a: 2, url: "https://x.org" } });
    const seg = await db.addSegment(sid, 0, "Mars has two moons.", 0, 5.5, "Asha");
    const cid = await db.addClaim(sid, seg.id, "Mars has two moons.", "mars has two moons", "factual", "Asha");
    const op = await db.addClaim(sid, seg.id, "Mars is the best.", "mars is the best", "opinion", null);
    expect(await db.countClaims(sid, "checking")).toBe(1);

    const sources = { S1: src("S1", TEXT, { url: "https://www.nasa.gov/mars", title: "Mars" }), S2: src("S2", "Other page text.", { url: "https://b.org" }) };
    await db.saveSources(cid, sources);
    const j = jud({ verdict: "SUPPORTED", source_id: "S1", quote: "Mars has two small moons, Phobos and Deimos, which orbit very close to it.", explanation: "e" });
    const r = gate(j, sources, "Mars has two moons.");
    await db.saveVerdict(cid, j, r, { cached: false, latency_ms: 12 });
    await db.saveVerdict(cid, j, r, { cached: false, latency_ms: 12 }); // replace, not duplicate

    expect(Object.keys(await db.getSources(cid))).toEqual(["S1", "S2"]);
    const [j2, r2] = (await db.getJudgmentAndResult(cid))!;
    expect(j2).toEqual(j);
    expect(r2).toEqual(r);

    const view = claimView((await db.claimBundle(cid))!) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(view.status).toBe("done");
    expect(view.verdict.final_verdict).toBe("SUPPORTED");
    expect(view.verdict.gate_passed).toBe(true);
    expect(view.verdict.cached).toBe(false);
    expect(view.source.tier).toBe("official");
    expect(view.source.evidence).toBe(r.evidence);
    expect(view.source.before).toBe("Mars is the fourth planet from the Sun and it is a fine planet indeed.\n"); // menu lines dropped

    const s = sessionView((await db.sessionBundle(sid))!);
    expect([s.status, s.title, s.meta]).toEqual(["running", "Debate", { a: 2, url: "https://x.org" }]);
    expect(s.segments).toEqual([seg]);
    expect((s.claims as { id: string }[]).map((c) => c.id)).toEqual([cid, op]);
    expect(Object.keys(s).sort()).toEqual(["claims", "created_at", "error", "id", "meta", "segments", "source_type", "status", "title"]);

    const list = await db.listSessions();
    expect(list[0]).toMatchObject({ id: sid, n_claims: 2, n_supported: 1, n_contradicted: 0 });
  });

  test("events are numbered per session and read back in order", async () => {
    const db = await make();
    const a = await db.createSession("a");
    const b = await db.createSession("b");
    expect(await Promise.all([db.emit(a, "segment", { n: 1 }), db.emit(b, "segment", {})])).toEqual([1, 1]);
    await db.emit(a, "claim", { n: 2 }, "c1");
    await db.emit(a, "done", {});
    expect((await db.eventsAfter(a, 1)).map((e) => [e.seq, e.type, e.claim_id])).toEqual([[2, "claim", "c1"], [3, "done", null]]);
    expect((await db.eventsAfter(a, 0))[0].data).toEqual({ n: 1 });
  });

  test("the claim cache and live counters", async () => {
    const db = await make();
    await db.cachePut("k1", "c1");
    await db.cachePut("k2", "c2");
    await db.cachePut("k1", "c3");
    expect((await db.cacheEntries()).sort()).toEqual([["k1", "c3"], ["k2", "c2"]]);
    const sid = await db.createSession("live");
    expect(await db.livePending(sid, 1)).toBe(1);
    expect(await db.livePending(sid, 1)).toBe(2);
    expect(await db.livePending(sid, -1)).toBe(1);
    expect(await db.livePending(sid, 0)).toBe(1);
  });

  test("rate limit counters increment and reset after window expiry", async () => {
    const db = await make();
    expect(await db.hitRateLimit("rl:test:1.2.3.4", 60_000, 1000)).toEqual({ count: 1, resetAt: 61_000 });
    expect(await db.hitRateLimit("rl:test:1.2.3.4", 60_000, 5000)).toEqual({ count: 2, resetAt: 61_000 });
    expect(await db.hitRateLimit("rl:test:1.2.3.4", 60_000, 61_000)).toEqual({ count: 1, resetAt: 121_000 });
  });
});

test("Postgres: many first requests at once on a new database all succeed", async () => {
  const db = new PGlite();
  const query = async (text: string, params: unknown[]) => (await db.query<Record<string, unknown>>(text, params)).rows;
  const stores = Array.from({ length: 5 }, () => new PostgresStore(query));
  const ids = await Promise.all(stores.map((s, i) => s.createSession(`s${i}`)));
  expect((await stores[0].listSessions()).map((s) => s.id).sort()).toEqual([...ids].sort());
});
