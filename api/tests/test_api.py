import json
import time

import pytest
from app.main import app
from fastapi.testclient import TestClient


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
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.setenv("NVIDIA_API_KEY", "")
    sid = client.post("/sessions", json={}).json()["id"]
    r = client.post(f"/sessions/{sid}/transcript", json={"text": "Mars has two moons, as we all know."})
    assert r.status_code == 503 and "API keys missing" in r.json()["detail"]


def test_live_chunks_build_one_session_in_order(client):
    sid = client.post("/sessions", json={"title": "Live"}).json()["id"]
    for i in range(2):
        r = client.post(f"/sessions/{sid}/live/chunk", files={"file": (f"c{i}.webm", b"x" * 50, "audio/webm")},
                        data={"offset_s": str(i * 10)})
        assert r.status_code == 202
    assert client.get(f"/sessions/{sid}").json()["status"] == "live"
    assert client.post(f"/sessions/{sid}/live/finish").status_code == 202
    body = wait_done(client, sid)
    assert body["status"] == "done" and body["source_type"] == "live"
    starts = [s["start_s"] for s in body["segments"]]
    assert starts == sorted(starts) and starts[-1] >= 10  # second chunk shifted by its offset
    assert any(c["verdict"] for c in body["claims"])


def test_live_rules(client):
    sid = client.post("/sessions", json={"title": "Live"}).json()["id"]
    assert client.post(f"/sessions/{sid}/live/finish").status_code == 409  # never started
    client.post(f"/sessions/{sid}/transcript", json={"text": "Mars has two moons. Done now."})
    r = client.post(f"/sessions/{sid}/live/chunk", files={"file": ("c.webm", b"x", "audio/webm")})
    assert r.status_code == 409  # a transcript session can't become live
    sid2 = client.post("/sessions", json={"title": "Live"}).json()["id"]
    r = client.post(f"/sessions/{sid2}/live/chunk", files={"file": ("c.txt", b"x", "text/plain")})
    assert r.status_code == 415


def test_whisper_silence_phrases_are_dropped():
    from app.pipeline.run import _is_noise
    assert _is_noise(" Thank you. ") and _is_noise("you") and not _is_noise("Mars has two moons.")


def test_audio_needs_speech_to_text(client, monkeypatch):
    app.state.skip_key_check = False
    monkeypatch.setenv("OPENROUTER_API_KEY", "k")
    monkeypatch.setenv("TAVILY_API_KEY", "k")
    monkeypatch.setenv("STT_BASE_URL", "")
    sid = client.post("/sessions", json={}).json()["id"]
    r = client.post(f"/sessions/{sid}/audio", files={"file": ("a.webm", b"x", "audio/webm")})
    assert r.status_code == 503 and "Speech-to-text" in r.json()["detail"]
    r = client.post(f"/sessions/{sid}/live/chunk", files={"file": ("a.webm", b"x", "audio/webm")})
    assert r.status_code == 503
