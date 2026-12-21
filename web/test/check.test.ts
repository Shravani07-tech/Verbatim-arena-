import { afterEach, expect, test, vi } from "vitest";
import { checkClaim } from "@/lib/server/check";
import { LLMOutputError } from "@/lib/server/clients/base";
import { ExternalAPIError, requestWithRetry } from "@/lib/server/clients/http";
import { ChatClient, parseJson, type Provider } from "@/lib/server/clients/llm";
import { extractClaims } from "@/lib/server/extract";
import { parseExtractedClaims } from "@/lib/server/models";
import { cleanText, selectPassages, toSources } from "@/lib/server/retrieve";
import { FakeLLM, FakeSearch, result } from "./fakes";

const PAGE = "# Mars\n\nMars is the fourth planet from the [Sun](https://en.wikipedia.org/wiki/Sun). "
  + "It has a thin atmosphere. **Mars has two small moons, Phobos and Deimos.** "
  + "Olympus Mons is the largest volcano. " + "Filler sentence about rocks. ".repeat(80);
const RESULTS = [result({ url: "https://example.org/mars", title: "Mars", content: "snippet", raw_content: PAGE })];
const noWait = { wait: async () => {} };
const prov = (o: Partial<Provider> & { models: string[] }): Provider => ({ name: "P", base_url: "https://p.test", api_key: "k", ...o });
const ok = (content: string) => Response.json({ choices: [{ message: { content } }] });

afterEach(() => {
  vi.unstubAllGlobals();
});

/** fetch replaced by a handler that sees the URL and the parsed JSON body. */
function mockFetch(handler: (url: URL, body: Record<string, unknown>) => Response) {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => handler(new URL(url), init?.body ? JSON.parse(String(init.body)) : {}));
}

test("cleanText strips markdown, links and URLs", () => {
  const t = cleanText(PAGE);
  expect(t).toContain("Mars is the fourth planet from the Sun.");
  for (const s of ["**", "https://", "#"]) expect(t).not.toContain(s);
});

test("toSources numbers ids and falls back to the snippet", () => {
  const srcs = toSources([...RESULTS, result({ url: "https://b.org", title: "B", content: "Only a snippet here." })]);
  expect(Object.keys(srcs)).toEqual(["S1", "S2"]);
  expect(srcs.S2.raw_text).toBe("Only a snippet here.");
});

test("selectPassages finds the relevant window", () => {
  expect(selectPassages(cleanText(PAGE), "Mars has two moons").some((p) => p.includes("Phobos and Deimos"))).toBe(true);
});

test("checkClaim end to end with fakes", async () => {
  const llm = new FakeLLM({ parseJudgment: () => ({ verdict: "SUPPORTED", source_id: "S1", quote: "Mars has two small moons, Phobos and Deimos.", explanation: "stated" }) });
  const out = await checkClaim("Mars has two moons", llm, new FakeSearch(RESULTS));
  expect([out.result.final_verdict, out.result.match_type]).toEqual(["SUPPORTED", "exact"]);
  expect(out.sources.S1.raw_text.slice(out.result.span_start!, out.result.span_end!)).toBe(out.result.evidence);
});

test("an invented quote is rejected end to end", async () => {
  const llm = new FakeLLM({ parseJudgment: () => ({ verdict: "SUPPORTED", source_id: "S1", quote: "NASA confirmed in 2021 that Mars has exactly two moons.", explanation: "made up" }) });
  const out = await checkClaim("Mars has two moons", llm, new FakeSearch(RESULTS));
  expect([out.judgment.verdict, out.result.final_verdict]).toEqual(["SUPPORTED", "UNVERIFIABLE"]);
});

test("extract dedupes and fills the speaker", async () => {
  const llm = new FakeLLM({ parseExtractedClaims: () => ({ claims: [
    { text: "Mars has two moons.", type: "factual" }, { text: "mars has two  moons.", type: "FACTUAL" }, { text: "Mars is the best planet.", type: "opinion" }] }) });
  const claims = await extractClaims("...", [], llm, "PRO");
  expect(claims.map((c) => c.type)).toEqual(["factual", "opinion"]);
  expect(claims[0].speaker).toBe("PRO");
});

test("retry, then success", async () => {
  let n = 0;
  vi.stubGlobal("fetch", async () => (++n === 1 ? new Response("{}", { status: 429, headers: { "retry-after": "0" } }) : Response.json({ ok: true })));
  const resp = await requestWithRetry("https://x", {}, { service: "t", ...noWait });
  expect([resp.status, n]).toEqual([200, 2]);
});

test("a non-retryable error does not leak the key", async () => {
  vi.stubGlobal("fetch", async () => new Response("bad key", { status: 401 }));
  const c = new ChatClient([prov({ api_key: "sk-secret", models: ["m"] })], noWait);
  const err = await c.chatJson("s", "u", parseExtractedClaims).catch((e) => e);
  expect(err).toBeInstanceOf(ExternalAPIError);
  expect(String(err.message)).not.toContain("sk-secret");
});

test("invalid JSON is retried once, then an error", async () => {
  let n = 0;
  mockFetch(() => (n++, ok('{"claims": "nope"}')));
  const err = await new ChatClient([prov({ models: ["m"] })], noWait).chatJson("s", "u", parseExtractedClaims).catch((e) => e);
  expect(err).toBeInstanceOf(LLMOutputError);
  expect(n).toBe(2);
});

test("a quota 429 falls back to the next model and remembers", async () => {
  const seen: unknown[] = [];
  mockFetch((_u, body) => {
    seen.push(body.model);
    return body.model === "big" ? Response.json({ error: "daily quota" }, { status: 429, headers: { "retry-after": "3600" } }) : ok('{"claims": []}');
  });
  const c = new ChatClient([prov({ models: ["big", "small"] })], noWait);
  await c.chatJson("s", "u", parseExtractedClaims);
  await c.chatJson("s", "u", parseExtractedClaims);
  expect(seen).toEqual(["big", "small", "small"]);
});

test("falls back from OpenRouter to NVIDIA and skips unkeyed providers", async () => {
  const seen: [string, unknown][] = [];
  mockFetch((url, body) => {
    seen.push([url.host, body.model]);
    return url.host === "or.test" ? Response.json({ error: "no credits" }, { status: 402 }) : ok('{"claims": []}');
  });
  const c = new ChatClient([
    prov({ name: "OpenRouter", base_url: "https://or.test", api_key: "k1", models: ["a", "b"] }),
    prov({ name: "Unkeyed", base_url: "https://none.test", api_key: "", models: ["x"] }),
    prov({ name: "NVIDIA", base_url: "https://nv.test", api_key: "k2", models: ["n"] }),
  ], noWait);
  await c.chatJson("s", "u", parseExtractedClaims);
  expect(c.lastModel).toBe("NVIDIA: n");
  expect(seen).toEqual([["or.test", "a"], ["or.test", "b"], ["nv.test", "n"]]);
});

test("a model without JSON mode is asked again in plain text", async () => {
  const bodies: boolean[] = [];
  mockFetch((_u, body) => {
    bodies.push("response_format" in body);
    if ("response_format" in body) return new Response('{"error": "response_format is not supported"}', { status: 400 });
    return ok('<think>hmm</think>```json\n{"claims": []}\n```');
  });
  const c = new ChatClient([prov({ models: ["m"] })], noWait);
  await c.chatJson("s", "u", parseExtractedClaims);
  await c.chatJson("s", "u", parseExtractedClaims); // remembered: no second 400
  expect(bodies).toEqual([true, false, false]);
});

test("parseJson tolerates wrappers", () => {
  expect(parseJson('Sure! {"a": 1} hope that helps')).toEqual({ a: 1 });
  expect(parseJson('<think>x</think>\n{"a": 2}')).toEqual({ a: 2 });
});

test("ChatClient fails over immediately on 429 without retrying the same model", async () => {
  const seen: unknown[] = [];
  mockFetch((_u, body) => {
    seen.push(body.model);
    return body.model === "throttled" ? Response.json({ error: "rate limit" }, { status: 429 }) : ok('{"claims": []}');
  });
  const c = new ChatClient([prov({ models: ["throttled", "fast"] })]);
  await c.chatJson("s", "u", parseExtractedClaims);
  expect(seen).toEqual(["throttled", "fast"]);
});

test("no provider configured is a clear error", async () => {
  await expect(new ChatClient([prov({ api_key: "", models: ["m"] })]).chatJson("s", "u", parseExtractedClaims)).rejects.toThrow(/no AI provider configured/);
});
