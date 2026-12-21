/** Runtime settings read from the environment. Keys are never logged or returned. */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { NVIDIA_URL, OPENROUTER_URL, type Provider } from "./clients/llm";

let rootEnvLoaded = false;

/**
 * Local runs keep one .env at the repo root (next to web/), like the Python API did. Variables already set win,
 * so on Vercel the project's Environment Variables are what count. Tests never read it.
 */
function loadRootEnv(): void {
  if (rootEnvLoaded || process.env.VITEST) return;
  rootEnvLoaded = true;
  const file = path.resolve(process.cwd(), "..", ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trimStart().startsWith("#")) continue;
    let v = m[2];
    if (/^(["'`]).*\1$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, "");
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

export const DEFAULT_OPENROUTER_MODELS = "openrouter/free,meta-llama/llama-3.3-70b-instruct:free,google/gemma-4-31b-it:free";
export const DEFAULT_NVIDIA_MODELS = "meta/llama-3.3-70b-instruct,z-ai/glm-5.3-flash";

const env = (name: string) => (process.env[name] ?? "").trim();
const list = (name: string, def: string) => (env(name) || def).split(",").map((m) => m.trim()).filter(Boolean);

export interface Settings {
  openrouterApiKey: string;
  openrouterModels: string[];
  nvidiaApiKey: string;
  nvidiaModels: string[];
  tavilyApiKey: string;
  sttBaseUrl: string;
  sttApiKey: string;
  sttModel: string;
  databaseUrl: string;
}

export function getSettings(): Settings {
  loadRootEnv();
  return {
    openrouterApiKey: env("OPENROUTER_API_KEY"),
    openrouterModels: list("OPENROUTER_MODELS", DEFAULT_OPENROUTER_MODELS),
    nvidiaApiKey: env("NVIDIA_API_KEY"),
    nvidiaModels: list("NVIDIA_MODELS", DEFAULT_NVIDIA_MODELS),
    tavilyApiKey: env("TAVILY_API_KEY"),
    sttBaseUrl: env("STT_BASE_URL"),
    sttApiKey: env("STT_API_KEY"),
    sttModel: env("STT_MODEL"),
    databaseUrl: env("DATABASE_URL") || env("POSTGRES_URL"),
  };
}

/** At least one AI provider plus search. Speech is optional. */
export const keysConfigured = (s: Settings) => Boolean((s.openrouterApiKey || s.nvidiaApiKey) && s.tavilyApiKey);
export const speechConfigured = (s: Settings) => Boolean(s.sttBaseUrl && s.sttApiKey && s.sttModel);

export function providers(s: Settings): Provider[] {
  return [
    { name: "NVIDIA", base_url: NVIDIA_URL, api_key: s.nvidiaApiKey, models: s.nvidiaModels },
    { name: "OpenRouter", base_url: OPENROUTER_URL, api_key: s.openrouterApiKey, models: s.openrouterModels, extra_headers: { "X-Title": "Verbatim Arena" } },
  ];
}
