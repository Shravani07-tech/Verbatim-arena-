"""Interfaces the pipeline depends on. Tests pass fakes that satisfy these."""
from __future__ import annotations

from typing import Protocol, TypeVar

from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


class LLMOutputError(RuntimeError):
    """The model returned JSON that failed validation twice."""


class LLMClient(Protocol):
    async def chat_json(self, system: str, user: str, schema: type[T], *, temperature: float = 0.1) -> T: ...


class SearchResult(BaseModel):
    url: str
    title: str = ""
    content: str = ""
    raw_content: str | None = None


class SearchClient(Protocol):
    async def search(self, query: str, max_results: int = 5) -> list[SearchResult]: ...

    async def extract(self, url: str) -> tuple[str, str]: ...


class TranscriptPiece(BaseModel):
    start: float
    end: float
    text: str


class SpeechClient(Protocol):
    async def transcribe(self, filename: str, data: bytes) -> list[TranscriptPiece]: ...
