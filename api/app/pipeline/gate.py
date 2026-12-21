"""The Verbatim Gate: deterministic code that checks the LLM judge's evidence.

1. Existence: the quoted sentence must really be in the cited source.
2. Entity anchor: the evidence must mention something named in the claim.
3. Numbers: the evidence must state the claim's numbers.

The gate never upgrades a verdict. It keeps it or downgrades it to UNVERIFIABLE.
No LLM calls in this module.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlparse

from rapidfuzz import fuzz

from app.models import (
    Corroboration,
    GateResult,
    Judgment,
    MatchType,
    NumCheck,
    Relevance,
    Source,
    Verdict,
)
from app.pipeline.entity import entity_check
from app.pipeline.events import event_conflict
from app.pipeline.normalize import (
    loosen_with_map,
    negation_count,
    normalize_with_map,
    to_original_span,
)
from app.pipeline.numbers import has_conflicting_number, number_check

MIN_QUOTE_CHARS = 25
FUZZY_THRESHOLD = 95.0
CONTEXT_CHARS = 300
GateMode = Literal["existence", "full"]

_DIGITS = re.compile(r"\d+(?:[.,]\d+)*")


@dataclass(frozen=True)
class Existence:
    match_type: MatchType
    score: float
    span: tuple[int, int] | None  # offsets in the ORIGINAL source text


def _find_whole_words(hay: str, needle: str) -> int:
    """First occurrence that does not start or end inside a word ("possible" must not match "impossible")."""
    idx = hay.find(needle)
    while idx >= 0:
        end = idx + len(needle)
        starts_ok = idx == 0 or not (hay[idx - 1].isalnum() and needle[0].isalnum())
        ends_ok = end == len(hay) or not (hay[end].isalnum() and needle[-1].isalnum())
        if starts_ok and ends_ok:
            return idx
        idx = hay.find(needle, idx + 1)
    return -1


def find_quote(quote: str, source_text: str) -> Existence:
    """Locate the quote in the source. Tiers, strictest first:

    exact  identical after normalization (case, unicode quotes/dashes, whitespace)
    loose  identical after also ignoring punctuation (numbers keep their '.' and ',')
    fuzzy  rapidfuzz alignment >= 95, AND the matched span has exactly the same
           digits and the same number of negation words, so a near-match can
           never change a figure or flip "is" into "is not"
    """
    hay, hay_map = normalize_with_map(source_text)
    needle, _ = normalize_with_map(quote)
    if not needle or not hay:
        return Existence("none", 0.0, None)

    idx = _find_whole_words(hay, needle)
    if idx >= 0:
        return Existence("exact", 100.0, to_original_span(hay_map, idx, idx + len(needle)))

    loose_hay, loose_map = loosen_with_map(hay, hay_map)
    loose_needle, _ = loosen_with_map(needle, list(range(len(needle))))
    if loose_needle:
        idx = _find_whole_words(loose_hay, loose_needle)
        if idx >= 0:
            return Existence("loose", 100.0, to_original_span(loose_map, idx, idx + len(loose_needle)))

    al = fuzz.partial_ratio_alignment(needle, hay)
    if al is None:
        return Existence("none", 0.0, None)
    score = float(al.score)
    if score >= FUZZY_THRESHOLD and al.dest_end > al.dest_start:
        start, end = _snap(hay, al.dest_start, al.dest_end)
        matched = hay[start:end]
        same_digits = _DIGITS.findall(matched) == _DIGITS.findall(needle)
        same_negation = negation_count(matched) == negation_count(needle)
        if end > start and same_digits and same_negation:
            return Existence("fuzzy", score, to_original_span(hay_map, start, end))
    return Existence("none", score, None)


def _snap(hay: str, start: int, end: int) -> tuple[int, int]:
    """Snap a fuzzy alignment to readable edges: whole words, no stray punctuation or sentence tails."""
    # drop a leading ". " left over from the previous sentence
    while start < end and not hay[start].isalnum() and hay[start] not in "\"'":
        start += 1
    # drop a short tail after the sentence end: "... 3 km away. Fro" -> "... 3 km away."
    tail = hay[start:end]
    for i in range(len(tail) - 1, max(len(tail) - 8, 0) - 1, -1):
        if tail[i] in ".!?" and (i + 1 >= len(tail) or tail[i + 1] == " "):
            end = start + i + 1
            break
    # never cut inside a word
    while start > 0 and hay[start - 1].isalnum() and hay[start].isalnum():
        start -= 1
    while end < len(hay) and hay[end - 1].isalnum() and hay[end].isalnum():
        end += 1
    while end > start and hay[end - 1] == " ":
        end -= 1
    return start, end


def decide(
    model: Verdict, num: NumCheck, entity: bool | None, counter_evidence: bool = False, other_event: bool = False
) -> tuple[Verdict, Relevance | None, str]:
    """Section 7b decision table, applied after the existence check passed.

    Precedence is fixed: entity anchor first, then numbers.
    """
    if entity is False:
        return "UNVERIFIABLE", None, "quote isn't about the claim's subject"
    if model == "SUPPORTED":
        if other_event:
            return "UNVERIFIABLE", None, "quote describes a different event"
        if num == "mismatch":
            return "UNVERIFIABLE", None, "numbers disagree: possible contradiction"
        if num == "absent":
            return "UNVERIFIABLE", None, "quote doesn't contain the claimed figure"
        relevance: Relevance = "code-checked" if num == "match" else "LLM-judged"
        return "SUPPORTED", relevance, "all checks passed"
    if model == "CONTRADICTED":
        if num == "match":
            # A denial often repeats the claimed figure ("built in 1961 ... fell in 1989",
            # "no evidence we use only 10%"). Keep it only if the quote also states a different
            # same-kind figure or negates; otherwise the quote simply agrees with the claim.
            if counter_evidence:
                return "CONTRADICTED", "LLM-judged", "quote repeats the claimed figure but denies or replaces it"
            return "UNVERIFIABLE", None, "quote agrees with the claim's numbers"
        if num == "mismatch":
            return "CONTRADICTED", "code-checked", "all checks passed"
        return "CONTRADICTED", "LLM-judged", "all checks passed"
    return "UNVERIFIABLE", None, "model abstained"


MAX_CORROBORATION = 3
CORROBORATION_SIMILARITY = 60  # token_set_ratio between claim and sentence, on top of the code checks
CORROBORATION_SIMILARITY_NO_NUMBERS = 80


def _site(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    return host.removeprefix("www.")


def corroborate(claim: str, final: Verdict, main: Source, sources: dict[str, Source]) -> list[Corroboration]:
    """Sentences on OTHER websites that pass the same code checks as the main quote.

    SUPPORTED: same subject, every claimed number matches (or, with no numbers, near-identical wording and the
    same negation). CONTRADICTED: same subject and a conflicting same-kind number; claims without numbers are not
    corroborated, because "this sentence disagrees" can't be checked by code without numbers.
    Shown as extra evidence only; it never changes a verdict.
    """
    has_numbers = number_check(claim, "") != "n/a"
    if final == "CONTRADICTED" and not has_numbers:
        return []
    claim_norm = normalize_with_map(claim)[0]
    found: list[Corroboration] = []
    seen_sites = {_site(main.url)}
    for s in sources.values():
        site = _site(s.url)
        if s.sid == main.sid or site in seen_sites:
            continue
        best: tuple[float, str] | None = None
        for sent in _SENT_SPLIT.split(s.raw_text):
            sent = sent.strip()
            if not 30 <= len(sent) <= 400 or entity_check(claim, sent, "") is False or event_conflict(claim, sent):
                continue
            sim = fuzz.token_set_ratio(claim_norm, normalize_with_map(sent)[0])
            num = number_check(claim, sent)
            if final == "SUPPORTED":
                ok = (num == "match" and sim >= CORROBORATION_SIMILARITY) if has_numbers else (
                    sim >= CORROBORATION_SIMILARITY_NO_NUMBERS
                    and negation_count(normalize_with_map(sent)[0]) == negation_count(claim_norm))
            else:
                ok = num == "mismatch" and sim >= CORROBORATION_SIMILARITY
            if ok and (best is None or sim > best[0]):
                best = (sim, sent)
        if best:
            seen_sites.add(site)
            found.append(Corroboration(sid=s.sid, url=s.url, title=s.title, sentence=best[1]))
        if len(found) >= MAX_CORROBORATION:
            break
    return found


_SENT_SPLIT = re.compile(r"(?<=[.!?])\s+|\n+")


def neighbour_sentences(text: str, start: int, end: int, reach: int = 400) -> str:
    """The quote plus the one sentence before it and the one after it, from the source itself."""
    before = [x for x in _SENT_SPLIT.split(text[max(0, start - reach) : start]) if x.strip()]
    after = [x for x in _SENT_SPLIT.split(text[end : end + reach]) if x.strip()]
    return " ".join([before[-1] if before else "", text[start:end], after[0] if after else ""])


def gate(judgment: Judgment, sources: dict[str, Source], claim: str, mode: GateMode = "full") -> GateResult:
    model = judgment.verdict
    base = GateResult(model_verdict=model, final_verdict="UNVERIFIABLE", gate_passed=False, match_type="none")

    if model == "UNVERIFIABLE":
        return base.model_copy(update={"gate_passed": True, "match_type": "abstain", "reason": "model abstained"})

    src = sources.get(judgment.source_id.strip())
    if src is None:
        return base.model_copy(update={"reason": f"cited source '{judgment.source_id}' does not exist"})
    if len(judgment.quote.strip()) < MIN_QUOTE_CHARS:
        return base.model_copy(update={"source_sid": src.sid, "reason": "quote too short"})

    found = find_quote(judgment.quote, src.raw_text)
    if found.span is None:
        return base.model_copy(
            update={
                "source_sid": src.sid,
                "score": found.score,
                "reason": f"quote not found in source (best match {found.score:.0f})",
            }
        )

    start, end = found.span
    evidence = src.raw_text[start:end]
    passed = base.model_copy(
        update={
            "gate_passed": True,
            "match_type": found.match_type,
            "score": found.score,
            "source_sid": src.sid,
            "span_start": start,
            "span_end": end,
            "evidence": evidence,
        }
    )
    if mode == "existence":
        return passed.model_copy(update={"final_verdict": model, "reason": "quote exists (relevance not checked)"})

    context = src.raw_text[max(0, start - CONTEXT_CHARS) : end + CONTEXT_CHARS]
    num = number_check(claim, evidence, context)
    ent = entity_check(claim, evidence, src.title)
    if ent is False:
        # the subject is often named one sentence away ("Chandrayaan-3 ... . Its lander Vikram touched down ...").
        # Code still has to find it, in the source's own text, right next to the quote.
        ent = entity_check(claim, neighbour_sentences(src.raw_text, start, end), src.title) or False
    counter = has_conflicting_number(claim, evidence) or negation_count(normalize_with_map(evidence)[0]) > 0
    final, relevance, reason = decide(model, num, ent, counter, event_conflict(claim, evidence))
    assert not (model != final and final != "UNVERIFIABLE"), "gate must never upgrade or flip a verdict"
    return passed.model_copy(
        update={
            "corroboration": corroborate(claim, final, src, sources) if final != "UNVERIFIABLE" else [],
            "final_verdict": final,
            "num_check": num,
            "entity_check": ent,
            "relevance": relevance,
            "reason": reason,
        }
    )
