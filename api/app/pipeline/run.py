"""Pipeline runner: one background task per session.

segments are extracted in order (each sees the previous two as context); claim
checks run concurrently under a semaphore to stay inside API rate limits. Any
failure marks that claim ERROR. Nothing is ever filled in with a made-up verdict.
"""
from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass

from app.clients.base import LLMClient, SearchClient, SpeechClient
from app.db import Database
from app.events import EventBus
from app.pipeline.cache import cache_key, find_cached
from app.pipeline.check import check_claim
from app.pipeline.extract import extract_claims
from app.pipeline.ingest import Seg, group_pieces, split_transcript

log = logging.getLogger(__name__)
CONCURRENCY = 3


@dataclass
class Deps:
    db: Database
    bus: EventBus
    llm: LLMClient
    search: SearchClient
    speech: SpeechClient


def _err(exc: BaseException) -> str:
    return f"{type(exc).__name__}: {exc}"[:300]


class SessionRunner:
    def __init__(self, deps: Deps, session_id: str, max_claims: int | None = None) -> None:
        self.d = deps
        self.sid = session_id
        self.max_claims = max_claims  # stop after this many factual claims (links: protects the free quota)
        self.factual = 0
        self.sem = asyncio.Semaphore(CONCURRENCY)
        self.tasks: list[asyncio.Task[None]] = []
        self.cache_lock = asyncio.Lock()

    async def emit_claim(self, claim_id: str, type_: str = "claim") -> None:
        await self.d.bus.emit(self.sid, type_, self.d.db.claim_view(claim_id), claim_id)

    async def check(self, claim_id: str, text: str) -> None:
        db = self.d.db
        async with self.sem:
            try:
                t0 = time.perf_counter()
                async with self.cache_lock:
                    hit = find_cached(text, db.cache_entries())
                cached = db.get_judgment_and_result(hit) if hit else None
                if cached is not None and hit is not None:
                    judgment, result = cached
                    sources = db.get_sources(hit)
                    db.save_sources(claim_id, sources)
                    db.save_verdict(claim_id, judgment, result, cached=True,
                                    latency_ms=int((time.perf_counter() - t0) * 1000))
                else:
                    out = await check_claim(text, self.d.llm, self.d.search)
                    db.save_sources(claim_id, out.sources)
                    db.save_verdict(claim_id, out.judgment, out.result, cached=False, latency_ms=out.latency_ms)
                    async with self.cache_lock:
                        db.cache_put(cache_key(text), claim_id)
            except Exception as exc:
                log.exception("claim %s failed", claim_id)
                db.set_claim_status(claim_id, "error", _err(exc))
            await self.emit_claim(claim_id, "verdict")

    async def process_segment(self, idx: int, s: Seg, context: list[str]) -> None:
        """Store one segment, extract its claims, and start checking them (checks run in the background)."""
        db, bus = self.d.db, self.d.bus
        seg = db.add_segment(self.sid, idx, s.text, s.start_s, s.end_s, s.speaker)
        await bus.emit(self.sid, "segment", seg)
        try:
            claims = await extract_claims(s.text, context, self.d.llm, speaker=s.speaker)
        except Exception as exc:
            log.exception("extraction failed for segment %s", seg["id"])
            await bus.emit(self.sid, "segment_error", {"segment_id": seg["id"], "error": _err(exc)})
            claims = []
        for c in claims:
            if self.full:
                break
            cid = db.add_claim(self.sid, seg["id"], c.text, cache_key(c.text), c.type, c.speaker)
            await self.emit_claim(cid)
            if c.type == "factual":
                self.factual += 1
                self.tasks.append(asyncio.create_task(self.check(cid, c.text)))

    @property
    def full(self) -> bool:
        return self.max_claims is not None and self.factual >= self.max_claims

    async def process_segments(self, segs: list[Seg]) -> None:
        context: list[str] = []
        for idx, s in enumerate(segs):
            if self.full:
                break
            await self.process_segment(idx, s, context)
            context.append(s.text)

    async def finish(self) -> None:
        if self.tasks:
            await asyncio.gather(*self.tasks)
        self.d.db.set_session(self.sid, status="done")
        await self.d.bus.emit(self.sid, "done", {"session_id": self.sid})

    async def fail(self, exc: BaseException) -> None:
        # let checks already started finish (each ends as a verdict or an honest ERROR); never leave them "checking"
        if self.tasks:
            await asyncio.gather(*self.tasks, return_exceptions=True)
        self.d.db.set_session(self.sid, status="error", error=_err(exc))
        await self.d.bus.emit(self.sid, "error", {"error": _err(exc)})


async def run_transcript(deps: Deps, session_id: str, text: str) -> None:
    r = SessionRunner(deps, session_id)
    deps.db.set_session(session_id, status="running", source_type="transcript")
    try:
        await r.process_segments(split_transcript(text))
        await r.finish()
    except Exception as exc:
        log.exception("session %s failed", session_id)
        await r.fail(exc)


async def run_audio(deps: Deps, session_id: str, filename: str, data: bytes) -> None:
    r = SessionRunner(deps, session_id)
    deps.db.set_session(session_id, status="transcribing", source_type="audio")
    try:
        await deps.bus.emit(session_id, "status", {"status": "transcribing"})
        pieces = await deps.speech.transcribe(filename, data)
        if not pieces:
            raise ValueError("no speech found in the audio")
        deps.db.set_session(session_id, status="running")
        await deps.bus.emit(session_id, "status", {"status": "running"})
        await r.process_segments(group_pieces(pieces))
        await r.finish()
    except Exception as exc:
        log.exception("session %s failed", session_id)
        await r.fail(exc)


# Whisper invents these on silence or noise; a live chunk of nothing but this is dropped.
_SILENCE_PHRASES = frozenset(["thank you", "thanks for watching", "thank you for watching", "you", "bye", "okay"])
LIVE_CONTEXT_SEGMENTS = 4


def _is_noise(text: str) -> bool:
    t = text.strip().lower().strip(".!?, ")
    return len(t) < 3 or t in _SILENCE_PHRASES


class LiveRun:
    """A live session: the browser sends short, complete audio files one after another.

    Chunks are transcribed and checked in the order they arrive (one at a time, so segment order and speaker
    context hold); claim checks still run in the background. finish() waits for everything, then ends the session.
    """

    def __init__(self, deps: Deps, session_id: str) -> None:
        self.d = deps
        self.sid = session_id
        self.r = SessionRunner(deps, session_id)
        self.lock = asyncio.Lock()
        self.idx = 0
        self.context: list[str] = []
        self.finished = False

    async def add_chunk(self, filename: str, data: bytes, offset_s: float) -> None:
        async with self.lock:
            if self.finished:
                return
            try:
                pieces = await self.d.speech.transcribe(filename, data)
            except Exception as exc:
                log.exception("live chunk failed in session %s", self.sid)
                await self.d.bus.emit(self.sid, "segment_error", {"segment_id": None, "error": _err(exc)})
                return
            for seg in group_pieces(pieces):
                if _is_noise(seg.text):
                    continue
                if seg.start_s is not None:
                    seg.start_s += offset_s
                if seg.end_s is not None:
                    seg.end_s += offset_s
                await self.r.process_segment(self.idx, seg, self.context[-LIVE_CONTEXT_SEGMENTS:])
                self.context.append(seg.text)
                self.idx += 1

    async def finish(self) -> None:
        async with self.lock:
            if self.finished:
                return
            self.finished = True
            await self.r.finish()


MAX_LINK_CLAIMS = 12


async def run_link(deps: Deps, session_id: str, url: str) -> None:
    from app.pipeline.links import segments_from_link

    r = SessionRunner(deps, session_id, max_claims=MAX_LINK_CLAIMS)
    deps.db.set_session(session_id, status="reading", source_type="link", meta={"url": url})
    try:
        await deps.bus.emit(session_id, "status", {"status": "reading"})
        kind, title, segs = await segments_from_link(url, deps.search)
        deps.db.set_session(session_id, status="running", meta={"url": url, "kind": kind, "page_title": title})
        await deps.bus.emit(session_id, "status", {"status": "running"})
        await r.process_segments(segs)
        if r.full:
            deps.db.set_session(session_id, meta={"url": url, "kind": kind, "page_title": title,
                                                  "claim_limit": MAX_LINK_CLAIMS})
        await r.finish()
    except Exception as exc:
        log.exception("session %s failed", session_id)
        await r.fail(exc)
