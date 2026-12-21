/**
 * Benchmark: plain LLM fact-checker vs VerbatimAI, on the same retrieved sources.
 *
 *   npm run eval                          # uses eval/cache when present
 *   npm run eval -- --fresh               # re-query Tavily and the judge
 *   npm run eval -- --provider nvidia --model moonshotai/kimi-k3.1-pro
 *   npm run eval -- --check               # re-score the cache and compare with the published results
 *
 * The published results (eval/results.md) were judged by openai/gpt-oss-120b. Their judgments are cached in
 * eval/cache by model name, so re-scoring them needs no API calls.
 *
 * For each claim we retrieve sources once and ask the judge once, then score three modes:
 *   A. Baseline       judge output taken as-is (what a typical AI fact-checker shows)
 *   B. + Existence    judge + the quote-existence check
 *   C. VerbatimAI     judge + existence + number check + entity check
 *
 * "Made-up evidence" is measured with an independent strict checker (whitespace, case and quote-style
 * differences only), not with the gate itself, so the gate does not grade itself.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { toSearchResult, type SearchResult } from "../web/lib/server/clients/base";
import { ChatClient } from "../web/lib/server/clients/llm";
import { sleep } from "../web/lib/server/clients/http";
import { TavilyClient } from "../web/lib/server/clients/tavily";
import { getSettings, providers } from "../web/lib/server/config";
import { gate } from "../web/lib/server/gate";
import { judge, SYSTEM as JUDGE_PROMPT } from "../web/lib/server/judge";
import { parseJudgment, type Judgment, type Source } from "../web/lib/server/models";
import { toSources } from "../web/lib/server/retrieve";
import { pyStrip, WS } from "../web/lib/server/text";

const ROOT = path.resolve(__dirname);
const CACHE = path.join(ROOT, "cache");
const MODES: Record<string, string> = { A: "Baseline (judge only)", B: "+ Existence check", C: "VerbatimAI (full gate)" };
const RATE_LIMIT_RETRIES = 4; // extra attempts for a claim after an API error (free tiers rate-limit)
export const REFERENCE_MODEL = "openai/gpt-oss-120b"; // the published results

type ModeResult = {
  final: string;
  evidence: string;
  evidence_real: boolean | null;
  reason: string;
  match_type?: string;
  num_check?: string | null;
  entity_check?: boolean | null;
};

export interface Row {
  id: string;
  claim: string;
  label: string;
  kind: string;
  note: string;
  judgment: Partial<Judgment>;
  modes: Record<string, ModeResult>;
  latency_ms: number;
  error: string;
}

const cp = (s: string, n: number) => [...s].slice(0, n).join(""); // Python s[:n]

/** Independent of the gate: only whitespace, case, and quote/dash styles may differ. */
export function strictInSource(quote: string, text: string): boolean {
  const norm = (s: string) =>
    pyStrip(
      s.normalize("NFKC").toLowerCase()
        .replace(/[\u2018\u2019`]/g, "'")
        .replace(/[\u201c\u201d]/g, '"')
        .replace(/[\u2013\u2014\u2212]/g, "-")
        .replace(new RegExp(`${WS}+`, "gu"), " "),
    );
  const q = norm(quote);
  return Boolean(q) && norm(text).includes(q);
}

const key = (...parts: string[]) => createHash("sha256").update(parts.join("\x1f"), "utf8").digest("hex").slice(0, 16);

async function getSources(claim: string, search: TavilyClient, fresh: boolean): Promise<[Record<string, Source>, number]> {
  const file = path.join(CACHE, `search_${key(claim)}.json`);
  if (existsSync(file) && !fresh) {
    const data = JSON.parse(readFileSync(file, "utf8"));
    // search order, not credibility order: cached judgments cite sources by position (S1..S5)
    return [toSources(data.results.map(toSearchResult), { rank: false }), data.ms];
  }
  const t0 = performance.now();
  const results: SearchResult[] = await search.search(claim);
  const ms = Math.trunc(performance.now() - t0);
  writeFileSync(file, JSON.stringify({ claim, ms, results }), "utf8");
  return [toSources(results, { rank: false }), ms];
}

async function getJudgment(claim: string, sources: Record<string, Source>, llm: ChatClient, fresh: boolean): Promise<[Judgment, number]> {
  const model = llm.providers[0].models[0];
  const file = path.join(CACHE, `judge_${key(claim, model, JUDGE_PROMPT)}.json`);
  if (existsSync(file) && !fresh) {
    const data = JSON.parse(readFileSync(file, "utf8"));
    return [parseJudgment(data.judgment), data.ms];
  }
  const t0 = performance.now();
  const j = await judge(claim, sources, llm);
  const ms = Math.trunc(performance.now() - t0);
  writeFileSync(file, JSON.stringify({ claim, model, ms, judgment: j }), "utf8");
  return [j, ms];
}

export function scoreModes(claim: string, j: Judgment, sources: Record<string, Source>): Record<string, ModeResult> {
  const has = (sid: string) => (Object.prototype.hasOwnProperty.call(sources, sid) ? sources[sid] : undefined);
  // A: shown as-is. The evidence on screen is the model's own quote.
  const src = has(j.source_id);
  const out: Record<string, ModeResult> = {
    A: {
      final: j.verdict,
      evidence: j.quote,
      evidence_real: j.verdict !== "UNVERIFIABLE" ? src !== undefined && strictInSource(j.quote, src.raw_text) : null,
      reason: "",
    },
  };
  for (const [m, gm] of [["B", "existence"], ["C", "full"]] as const) {
    const r = gate(j, sources, claim, gm);
    const shown = has(r.source_sid);
    out[m] = {
      final: r.final_verdict,
      evidence: r.evidence,
      evidence_real: r.final_verdict !== "UNVERIFIABLE" ? shown !== undefined && strictInSource(r.evidence, shown.raw_text) : null,
      reason: r.reason,
      match_type: r.match_type,
      num_check: r.num_check,
      entity_check: r.entity_check,
    };
  }
  return out;
}

async function runOne(row: Row, llm: ChatClient, search: TavilyClient, fresh: boolean, quiet: boolean): Promise<void> {
  for (let attempt = 0; attempt <= RATE_LIMIT_RETRIES; attempt++) {
    try {
      const [sources, msS] = await getSources(row.claim, search, fresh);
      const [j, msJ] = await getJudgment(row.claim, sources, llm, fresh);
      row.judgment = { verdict: j.verdict, source_id: j.source_id, quote: j.quote, explanation: j.explanation };
      row.latency_ms = msS + msJ;
      row.modes = scoreModes(row.claim, j, sources);
      row.error = "";
      if (!quiet) {
        console.log(`  ${row.id.padEnd(4)} ${row.label.padEnd(13)} A=${row.modes.A.final.padEnd(13)} C=${row.modes.C.final.padEnd(13)} ${cp(row.claim, 60)}`);
      }
      return;
    } catch (exc) {
      row.error = cp(`${(exc as Error).constructor.name}: ${(exc as Error).message}`, 200);
      console.log(`  ${row.id.padEnd(4)} ERROR (attempt ${attempt + 1}) ${row.error}`);
      if (attempt < RATE_LIMIT_RETRIES) await sleep(30_000);
    }
  }
}

/** Python's round(100 * a / b, 1), including round-half-even on exact ties. */
function pct(a: number, b: number): number {
  if (!b) return 0;
  // a tie is an exact value ending in 5 in the hundredths place (like 6.25): Python rounds it to even
  if ((10000 * a) % b === 0 && ((10000 * a) / b) % 10 === 5) {
    const f = Math.floor((10000 * a) / b / 10); // the tenths, with the half dropped
    return (f % 2 === 0 ? f : f + 1) / 10;
  }
  return Number(((100 * a) / b).toFixed(1));
}

/** Python's str() of a float. */
const pyFloat = (x: number) => (Number.isInteger(x) ? `${x}.0` : String(x));

export function metrics(rows: Row[], mode: string) {
  const ok = rows.filter((r) => !r.error);
  const finals = ok.map((r) => [r, r.modes[mode]] as const);
  const answered = finals.filter(([, m]) => m.final !== "UNVERIFIABLE");
  const madeUp = answered.filter(([, m]) => m.evidence_real === false);
  const correctAnswered = answered.filter(([r, m]) => m.final === r.label);
  const realButWrong = answered.filter(([r, m]) => m.evidence_real && m.final !== r.label);
  const correctAll = finals.filter(([r, m]) => m.final === r.label);
  return {
    n: ok.length,
    answered: answered.length,
    made_up_evidence_rate: pct(madeUp.length, answered.length),
    made_up_count: madeUp.length,
    real_but_wrong_rate: pct(realButWrong.length, answered.length),
    accuracy_answered: pct(correctAnswered.length, answered.length),
    abstention_rate: pct(finals.length - answered.length, finals.length),
    accuracy_overall: pct(correctAll.length, finals.length),
  };
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function report(rows: Row[], model: string): string {
  const ok = rows.filter((r) => !r.error);
  const lat = ok.map((r) => r.latency_ms).filter(Boolean);
  const med = lat.length ? Math.trunc(median(lat)) : 0;
  const count = (k: string) => rows.filter((r) => r.kind === k).length;
  const L: string[] = [];
  L.push("# Benchmark results\n");
  L.push(`${rows.length} hand-labeled claims (${count("true")} true, ${count("false")} false, ${count("trap")} traps, `
    + `${count("unverifiable")} unverifiable). Judge model: \`${model}\`. `
    + "All three modes use the **same retrieved sources and the same judge output**; only the checks differ. "
    + `Errors (API failures, excluded from metrics): ${rows.length - ok.length}.\n`);
  L.push("| Mode | Made-up evidence | Real-but-wrong evidence | Accuracy (answered) | Abstention | Overall accuracy | Answered |");
  L.push("|---|---|---|---|---|---|---|");
  for (const [m, name] of Object.entries(MODES)) {
    const k = metrics(rows, m);
    L.push(`| ${m}. ${name} | **${pyFloat(k.made_up_evidence_rate)}%** (${k.made_up_count}) | ${pyFloat(k.real_but_wrong_rate)}% | `
      + `${pyFloat(k.accuracy_answered)}% | ${pyFloat(k.abstention_rate)}% | ${pyFloat(k.accuracy_overall)}% | ${k.answered}/${k.n} |`);
  }
  L.push(`\nMedian latency per claim (search + judge): **${med} ms**. The gate itself adds well under 50 ms.\n`);
  L.push("**Definitions.** *Made-up evidence*: answered verdicts whose displayed quote is not in the cited source "
    + "(independent strict check: only whitespace, case and quote-style differences allowed). "
    + "*Real-but-wrong evidence*: answered verdicts whose quote is real but whose verdict disagrees with the label "
    + "(automatic proxy for the spec's hand-labeled 'quote exists but doesn't support the verdict'). "
    + "*Accuracy (answered)*: correct among non-UNVERIFIABLE verdicts. *Overall accuracy* counts an abstention as "
    + "correct only when the label is UNVERIFIABLE, so abstaining on everything cannot win.\n");

  L.push("## Trap claims\n");
  L.push("Each trap has a real sentence that is easy to quote but is about a different year or event.\n");
  L.push("| Claim | Label | A. Baseline | B. + Existence | C. VerbatimAI | Gate reason (C) |");
  L.push("|---|---|---|---|---|---|");
  for (const r of ok.filter((x) => x.kind === "trap")) {
    L.push(`| ${r.claim} | ${r.label} | ${r.modes.A.final} | ${r.modes.B.final} | ${r.modes.C.final} | ${r.modes.C.reason} |`);
  }

  L.push("\n## Every claim\n");
  L.push("| ID | Claim | Label | Model | A | B | C | Quote match | Numbers | Subject | Latency |");
  L.push("|---|---|---|---|---|---|---|---|---|---|---|");
  const mark = (r: Row, m: string) => (r.modes[m].final === r.label ? "✓ " : "✗ ") + r.modes[m].final;
  for (const r of rows) {
    if (r.error) {
      L.push(`| ${r.id} | ${r.claim} | ${r.label} | ERROR | | | | | | | \`${r.error}\` |`);
      continue;
    }
    const c = r.modes.C;
    const ent = c.entity_check === true ? "✓" : c.entity_check === false ? "✗" : "–";
    L.push(`| ${r.id} | ${r.claim} | ${r.label} | ${r.judgment.verdict} | ${mark(r, "A")} | ${mark(r, "B")} | `
      + `${mark(r, "C")} | ${c.match_type} | ${c.num_check || "–"} | ${ent} | ${r.latency_ms} ms |`);
  }

  L.push("\n## Where VerbatimAI misses (raw, from this run)\n");
  for (const r of ok.filter((x) => x.modes.C.final !== x.label)) {
    const c = r.modes.C;
    L.push(`- **${r.claim}** (label ${r.label}) → model said ${r.judgment.verdict}, VerbatimAI shows ${c.final}. `
      + `Gate: ${c.reason || "—"}. Model's explanation: ${cp(r.judgment.explanation ?? "", 220)}`);
  }
  return L.join("\n") + "\n";
}

/** json.dumps(obj, indent=1) with Python's default ensure_ascii, so results.json diffs stay clean. */
const pyJson = (obj: unknown) =>
  JSON.stringify(obj, null, 1).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const flag = (f: string) => args.includes(f);
  const opt = (f: string) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
  const fresh = flag("--fresh");
  const check = flag("--check");
  const only = opt("--only");
  const provider = (opt("--provider") ?? "openrouter").toLowerCase();
  const s = getSettings();
  const chosen = providers(s).find((p) => p.name.toLowerCase() === provider);
  if (!chosen) {
    console.error("--provider must be openrouter or nvidia");
    return 2;
  }
  const judgeModel = opt("--model") ?? REFERENCE_MODEL;
  // a benchmark measures one model: no fallback, so every judgment really comes from judgeModel
  const llm = new ChatClient([{ ...chosen, api_key: chosen.api_key || "cached-only", models: [judgeModel] }]);
  if (!s.tavilyApiKey && fresh) {
    console.error("Missing TAVILY_API_KEY in .env");
    return 2;
  }
  mkdirSync(CACHE, { recursive: true });
  let rows: Row[] = readFileSync(path.join(ROOT, "claims.jsonl"), "utf8").split(/\r?\n/).filter((l) => l.trim())
    .map((l) => ({ judgment: {}, modes: {}, latency_ms: 0, error: "", ...JSON.parse(l) }));
  if (only) rows = rows.filter((r) => r.id.startsWith(only));
  const search = new TavilyClient(s.tavilyApiKey);
  console.log(`Running ${rows.length} claims with ${judgeModel} ...`);
  for (const r of rows) await runOne(r, llm, search, fresh, check);

  let suffix = judgeModel === REFERENCE_MODEL ? "" : "_" + judgeModel.split("/").pop();
  if (only) suffix += `_only-${only}`; // a partial run must never overwrite the published full results
  const text = report(rows, judgeModel);
  const ordered = rows.map((r) => ({
    id: r.id, claim: r.claim, label: r.label, kind: r.kind, note: r.note, judgment: r.judgment, modes: r.modes,
    latency_ms: r.latency_ms, error: r.error,
  }));
  const mdPath = path.join(ROOT, `results${suffix}.md`);
  const jsonPath = path.join(ROOT, `results${suffix}.json`);
  if (check) {
    const mdSame = existsSync(mdPath) && readFileSync(mdPath, "utf8").replace(/\r\n/g, "\n") === text;
    const jsonSame = existsSync(jsonPath) && isDeepStrictEqual(JSON.parse(readFileSync(jsonPath, "utf8")), JSON.parse(JSON.stringify(ordered)));
    if (!mdSame && process.env.EVAL_DUMP) writeFileSync(process.env.EVAL_DUMP, text, "utf8");
    console.log(`${path.basename(mdPath)}: ${mdSame ? "identical" : "DIFFERENT"}; ${path.basename(jsonPath)}: ${jsonSame ? "identical" : "DIFFERENT"}`);
    return mdSame && jsonSame ? 0 : 1;
  }
  writeFileSync(jsonPath, pyJson(ordered), "utf8");
  writeFileSync(mdPath, text, "utf8");
  console.log("\n" + text.split("## Trap claims")[0]);
  return 0;
}

// run only as a script (tests import the scoring functions)
if (/run\.ts$/.test(process.argv[1] ?? "")) {
  main().then((code) => process.exit(code), (err) => {
    console.error(err);
    process.exit(1);
  });
}
