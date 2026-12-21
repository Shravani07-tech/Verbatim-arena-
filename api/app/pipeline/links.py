"""Turn a link into text to check: a news article (via Tavily extract) or a YouTube video (via its captions)."""
from __future__ import annotations

import asyncio
import re
from typing import Protocol
from urllib.parse import parse_qs, urlparse

from app.clients.base import TranscriptPiece
from app.pipeline.ingest import Seg, group_pieces, split_transcript
from app.pipeline.retrieve import clean_text

# Articles are checked from the top; a long page would use a whole day's free LLM quota.
MAX_ARTICLE_CHARS = 3_000
MAX_VIDEO_SECONDS = 15 * 60

_YT_HOSTS = {"youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "youtube-nocookie.com"}
_YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


class Extractor(Protocol):
    async def extract(self, url: str) -> tuple[str, str]: ...


class LinkError(ValueError):
    """A link that can't be checked, with a message written for the user."""


def youtube_id(url: str) -> str | None:
    u = urlparse(url)
    host = (u.hostname or "").lower().removeprefix("www.")
    if host not in _YT_HOSTS:
        return None
    if host == "youtu.be":
        vid = u.path.strip("/").split("/")[0]
    elif u.path == "/watch":
        vid = (parse_qs(u.query).get("v") or [""])[0]
    else:
        parts = [p for p in u.path.split("/") if p]
        vid = parts[1] if len(parts) >= 2 and parts[0] in ("shorts", "embed", "live", "v") else ""
    return vid if _YT_ID.fullmatch(vid) else None


def check_url(url: str) -> str:
    u = urlparse(url.strip())
    if u.scheme not in ("http", "https") or not u.hostname or "." not in u.hostname:
        raise LinkError("enter a full web address starting with http:// or https://")
    host = u.hostname.lower()
    if host in ("localhost",) or host.endswith((".local", ".internal")) or re.fullmatch(r"[\d.]+|\[[0-9a-f:]+\]", host):
        raise LinkError("only public web pages can be checked")
    return url.strip()


def _fetch_youtube(video_id: str) -> list[TranscriptPiece]:
    from youtube_transcript_api import YouTubeTranscriptApi
    from youtube_transcript_api._errors import (
        IpBlocked,
        NoTranscriptFound,
        RequestBlocked,
        TranscriptsDisabled,
        VideoUnavailable,
    )

    try:
        fetched = YouTubeTranscriptApi().fetch(video_id, languages=["en", "en-US", "en-GB", "hi"])
    except (TranscriptsDisabled, NoTranscriptFound) as exc:
        raise LinkError("this video has no captions in English, so there is nothing to read") from exc
    except VideoUnavailable as exc:
        raise LinkError("this video is private, removed or unavailable") from exc
    except (IpBlocked, RequestBlocked) as exc:
        raise LinkError("YouTube refused the caption request from this server; download the audio and upload it") from exc
    out: list[TranscriptPiece] = []
    for s in fetched:
        if s.start > MAX_VIDEO_SECONDS:
            break
        text = re.sub(r"\[[^\]]*\]|\s+", " ", s.text).strip()  # drop [Music], [Applause]
        if text:
            out.append(TranscriptPiece(start=s.start, end=s.start + s.duration, text=text))
    if not out:
        raise LinkError("the captions of this video are empty")
    return out


def _first_chars(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    cut = text[:limit]
    end = max(cut.rfind(". "), cut.rfind("\n"))
    return cut[: end + 1] if end > limit // 2 else cut


async def segments_from_link(url: str, extractor: Extractor) -> tuple[str, str, list[Seg]]:
    """Returns (kind, title, segments). kind is "youtube" or "article"."""
    url = check_url(url)
    vid = youtube_id(url)
    if vid:
        pieces = await asyncio.to_thread(_fetch_youtube, vid)
        return "youtube", "", group_pieces(pieces)
    title, raw = await extractor.extract(url)
    text = _first_chars(clean_text(raw), MAX_ARTICLE_CHARS)
    segs = split_transcript(text)
    if not segs:
        raise LinkError("couldn't find any sentences on that page")
    return "article", title, segs
