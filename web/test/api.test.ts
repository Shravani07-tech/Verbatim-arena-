import { afterEach, beforeEach, expect, test } from "vitest";
import { Client, fileForm } from "./routes";

let client: Client;
const saved = { ...process.env };
beforeEach(() => {
  client = new Client();
});
afterEach(() => {
  client.close();
  process.env = { ...saved };
});

async function sseTypes(res: Response) {
  const text = await res.text();
  return text.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)).type as string);
}

test("create and list sessions", async () => {
  const sid = await client.newSession("Debate");
  const list = (await (await client.listSessions()).json()) as { id: string; title: string }[];
  expect(list.some((s) => s.id === sid && s.title === "Debate")).toBe(true);
  expect((await client.getSession("nope")).status).toBe(404);
});

test("a transcript runs the pipeline and the stream replays", async () => {
  const sid = await client.newSession();
  expect((await client.transcript(sid, "Mars has two moons, as we all know.")).status).toBe(202);
  const body = await client.waitDone(sid);
  expect(body.claims[0].verdict.final_verdict).toBe("SUPPORTED");

  const res = await client.events(sid);
  expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
  expect(await sseTypes(res)).toEqual(["segment", "claim", "verdict", "done"]);
  expect(await sseTypes(await client.events(sid, { "Last-Event-ID": "2" }))).toEqual(["verdict", "done"]);
});

test("the stream delivers events that happen while it is open", async () => {
  const sid = await client.newSession();
  const res = await client.events(sid); // opened before the session starts
  await client.transcript(sid, "Mars has two moons, as we all know.");
  expect(await sseTypes(res)).toEqual(["segment", "claim", "verdict", "done"]);
});

test("a session cannot start twice", async () => {
  const sid = await client.newSession();
  await client.transcript(sid, "Mars has two moons, as we all know.");
  expect((await client.transcript(sid, "Mars has two moons, as we all know.")).status).toBe(409);
});

test("body validation is a 422", async () => {
  const sid = await client.newSession();
  const r = await client.transcript(sid, "short");
  expect(r.status).toBe(422);
  expect(((await r.json()) as { detail: { loc: string[] }[] }).detail[0].loc).toEqual(["body", "text"]);
  expect((await client.arena({ topic: "Is coffee good?", rounds: 9 })).status).toBe(422);
});

test("audio upload validation", async () => {
  const sid = await client.newSession();
  expect((await client.audio(sid, fileForm("notes.txt", "hi"))).status).toBe(415);
  expect((await client.audio(sid, fileForm("clip.mp3", "bytes"))).status).toBe(202);
  expect((await client.waitDone(sid)).source_type).toBe("audio");
});

test("missing keys give a clear error", async () => {
  client.close(); // keep the fakes, but check keys like production does
  const { setTestHooks } = await import("@/lib/server/deps");
  const c = new Client();
  setTestHooks(c.deps, (p) => c.pending.push(p));
  (globalThis as { __verbatimSkipKeyCheck?: boolean }).__verbatimSkipKeyCheck = false;
  process.env.OPENROUTER_API_KEY = "";
  process.env.NVIDIA_API_KEY = "";
  const sid = await c.newSession();
  const r = await c.transcript(sid, "Mars has two moons, as we all know.");
  expect(r.status).toBe(503);
  expect(((await r.json()) as { detail: string }).detail).toContain("API keys missing");
  c.close();
});

test("live chunks build one session in order", async () => {
  const sid = await client.newSession("Live");
  for (let i = 0; i < 2; i++) {
    const r = await client.chunk(sid, fileForm(`c${i}.webm`, "x".repeat(50), { offset_s: String(i * 10) }));
    expect(r.status).toBe(202);
  }
  expect((await (await client.getSession(sid)).json() as { status: string }).status).toBe("live");
  expect((await client.finish(sid)).status).toBe(202);
  const body = await client.waitDone(sid);
  expect([body.status, body.source_type]).toEqual(["done", "live"]);
  const starts = (body.segments as { start_s: number }[]).map((s) => s.start_s);
  expect(starts).toEqual([...starts].sort((a, b) => a - b));
  expect(starts.at(-1)).toBeGreaterThanOrEqual(10); // second chunk shifted by its offset
  expect((body.claims as { verdict: unknown }[]).some((c) => c.verdict)).toBe(true);
  // after finishing, more chunks are refused
  expect((await client.chunk(sid, fileForm("c9.webm", "x"))).status).toBe(409);
});

test("live rules", async () => {
  const sid = await client.newSession("Live");
  expect((await client.finish(sid)).status).toBe(409); // never started
  await client.transcript(sid, "Mars has two moons. Done now.");
  expect((await client.chunk(sid, fileForm("c.webm", "x"))).status).toBe(409); // a transcript session can't become live
  const sid2 = await client.newSession("Live");
  expect((await client.chunk(sid2, fileForm("c.txt", "x"))).status).toBe(415);
});

test("audio needs speech-to-text", async () => {
  (globalThis as { __verbatimSkipKeyCheck?: boolean }).__verbatimSkipKeyCheck = false;
  process.env.OPENROUTER_API_KEY = "k";
  process.env.TAVILY_API_KEY = "k";
  process.env.STT_BASE_URL = "";
  const sid = await client.newSession();
  const r = await client.audio(sid, fileForm("a.webm", "x"));
  expect(r.status).toBe(503);
  expect(((await r.json()) as { detail: string }).detail).toContain("Speech-to-text");
  expect((await client.chunk(sid, fileForm("a.webm", "x"))).status).toBe(503);
});

test("the arena route starts a debate session", async () => {
  client.deps.llm.handlers.parseTurn = () => ({ text: "Mars has two moons, Phobos and Deimos, as NASA confirms." });
  const r = await client.arena({ topic: "Mars is great", rounds: 1 });
  expect(r.status).toBe(201);
  const { id } = (await r.json()) as { id: string };
  const body = await client.waitDone(id);
  expect([body.status, body.source_type, body.title]).toEqual(["done", "arena", "Arena: Mars is great"]);
});

test("rate limiting blocks excessive runs per IP and allows other IPs", async () => {
  client.deps.llm.handlers.parseTurn = () => ({ text: "Mars has two moons, Phobos and Deimos, as NASA confirms." });
  process.env.RATE_LIMIT_RUN_10M = "2";
  const ip1 = { "x-forwarded-for": "203.0.113.10, 10.0.0.1" };
  const ip2 = { "x-forwarded-for": "203.0.113.11" };

  expect((await client.arena({ topic: "Mars is great", rounds: 1 }, ip1)).status).toBe(201);
  const sid = await client.newSession();
  // transcript shares the "run" bucket with arena; simulate same IP via x-real-ip
  const { POST: transcriptPost } = await import("@/app/api/sessions/[id]/transcript/route");
  const r2 = await transcriptPost(
    new Request("http://test.local/api/sessions/" + sid + "/transcript", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.10" },
      body: JSON.stringify({ text: "Mars has two moons, as we all know." }),
    }),
    { params: Promise.resolve({ id: sid }) },
  );
  expect(r2.status).toBe(202);

  const blocked = await client.arena({ topic: "Mars is great", rounds: 1 }, ip1);
  expect(blocked.status).toBe(429);
  expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  expect(((await blocked.json()) as { detail: string }).detail).toContain("Rate limit reached");

  // another IP is not blocked
  expect((await client.arena({ topic: "Mars is great", rounds: 1 }, ip2)).status).toBe(201);
});

test("live sessions enforce per-session chunk cap", async () => {
  process.env.MAX_LIVE_CHUNKS = "2";
  const sid = await client.newSession("Live cap");
  expect((await client.chunk(sid, fileForm("c0.webm", "x", { offset_s: "0" }))).status).toBe(202);
  expect((await client.chunk(sid, fileForm("c1.webm", "x", { offset_s: "10" }))).status).toBe(202);
  const r3 = await client.chunk(sid, fileForm("c2.webm", "x", { offset_s: "20" }));
  expect(r3.status).toBe(429);
  expect(((await r3.json()) as { detail: string }).detail).toContain("Live session limit reached");
});
