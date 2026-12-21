from __future__ import annotations

import pytest

from app.clients.base import SearchResult, TranscriptPiece
from app.db import Database
from app.events import EventBus
from app.pipeline.run import Deps
from tests.fakes import FakeLLM, FakeSearch, FakeSpeech

PAGE = (
    "Mars is the fourth planet from the Sun. Mars has two small moons, Phobos and Deimos. "
    "Jupiter has 95 officially recognised moons. The Eiffel Tower was completed in 1889."
)


def extract_handler(user: str) -> dict:
    segment = user.split("CURRENT SEGMENT", 1)[1]
    claims = []
    if "moons" in segment:
        claims.append({"text": "Mars has two moons.", "type": "factual"})
    if "Eiffel" in segment:
        claims.append({"text": "The Eiffel Tower was completed in 1925.", "type": "factual"})
    if "best" in segment:
        claims.append({"text": "Mars is the best planet.", "type": "opinion"})
    if "boom" in segment:
        claims.append({"text": "This claim makes the judge explode.", "type": "factual"})
    return {"claims": claims}


def judge_handler(user: str) -> dict:
    claim = user.split("CLAIM:", 1)[1].split("\n", 1)[0]
    if "explode" in claim:
        raise RuntimeError("judge exploded")
    if "Mars" in claim:
        return {"verdict": "SUPPORTED", "source_id": "S1", "quote": "Mars has two small moons, Phobos and Deimos.",
                "explanation": "stated"}
    # invents a quote: the gate must reject it
    return {"verdict": "CONTRADICTED", "source_id": "S1", "quote": "The Eiffel Tower opened to the public in 1925 only.",
            "explanation": "made up"}


@pytest.fixture
def fake_deps() -> Deps:
    llm = FakeLLM({"ExtractedClaims": extract_handler, "Judgment": judge_handler})
    search = FakeSearch([SearchResult(url="https://example.org/space", title="Space facts", content="s", raw_content=PAGE)])
    speech = FakeSpeech([TranscriptPiece(start=0, end=5, text="Mars has two moons, you know."),
                         TranscriptPiece(start=5, end=9, text="And Mars is the best planet.")])
    return Deps(db=Database(":memory:"), bus=EventBus(), llm=llm, search=search, speech=speech)
