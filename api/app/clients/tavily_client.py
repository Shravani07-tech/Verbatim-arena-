"""Tavily web search with raw page text."""
from __future__ import annotations

import httpx

from app.clients.base import SearchResult
from app.clients.http import request_with_retry

SEARCH_URL = "https://api.tavily.com/search"
EXTRACT_URL = "https://api.tavily.com/extract"


class TavilyClient:
    def __init__(self, api_key: str, http: httpx.AsyncClient | None = None) -> None:
        self._key = api_key
        self._http = http or httpx.AsyncClient(timeout=httpx.Timeout(45.0, connect=10.0))

    async def search(self, query: str, max_results: int = 5) -> list[SearchResult]:
        resp = await request_with_retry(
            self._http,
            "POST",
            SEARCH_URL,
            service="Tavily",
            headers={"Authorization": f"Bearer {self._key}"},
            json={
                "query": query[:400],
                "max_results": max_results,
                "search_depth": "basic",
                "include_raw_content": True,
            },
        )
        return [SearchResult.model_validate(r) for r in resp.json().get("results", []) if r.get("url")]

    async def extract(self, url: str) -> tuple[str, str]:
        """Readable text of one web page: (title, text). Raises ValueError if the page gave no text."""
        resp = await request_with_retry(
            self._http,
            "POST",
            EXTRACT_URL,
            service="Tavily",
            headers={"Authorization": f"Bearer {self._key}"},
            json={"urls": [url], "extract_depth": "basic"},
        )
        results = resp.json().get("results") or []
        text = (results[0].get("raw_content") or "").strip() if results else ""
        if not text:
            raise ValueError("couldn't read any text from that page (it may be paywalled or need JavaScript)")
        return (results[0].get("title") or "").strip(), text

    async def aclose(self) -> None:
        await self._http.aclose()
