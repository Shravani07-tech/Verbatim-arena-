"""Check a claim from the command line.

    python -m app.cli "India's GDP grew 8.2% in FY24"
    python -m app.cli --extract "Transcript text to pull claims out of."
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys

from app.clients.groq_client import GroqClient
from app.clients.tavily_client import TavilyClient
from app.config import get_settings
from app.pipeline.check import check_claim
from app.pipeline.extract import extract_claims

ICON = {"SUPPORTED": "\u2705", "CONTRADICTED": "\u274c", "UNVERIFIABLE": "\u2754"}


def _badge(ok: bool | None, label: str) -> str:
    if ok is None:
        return f"- {label} (skipped)"
    return f"{'\u2713' if ok else '\u2717'} {label}"


async def _main(args: argparse.Namespace) -> int:
    s = get_settings()
    if not s.keys_configured:
        print("Missing API keys: set GROQ_API_KEY and TAVILY_API_KEY in .env", file=sys.stderr)
        return 2
    llm = GroqClient(s.groq_api_key, s.llm_model, s.stt_model, fallback_models=s.fallback_models)
    search = TavilyClient(s.tavily_api_key)
    try:
        if args.extract:
            for c in await extract_claims(args.text, [], llm):
                print(f"[{c.type}] {c.text}")
            return 0
        out = await check_claim(args.text, llm, search)
        r = out.result
        if args.json:
            print(json.dumps({"judgment": out.judgment.model_dump(), "gate": r.model_dump(), "latency_ms": out.latency_ms}, indent=2))
            return 0
        print(f"\nCLAIM   {out.claim}")
        print(f"MODEL   {out.judgment.verdict}   ->   FINAL {ICON[r.final_verdict]} {r.final_verdict}")
        print(f"REASON  {r.reason}")
        if r.model_verdict != "UNVERIFIABLE":
            print(f"CHECKS  {_badge(r.gate_passed, f'quote exists ({r.match_type})')}   "
                  f"{_badge(None if r.num_check in (None, 'n/a') else r.num_check == 'match', f'numbers {r.num_check}')}   "
                  f"{_badge(r.entity_check, 'subject anchored')}")
        if r.evidence:
            src = out.sources[r.source_sid]
            print(f"SOURCE  [{src.sid}] {src.title}\n        {src.url}")
            print(f'QUOTE   "{r.evidence}"')
        elif out.judgment.quote:
            print(f'REJECTED QUOTE  "{out.judgment.quote}"')
        print(f"TIME    {out.latency_ms} ms, {len(out.sources)} sources\n")
        return 0
    finally:
        await llm.aclose()
        await search.aclose()


def main() -> None:
    p = argparse.ArgumentParser(description="VerbatimAI: check one claim")
    p.add_argument("text")
    p.add_argument("--extract", action="store_true", help="extract claims from TEXT instead of checking it")
    p.add_argument("--json", action="store_true")
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    raise SystemExit(asyncio.run(_main(p.parse_args())))


if __name__ == "__main__":
    main()
