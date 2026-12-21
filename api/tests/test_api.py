import json
import time

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client(fake_deps):
    app.state.deps = fake_deps
    app.state.skip_key_check = True
    with TestClient(app) as c:
        yield c
    del app.state.deps
    app.state.skip_key_check = False


def wait_done(client, sid, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        body = client.get(f"/sessions/{sid}").json()
        if body["status"] in ("done", "error"):
            return body
        time.sleep(0.05)
    raise AssertionError("session did not finish")


def test_create_and_list_sessions(client):
    sid = client.post("/sessions", json={"title": "Debate"}).json()["id"]
    assert any(s["id"] == sid and s["title"] == "Debate" for s in client.get("/sessions").json())
    assert client.get("/sessions/nope").status_code == 404


def test_transcript_runs_pipeline_and_stream_replays(client):
    sid = client.post("/sessions", json={"title": "t"}).json()["id"]
    assert client.post(f"/sessions/{sid}/transcript", json={"text": "Mars has two moons, as we all know."}).status_code == 202
    body = wait_done(client, sid)
    assert body["claims"][0]["verdict"]["final_verdict"] == "SUPPORTED"

    with client.stream("GET", f"/sessions/{sid}/events") as r:
        assert r.headers["content-type"].startswith("text/event-stream")
        lines = [ln for ln in r.iter_lines() if ln.startswith("data: ")]
    payloads = [json.loads(ln[6:]) for ln in lines]
    assert [p["type"] for p in payloads] == ["segment", "claim", "verdict", "done"]

    with client.stream("GET", f"/sessions/{sid}/events", headers={"Last-Event-ID": "2"}) as r:
        resumed = [json.loads(ln[6:])["type"] for ln in r.iter_lines() if ln.startswith("data: ")]
    assert resumed == ["verdict", "done"]


def test_session_cannot_start_twice(client):
    sid = client.post("/sessions", json={}).json()["id"]
    client.post(f"/sessions/{sid}/transcript", json={"text": "Mars has two moons, as we all know."})
    again = client.post(f"/sessions/{sid}/transcript", json={"text": "Mars has two moons, as we all know."})
    assert again.status_code == 409


def test_audio_upload_validation(client):
    sid = client.post("/sessions", json={}).json()["id"]
    bad = client.post(f"/sessions/{sid}/audio", files={"file": ("notes.txt", b"hi", "text/plain")})
    assert bad.status_code == 415
    ok = client.post(f"/sessions/{sid}/audio", files={"file": ("clip.mp3", b"bytes", "audio/mpeg")})
    assert ok.status_code == 202
    assert wait_done(client, sid)["source_type"] == "audio"


def test_missing_keys_gives_clear_error(client, monkeypatch):
    app.state.skip_key_check = False
    monkeypatch.setenv("GROQ_API_KEY", "")
    sid = client.post("/sessions", json={}).json()["id"]
    r = client.post(f"/sessions/{sid}/transcript", json={"text": "Mars has two moons, as we all know."})
    assert r.status_code == 503 and "API keys missing" in r.json()["detail"]
