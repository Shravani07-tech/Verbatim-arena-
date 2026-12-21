"""Typed data shared by the pipeline, API and eval harness."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

Verdict = Literal["SUPPORTED", "CONTRADICTED", "UNVERIFIABLE"]
NumCheck = Literal["match", "mismatch", "absent", "n/a"]
MatchType = Literal["exact", "loose", "fuzzy", "none", "abstain"]
Relevance = Literal["code-checked", "LLM-judged"]


class Source(BaseModel):
    sid: str
    url: str
    title: str = ""
    snippet: str = ""
    raw_text: str


class Judgment(BaseModel):
    """What the LLM judge proposes. Never trusted until the gate checks it."""

    verdict: Verdict
    source_id: str = ""
    quote: str = ""
    explanation: str = ""

    @field_validator("verdict", mode="before")
    @classmethod
    def _upper(cls, v: object) -> object:
        return v.strip().upper() if isinstance(v, str) else v

    @field_validator("source_id", "quote", "explanation", mode="before")
    @classmethod
    def _none_to_empty(cls, v: object) -> object:
        return "" if v is None else v


class Corroboration(BaseModel):
    """A sentence from another website that code found backing the same verdict."""

    sid: str
    url: str
    title: str = ""
    sentence: str


class GateResult(BaseModel):
    """The gate's decision plus every check it ran, for UI badges and the benchmark."""

    model_verdict: Verdict
    final_verdict: Verdict
    gate_passed: bool  # existence check: the quote really is in the cited source
    match_type: MatchType
    score: float = 0.0
    source_sid: str = ""
    span_start: int | None = None  # offsets into Source.raw_text (original, not normalized)
    span_end: int | None = None
    evidence: str = ""  # the source's own text at the span, never the model's paraphrase
    num_check: NumCheck | None = None
    entity_check: bool | None = None  # None = claim has no named entity, check skipped
    relevance: Relevance | None = None
    reason: str = ""
    corroboration: list[Corroboration] = []  # other sites saying the same thing (never changes the verdict)


class ExtractedClaim(BaseModel):
    text: str = Field(min_length=3)
    type: Literal["factual", "opinion"] = "factual"
    speaker: str | None = None

    @field_validator("type", mode="before")
    @classmethod
    def _lower(cls, v: object) -> object:
        return v.strip().lower() if isinstance(v, str) else v


class ExtractedClaims(BaseModel):
    claims: list[ExtractedClaim] = Field(default_factory=list)
