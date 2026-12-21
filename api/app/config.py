"""Runtime settings read from the environment. Keys are never logged or returned."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")


@dataclass(frozen=True)
class Settings:
    groq_api_key: str
    tavily_api_key: str
    llm_model: str
    stt_model: str
    database_path: str

    @property
    def keys_configured(self) -> bool:
        return bool(self.groq_api_key and self.tavily_api_key)


def get_settings() -> Settings:
    return Settings(
        groq_api_key=os.getenv("GROQ_API_KEY", "").strip(),
        tavily_api_key=os.getenv("TAVILY_API_KEY", "").strip(),
        llm_model=os.getenv("GROQ_LLM_MODEL", "llama-3.3-70b-versatile"),
        stt_model=os.getenv("GROQ_STT_MODEL", "whisper-large-v3-turbo"),
        database_path=os.getenv("DATABASE_PATH", "./data/verbatim.db"),
    )
