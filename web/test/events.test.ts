import { afterEach, expect, test } from "vitest";
import { Client } from "./routes";

let client: Client;
afterEach(() => client?.close());

test("SSE format: id, event and a JSON payload with the claim id", async () => {
  client = new Client();
  const sid = await client.newSession();
  await client.deps.store.emit(sid, "verdict", { x: 1 }, "c1");
  await client.deps.store.emit(sid, "done", {});
  const text = await (await client.events(sid)).text();
  expect(text.startsWith("retry: 2000\n\n")).toBe(true);
  expect(text).toContain('id: 1\nevent: verdict\ndata: {"type":"verdict","claim_id":"c1","data":{"x":1}}\n\n');
});

test("a finished session with no stored events tells the client to load it", async () => {
  client = new Client();
  const sid = await client.newSession();
  await client.deps.store.setSession(sid, { status: "done" });
  const text = await (await client.events(sid)).text();
  expect(text).toContain('event: done\ndata: {"type": "done", "claim_id": null, "data": {"replay": false}}');
});

test("an unknown session is a 404", async () => {
  client = new Client();
  expect((await client.events("nope")).status).toBe(404);
});

test("reconnecting after the end gets a done event at once, not an open stream", async () => {
  client = new Client();
  const sid = await client.newSession();
  await client.transcript(sid, "Mars has two moons, as we all know.");
  await client.waitDone(sid);
  const last = (await client.deps.store.eventsAfter(sid, 0)).at(-1)!.seq;
  const text = await (await client.events(sid, { "Last-Event-ID": String(last) })).text();
  expect(text).toContain('"replay": false');
});
