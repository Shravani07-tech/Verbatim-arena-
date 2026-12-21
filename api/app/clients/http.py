"""HTTP helper with bounded retries. Error messages never include API keys."""
from __future__ import annotations

import asyncio
import logging

import httpx

log = logging.getLogger(__name__)

RETRYABLE = {408, 409, 429, 500, 502, 503, 504}
MAX_WAIT_S = 30.0


class ExternalAPIError(RuntimeError):
    """An external service failed after retries. The claim becomes ERROR, never a fake verdict."""


def _wait_seconds(resp: httpx.Response | None, attempt: int) -> float:
    if resp is not None:
        header = resp.headers.get("retry-after")
        if header:
            try:
                return min(float(header), MAX_WAIT_S)
            except ValueError:
                pass
    return min(2.0 ** (attempt + 1), MAX_WAIT_S)


async def request_with_retry(
    client: httpx.AsyncClient, method: str, url: str, *, service: str, retries: int = 2, **kwargs: object
) -> httpx.Response:
    for attempt in range(retries + 1):
        resp: httpx.Response | None = None
        try:
            resp = await client.request(method, url, **kwargs)  # type: ignore[arg-type]
            if resp.status_code < 400:
                return resp
            if resp.status_code not in RETRYABLE:
                raise ExternalAPIError(f"{service} returned HTTP {resp.status_code}: {resp.text[:300]}")
            reason = f"HTTP {resp.status_code}"
        except httpx.TransportError as exc:
            reason = type(exc).__name__
        if attempt == retries:
            raise ExternalAPIError(f"{service} failed after {retries + 1} attempts ({reason})")
        wait = _wait_seconds(resp, attempt)
        log.warning("%s %s, retrying in %.1fs", service, reason, wait)
        await asyncio.sleep(wait)
    raise AssertionError("unreachable")
