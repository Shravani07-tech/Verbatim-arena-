"""Entity anchor check: the evidence must mention at least one named thing from the claim.

Plain deterministic code. No LLM calls. This is an approximate check and is
documented as such in the README.
"""
from __future__ import annotations

import re
import unicodedata

from rapidfuzz import fuzz

from app.pipeline.normalize import normalize

STOP = frozenset(
    ["a", "an", "the", "in", "on", "at", "of", "for", "to", "by", "from", "with", "and", "or", "but", "as", "is", "are", "was", "were", "be", "been", "it", "its", "this", "that", "these", "those", "there", "their", "they", "he", "she", "we", "you", "i", "his", "her", "our", "my", "your", "according", "after", "before", "during", "since", "while", "when", "if", "though", "although", "however", "also", "about", "over", "under", "than", "more", "most", "less", "some", "many", "all", "every", "each", "both", "no", "not", "yes", "today", "yesterday", "tomorrow", "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "celsius", "fahrenheit", "kelvin"]  # units are not subjects
)
# common sentence-start subjects that are not names
GENERIC = frozenset(
    ["scientists", "researchers", "studies", "study", "experts", "people", "humans", "children", "doctors", "women", "men", "water", "research", "data", "reports", "report", "most", "nearly", "around", "almost", "every", "global", "world", "earth", "sun", "moon", "government"]
)
CONNECTORS = frozenset({"of", "the", "and", "de", "for", "&"})

_TOKEN = re.compile(r"[^\s,;:()\[\]\"!?]+")
_ACRONYM = re.compile(r"(?:[A-Z]{2,}[0-9]*(?:-[0-9]+)?|[A-Z](?:\.[A-Z])+\.?|[A-Z]+[0-9]+[A-Z]*)")
_POSSESSIVE = re.compile(r"['\u2019]s?$")


def _clean(tok: str) -> tuple[str, bool]:
    """Strip trailing punctuation and possessives. Returns (word, had_possessive)."""
    tok = unicodedata.normalize("NFKC", tok)
    had_pos = bool(re.search(r"['\u2019]s$", tok))
    tok = _POSSESSIVE.sub("", tok)
    if not _ACRONYM.fullmatch(tok):
        tok = tok.rstrip(".'\u2019-")
    return tok, had_pos


def is_acronym(word: str) -> bool:
    return bool(_ACRONYM.fullmatch(word))


def _is_cap(word: str) -> bool:
    return len(word) >= 2 and word[0].isupper() and word.lower() not in STOP


def proper_nouns(claim: str) -> list[str]:
    """Capitalized word runs and acronyms.

    The first word of the sentence counts only when it is clearly a name: an
    acronym, a possessive ("India's GDP") or part of a run ("New Delhi ...").
    """
    toks = [_clean(t) for t in _TOKEN.findall(claim)]
    ents: list[str] = []
    first_word = ""
    run: list[str] = []

    def flush() -> None:
        while run and run[-1].lower() in CONNECTORS:
            run.pop()
        if run:
            ents.append(" ".join(run))
        run.clear()

    for i, (w, had_pos) in enumerate(toks):
        if not w:
            flush()
            continue
        if is_acronym(w):
            flush()
            if not re.fullmatch(r"FY\d+", w):  # fiscal years are numbers, not names
                ents.append(w)
            continue
        if _is_cap(w):
            if i == 0 and not had_pos and not re.search(r"\d", w):  # "Chandrayaan-3" is a name even first
                nxt = toks[1][0] if len(toks) > 1 else ""
                if not (_is_cap(nxt) and not is_acronym(nxt)):
                    first_word = w
                    continue
            run.append(w)
            if had_pos:
                flush()
        elif run and w.lower() in CONNECTORS and i + 1 < len(toks) and _is_cap(toks[i + 1][0]):
            run.append(w.lower())
        else:
            flush()
    flush()
    # "Saturn has 95 moons": with no other name, the first word is the subject
    if not ents and first_word and first_word.lower() not in GENERIC:
        ents.append(first_word)
    seen: set[str] = set()
    return [e for e in ents if not (e in seen or seen.add(e))]


def _present(ent: str, hay_norm: str, hay_raw: str) -> bool:
    if is_acronym(ent):
        # case-sensitive whole word, so "US" does not match "us" or "thus"
        bare = ent.replace(".", "")
        return re.search(rf"(?<![A-Za-z]){re.escape(bare)}(?![a-z])", hay_raw.replace(".", "")) is not None
    e = normalize(ent)
    if re.search(rf"\b{re.escape(e)}\b", hay_norm):
        return True
    # "Narendra Modi" is anchored by "Modi"; "India" by "Indian"
    parts = [p for p in e.split() if len(p) >= 4 and p not in STOP]
    if any(re.search(rf"\b{re.escape(p)}", hay_norm) for p in parts):
        return True
    return len(e) >= 5 and fuzz.partial_ratio(e, hay_norm) >= 90


def entity_check(claim: str, evidence: str, title: str = "") -> bool | None:
    """True if anchored, False if not, None if the claim names nothing (check skipped)."""
    ents = proper_nouns(claim)
    if not ents:
        return None
    hay_raw = unicodedata.normalize("NFKC", f"{evidence} {title}")
    hay_norm = normalize(hay_raw)
    return any(_present(e, hay_norm, hay_raw) for e in ents)
