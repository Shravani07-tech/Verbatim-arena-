"""Runtime settings read from the environment. Keys are never logged or returned."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

DEFAULT_OPENROUTER_MODELS = "z-ai/glm-5.3:free,google/gemma-4-31b-it:free"
DEFAULT_NVIDIA_MODELS = "moonshotai/kimi-k3.1-pro,z-ai/glm-5.3-flash"


def _list(name: str, default: str) -> list[str]:
    return [m.strip() for m in (os.getenv(name) or default).split(",") if m.strip()]


@dataclass(frozen=True)
class Settings:
    openrouter_api_key: str
    openrouter_models: list[str]
    nvidia_api_key: str
    nvidia_models: list[str]
    tavily_api_key: str
    stt_base_url: str
    stt_api_key: str
    stt_model: str
    database_path: str

    @property
    def keys_configured(self) -> bool:
        """At least one AI provider plus search. Speech is optional."""
        return bool((self.openrouter_api_key or self.nvidia_api_key) and self.tavily_api_key)

    @property
    def speech_configured(self) -> bool:
        return bool(self.stt_base_url and self.stt_api_key and self.stt_model)

    def providers(self):  # -> list[Provider]
        from app.clients.llm_client import NVIDIA_URL, OPENROUTER_URL, Provider

        return [
            Provider("OpenRouter", OPENROUTER_URL, self.openrouter_api_key, self.openrouter_models,
                     {"X-Title": "Verbatim Arena"}),
            Provider("NVIDIA", NVIDIA_URL, self.nvidia_api_key, self.nvidia_models),
        ]


def get_settings() -> Settings:
    return Settings(
        openrouter_api_key=os.getenv("OPENROUTER_API_KEY", "").strip(),
        openrouter_models=_list("OPENROUTER_MODELS", DEFAULT_OPENROUTER_MODELS),
        nvidia_api_key=os.getenv("NVIDIA_API_KEY", "").strip(),
        nvidia_models=_list("NVIDIA_MODELS", DEFAULT_NVIDIA_MODELS),
        tavily_api_key=os.getenv("TAVILY_API_KEY", "").strip(),
        stt_base_url=os.getenv("STT_BASE_URL", "").strip(),
        stt_api_key=os.getenv("STT_API_KEY", "").strip(),
        stt_model=os.getenv("STT_MODEL", "").strip(),
        database_path=os.getenv("DATABASE_PATH", "./data/verbatim.db"),
    )
