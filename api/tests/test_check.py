import asyncio
import json

import httpx
import pytest
from app.clients.base import LLMOutputError, SearchResult
from app.clients.http import ExternalAPIError, request_with_retry
from app.clients.llm_client import ChatClient, Provider, parse_json
from app.models import ExtractedClaims
from app.pipeline.check import check_claim
from app.pipeline.extract import extract_claims
from app.pipeline.retrieve import clean_text, select_passages, to_sources

from tests.fakes import FakeLLM, FakeSearch

PAGE = (
    "# Mars\n\nMars is the fourth planet from the [Sun](https://en.wikipedia.org/wiki/Sun). "
    "It has a thin atmosphere. **Mars has two small moons, Phobos and Deimos.** "
    "Olympus Mons is the largest volcano. " + "Filler sentence about rocks. " * 80
)
RESULTS = [SearchResult(url="https://example.org/mars", title="Mars", content="snippet", raw_content=PAGE)]


def test_clean_text_strips_markdown_links_and_urls():
    t = clean_text(PAGE)
    assert "Mars is the fourth planet from the Sun." in t
    assert "**" not in t and "https://" not in t and "#" not in t


def test_to_sources_numbers_ids_and_falls_back_to_snippet():
    srcs = to_sources([*RESULTS, SearchResult(url="https://b.org", title="B", content="Only a snippet here.", raw_content=None)])
    assert list(srcs) == ["S1", "S2"] and srcs["S2"].raw_text == "Only a snippet here."


def test_select_passages_finds_relevant_window():
    passages = select_passages(clean_text(PAGE), "Mars has two moons")
    assert any("Phobos and Deimos" in p for p in passages)


def test_check_claim_end_to_end_with_fakes():
    llm = FakeLLM({"Judgment": lambda _: {
        "verdict": "SUPPORTED", "source_id": "S1",
        "quote": "Mars has two small moons, Phobos and Deimos.", "explanation": "stated"}})
    out = asyncio.run(check_claim("Mars has two moons", llm, FakeSearch(RESULTS)))
    assert out.result.final_verdict == "SUPPORTED" and out.result.match_type == "exact"
    assert out.sources["S1"].raw_text[out.result.span_start : out.result.span_end] == out.result.evidence


def test_invented_quote_is_rejected_end_to_end():
    llm = FakeLLM({"Judgment": lambda _: {
        "verdict": "SUPPORTED", "source_id": "S1",
        "quote": "NASA confirmed in 2021 that Mars has exactly two moons.", "explanation": "made up"}})
    out = asyncio.run(check_claim("Mars has two moons", llm, FakeSearch(RESULTS)))
    assert out.judgment.verdict == "SUPPORTED" and out.result.final_verdict == "UNVERIFIABLE"


def test_extract_dedupes_and_fills_speaker():
    llm = FakeLLM({"ExtractedClaims": lambda _: {"claims": [
        {"text": "Mars has two moons.", "type": "factual"},
        {"text": "mars has two  moons.", "type": "FACTUAL"},
        {"text": "Mars is the best planet.", "type": "opinion"}]}})
    claims = asyncio.run(extract_claims("...", [], llm, speaker="PRO"))
    assert [c.type for c in claims] == ["factual", "opinion"] and claims[0].speaker == "PRO"


def _client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_retry_then_success(monkeypatch):
    monkeypatch.setattr(asyncio, "sleep", lambda s: _noop())
    calls = {"n": 0}

    def handler(req):
        calls["n"] += 1
        return httpx.Response(429 if calls["n"] == 1 else 200, json={"ok": True}, headers={"retry-after": "0"})

    resp = asyncio.run(request_with_retry(_client(handler), "GET", "https://x", service="t"))
    assert resp.status_code == 200 and calls["n"] == 2


async def _noop():
    return None


def test_non_retryable_error_does_not_leak_key():
    async def go():
        client = ChatClient([Provider("P", "https://p.test", "sk-secret", ["m"])], http=_client(lambda r: httpx.Response(401, text="bad key")))
        await client.chat_json("s", "u", ExtractedClaims)

    with pytest.raises(ExternalAPIError) as exc:
        asyncio.run(go())
    assert "sk-secret" not in str(exc.value)


def test_invalid_json_retried_once_then_error():
    calls = {"n": 0}

    def handler(req):
        calls["n"] += 1
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"claims": "nope"}'}}]})

    async def go():
        await ChatClient([Provider("P", "https://p.test", "k", ["m"])], http=_client(handler)).chat_json("s", "u", ExtractedClaims)

    with pytest.raises(LLMOutputError):
        asyncio.run(go())
    assert calls["n"] == 2


def test_quota_429_falls_back_to_next_model_and_remembers():
    seen = []

    def handler(req):
        model = json.loads(req.content)["model"]
        seen.append(model)
        if model == "big":
            return httpx.Response(429, headers={"retry-after": "3600"}, json={"error": "daily quota"})
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"claims": []}'}}]})

    async def go():
        c = ChatClient([Provider("P", "https://p.test", "k", ["big", "small"])], http=_client(handler))
        await c.chat_json("s", "u", ExtractedClaims)
        await c.chat_json("s", "u", ExtractedClaims)

    asyncio.run(go())
    assert seen == ["big", "small", "small"]


def test_falls_back_from_openrouter_to_nvidia_and_skips_unkeyed_providers():
    seen = []

    def handler(req):
        seen.append((req.url.host, json.loads(req.content)["model"]))
        if req.url.host == "or.test":
            return httpx.Response(402, json={"error": "no credits"})
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"claims": []}'}}]})

    async def go():
        c = ChatClient([Provider("OpenRouter", "https://or.test", "k1", ["a", "b"]),
                        Provider("Unkeyed", "https://none.test", "", ["x"]),
                        Provider("NVIDIA", "https://nv.test", "k2", ["n"])], http=_client(handler))
        await c.chat_json("s", "u", ExtractedClaims)
        assert c.last_model == "NVIDIA: n"

    asyncio.run(go())
    assert seen == [("or.test", "a"), ("or.test", "b"), ("nv.test", "n")]


def test_model_without_json_mode_is_asked_again_in_plain_text():
    bodies = []

    def handler(req):
        body = json.loads(req.content)
        bodies.append("response_format" in body)
        if "response_format" in body:
            return httpx.Response(400, text='{"error": "response_format is not supported"}')
        return httpx.Response(200, json={"choices": [{"message": {"content": '<think>hmm</think>```json\n{"claims": []}\n```'}}]})

    async def go():
        c = ChatClient([Provider("P", "https://p.test", "k", ["m"])], http=_client(handler))
        await c.chat_json("s", "u", ExtractedClaims)
        await c.chat_json("s", "u", ExtractedClaims)  # remembered: no second 400

    asyncio.run(go())
    assert bodies == [True, False, False]


def test_parse_json_tolerates_wrappers():
    assert parse_json('Sure! {"a": 1} hope that helps') == {"a": 1}
    assert parse_json("<think>x</think>\n{\"a\": 2}") == {"a": 2}


def test_no_provider_configured_is_a_clear_error():
    with pytest.raises(ExternalAPIError, match="no AI provider configured"):
        asyncio.run(ChatClient([Provider("P", "https://p.test", "", ["m"])]).chat_json("s", "u", ExtractedClaims))
