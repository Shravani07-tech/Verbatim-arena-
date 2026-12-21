import { afterEach, expect, test } from "vitest";
import { checkUrl, firstChars, LinkError, segmentsFromLink, youtubeId } from "@/lib/server/links";
import { CaptionError } from "@/lib/server/youtube";
import { fetchYoutube } from "@/lib/server/links";
import { FakeSearch } from "./fakes";
import { Client } from "./routes";

test.each([
  ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s", "dQw4w9WgXcQ"],
  ["https://youtu.be/dQw4w9WgXcQ?si=abc", "dQw4w9WgXcQ"],
  ["https://youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ["https://m.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ["https://www.youtube.com/watch?v=short", null],
  ["https://notyoutube.com/watch?v=dQw4w9WgXcQ", null],
])("youtube id of %s", (url, vid) => {
  expect(youtubeId(url)).toBe(vid);
});

test.each(["ftp://x.com/a", "example.com/page", "http://localhost:8000/x", "http://127.0.0.1/a", "http://[::1]/a", "http://printer.local/"])(
  "bad link refused: %s", (bad) => {
    expect(() => checkUrl(bad)).toThrow(LinkError);
  });

test("an article becomes segments", async () => {
  const [kind, title, segs] = await segmentsFromLink("https://example.org/mars", new FakeSearch([]));
  expect([kind, title]).toEqual(["article", "A page about Mars"]);
  expect(segs[0].text).toContain("Phobos");
});

test("YouTube uses captions", async () => {
  const [kind, , segs] = await segmentsFromLink("https://youtu.be/dQw4w9WgXcQ", new FakeSearch([]),
    async () => [{ start: 0, duration: 4, text: "Mars has two moons." }]);
  expect(kind).toBe("youtube");
  expect([segs[0].start_s, segs[0].text]).toEqual([0, "Mars has two moons."]);
});

test("caption problems become messages for the user", async () => {
  const fail = (kind: CaptionError["kind"]) => async () => { throw new CaptionError(kind); };
  await expect(fetchYoutube("x", fail("no_captions"))).rejects.toThrow("no captions in English");
  await expect(fetchYoutube("x", fail("unavailable"))).rejects.toThrow("private, removed or unavailable");
  await expect(fetchYoutube("x", fail("blocked"))).rejects.toThrow("refused the caption request");
  await expect(fetchYoutube("x", async () => [{ start: 0, duration: 1, text: "[Music]" }])).rejects.toThrow("captions of this video are empty");
});

test("a long article is cut at a sentence", () => {
  const cut = firstChars("Sentence number one is here. ".repeat(400), 3000);
  expect(cut.length).toBeLessThanOrEqual(3000);
  expect(cut.endsWith(".")).toBe(true);
});

let client: Client | undefined;
afterEach(() => client?.close());

test("the link route", async () => {
  client = new Client();
  const sid = await client.newSession("Link");
  expect((await client.link(sid, "http://localhost/x")).status).toBe(422);
  expect((await client.link(sid, "https://example.org/mars")).status).toBe(202);
  const body = await client.waitDone(sid);
  expect([body.status, body.source_type, body.meta.kind]).toEqual(["done", "link", "article"]);
  expect((body.claims as { verdict: unknown }[]).some((c) => c.verdict)).toBe(true);
  const sid2 = await client.newSession("Empty");
  await client.link(sid2, "https://example.org/empty");
  const body2 = await client.waitDone(sid2);
  expect(body2.status).toBe("error");
  expect(body2.error).toContain("couldn't read");
});

test("link sessions stop at the claim limit", async () => {
  client = new Client();
  client.deps.linkClaimLimit = 1;
  const sid = await client.newSession("Link");
  await client.link(sid, "https://example.org/mars");
  const body = await client.waitDone(sid);
  expect((body.claims as { type: string }[]).filter((c) => c.type === "factual")).toHaveLength(1);
  expect(body.meta.claim_limit).toBe(1);
});
