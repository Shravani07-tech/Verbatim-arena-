"""LLM access over OpenAI-compatible chat APIs, with fallback across providers and models.

Order: every model of the first provider (OpenRouter), then every model of the next (NVIDIA NIM). A model
that runs out of quota is skipped for the rest of the process. Output is JSON, validated with pydantic.
"""
from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass, field

import httpx
from pydantic import ValidationError

from app.clients.base import LLMOutputError, T
from app.clients.http import ExternalAPIError, RateLimitedError, request_with_retry

log = logging.getLogger(__name__)

OPENROUTER_URL = "https://openrouter.ai/api/v1"
NVIDIA_URL = "https://integrate.api.nvidia.com/v1"


@dataclass
class Provider:
    name: str
    base_url: str
    api_key: str
    models: list[str]
    extra_headers: dict[str, str] = field(default_factory=dict)


_THINK = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$")


def parse_json(content: str) -> object:
    """Models without a strict JSON mode wrap JSON in reasoning tags or code fences; take the object itself."""
    text = _FENCE.sub("", _THINK.sub("", content).strip()).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start != -1 and end > start:
            return json.loads(text[start : end + 1])
        raise


class ChatClient:
    def __init__(self, providers: list[Provider], http: httpx.AsyncClient | None = None) -> None:
        self.providers = [p for p in providers if p.api_key and p.models]
        self._exhausted: set[tuple[str, str]] = set()
        self._no_json_mode: set[tuple[str, str]] = set()  # models that reject response_format
        self._http = http or httpx.AsyncClient(timeout=httpx.Timeout(90.0, connect=10.0))
        self.last_model = ""

    @property
    def primary(self) -> str:
        return f"{self.providers[0].name}: {self.providers[0].models[0]}" if self.providers else "none"

    def _body(self, model: str, messages: list[dict[str, str]], temperature: float, json_mode: bool) -> dict[str, object]:
        body: dict[str, object] = {"model": model, "messages": messages, "temperature": temperature}
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        if "gpt-oss" in model:
            body["reasoning_effort"] = "low"
        return body

    async def _post(self, p: Provider, model: str, messages: list[dict[str, str]], temperature: float) -> httpx.Response:
        key = (p.name, model)
        headers = {"Authorization": f"Bearer {p.api_key}", **p.extra_headers}
        service = f"{p.name} chat ({model})"
        json_mode = key not in self._no_json_mode
        try:
            return await request_with_retry(self._http, "POST", f"{p.base_url}/chat/completions", service=service,
                                            headers=headers, json=self._body(model, messages, temperature, json_mode))
        except RateLimitedError:
            raise
        except ExternalAPIError as exc:
            if not (json_mode and "HTTP 400" in str(exc) and "response_format" in str(exc)):
                raise
            self._no_json_mode.add(key)  # this model has no JSON mode: ask again in plain text
            return await request_with_retry(self._http, "POST", f"{p.base_url}/chat/completions", service=service,
                                            headers=headers, json=self._body(model, messages, temperature, False))

    async def _post_chat(self, messages: list[dict[str, str]], temperature: float) -> httpx.Response:
        if not self.providers:
            raise ExternalAPIError("no AI provider configured: set OPENROUTER_API_KEY or NVIDIA_API_KEY in .env")
        last: ExternalAPIError | None = None
        for p in self.providers:
            for model in p.models:
                if (p.name, model) in self._exhausted:
                    continue
                try:
                    resp = await self._post(p, model, messages, temperature)
                    self.last_model = f"{p.name}: {model}"
                    return resp
                except RateLimitedError as exc:
                    log.warning("%s; moving to the next model", exc)
                    self._exhausted.add((p.name, model))
                    last = exc
                except ExternalAPIError as exc:  # this call failed here; try the next model, don't blacklist
                    log.warning("%s; trying the next model", exc)
                    last = exc
        raise last or RateLimitedError("every configured AI model is out of quota")

    async def chat_json(self, system: str, user: str, schema: type[T], *, temperature: float = 0.1) -> T:
        """One JSON call, validated. Invalid output is retried once, then raises."""
        messages = [{"role": "system", "content": system + "\nReply with one JSON object only."},
                    {"role": "user", "content": user}]
        last_error = ""
        for attempt in range(2):
            if attempt:
                messages = [*messages, {"role": "user",
                                        "content": f"Your last reply was invalid ({last_error}). Reply with valid JSON only."}]
            resp = await self._post_chat(messages, temperature)
            content = resp.json()["choices"][0]["message"].get("content") or ""
            try:
                return schema.model_validate(parse_json(content))
            except (json.JSONDecodeError, ValidationError) as exc:
                last_error = str(exc).splitlines()[0][:200]
                log.warning("invalid LLM output (attempt %d): %s", attempt + 1, last_error)
        raise LLMOutputError(f"model output failed validation twice: {last_error}")

    async def aclose(self) -> None:
        await self._http.aclose()
