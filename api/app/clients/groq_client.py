"""Groq client: JSON-mode chat (validated with pydantic) and Whisper transcription."""
from __future__ import annotations

import json
import logging

import httpx
from pydantic import ValidationError

from app.clients.base import LLMOutputError, T, TranscriptPiece
from app.clients.http import RateLimitedError, request_with_retry

log = logging.getLogger(__name__)
BASE_URL = "https://api.groq.com/openai/v1"


class GroqClient:
    def __init__(self, api_key: str, llm_model: str, stt_model: str, http: httpx.AsyncClient | None = None,
                 fallback_models: list[str] | None = None) -> None:
        self._headers = {"Authorization": f"Bearer {api_key}"}
        self.llm_model = llm_model
        self.stt_model = stt_model
        # free tiers cap each model at ~100 requests/day: on a quota 429, move to the next model
        self.models = [llm_model, *[m for m in (fallback_models or []) if m != llm_model]]
        self._exhausted: set[str] = set()
        self._http = http or httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0))

    async def _post_chat(self, messages: list[dict[str, str]], temperature: float) -> httpx.Response:
        last: RateLimitedError | None = None
        for model in self.models:
            if model in self._exhausted:
                continue
            try:
                return await request_with_retry(self._http, "POST", f"{BASE_URL}/chat/completions",
                                                service=f"Groq chat ({model})", headers=self._headers,
                                                json=self._chat_body(model, messages, temperature))
            except RateLimitedError as exc:
                log.warning("%s; falling back to the next model", exc)
                self._exhausted.add(model)
                last = exc
        raise last or RateLimitedError("Groq chat: every configured model is out of quota")

    def _chat_body(self, model: str, messages: list[dict[str, str]], temperature: float) -> dict[str, object]:
        body: dict[str, object] = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "response_format": {"type": "json_object"},
        }
        if "gpt-oss" in model:
            body["reasoning_effort"] = "low"  # reasoning models: keep latency low for live use
        return body

    async def chat_json(self, system: str, user: str, schema: type[T], *, temperature: float = 0.1) -> T:
        """One JSON-mode call, validated. Invalid output is retried once, then raises."""
        messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        last_error = ""
        for attempt in range(2):
            if attempt:
                messages = [
                    *messages,
                    {"role": "user", "content": f"Your last reply was invalid ({last_error}). Reply with valid JSON only."},
                ]
            resp = await self._post_chat(messages, temperature)
            content = resp.json()["choices"][0]["message"]["content"] or ""
            try:
                return schema.model_validate(json.loads(content))
            except (json.JSONDecodeError, ValidationError) as exc:
                last_error = str(exc).splitlines()[0][:200]
                log.warning("invalid LLM output (attempt %d): %s", attempt + 1, last_error)
        raise LLMOutputError(f"model output failed validation twice: {last_error}")

    async def transcribe(self, filename: str, data: bytes) -> list[TranscriptPiece]:
        resp = await request_with_retry(
            self._http,
            "POST",
            f"{BASE_URL}/audio/transcriptions",
            service="Groq Whisper",
            headers=self._headers,
            files={"file": (filename, data)},
            data={"model": self.stt_model, "response_format": "verbose_json", "temperature": "0"},
        )
        body = resp.json()
        pieces = [
            TranscriptPiece(start=float(s.get("start", 0)), end=float(s.get("end", 0)), text=s.get("text", "").strip())
            for s in body.get("segments") or []
        ]
        if not pieces and body.get("text"):
            pieces = [TranscriptPiece(start=0.0, end=float(body.get("duration") or 0), text=body["text"].strip())]
        return [p for p in pieces if p.text]

    async def aclose(self) -> None:
        await self._http.aclose()
