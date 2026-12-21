/**
 * Retrieve sources for a claim and pick the passages the judge should read.
 * The judge only sees selected passages (small prompt, fewer rate-limit hits), but the gate checks quotes
 * against the full cleaned page text.
 */
import type { SearchClient, SearchResult } from "./clients/base";
import { rankKey } from "./credibility";
import { SENT_SPLIT } from "./gate";
import type { Source } from "./models";
import { normalize } from "./normalize";
import { extractNumbers, same, type Num } from "./numbers";
import { cpLen, cpSlice, pyRe, pyStrip } from "./text";

export const MAX_RAW_CHARS = 20_000;
const PASSAGE_CHARS = 550;
const PASSAGES_PER_SOURCE = 3;

const MD_IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const MD_LINK = /\[([^\]]*)\]\([^)]*\)/g;
const URL_RE = new RegExp(pyRe("https?://\\S+"), "gu");
const MD_MARKS = new RegExp(pyRe("(\\*\\*|__|~~|`|^#{1,6}\\s*|^\\s*[>*+-]\\s+|\\|)"), "gmu");
const WORD = /[a-z0-9]+/g;
const STOP = new Set(["the", "a", "an", "of", "in", "on", "at", "to", "for", "by", "and", "or", "is", "are", "was", "were", "be", "it", "that", "this", "with", "as", "from"]);

/** Turn page markdown into plain readable text. This text is what the gate and UI use. */
export function cleanText(text: string): string {
  let s = text.replace(MD_IMAGE, " ");
  s = s.replace(MD_LINK, "$1");
  s = s.replace(URL_RE, " ");
  s = s.replace(MD_MARKS, " ");
  s = s.replace(/[ \t]+/g, " ");
  s = s.replace(new RegExp(pyRe("\\n\\s*\\n+"), "gu"), "\n\n");
  return cpSlice(pyStrip(s), MAX_RAW_CHARS);
}

export function toSources(results: SearchResult[], { rank = true } = {}): Record<string, Source> {
  const sources: Record<string, Source> = {};
  let n = 0;
  // most credible kind of site first (stable: search order is kept within a tier); the judge reads S1 first
  const ordered = rank ? [...results].sort((a, b) => rankKey(a.url) - rankKey(b.url)) : results;
  for (const r of ordered) {
    const body = cleanText(r.raw_content ?? "") || cleanText(r.content ?? "");
    if (!body) continue;
    const sid = `S${++n}`;
    sources[sid] = {
      sid, url: r.url, title: pyStrip(r.title ?? ""), snippet: cpSlice(pyStrip(r.content ?? ""), 500), raw_text: body,
    };
  }
  return sources;
}

export async function retrieve(claim: string, search: SearchClient, maxResults = 5): Promise<Record<string, Source>> {
  return toSources(await search.search(claim, maxResults));
}

function windows(text: string, size = PASSAGE_CHARS): string[] {
  const sentences = text.split(SENT_SPLIT).map(pyStrip).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (cur && cpLen(cur) + cpLen(s) > size) {
      out.push(cur);
      cur = "";
    }
    cur = pyStrip(`${cur} ${s}`);
  }
  if (cur) out.push(cur);
  return out;
}

function score(window: string, claimWords: Set<string>, claimNums: Num[]): number {
  const words = new Set(normalize(window).match(WORD) ?? []);
  const overlap = [...claimWords].filter((w) => words.has(w)).length / Math.max(claimWords.size, 1);
  const nums = extractNumbers(window);
  const numHits = claimNums.filter((c) => nums.some((n) => same(c, n))).length;
  return overlap + 0.5 * numHits;
}

export function selectPassages(text: string, claim: string, k = PASSAGES_PER_SOURCE): string[] {
  const ws = windows(text);
  if (ws.length <= k) return ws;
  const claimWords = new Set((normalize(claim).match(WORD) ?? []).filter((w) => !STOP.has(w)));
  const claimNums = extractNumbers(claim);
  const scores = ws.map((w) => score(w, claimWords, claimNums));
  const ranked = ws.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
  return ranked.slice(0, k).sort((a, b) => a - b).map((i) => ws[i]); // keep document order
}

export function renderForJudge(sources: Record<string, Source>, claim: string): string {
  return Object.entries(sources)
    .map(([sid, src]) => `[${sid}] ${src.title}\nURL: ${src.url}\n${selectPassages(src.raw_text, claim).join("\n...\n")}`)
    .join("\n\n");
}
