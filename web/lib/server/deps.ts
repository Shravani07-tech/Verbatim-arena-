/** The pipeline's dependencies for this server process, plus test hooks. */
import { after } from "next/server";
import { ChatClient } from "./clients/llm";
import { NoSpeech, WhisperClient } from "./clients/speech";
import { TavilyClient } from "./clients/tavily";
import { getSettings, providers, speechConfigured } from "./config";
import type { Deps } from "./run";
import { getStore } from "./store";

const g = globalThis as unknown as {
  __verbatimDeps?: Deps;
  __verbatimSkipKeyCheck?: boolean;
  __verbatimBackground?: (p: Promise<unknown>) => void;
};

export function getDeps(): Deps {
  if (!g.__verbatimDeps) {
    const s = getSettings();
    g.__verbatimDeps = {
      store: getStore(),
      llm: new ChatClient(providers(s)),
      search: new TavilyClient(s.tavilyApiKey),
      speech: speechConfigured(s) ? new WhisperClient(s.sttBaseUrl, s.sttApiKey, s.sttModel) : new NoSpeech(),
    };
  }
  return g.__verbatimDeps;
}

/** Tests: use fakes, skip the key checks, and collect background jobs instead of using after(). */
export function setTestHooks(deps: Deps | undefined, background?: (p: Promise<unknown>) => void) {
  g.__verbatimDeps = deps;
  g.__verbatimSkipKeyCheck = deps !== undefined;
  g.__verbatimBackground = background;
}

export const skipKeyCheck = () => Boolean(g.__verbatimSkipKeyCheck);

/** Run a job after the response is sent. On Vercel it keeps the function alive until it ends (up to maxDuration). */
export function background(job: () => Promise<void>): void {
  const run = () =>
    job().catch((exc) => {
      console.error("background job failed", exc);
    });
  if (g.__verbatimBackground) g.__verbatimBackground(run());
  else after(run);
}
