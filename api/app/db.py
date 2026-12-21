"""SQLite storage. One connection guarded by a lock; every write is a short transaction."""
from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.models import Corroboration, GateResult, Judgment, Source
from app.pipeline.credibility import tier

SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, title TEXT, source_type TEXT, status TEXT, error TEXT, meta TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS segments (
  id TEXT PRIMARY KEY, session_id TEXT, idx INT, start_s REAL, end_s REAL, speaker TEXT, text TEXT);
CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY, session_id TEXT, segment_id TEXT, text TEXT, norm_text TEXT, type TEXT, speaker TEXT,
  status TEXT, error TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY, claim_id TEXT, sid TEXT, url TEXT, title TEXT, snippet TEXT, raw_text TEXT);
CREATE TABLE IF NOT EXISTS verdicts (
  claim_id TEXT PRIMARY KEY, model_verdict TEXT, final_verdict TEXT, source_sid TEXT, quote TEXT, evidence TEXT,
  explanation TEXT, gate_passed INT, match_type TEXT, score REAL, span_start INT, span_end INT, gate_reason TEXT,
  num_check TEXT, entity_check INT, relevance TEXT, cached INT, latency_ms INT, corroboration TEXT);
CREATE TABLE IF NOT EXISTS claim_cache (norm_text TEXT PRIMARY KEY, claim_id TEXT, created_at TEXT);
CREATE INDEX IF NOT EXISTS ix_segments_session ON segments(session_id, idx);
CREATE INDEX IF NOT EXISTS ix_claims_session ON claims(session_id, created_at);
CREATE INDEX IF NOT EXISTS ix_sources_claim ON sources(claim_id);
"""

CONTEXT_CHARS = 600


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds")


def new_id() -> str:
    return uuid.uuid4().hex[:12]


MIN_PROSE_LINE = 40


def prose_context(chunk: str, *, before: bool) -> str:
    """Keep only the prose next to the quote: stop at short lines (menus, buttons, page chrome)."""
    lines = chunk.split("\n")
    if before:
        lines.reverse()
    kept = [lines[0]]  # the partial line touching the quote always stays
    for line in lines[1:]:
        if len(line.strip()) < MIN_PROSE_LINE:
            break
        kept.append(line)
    if before:
        kept.reverse()
    return "\n".join(kept)


def _bool(v: Any) -> bool | None:
    return None if v is None else bool(v)


class Database:
    def __init__(self, path: str) -> None:
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._lock = threading.Lock()
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.executescript(SCHEMA)
            cols = {r[1] for r in self._conn.execute("PRAGMA table_info(verdicts)")}
            if "corroboration" not in cols:  # databases made before corroboration existed
                self._conn.execute("ALTER TABLE verdicts ADD COLUMN corroboration TEXT")

    def _exec(self, sql: str, params: tuple[Any, ...] | dict[str, Any] = ()) -> None:
        with self._lock, self._conn:
            self._conn.execute(sql, params)

    def _all(self, sql: str, params: tuple[Any, ...] = ()) -> list[sqlite3.Row]:
        with self._lock:
            return self._conn.execute(sql, params).fetchall()

    def _one(self, sql: str, params: tuple[Any, ...] = ()) -> sqlite3.Row | None:
        with self._lock:
            return self._conn.execute(sql, params).fetchone()

    # sessions ---------------------------------------------------------------
    def create_session(self, title: str, source_type: str = "transcript", meta: dict | None = None) -> str:
        sid = new_id()
        self._exec(
            "INSERT INTO sessions VALUES (?,?,?,?,?,?,?)",
            (sid, title, source_type, "created", None, json.dumps(meta or {}), now()),
        )
        return sid

    def set_session(self, session_id: str, *, status: str | None = None, source_type: str | None = None,
                    error: str | None = None, meta: dict[str, Any] | None = None) -> None:
        if meta is not None:
            self._exec("UPDATE sessions SET meta=? WHERE id=?", (json.dumps(meta), session_id))
        if status:
            self._exec("UPDATE sessions SET status=? WHERE id=?", (status, session_id))
        if source_type:
            self._exec("UPDATE sessions SET source_type=? WHERE id=?", (source_type, session_id))
        if error is not None:
            self._exec("UPDATE sessions SET error=? WHERE id=?", (error, session_id))

    def get_session_row(self, session_id: str) -> dict[str, Any] | None:
        row = self._one("SELECT * FROM sessions WHERE id=?", (session_id,))
        if row is None:
            return None
        d = dict(row)
        d["meta"] = json.loads(d.get("meta") or "{}")
        return d

    def list_sessions(self, limit: int = 50) -> list[dict[str, Any]]:
        rows = self._all(
            """SELECT s.id, s.title, s.source_type, s.status, s.created_at,
                      COUNT(c.id) AS n_claims,
                      SUM(CASE WHEN v.final_verdict='SUPPORTED' THEN 1 ELSE 0 END) AS n_supported,
                      SUM(CASE WHEN v.final_verdict='CONTRADICTED' THEN 1 ELSE 0 END) AS n_contradicted
               FROM sessions s LEFT JOIN claims c ON c.session_id=s.id LEFT JOIN verdicts v ON v.claim_id=c.id
               GROUP BY s.id ORDER BY s.created_at DESC LIMIT ?""",
            (limit,),
        )
        return [dict(r) for r in rows]

    # segments and claims ------------------------------------------------------
    def add_segment(self, session_id: str, idx: int, text: str, start_s: float | None = None,
                    end_s: float | None = None, speaker: str | None = None) -> dict[str, Any]:
        seg = {"id": new_id(), "session_id": session_id, "idx": idx, "start_s": start_s, "end_s": end_s,
               "speaker": speaker, "text": text}
        self._exec("INSERT INTO segments VALUES (:id,:session_id,:idx,:start_s,:end_s,:speaker,:text)", seg)
        return seg

    def add_claim(self, session_id: str, segment_id: str, text: str, norm_text: str, ctype: str,
                  speaker: str | None) -> str:
        cid = new_id()
        status = "checking" if ctype == "factual" else "opinion"
        self._exec("INSERT INTO claims VALUES (?,?,?,?,?,?,?,?,?,?)",
                   (cid, session_id, segment_id, text, norm_text, ctype, speaker, status, None, now()))
        return cid

    def set_claim_status(self, claim_id: str, status: str, error: str | None = None) -> None:
        self._exec("UPDATE claims SET status=?, error=? WHERE id=?", (status, error, claim_id))

    # sources and verdicts -----------------------------------------------------
    def save_sources(self, claim_id: str, sources: dict[str, Source]) -> None:
        with self._lock, self._conn:
            self._conn.executemany(
                "INSERT INTO sources VALUES (?,?,?,?,?,?,?)",
                [(new_id(), claim_id, s.sid, s.url, s.title, s.snippet, s.raw_text) for s in sources.values()],
            )

    def get_sources(self, claim_id: str) -> dict[str, Source]:
        rows = self._all("SELECT * FROM sources WHERE claim_id=? ORDER BY sid", (claim_id,))
        return {r["sid"]: Source(sid=r["sid"], url=r["url"], title=r["title"], snippet=r["snippet"],
                                 raw_text=r["raw_text"]) for r in rows}

    def save_verdict(self, claim_id: str, judgment: Judgment, result: GateResult, *, cached: bool,
                     latency_ms: int) -> None:
        r = result
        self._exec(
            "INSERT OR REPLACE INTO verdicts (claim_id, model_verdict, final_verdict, source_sid, quote, evidence,"
            " explanation, gate_passed, match_type, score, span_start, span_end, gate_reason, num_check, entity_check,"
            " relevance, cached, latency_ms, corroboration) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (claim_id, r.model_verdict, r.final_verdict, r.source_sid, judgment.quote, r.evidence,
             judgment.explanation, int(r.gate_passed), r.match_type, r.score, r.span_start, r.span_end, r.reason,
             r.num_check, None if r.entity_check is None else int(r.entity_check), r.relevance, int(cached),
             latency_ms, json.dumps([c.model_dump() for c in r.corroboration])),
        )
        self.set_claim_status(claim_id, "done")

    def cache_put(self, norm_text: str, claim_id: str) -> None:
        self._exec("INSERT OR REPLACE INTO claim_cache VALUES (?,?,?)", (norm_text, claim_id, now()))

    def cache_entries(self) -> list[tuple[str, str]]:
        return [(r["norm_text"], r["claim_id"]) for r in self._all("SELECT norm_text, claim_id FROM claim_cache")]

    def get_judgment_and_result(self, claim_id: str) -> tuple[Judgment, GateResult] | None:
        v = self._one("SELECT * FROM verdicts WHERE claim_id=?", (claim_id,))
        if v is None:
            return None
        j = Judgment(verdict=v["model_verdict"], source_id=v["source_sid"] or "", quote=v["quote"] or "",
                     explanation=v["explanation"] or "")
        g = GateResult(model_verdict=v["model_verdict"], final_verdict=v["final_verdict"],
                       gate_passed=bool(v["gate_passed"]), match_type=v["match_type"], score=v["score"] or 0.0,
                       source_sid=v["source_sid"] or "", span_start=v["span_start"], span_end=v["span_end"],
                       evidence=v["evidence"] or "", num_check=v["num_check"], entity_check=_bool(v["entity_check"]),
                       relevance=v["relevance"], reason=v["gate_reason"] or "",
                       corroboration=[Corroboration(**c) for c in json.loads(v["corroboration"] or "[]")])
        return j, g

    # views for the API ----------------------------------------------------------
    def claim_view(self, claim_id: str) -> dict[str, Any]:
        c = self._one("SELECT * FROM claims WHERE id=?", (claim_id,))
        if c is None:
            raise KeyError(claim_id)
        view: dict[str, Any] = {k: c[k] for k in
                                ("id", "session_id", "segment_id", "text", "type", "speaker", "status", "error",
                                 "created_at")}
        view["verdict"] = None
        view["source"] = None
        v = self._one("SELECT * FROM verdicts WHERE claim_id=?", (claim_id,))
        if v is None:
            return view
        view["verdict"] = {
            "model_verdict": v["model_verdict"], "final_verdict": v["final_verdict"],
            "explanation": v["explanation"], "model_quote": v["quote"], "evidence": v["evidence"],
            "gate_passed": bool(v["gate_passed"]), "match_type": v["match_type"], "score": v["score"],
            "reason": v["gate_reason"], "num_check": v["num_check"], "entity_check": _bool(v["entity_check"]),
            "relevance": v["relevance"], "cached": bool(v["cached"]), "latency_ms": v["latency_ms"],
            "corroboration": [c | {"tier": tier(c["url"])} for c in json.loads(v["corroboration"] or "[]")],
        }
        if v["source_sid"]:
            s = self._one("SELECT * FROM sources WHERE claim_id=? AND sid=?", (claim_id, v["source_sid"]))
            if s is not None:
                text = s["raw_text"] or ""
                a, b = v["span_start"], v["span_end"]
                src: dict[str, Any] = {"sid": s["sid"], "url": s["url"], "title": s["title"], "tier": tier(s["url"])}
                if a is not None and b is not None:
                    src |= {"before": prose_context(text[max(0, a - CONTEXT_CHARS):a], before=True),
                            "evidence": text[a:b],
                            "after": prose_context(text[b:b + CONTEXT_CHARS], before=False),
                            "span_start": a, "span_end": b}
                else:
                    src |= {"before": "", "evidence": "", "after": text[:CONTEXT_CHARS]}
                view["source"] = src
        return view

    def session_view(self, session_id: str) -> dict[str, Any] | None:
        s = self.get_session_row(session_id)
        if s is None:
            return None
        segs = [dict(r) for r in self._all("SELECT * FROM segments WHERE session_id=? ORDER BY idx", (session_id,))]
        cids = [r["id"] for r in self._all("SELECT id FROM claims WHERE session_id=? ORDER BY created_at",
                                           (session_id,))]
        return {**s, "segments": segs, "claims": [self.claim_view(c) for c in cids]}

    def close(self) -> None:
        self._conn.close()
