"""Source credibility, from the web address alone. Plain rules, no LLM.

Used to put the most credible pages first (the judge reads S1 first) and to label evidence in the UI.
A label is a hint about the kind of site, never a verdict on a page's truth.
"""
from __future__ import annotations

from typing import Literal
from urllib.parse import urlparse

Tier = Literal["official", "research", "news", "reference", "other"]

OFFICIAL_SUFFIXES = (".gov", ".gov.in", ".nic.in", ".gov.uk", ".gov.au", ".gc.ca", ".mil", ".europa.eu", ".int")
OFFICIAL_DOMAINS = (
    "un.org", "who.int", "worldbank.org", "imf.org", "oecd.org", "ipcc.ch", "nasa.gov", "isro.gov.in", "esa.int",
    "rbi.org.in", "pib.gov.in", "census.gov", "ons.gov.uk", "data.gov.in", "iea.org", "noaa.gov", "unesco.org",
)
RESEARCH_SUFFIXES = (".edu", ".ac.uk", ".ac.in", ".edu.au", ".ac.jp")
RESEARCH_DOMAINS = (
    "nature.com", "science.org", "sciencedirect.com", "ncbi.nlm.nih.gov", "nih.gov", "thelancet.com", "nejm.org",
    "pnas.org", "springer.com", "wiley.com", "arxiv.org", "jstor.org", "pewresearch.org", "ourworldindata.org",
)
NEWS_DOMAINS = (
    "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "theguardian.com", "nytimes.com", "washingtonpost.com",
    "economist.com", "ft.com", "bloomberg.com", "npr.org", "aljazeera.com", "thehindu.com", "indianexpress.com",
    "hindustantimes.com", "ndtv.com", "livemint.com", "timesofindia.indiatimes.com", "cnn.com", "nationalgeographic.com",
    "scientificamerican.com", "newscientist.com", "space.com", "cnbc.com", "wsj.com", "theprint.in", "scroll.in",
)
REFERENCE_DOMAINS = ("wikipedia.org", "britannica.com", "history.com", "worldatlas.com", "statista.com")

RANK: dict[Tier, int] = {"official": 0, "research": 1, "news": 2, "reference": 3, "other": 4}
LABEL: dict[Tier, str] = {"official": "Official", "research": "Research", "news": "News", "reference": "Reference", "other": ""}


def _host(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    return host.removeprefix("www.")


def _matches(host: str, domains: tuple[str, ...]) -> bool:
    return any(host == d or host.endswith("." + d) for d in domains)


def tier(url: str) -> Tier:
    host = _host(url)
    if not host:
        return "other"
    if host.endswith(OFFICIAL_SUFFIXES) or _matches(host, OFFICIAL_DOMAINS):
        return "official"
    if host.endswith(RESEARCH_SUFFIXES) or _matches(host, RESEARCH_DOMAINS):
        return "research"
    if _matches(host, NEWS_DOMAINS):
        return "news"
    if _matches(host, REFERENCE_DOMAINS):
        return "reference"
    return "other"


def rank_key(url: str) -> int:
    return RANK[tier(url)]
