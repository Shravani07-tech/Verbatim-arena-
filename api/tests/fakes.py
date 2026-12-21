"""Fake external clients. Mocks live only under tests/."""
from __future__ import annotations

from collections.abc import Callable

from app.clients.base import SearchResult, TranscriptPiece
from pydantic import BaseModel


class FakeLLM:
    """Answers by schema name. Each handler receives the user prompt."""

    def __init__(self, handlers: dict[str, Callable[[str], dict]]) -> None:
        self.handlers = handlers
        self.calls: list[tuple[str, str]] = []

    async def chat_json(self, system: str, user: str, schema: type[BaseModel], *, temperature: float = 0.1):
        self.calls.append((schema.__name__, user))
        return schema.model_validate(self.handlers[schema.__name__](user))


class FakeSearch:
    def __init__(self, results: list[SearchResult]) -> None:
        self.results = results
        self.queries: list[str] = []

    async def search(self, query: str, max_results: int = 5) -> list[SearchResult]:
        self.queries.append(query)
        return self.results[:max_results]

    async def extract(self, url: str) -> tuple[str, str]:
        if "empty" in url:
            raise ValueError("couldn't read any text from that page")
        return "A page about Mars", "# Mars\n\nMars has two moons, Phobos and Deimos. The Eiffel Tower is in Paris. I think Mars is the best planet."


class FakeSpeech:
    def __init__(self, pieces: list[TranscriptPiece]) -> None:
        self.pieces = pieces

    async def transcribe(self, filename: str, data: bytes) -> list[TranscriptPiece]:
        return self.pieces
