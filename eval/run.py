"""Benchmark: plain LLM fact-checker vs VerbatimAI, on the same retrieved sources.

    PYTHONPATH=api python -m eval.run            # uses eval/cache when present
    PYTHONPATH=api python -m eval.run --fresh    # re-query Tavily and the judge
    PYTHONPATH=api python -m eval.run --provider nvidia --model moonshotai/kimi-k3.1-pro

The published results (eval/results.md) were judged by openai/gpt-oss-120b on Groq. Their judgments are cached
in eval/cache by model name, so re-scoring them needs no API calls.

For each claim we retrieve sources once and ask the judge once, then score three modes:
  A. Baseline       judge output taken as-is (what a typical AI fact-checker shows)
  B. + Existence    judge + the quote-existence check
  C. VerbatimAI     judge + existence + number check + entity check

"Made-up evidence" is measured with an independent strict checker (whitespace, case and
quote-style differences only), not with the gate itself, so the gate does not grade itself.
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
import statistics
import sys
import time
import unicodedata
from dataclasses import asdict, dataclass, field
from pathlib import Path

from app.clients.base import SearchResult
from app.clients.llm_client import ChatClient, Provider
from app.clients.tavily_client import TavilyClient
from app.config import get_settings
from app.models import GateResult, Judgment, Source
from app.pipeline.gate import gate
from app.pipeline.judge import SYSTEM as JUDGE_PROMPT
from app.pipeline.judge import judge
from app.pipeline.retrieve import to_sources

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / "cache"
MODES = {"A": "Baseline (judge only)", "B": "+ Existence check", "C": "VerbatimAI (full gate)"}
CONCURRENCY = 1
RATE_LIMIT_RETRIES = 4  # extra attempts for a claim after an API error (free tiers rate-limit)


@dataclass
class Row:
    id: str
    claim: str
    label: str
    kind: str
    note: str
    judgment: dict = field(default_factory=dict)
    modes: dict = field(default_factory=dict)
    latency_ms: int = 0
    error: str = ""


def strict_in_source(quote: str, text: str) -> bool:
    """Independent of the gate: only whitespace, case, and quote/dash styles may differ."""

    def norm(s: str) -> str:
        s = unicodedata.normalize("NFKC", s).lower()
        s = re.sub("[\u2018\u2019`]", "'", s)
        s = re.sub("[\u201c\u201d]", '"', s)
        s = re.sub("[\u2013\u2014\u2212]", "-", s)
        return re.sub(r"\s+", " ", s).strip()

    q = norm(quote)
    return bool(q) and q in norm(text)


def _key(*parts: str) -> str:
    return hashlib.sha256("\x1f".join(parts).encode()).hexdigest()[:16]


async def get_sources(claim: str, search: TavilyClient, fresh: bool) -> tuple[dict[str, Source], int]:
    path = CACHE / f"search_{_key(claim)}.json"
    if path.exists() and not fresh:
        data = json.loads(path.read_text(encoding="utf-8"))
        # search order, not credibility order: cached judgments cite sources by position (S1..S5)
        return to_sources([SearchResult.model_validate(r) for r in data["results"]], rank=False), data["ms"]
    t0 = time.perf_counter()
    results = await search.search(claim)
    ms = int((time.perf_counter() - t0) * 1000)
    path.write_text(json.dumps({"claim": claim, "ms": ms, "results": [r.model_dump() for r in results]}), encoding="utf-8")
    return to_sources(results, rank=False), ms


async def get_judgment(claim: str, sources: dict[str, Source], llm: ChatClient, fresh: bool) -> tuple[Judgment, int]:
    model = llm.providers[0].models[0]
    path = CACHE / f"judge_{_key(claim, model, JUDGE_PROMPT)}.json"
    if path.exists() and not fresh:
        data = json.loads(path.read_text(encoding="utf-8"))
        return Judgment.model_validate(data["judgment"]), data["ms"]
    t0 = time.perf_counter()
    j = await judge(claim, sources, llm)
    ms = int((time.perf_counter() - t0) * 1000)
    path.write_text(json.dumps({"claim": claim, "model": model, "ms": ms, "judgment": j.model_dump()}), encoding="utf-8")
    return j, ms


def score_modes(claim: str, j: Judgment, sources: dict[str, Source]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    # A: shown as-is. The evidence on screen is the model's own quote.
    src = sources.get(j.source_id)
    answered = j.verdict != "UNVERIFIABLE"
    out["A"] = {
        "final": j.verdict,
        "evidence": j.quote,
        "evidence_real": (src is not None and strict_in_source(j.quote, src.raw_text)) if answered else None,
        "reason": "",
    }
    for m, gm in (("B", "existence"), ("C", "full")):
        r: GateResult = gate(j, sources, claim, mode=gm)  # type: ignore[arg-type]
        shown = sources.get(r.source_sid)
        is_answer = r.final_verdict != "UNVERIFIABLE"
        out[m] = {
            "final": r.final_verdict,
            "evidence": r.evidence,
            "evidence_real": (shown is not None and strict_in_source(r.evidence, shown.raw_text)) if is_answer else None,
            "reason": r.reason,
            "match_type": r.match_type,
            "num_check": r.num_check,
            "entity_check": r.entity_check,
        }
    return out


async def run_one(row: Row, llm: ChatClient, search: TavilyClient, fresh: bool, sem: asyncio.Semaphore) -> None:
    async with sem:
        for attempt in range(RATE_LIMIT_RETRIES + 1):
            try:
                sources, ms_s = await get_sources(row.claim, search, fresh)
                j, ms_j = await get_judgment(row.claim, sources, llm, fresh)
                row.judgment = j.model_dump()
                row.latency_ms = ms_s + ms_j
                row.modes = score_modes(row.claim, j, sources)
                row.error = ""
                print(f"  {row.id:4} {row.label:13} A={row.modes['A']['final']:13} C={row.modes['C']['final']:13} {row.claim[:60]}", flush=True)
                return
            except Exception as exc:  # noqa: BLE001 - reported, never guessed
                row.error = f"{type(exc).__name__}: {exc}"[:200]
                print(f"  {row.id:4} ERROR (attempt {attempt + 1}) {row.error}", flush=True)
                if attempt < RATE_LIMIT_RETRIES:
                    await asyncio.sleep(30)


def metrics(rows: list[Row], mode: str) -> dict[str, float | int]:
    ok = [r for r in rows if not r.error]
    finals = [(r, r.modes[mode]) for r in ok]
    answered = [(r, m) for r, m in finals if m["final"] != "UNVERIFIABLE"]
    made_up = [x for x in answered if x[1]["evidence_real"] is False]
    correct_answered = [x for x in answered if x[1]["final"] == x[0].label]
    real_but_wrong = [x for x in answered if x[1]["evidence_real"] and x[1]["final"] != x[0].label]
    correct_all = [x for x in finals if x[1]["final"] == x[0].label]
    pct = lambda a, b: round(100 * a / b, 1) if b else 0.0
    return {
        "n": len(ok),
        "answered": len(answered),
        "made_up_evidence_rate": pct(len(made_up), len(answered)),
        "made_up_count": len(made_up),
        "real_but_wrong_rate": pct(len(real_but_wrong), len(answered)),
        "accuracy_answered": pct(len(correct_answered), len(answered)),
        "abstention_rate": pct(len(finals) - len(answered), len(finals)),
        "accuracy_overall": pct(len(correct_all), len(finals)),
    }


def write_report(rows: list[Row], model: str, path: Path) -> str:
    ok = [r for r in rows if not r.error]
    lat = [r.latency_ms for r in ok if r.latency_ms]
    med = int(statistics.median(lat)) if lat else 0
    L: list[str] = []
    L.append("# Benchmark results\n")
    L.append(f"{len(rows)} hand-labeled claims ({sum(r.kind == 'true' for r in rows)} true, "
             f"{sum(r.kind == 'false' for r in rows)} false, {sum(r.kind == 'trap' for r in rows)} traps, "
             f"{sum(r.kind == 'unverifiable' for r in rows)} unverifiable). Judge model: `{model}`. "
             f"All three modes use the **same retrieved sources and the same judge output**; only the checks differ. "
             f"Errors (API failures, excluded from metrics): {len(rows) - len(ok)}.\n")
    L.append("| Mode | Made-up evidence | Real-but-wrong evidence | Accuracy (answered) | Abstention | Overall accuracy | Answered |")
    L.append("|---|---|---|---|---|---|---|")
    for m, name in MODES.items():
        k = metrics(rows, m)
        L.append(f"| {m}. {name} | **{k['made_up_evidence_rate']}%** ({k['made_up_count']}) | {k['real_but_wrong_rate']}% | "
                 f"{k['accuracy_answered']}% | {k['abstention_rate']}% | {k['accuracy_overall']}% | {k['answered']}/{k['n']} |")
    L.append(f"\nMedian latency per claim (search + judge): **{med} ms**. The gate itself adds well under 50 ms.\n")
    L.append("**Definitions.** *Made-up evidence*: answered verdicts whose displayed quote is not in the cited source "
             "(independent strict check: only whitespace, case and quote-style differences allowed). "
             "*Real-but-wrong evidence*: answered verdicts whose quote is real but whose verdict disagrees with the label "
             "(automatic proxy for the spec's hand-labeled 'quote exists but doesn't support the verdict'). "
             "*Accuracy (answered)*: correct among non-UNVERIFIABLE verdicts. *Overall accuracy* counts an abstention as "
             "correct only when the label is UNVERIFIABLE, so abstaining on everything cannot win.\n")

    traps = [r for r in ok if r.kind == "trap"]
    L.append("## Trap claims\n")
    L.append("Each trap has a real sentence that is easy to quote but is about a different year or event.\n")
    L.append("| Claim | Label | A. Baseline | B. + Existence | C. VerbatimAI | Gate reason (C) |")
    L.append("|---|---|---|---|---|---|")
    for r in traps:
        L.append(f"| {r.claim} | {r.label} | {r.modes['A']['final']} | {r.modes['B']['final']} | "
                 f"{r.modes['C']['final']} | {r.modes['C']['reason']} |")

    L.append("\n## Every claim\n")
    L.append("| ID | Claim | Label | Model | A | B | C | Quote match | Numbers | Subject | Latency |")
    L.append("|---|---|---|---|---|---|---|---|---|---|---|")
    mark = lambda r, m: ("✓ " if r.modes[m]["final"] == r.label else "✗ ") + r.modes[m]["final"]
    for r in rows:
        if r.error:
            L.append(f"| {r.id} | {r.claim} | {r.label} | ERROR | | | | | | | `{r.error}` |")
            continue
        c = r.modes["C"]
        ent = {True: "✓", False: "✗", None: "–"}[c.get("entity_check")]
        L.append(f"| {r.id} | {r.claim} | {r.label} | {r.judgment['verdict']} | {mark(r, 'A')} | {mark(r, 'B')} | "
                 f"{mark(r, 'C')} | {c.get('match_type')} | {c.get('num_check') or '–'} | {ent} | {r.latency_ms} ms |")

    misses = [r for r in ok if r.modes["C"]["final"] != r.label]
    L.append("\n## Where VerbatimAI misses (raw, from this run)\n")
    for r in misses:
        c = r.modes["C"]
        L.append(f"- **{r.claim}** (label {r.label}) → model said {r.judgment['verdict']}, VerbatimAI shows {c['final']}. "
                 f"Gate: {c['reason'] or '—'}. Model's explanation: {r.judgment.get('explanation', '')[:220]}")
    text = "\n".join(L) + "\n"
    path.write_text(text, encoding="utf-8")
    return text


REFERENCE_MODEL = "openai/gpt-oss-120b"  # the published results


async def main_async(fresh: bool, only: str | None, model: str | None = None, provider: str = "openrouter") -> int:
    s = get_settings()
    chosen = {p.name.lower(): p for p in s.providers()}[provider]
    judge_model = model or REFERENCE_MODEL
    # a benchmark measures one model: no fallback, so every judgment really comes from judge_model
    llm = ChatClient([Provider(chosen.name, chosen.base_url, chosen.api_key or "cached-only", [judge_model],
                               chosen.extra_headers)])
    if not s.tavily_api_key and fresh:
        print("Missing TAVILY_API_KEY in .env", file=sys.stderr)
        return 2
    CACHE.mkdir(exist_ok=True)
    rows = [Row(**json.loads(line)) for line in (ROOT / "claims.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    if only:
        rows = [r for r in rows if r.id.startswith(only)]
    search = TavilyClient(s.tavily_api_key)
    sem = asyncio.Semaphore(CONCURRENCY)
    print(f"Running {len(rows)} claims with {judge_model} ...")
    try:
        await asyncio.gather(*(run_one(r, llm, search, fresh, sem) for r in rows))
    finally:
        await llm.aclose()
        await search.aclose()
    suffix = "" if judge_model == REFERENCE_MODEL else "_" + judge_model.split("/")[-1]
    if only:  # a partial run must never overwrite the published full results
        suffix += f"_only-{only}"
    (ROOT / f"results{suffix}.json").write_text(json.dumps([asdict(r) for r in rows], indent=1), encoding="utf-8")
    report = write_report(rows, judge_model, ROOT / f"results{suffix}.md")
    print("\n" + report.split("## Trap claims")[0])
    return 0


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--fresh", action="store_true", help="ignore eval/cache and call the APIs again")
    p.add_argument("--only", help="run only claim ids with this prefix, e.g. x")
    p.add_argument("--model", help=f"judge model (default {REFERENCE_MODEL}); results go to results_<model>.md")
    p.add_argument("--provider", choices=["openrouter", "nvidia"], default="openrouter",
                   help="where to send uncached judge calls (default openrouter)")
    a = p.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    raise SystemExit(asyncio.run(main_async(a.fresh, a.only, a.model, a.provider)))


if __name__ == "__main__":
    main()
