"""Event check: a quote that matches the claim's number but describes a different event.

"The Berlin Wall was built in 1989" with the quote "The Berlin Wall fell in 1989" passes the number check
(1989 == 1989) but is about the wrong event. Plain code, deliberately narrow: it fires only when the quote names
an event from a different group AND none from the claim's own group. A quote with no event words is left alone.
"""
from __future__ import annotations

import re

# Each group is one kind of event. Words in the same group count as the same event.
EVENT_GROUPS: dict[str, tuple[str, ...]] = {
    "built": ("built", "constructed", "erected", "construction began", "began construction", "raised"),
    "fell": ("fell", "fall of", "torn down", "demolished", "dismantled", "came down", "opened the border"),
    "completed": ("completed", "finished", "inaugurated", "opened to the public", "unveiled"),
    "founded": ("founded", "established", "set up", "formed", "incorporated"),
    "born": ("born", "birth"),
    "died": ("died", "death", "passed away", "killed", "assassinated"),
    "launched": ("launched", "launch", "lifted off", "blasted off"),
    "landed": ("landed", "landing", "touched down", "soft-landed", "soft-lands"),
    "won": ("won", "winning", "victory", "champions", "title"),
    "lost": ("lost", "defeated by", "runner-up", "runners-up"),
}
_PATTERNS = {g: re.compile(r"\b(?:" + "|".join(re.escape(w) for w in ws) + r")\b", re.IGNORECASE) for g, ws in EVENT_GROUPS.items()}


def events_in(text: str) -> set[str]:
    return {g for g, rx in _PATTERNS.items() if rx.search(text)}


def event_conflict(claim: str, evidence: str) -> bool:
    """True if the claim names an event and the quote names only other events."""
    claimed = events_in(claim)
    if not claimed:
        return False
    quoted = events_in(evidence)
    return bool(quoted) and not (quoted & claimed)
