/**
 * Check a claim from the command line (run from web/):
 *
 *   npm run check -- "India's GDP grew 8.2% in FY24"
 *   npm run check -- --extract "Transcript text to pull claims out of."
 */
import { parseArgs } from "node:util";
import { checkClaim } from "../lib/server/check";
import { ChatClient } from "../lib/server/clients/llm";
import { TavilyClient } from "../lib/server/clients/tavily";
import { getSettings, keysConfigured, providers } from "../lib/server/config";
import { extractClaims } from "../lib/server/extract";

const ICON: Record<string, string> = { SUPPORTED: "\u2705", CONTRADICTED: "\u274c", UNVERIFIABLE: "\u2754" };

function badge(ok: boolean | null, label: string): string {
  if (ok === null) return `- ${label} (skipped)`;
  return `${ok ? "\u2713" : "\u2717"} ${label}`;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { extract: { type: "boolean", default: false }, json: { type: "boolean", default: false } },
  });
  const text = positionals[0];
  if (!text) {
    console.error('usage: npm run check -- [--extract] [--json] "TEXT"');
    return 2;
  }
  const s = getSettings();
  if (!keysConfigured(s)) {
    console.error("Missing API keys: set OPENROUTER_API_KEY or NVIDIA_API_KEY, and TAVILY_API_KEY, in .env");
    return 2;
  }
  const llm = new ChatClient(providers(s));
  const search = new TavilyClient(s.tavilyApiKey);
  if (values.extract) {
    for (const c of await extractClaims(text, [], llm)) console.log(`[${c.type}] ${c.text}`);
    return 0;
  }
  const out = await checkClaim(text, llm, search);
  const r = out.result;
  if (values.json) {
    console.log(JSON.stringify({ judgment: out.judgment, gate: r, latency_ms: out.latency_ms }, null, 2));
    return 0;
  }
  console.log(`\nCLAIM   ${out.claim}`);
  console.log(`MODEL   ${out.judgment.verdict}   ->   FINAL ${ICON[r.final_verdict]} ${r.final_verdict}`);
  console.log(`REASON  ${r.reason}`);
  if (r.model_verdict !== "UNVERIFIABLE") {
    console.log(`CHECKS  ${badge(r.gate_passed, `quote exists (${r.match_type})`)}   `
      + `${badge(r.num_check === null || r.num_check === "n/a" ? null : r.num_check === "match", `numbers ${r.num_check}`)}   `
      + `${badge(r.entity_check, "subject anchored")}`);
  }
  if (r.evidence) {
    const src = out.sources[r.source_sid!];
    console.log(`SOURCE  [${src.sid}] ${src.title}\n        ${src.url}`);
    console.log(`QUOTE   "${r.evidence}"`);
  } else if (out.judgment.quote) {
    console.log(`REJECTED QUOTE  "${out.judgment.quote}"`);
  }
  console.log(`TIME    ${out.latency_ms} ms, ${Object.keys(out.sources).length} sources\n`);
  return 0;
}

main().then((code) => process.exit(code), (err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
  process.exit(1);
});
