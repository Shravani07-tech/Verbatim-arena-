"""Retrieve sources for a claim and pick the passages the judge should read.

The judge only sees selected passages (small prompt, fewer rate-limit hits), but
the gate checks quotes against the full cleaned page text.
"""
from __future__ import annotations

import re

from app.clients.base import SearchClient, SearchResult
from app.models import Source
from app.pipeline.credibility import rank_key
from app.pipeline.normalize import normalize
from app.pipeline.numbers import extract_numbers, same

MAX_RAW_CHARS = 20_000
PASSAGE_CHARS = 550
PASSAGES_PER_SOURCE = 3

_MD_IMAGE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
_MD_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
_URL = re.compile(r"https?://\S+")
_MD_MARKS = re.compile(r"(\*\*|__|~~|`|^#{1,6}\s*|^\s*[>*+-]\s+|\|)", re.MULTILINE)
_SENT_SPLIT = re.compile(r"(?<=[.!?])\s+|\n+")
_WORD = re.compile(r"[a-z0-9]+")
_STOP = frozenset(["the", "a", "an", "of", "in", "on", "at", "to", "for", "by", "and", "or", "is", "are", "was", "were", "be", "it", "that", "this", "with", "as", "from"])


def clean_text(text: str) -> str:
    """Turn page markdown into plain readable text. This text is what the gate and UI use."""
    s = _MD_IMAGE.sub(" ", text)
    s = _MD_LINK.sub(r"\1", s)
    s = _URL.sub(" ", s)
    s = _MD_MARKS.sub(" ", s)
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n\s*\n+", "\n\n", s)
    return s.strip()[:MAX_RAW_CHARS]


def to_sources(results: list[SearchResult], *, rank: bool = True) -> dict[str, Source]:
    sources: dict[str, Source] = {}
    # most credible kind of site first (stable: search order is kept within a tier); the judge reads S1 first
    ordered = sorted(results, key=lambda r: rank_key(r.url)) if rank else results
    for r in ordered:
        body = clean_text(r.raw_content or "") or clean_text(r.content)
        if not body:
            continue
        sid = f"S{len(sources) + 1}"
        sources[sid] = Source(sid=sid, url=r.url, title=r.title.strip(), snippet=r.content.strip()[:500], raw_text=body)
    return sources


async def retrieve(claim: str, search: SearchClient, max_results: int = 5) -> dict[str, Source]:
    return to_sources(await search.search(claim, max_results=max_results))


def _windows(text: str, size: int = PASSAGE_CHARS) -> list[str]:
    sentences = [s.strip() for s in _SENT_SPLIT.split(text) if s.strip()]
    out: list[str] = []
    cur = ""
    for s in sentences:
        if cur and len(cur) + len(s) > size:
            out.append(cur)
            cur = ""
        cur = f"{cur} {s}".strip()
    if cur:
        out.append(cur)
    return out


def _score(window: str, claim_words: set[str], claim_nums: list) -> float:
    words = set(_WORD.findall(normalize(window)))
    overlap = len(claim_words & words) / max(len(claim_words), 1)
    nums = extract_numbers(window)
    num_hits = sum(1 for c in claim_nums if any(same(c, n) for n in nums))
    return overlap + 0.5 * num_hits


def select_passages(text: str, claim: str, k: int = PASSAGES_PER_SOURCE) -> list[str]:
    windows = _windows(text)
    if len(windows) <= k:
        return windows
    claim_words = {w for w in _WORD.findall(normalize(claim)) if w not in _STOP}
    claim_nums = extract_numbers(claim)
    ranked = sorted(range(len(windows)), key=lambda i: _score(windows[i], claim_words, claim_nums), reverse=True)
    return [windows[i] for i in sorted(ranked[:k])]  # keep document order


def render_for_judge(sources: dict[str, Source], claim: str) -> str:
    blocks = []
    for sid, src in sources.items():
        passages = "\n...\n".join(select_passages(src.raw_text, claim))
        blocks.append(f"[{sid}] {src.title}\nURL: {src.url}\n{passages}")
    return "\n\n".join(blocks)
