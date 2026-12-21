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
    def __init__(self, deps: Deps, session_id: str) -> None:
        self.d = deps
        self.sid = session_id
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
            except Exception as exc:  # noqa: BLE001 - any failure becomes an honest ERROR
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
        except Exception as exc:  # noqa: BLE001
            log.exception("extraction failed for segment %s", seg["id"])
            await bus.emit(self.sid, "segment_error", {"segment_id": seg["id"], "error": _err(exc)})
            claims = []
        for c in claims:
            cid = db.add_claim(self.sid, seg["id"], c.text, cache_key(c.text), c.type, c.speaker)
            await self.emit_claim(cid)
            if c.type == "factual":
                self.tasks.append(asyncio.create_task(self.check(cid, c.text)))

    async def process_segments(self, segs: list[Seg]) -> None:
        context: list[str] = []
        for idx, s in enumerate(segs):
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
    except Exception as exc:  # noqa: BLE001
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
    except Exception as exc:  # noqa: BLE001
        log.exception("session %s failed", session_id)
        await r.fail(exc)
