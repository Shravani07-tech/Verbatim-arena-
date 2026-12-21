"""Optional speech-to-text over any OpenAI-compatible /audio/transcriptions endpoint (Whisper-style).

OpenRouter and NVIDIA NIM don't offer one, so audio features stay off unless STT_* is set in .env.
"""
from __future__ import annotations

import httpx

from app.clients.base import TranscriptPiece
from app.clients.http import request_with_retry


class SpeechNotConfigured(RuntimeError):
    pass


class WhisperClient:
    def __init__(self, base_url: str, api_key: str, model: str, http: httpx.AsyncClient | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self._headers = {"Authorization": f"Bearer {api_key}"}
        self.model = model
        self._http = http or httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=10.0))

    async def transcribe(self, filename: str, data: bytes) -> list[TranscriptPiece]:
        resp = await request_with_retry(
            self._http, "POST", f"{self.base_url}/audio/transcriptions", service="Speech-to-text",
            headers=self._headers, files={"file": (filename, data)},
            data={"model": self.model, "response_format": "verbose_json", "temperature": "0"},
        )
        body = resp.json()
        pieces = [TranscriptPiece(start=float(s.get("start", 0)), end=float(s.get("end", 0)), text=s.get("text", "").strip())
                  for s in body.get("segments") or []]
        if not pieces and body.get("text"):
            pieces = [TranscriptPiece(start=0.0, end=float(body.get("duration") or 0), text=body["text"].strip())]
        return [p for p in pieces if p.text]


class NoSpeech:
    async def transcribe(self, filename: str, data: bytes) -> list[TranscriptPiece]:
        raise SpeechNotConfigured("speech-to-text is not set up: add STT_BASE_URL, STT_API_KEY and STT_MODEL to .env")
