"""Reuse verdicts for claims already checked.

The spec's token_set_ratio >= 92 is unsafe: "X is Y" and "X is not Y" score 100
(one is a subset of the other), and "grew 8.2%" vs "grew 7.2%" scores ~96. So a
cache hit here also requires the same numbers and the same negations.
"""
from __future__ import annotations

import re

from rapidfuzz import fuzz

from app.pipeline.normalize import negation_count, normalize
from app.pipeline.numbers import extract_numbers

THRESHOLD = 92.0


def cache_key(claim: str) -> str:
    """Lowercase, strip punctuation (but keep decimal points), collapse spaces."""
    s = normalize(claim)
    s = re.sub(r"(?<!\d)[.,]|[.,](?!\d)", " ", s)
    s = re.sub(r"[^\w\s.%$-]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _numbers(s: str) -> list[tuple[str, float]]:
    return sorted((n.kind, round(n.value, 6)) for n in extract_numbers(s))


def is_same_claim(a: str, b: str) -> bool:
    ka, kb = cache_key(a), cache_key(b)
    if ka == kb:
        return True
    if fuzz.token_sort_ratio(ka, kb) < THRESHOLD:
        return False
    return _numbers(a) == _numbers(b) and negation_count(ka) == negation_count(kb)


def find_cached(claim: str, entries: list[tuple[str, str]]) -> str | None:
    """entries: (cache_key, claim_id). Returns the claim_id of a cached equivalent claim."""
    key = cache_key(claim)
    best: tuple[float, str] | None = None
    for norm, claim_id in entries:
        if not is_same_claim(key, norm):
            continue
        score = fuzz.token_sort_ratio(key, norm)
        if best is None or score > best[0]:
            best = (score, claim_id)
    return best[1] if best else None
