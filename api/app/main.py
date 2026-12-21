"""FastAPI entry point. Routes are added in Phase 2."""
from __future__ import annotations

from fastapi import FastAPI

from app.config import get_settings

app = FastAPI(title="VerbatimAI API", version="0.1.0")


@app.get("/health")
def health() -> dict[str, object]:
    settings = get_settings()
    return {"status": "ok", "keys_configured": settings.keys_configured}
