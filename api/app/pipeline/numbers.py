"""Number check: if the claim states numbers, the evidence must state the same ones.

Plain deterministic code. No LLM calls.
"""
from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass
from typing import Literal

Kind = Literal["percent", "year", "money", "plain"]

SCALE: dict[str, float] = {
    "thousand": 1e3,
    "million": 1e6, "mn": 1e6,
    "billion": 1e9, "bn": 1e9,
    "trillion": 1e12, "tn": 1e12,
    "lakh": 1e5, "lakhs": 1e5,
    "crore": 1e7, "crores": 1e7,
}

_CUR = r"(?P<cur>[$\u20b9\u20ac\u00a3\u00a5]|\b(?:rs\.?|inr|usd|us\$|eur|gbp)\s?)"
_NUM = r"(?P<num>\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)"
_SCALES = r"(?P<scale>(?:\s*(?:thousand|million|billion|trillion|lakhs?|crores?|bn|mn|tn)\b)*)"
_PCT = r"(?P<pct>\s*%|\s*per\s?cent\b|\s*pct\b)?"
_MONEY_WORD = r"(?P<mw>\s*(?:dollars|rupees|euros|pounds)\b)?"

# Units, converted to one base per dimension before comparing ("299,792 km/s" == "299,792,458 m/s").
# Longest spellings first so "km/s" wins over "km".
_PER_S = r"(?:/\s?s(?:ec)?|\s?per\s?second|ps)"
_PER_H = r"(?:/\s?h(?:r|our)?|\s?per\s?hour|ph)"
UNITS: list[tuple[str, str, float]] = [
    (rf"(?:km|kilomet(?:er|re)s?){_PER_S}", "speed", 1000.0),
    (rf"(?:m|met(?:er|re)s?){_PER_S}", "speed", 1.0),
    (rf"(?:km|kilomet(?:er|re)s?){_PER_H}|kmph", "speed", 1000 / 3600),
    (rf"(?:mi|miles?){_PER_H}|mph", "speed", 1609.344 / 3600),
    (r"km|kilomet(?:er|re)s?", "length", 1000.0),
    (r"cm|centimet(?:er|re)s?", "length", 0.01),
    (r"mm|millimet(?:er|re)s?", "length", 0.001),
    (r"met(?:er|re)s?|m", "length", 1.0),
    (r"mi|miles?", "length", 1609.344),
    (r"ft|feet|foot", "length", 0.3048),
    (r"kg|kilo(?:gram)?s?", "mass", 1000.0),
    (r"g|grams?", "mass", 1.0),
    (r"tonnes?|metric\s+tons?", "mass", 1e6),
    (r"lbs?|pounds?", "mass", 453.59237),
    (r"(?:\u00b0\s?|degrees?\s+)c(?:elsius)?", "tempC", 1.0),
    (r"(?:\u00b0\s?|degrees?\s+)f(?:ahrenheit)?", "tempF", 1.0),
    (r"km2|sq(?:uare)?\.?\s?(?:km|kilomet(?:er|re)s?)", "area", 1e6),
]
_UNIT = r"(?P<unit>\s*(?:" + "|".join(f"(?:{u})" for u, _, _ in UNITS) + r")(?![A-Za-z0-9]))?"
_UNIT_RES = [(re.compile(rf"\s*(?:{u})$", re.IGNORECASE), dim, f) for u, dim, f in UNITS]
NUM_RE = re.compile(rf"{_CUR}?(?<![\w.])(?<![A-Za-z]-){_NUM}(?![\d]){_SCALES}{_PCT}{_MONEY_WORD}{_UNIT}", re.IGNORECASE)

# FY24, FY 2023-24, FY2024 -> the fiscal year's end year
FY_RE = re.compile(r"\bFY\s?'?(\d{4}|\d{2})(?:\s?[-/]\s?(\d{2,4}))?\b", re.IGNORECASE)
# 2023-24 -> 2023 and 2024
RANGE_RE = re.compile(r"(?<![\d.,])(1[5-9]\d\d|20\d\d)\s?-\s?(\d{2})(?![\d%])")


@dataclass(frozen=True)
class Num:
    value: float
    kind: Kind
    decimals: int = 0
    scale: float = 1.0
    raw: str = ""
    dim: str = ""  # physical dimension after unit conversion ("length", "speed", ...); "" if no unit
    factor: float = 1.0  # multiply value by this for base units


def _unit(text: str) -> tuple[str, float]:
    for rx, dim, f in _UNIT_RES:
        if rx.fullmatch(text):
            return dim, f
    return "", 1.0


def base(n: Num) -> float:
    """Value in the dimension's base unit. Temperatures go to Celsius."""
    if n.dim == "tempF":
        return (n.value - 32) * 5 / 9
    return n.value * n.factor


def _dim(n: Num) -> str:
    return "temp" if n.dim in ("tempC", "tempF") else n.dim


def _year(two_or_four: str) -> int:
    y = int(two_or_four)
    return 2000 + y if y < 100 else y


def _prep(s: str) -> str:
    s = unicodedata.normalize("NFKC", s)
    return re.sub("[\u2010-\u2015\u2212]", "-", s)


def extract_numbers(text: str) -> list[Num]:
    s = _prep(text)
    found: list[Num] = []

    def mask(m: re.Match[str]) -> str:
        return " " * (m.end() - m.start())

    for m in FY_RE.finditer(s):
        found.append(Num(float(_year(m.group(2) or m.group(1))), "year", raw=m.group(0)))
    s = FY_RE.sub(mask, s)
    for m in RANGE_RE.finditer(s):
        start = int(m.group(1))
        end = (start // 100) * 100 + int(m.group(2))
        found += [Num(float(start), "year", raw=m.group(0)), Num(float(end), "year", raw=m.group(0))]
    s = RANGE_RE.sub(mask, s)

    for m in NUM_RE.finditer(s):
        num = m.group("num")
        scale = math.prod(SCALE[w.lower()] for w in re.findall(r"[a-z]+", m.group("scale"), re.IGNORECASE))
        value = float(num.replace(",", "")) * scale
        decimals = len(num.split(".")[1]) if "." in num else 0
        if m.group("pct"):
            kind: Kind = "percent"
        elif m.group("cur") or m.group("mw"):
            kind = "money"
        elif scale == 1 and "," not in num and "." not in num and 1500 <= value <= 2100:
            kind = "year"
        else:
            kind = "plain"
        unit = (m.group("unit") or "").strip()
        if kind == "money" and unit.lower() == "m":  # "$5m" is five million, not five metres
            value, scale, dim, factor = value * 1e6, scale * 1e6, "", 1.0
        else:
            dim, factor = _unit(unit) if unit and kind == "plain" else ("", 1.0)
        found.append(Num(value, kind, decimals, scale, m.group(0).strip(), dim, factor))
    return found


def comparable(a: Num, b: Num) -> bool:
    """Same kind of number. Money and plain numbers compare ("$12 billion" vs "12 billion").
    Two numbers with units compare only if the units measure the same thing (a length never matches a speed)."""
    if a.dim and b.dim and _dim(a) != _dim(b):
        return False
    return a.kind == b.kind or {a.kind, b.kind} == {"money", "plain"}


def same(claim_num: Num, ev_num: Num) -> bool:
    a, b = claim_num, ev_num
    if not comparable(a, b):
        return False
    if a.kind == "year" or b.kind == "year":
        return a.value == b.value
    if a.dim and b.dim:  # both have units: compare in base units, at 1% or the claim's precision
        x, y = base(a), base(b)
        if abs(x - y) <= 0.01 * max(abs(x), abs(y), 1e-9):
            return True
        step = a.scale * a.factor * 10 ** (-a.decimals)
        return a.dim not in ("tempC", "tempF") and math.floor(x / step + 0.5) == math.floor(y / step + 0.5)
    if abs(a.value - b.value) <= 0.01 * max(abs(a.value), abs(b.value), 1e-9):
        return True
    # rounding: a claim of "1.4 billion" matches 1,428,627,663 at the claim's own precision
    unit = a.scale * 10 ** (-a.decimals)
    return math.floor(a.value / unit + 0.5) == math.floor(b.value / unit + 0.5)


def number_check(claim: str, evidence: str, context: str = "") -> Literal["match", "mismatch", "absent", "n/a"]:
    """Check each claimed number on its own.

    match    every claimed number appears in the evidence (a year may also come from nearby context)
    mismatch some claimed number has a same-kind number in the evidence, but none equal to it
    absent   some claimed number has nothing comparable in the evidence
    n/a      the claim has no numbers
    """
    claimed = extract_numbers(claim)
    if not claimed:
        return "n/a"
    ev = extract_numbers(evidence)
    ctx = extract_numbers(context) if context else []
    statuses: list[str] = []
    for x in claimed:
        if any(same(x, y) for y in ev):
            statuses.append("match")
        elif any(comparable(x, y) for y in ev):
            statuses.append("mismatch")
        elif x.kind == "year" and any(same(x, y) for y in ctx):
            statuses.append("match")
        else:
            statuses.append("absent")
    if "mismatch" in statuses:
        return "mismatch"
    if "absent" in statuses:
        return "absent"
    return "match"


def has_conflicting_number(claim: str, evidence: str) -> bool:
    """True if the evidence states a same-kind figure that differs from every claimed one of that kind."""
    claimed = extract_numbers(claim)
    return any(
        comparable(x, y) and not any(same(c, y) for c in claimed if comparable(c, y))
        for y in extract_numbers(evidence)
        for x in claimed
    )
