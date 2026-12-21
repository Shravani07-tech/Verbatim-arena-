"""FastAPI app: sessions, uploads, the SSE event stream and the pipeline launcher."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Coroutine
from contextlib import asynccontextmanager
from typing import Annotated, Any

from fastapi import (
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.config import get_settings
from app.db import Database
from app.events import EventBus
from app.pipeline.arena import run_arena
from app.pipeline.links import LinkError, check_url
from app.pipeline.run import Deps, LiveRun, run_audio, run_link, run_transcript

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("verbatim")

MAX_AUDIO_BYTES = 25 * 1024 * 1024  # the usual Whisper-style upload limit
AUDIO_TYPES = (".mp3", ".wav", ".m4a", ".webm", ".ogg", ".mp4", ".flac", ".mpeg", ".mpga")


def build_deps() -> Deps:
    from app.clients.llm_client import ChatClient
    from app.clients.speech_client import NoSpeech, WhisperClient
    from app.clients.tavily_client import TavilyClient

    s = get_settings()
    speech = WhisperClient(s.stt_base_url, s.stt_api_key, s.stt_model) if s.speech_configured else NoSpeech()
    return Deps(db=Database(s.database_path), bus=EventBus(), llm=ChatClient(s.providers()),
                search=TavilyClient(s.tavily_api_key), speech=speech)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if not hasattr(app.state, "deps"):
        app.state.deps = build_deps()
    app.state.tasks = set()
    app.state.live = {}
    yield
    for t in app.state.tasks:
        t.cancel()


app = FastAPI(title="VerbatimAI API", version="0.2.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class NewSession(BaseModel):
    title: str = Field(default="Untitled session", max_length=200)


class TranscriptIn(BaseModel):
    text: str = Field(min_length=10, max_length=30_000)


def deps(request: Request) -> Deps:
    return request.app.state.deps


def require_keys(request: Request) -> None:
    if getattr(request.app.state, "skip_key_check", False):
        return
    if not get_settings().keys_configured:
        raise HTTPException(
            503, "API keys missing: set OPENROUTER_API_KEY or NVIDIA_API_KEY, and TAVILY_API_KEY, in .env, then restart the API.")


def require_speech(request: Request) -> None:
    if getattr(request.app.state, "skip_key_check", False):
        return
    if not get_settings().speech_configured:
        raise HTTPException(503, "Speech-to-text isn't set up on this server, so audio can't be checked. Paste a transcript or a link instead.")


def require_session(request: Request, session_id: str) -> dict[str, Any]:
    row = deps(request).db.get_session_row(session_id)
    if row is None:
        raise HTTPException(404, "session not found")
    return row


def start_once(request: Request, session_id: str, row: dict[str, Any], coro: Coroutine[Any, Any, None]) -> None:
    if row["status"] != "created":
        coro.close()
        raise HTTPException(409, f"session already {row['status']}")
    deps(request).db.set_session(session_id, status="queued")
    task = asyncio.create_task(coro)
    request.app.state.tasks.add(task)
    task.add_done_callback(request.app.state.tasks.discard)


@app.get("/health")
def health() -> dict[str, object]:
    s = get_settings()
    providers = [p for p in s.providers() if p.api_key]
    return {
        "status": "ok",
        "keys_configured": s.keys_configured,
        "speech_configured": s.speech_configured,
        "llm_model": providers[0].models[0] if providers else "",
        "llm_providers": [p.name for p in providers],
        "stt_model": s.stt_model if s.speech_configured else "",
    }


@app.post("/sessions", status_code=201)
def create_session(body: NewSession, request: Request) -> dict[str, str]:
    return {"id": deps(request).db.create_session(body.title.strip() or "Untitled session")}


@app.get("/sessions")
def list_sessions(request: Request) -> list[dict[str, Any]]:
    return deps(request).db.list_sessions()


@app.get("/sessions/{session_id}")
def get_session(session_id: str, request: Request) -> dict[str, Any]:
    view = deps(request).db.session_view(session_id)
    if view is None:
        raise HTTPException(404, "session not found")
    return view


@app.post("/sessions/{session_id}/transcript", status_code=202)
async def post_transcript(session_id: str, body: TranscriptIn, request: Request) -> dict[str, str]:
    require_keys(request)
    row = require_session(request, session_id)
    start_once(request, session_id, row, run_transcript(deps(request), session_id, body.text))
    return {"status": "queued"}


@app.post("/sessions/{session_id}/audio", status_code=202)
async def post_audio(session_id: str, request: Request, file: Annotated[UploadFile, File()]) -> dict[str, str]:
    require_keys(request)
    require_speech(request)
    row = require_session(request, session_id)
    name, data = await read_audio(file, "audio.webm")
    if not data:
        raise HTTPException(400, "empty audio file")
    start_once(request, session_id, row, run_audio(deps(request), session_id, name, data))
    return {"status": "queued"}


async def read_audio(file: UploadFile, default_name: str) -> tuple[str, bytes]:
    name = (file.filename or default_name).lower()
    if not name.endswith(AUDIO_TYPES):
        raise HTTPException(415, f"unsupported audio type; use one of {', '.join(AUDIO_TYPES)}")
    data = await file.read(MAX_AUDIO_BYTES + 1)
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "audio file is larger than 25 MB")
    return name, data


def run_in_background(request: Request, coro: Coroutine[Any, Any, None]) -> None:
    task = asyncio.create_task(coro)
    request.app.state.tasks.add(task)
    task.add_done_callback(request.app.state.tasks.discard)


class LinkIn(BaseModel):
    url: str = Field(min_length=8, max_length=2000)


@app.post("/sessions/{session_id}/link", status_code=202)
async def post_link(session_id: str, body: LinkIn, request: Request) -> dict[str, str]:
    """Check a news article or a YouTube video (from its captions)."""
    require_keys(request)
    row = require_session(request, session_id)
    try:
        url = check_url(body.url)
    except LinkError as exc:
        raise HTTPException(422, str(exc)) from exc
    start_once(request, session_id, row, run_link(deps(request), session_id, url))
    return {"status": "queued"}


@app.post("/sessions/{session_id}/live/chunk", status_code=202)
async def post_live_chunk(
    session_id: str, request: Request, file: Annotated[UploadFile, File()],
    offset_s: Annotated[float, Form(ge=0, le=6 * 3600)] = 0.0,
) -> dict[str, str]:
    """One short, complete audio file from a live recording. The first chunk starts the session."""
    require_keys(request)
    require_speech(request)
    row = require_session(request, session_id)
    live: dict[str, LiveRun] = request.app.state.live
    if session_id not in live:
        if row["status"] != "created":
            raise HTTPException(409, f"session already {row['status']}")
        deps(request).db.set_session(session_id, status="live", source_type="live")
        live[session_id] = LiveRun(deps(request), session_id)
        await deps(request).bus.emit(session_id, "status", {"status": "live"})
    elif live[session_id].finished:
        raise HTTPException(409, "live session already finished")
    name, data = await read_audio(file, "chunk.webm")
    if data:  # a silent or empty chunk is fine: nothing to check
        run_in_background(request, live[session_id].add_chunk(name, data, offset_s))
    return {"status": "live"}


@app.post("/sessions/{session_id}/live/finish", status_code=202)
async def finish_live(session_id: str, request: Request) -> dict[str, str]:
    require_session(request, session_id)
    run = request.app.state.live.get(session_id)
    if run is None:
        raise HTTPException(409, "session is not live")

    async def done() -> None:
        try:
            await run.finish()
        finally:
            request.app.state.live.pop(session_id, None)

    run_in_background(request, done())
    return {"status": "finishing"}


class ArenaIn(BaseModel):
    topic: str = Field(min_length=5, max_length=200)
    rounds: int = Field(default=2, ge=1, le=4)


@app.post("/arena", status_code=201)
async def start_arena(body: ArenaIn, request: Request) -> dict[str, str]:
    """Two AI agents debate the topic; every sentence goes through the same gated pipeline."""
    require_keys(request)
    d = deps(request)
    topic = body.topic.strip()
    sid = d.db.create_session(f"Arena: {topic}", "arena", meta={"topic": topic, "rounds": body.rounds})
    row = d.db.get_session_row(sid)
    assert row is not None
    start_once(request, sid, row, run_arena(d, sid, topic, body.rounds))
    return {"id": sid}


@app.get("/sessions/{session_id}/events")
async def events(
    session_id: str,
    request: Request,
    after: int = Query(0, ge=0),
    last_event_id: str | None = Header(default=None),
) -> StreamingResponse:
    row = require_session(request, session_id)
    bus = deps(request).bus
    start = int(last_event_id) if last_event_id and last_event_id.isdigit() else after

    async def stream() -> AsyncIterator[str]:
        yield "retry: 2000\n\n"
        if row["status"] in ("done", "error") and not bus.has_log(session_id):
            # finished before this server started: tell the client to load GET /sessions/{id}
            yield "event: done\ndata: {\"type\": \"done\", \"claim_id\": null, \"data\": {\"replay\": false}}\n\n"
            return
        async for ev in bus.subscribe(session_id, after=start):
            if await request.is_disconnected():
                return
            yield ": keep-alive\n\n" if ev is None else ev.sse()

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
