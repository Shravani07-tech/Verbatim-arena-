"""Check one claim: retrieve -> judge -> gate. Shared by the API pipeline, CLI and eval."""
from __future__ import annotations

import time
from dataclasses import dataclass

from app.clients.base import LLMClient, SearchClient
from app.models import GateResult, Judgment, Source
from app.pipeline.gate import GateMode, gate
from app.pipeline.judge import judge
from app.pipeline.retrieve import retrieve


@dataclass
class CheckOutcome:
    claim: str
    sources: dict[str, Source]
    judgment: Judgment
    result: GateResult
    latency_ms: int


async def check_claim(
    claim: str,
    llm: LLMClient,
    search: SearchClient,
    *,
    sources: dict[str, Source] | None = None,
    mode: GateMode = "full",
) -> CheckOutcome:
    t0 = time.perf_counter()
    if sources is None:
        sources = await retrieve(claim, search)
    judgment = await judge(claim, sources, llm)
    result = gate(judgment, sources, claim, mode=mode)
    return CheckOutcome(claim, sources, judgment, result, int((time.perf_counter() - t0) * 1000))
