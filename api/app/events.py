"""Per-session event log with sequence ids.

Every event is kept, so a browser that connects late or reconnects (Last-Event-ID)
gets everything it missed, and any number of tabs can watch the same session.
"""
from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

TERMINAL = {"done", "error"}


@dataclass
class Event:
    seq: int
    type: str
    data: dict[str, Any]
    claim_id: str | None = None

    def sse(self) -> str:
        payload = json.dumps({"type": self.type, "claim_id": self.claim_id, "data": self.data}, default=str)
        return f"id: {self.seq}\nevent: {self.type}\ndata: {payload}\n\n"


@dataclass
class _Log:
    events: list[Event] = field(default_factory=list)
    cond: asyncio.Condition = field(default_factory=asyncio.Condition)
    closed: bool = False


class EventBus:
    def __init__(self) -> None:
        self._logs: dict[str, _Log] = defaultdict(_Log)

    async def emit(self, session_id: str, type_: str, data: dict[str, Any], claim_id: str | None = None) -> Event:
        log = self._logs[session_id]
        async with log.cond:
            ev = Event(len(log.events) + 1, type_, data, claim_id)
            log.events.append(ev)
            if type_ in TERMINAL:
                log.closed = True
            log.cond.notify_all()
        return ev

    def history(self, session_id: str) -> list[Event]:
        return list(self._logs[session_id].events)

    def has_log(self, session_id: str) -> bool:
        return session_id in self._logs

    async def subscribe(self, session_id: str, after: int = 0, keepalive_s: float = 15.0) -> AsyncIterator[Event | None]:
        """Yield events after `after`, then live ones. Yields None as a keep-alive tick. Ends after done/error."""
        log = self._logs[session_id]
        pos = after
        while True:
            async with log.cond:
                if pos >= len(log.events) and not log.closed:
                    try:
                        await asyncio.wait_for(log.cond.wait(), timeout=keepalive_s)
                    except TimeoutError:
                        pass
                pending = log.events[pos:]
                closed = log.closed
            if not pending and not closed:
                yield None
                continue
            for ev in pending:
                pos = ev.seq
                yield ev
            if closed and pos >= len(log.events):
                return
