/** Check one claim: retrieve -> judge -> gate. Shared by the API pipeline, CLI and eval. */
import type { LLMClient, SearchClient } from "./clients/base";
import { gate, type GateMode } from "./gate";
import { judge } from "./judge";
import type { GateResult, Judgment, Source } from "./models";
import { retrieve } from "./retrieve";

export interface CheckOutcome {
  claim: string;
  sources: Record<string, Source>;
  judgment: Judgment;
  result: GateResult;
  latency_ms: number;
}

export async function checkClaim(
  claim: string, llm: LLMClient, search: SearchClient,
  { sources, mode = "full" }: { sources?: Record<string, Source>; mode?: GateMode } = {},
): Promise<CheckOutcome> {
  const t0 = performance.now();
  const srcs = sources ?? (await retrieve(claim, search));
  const judgment = await judge(claim, srcs, llm);
  const result = gate(judgment, srcs, claim, mode);
  return { claim, sources: srcs, judgment, result, latency_ms: Math.trunc(performance.now() - t0) };
}
