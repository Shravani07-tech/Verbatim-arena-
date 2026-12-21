"""Text normalization that remembers where every character came from.

The gate matches quotes on normalized text, but the UI highlights the *original*
source text. Normalizing changes lengths (NFKC, whitespace collapse), so offsets
found in normalized text must be mapped back through ``index_map``.
"""
from __future__ import annotations

import re
import unicodedata

_TRANSLATE = {ord(c): "'" for c in "\u2018\u2019\u201a\u201b\u2032`\u00b4"}
_TRANSLATE |= {ord(c): '"' for c in "\u201c\u201d\u201e\u201f\u2033\u00ab\u00bb"}
_TRANSLATE |= {ord(c): "-" for c in "\u2010\u2011\u2012\u2013\u2014\u2015\u2212"}
_DROP = frozenset("\u00ad\u200b\u200c\u200d\u2060\ufeff")


def normalize_with_map(text: str) -> tuple[str, list[int]]:
    """Return (normalized, index_map) where index_map[i] is the original index of char i."""
    out: list[str] = []
    index_map: list[int] = []
    prev_space = True  # also strips leading whitespace
    for i, ch in enumerate(text):
        if ch in _DROP:
            continue
        for c in unicodedata.normalize("NFKC", ch).translate(_TRANSLATE).lower():
            if c.isspace():
                if prev_space:
                    continue
                c = " "
                prev_space = True
            else:
                prev_space = False
            out.append(c)
            index_map.append(i)
    if out and out[-1] == " ":
        out.pop()
        index_map.pop()
    return "".join(out), index_map


def normalize(text: str) -> str:
    return normalize_with_map(text)[0]


def to_original_span(index_map: list[int], start: int, end: int) -> tuple[int, int]:
    """Map a [start, end) span in normalized text back to the original text."""
    return index_map[start], index_map[end - 1] + 1


def _keep_loose(s: str, i: int) -> bool:
    c = s[i]
    if c.isalnum() or c == " ":
        return True
    # keep '.' and ',' inside numbers so 8.2 never collapses into 82
    return c in ".," and 0 < i < len(s) - 1 and s[i - 1].isdigit() and s[i + 1].isdigit()


def loosen_with_map(norm: str, index_map: list[int]) -> tuple[str, list[int]]:
    """Drop punctuation (except inside numbers) from already-normalized text, keeping the map."""
    out: list[str] = []
    out_map: list[int] = []
    prev_space = True
    for i, c in enumerate(norm):
        if c == "'":  # "World's" and "Worlds" compare equal
            continue
        if not _keep_loose(norm, i):
            c = " "
        if c == " ":
            if prev_space:
                continue
            prev_space = True
        else:
            prev_space = False
        out.append(c)
        out_map.append(index_map[i])
    if out and out[-1] == " ":
        out.pop()
        out_map.pop()
    return "".join(out), out_map


NEGATIONS = frozenset({"not", "no", "never", "none", "nor", "neither", "without", "cannot", "nobody", "nothing"})
_WORD = re.compile(r"[a-z]+(?:'[a-z]+)?")


def negation_count(norm: str) -> int:
    words = _WORD.findall(norm)
    return sum(1 for w in words if w in NEGATIONS or w.endswith("n't"))
