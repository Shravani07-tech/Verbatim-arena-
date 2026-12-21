"""Extract checkable claims from a transcript segment."""
from __future__ import annotations

from app.clients.base import LLMClient
from app.models import ExtractedClaim, ExtractedClaims
from app.pipeline.normalize import normalize

SYSTEM = """You extract factual claims from a transcript of live speech.

For the CURRENT segment only (earlier segments are context for resolving references):
- List each distinct claim about the world, rewritten as ONE self-contained sentence with no pronouns
  ("India's GDP grew 8.2% in FY24", not "it grew 8.2% that year").
- type "factual" = can be checked against public sources (statistics, dates, events, science).
  type "opinion" = a value judgment, prediction or preference.
- Skip greetings, questions, filler and claims about the speakers themselves.
- Keep numbers, dates and names exactly as spoken. Do not add facts that were not said.
- If there are no claims, return an empty list.

Reply with JSON only: {"claims": [{"text": "...", "type": "factual" | "opinion", "speaker": null}]}
Set "speaker" only to a name written in the segment itself (like "Asha:"); otherwise null."""

MAX_CLAIMS_PER_SEGMENT = 6


def _speaker(from_model: str | None, known: str | None, segment: str) -> str | None:
    """The transcript's own label always wins. A name from the model is kept only if it is written in the
    segment, so a model can't invent a speaker or copy a placeholder like "S1" from the prompt."""
    if known:
        return known
    name = (from_model or "").strip()
    return name if name and name.lower() in segment.lower() else None


async def extract_claims(segment: str, context: list[str], llm: LLMClient, speaker: str | None = None) -> list[ExtractedClaim]:
    ctx = "\n".join(context[-2:]) or "(none)"
    who = f" (speaker: {speaker})" if speaker else ""
    user = f"EARLIER CONTEXT:\n{ctx}\n\nCURRENT SEGMENT{who}:\n{segment}"
    result = await llm.chat_json(SYSTEM, user, ExtractedClaims, temperature=0.1)
    seen: set[str] = set()
    claims: list[ExtractedClaim] = []
    for c in result.claims:
        key = normalize(c.text)
        if key in seen:
            continue
        seen.add(key)
        claims.append(c.model_copy(update={"speaker": _speaker(c.speaker, speaker, segment)}))
    return claims[:MAX_CLAIMS_PER_SEGMENT]
