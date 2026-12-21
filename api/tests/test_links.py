import asyncio

import pytest
from app.clients.base import TranscriptPiece
from app.pipeline import links
from app.pipeline.links import LinkError, check_url, segments_from_link, youtube_id

from tests.fakes import FakeSearch
from tests.test_api import client, wait_done  # noqa: F401  (fixture reuse)


@pytest.mark.parametrize("url,vid", [
    ("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s", "dQw4w9WgXcQ"),
    ("https://youtu.be/dQw4w9WgXcQ?si=abc", "dQw4w9WgXcQ"),
    ("https://youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
    ("https://m.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
    ("https://www.youtube.com/watch?v=short", None),
    ("https://notyoutube.com/watch?v=dQw4w9WgXcQ", None),
])
def test_youtube_ids(url, vid):
    assert youtube_id(url) == vid


@pytest.mark.parametrize("bad", ["ftp://x.com/a", "example.com/page", "http://localhost:8000/x", "http://127.0.0.1/a",
                                 "http://[::1]/a", "http://printer.local/"])
def test_bad_links_are_refused(bad):
    with pytest.raises(LinkError):
        check_url(bad)


def test_article_becomes_segments():
    kind, title, segs = asyncio.run(segments_from_link("https://example.org/mars", FakeSearch([])))
    assert kind == "article" and title == "A page about Mars" and "Phobos" in segs[0].text


def test_youtube_uses_captions(monkeypatch):
    monkeypatch.setattr(links, "_fetch_youtube", lambda vid: [TranscriptPiece(start=0, end=4, text="Mars has two moons.")])
    kind, _, segs = asyncio.run(segments_from_link("https://youtu.be/dQw4w9WgXcQ", FakeSearch([])))
    assert kind == "youtube" and segs[0].start_s == 0 and segs[0].text == "Mars has two moons."


def test_long_article_is_cut_at_a_sentence():
    text = "Sentence number one is here. " * 400
    cut = links._first_chars(text, 3000)
    assert len(cut) <= 3000 and cut.endswith(".")


def test_link_route(client):  # noqa: F811
    sid = client.post("/sessions", json={"title": "Link"}).json()["id"]
    assert client.post(f"/sessions/{sid}/link", json={"url": "http://localhost/x"}).status_code == 422
    assert client.post(f"/sessions/{sid}/link", json={"url": "https://example.org/mars"}).status_code == 202
    body = wait_done(client, sid)
    assert body["status"] == "done" and body["source_type"] == "link"
    assert body["meta"]["kind"] == "article" and any(c["verdict"] for c in body["claims"])
    sid2 = client.post("/sessions", json={"title": "Empty"}).json()["id"]
    client.post(f"/sessions/{sid2}/link", json={"url": "https://example.org/empty"})
    body2 = wait_done(client, sid2)
    assert body2["status"] == "error" and "couldn't read" in body2["error"]


def test_link_sessions_stop_at_the_claim_limit(client, monkeypatch):  # noqa: F811
    from app.pipeline import run
    monkeypatch.setattr(run, "MAX_LINK_CLAIMS", 1)
    sid = client.post("/sessions", json={"title": "Link"}).json()["id"]
    client.post(f"/sessions/{sid}/link", json={"url": "https://example.org/mars"})
    body = wait_done(client, sid)
    assert sum(c["type"] == "factual" for c in body["claims"]) == 1
    assert body["meta"]["claim_limit"] == 1
