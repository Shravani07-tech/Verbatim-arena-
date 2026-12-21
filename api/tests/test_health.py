from app.main import app
from fastapi.testclient import TestClient


def test_health_never_leaks_keys(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "secret-openrouter")
    monkeypatch.setenv("NVIDIA_API_KEY", "")
    monkeypatch.setenv("TAVILY_API_KEY", "secret-tavily")
    body = TestClient(app).get("/health").json()
    assert body["status"] == "ok" and body["keys_configured"] is True
    assert body["llm_providers"] == ["OpenRouter"]
    assert "secret" not in str(body)


def test_health_reports_missing_keys(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.setenv("NVIDIA_API_KEY", "")
    monkeypatch.setenv("TAVILY_API_KEY", "")
    assert TestClient(app).get("/health").json()["keys_configured"] is False


def test_nvidia_alone_is_enough(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.setenv("NVIDIA_API_KEY", "secret-nv")
    monkeypatch.setenv("TAVILY_API_KEY", "secret-tavily")
    body = TestClient(app).get("/health").json()
    assert body["keys_configured"] is True and body["llm_providers"] == ["NVIDIA"]


def test_speech_is_optional(monkeypatch):
    monkeypatch.setenv("STT_BASE_URL", "")
    assert TestClient(app).get("/health").json()["speech_configured"] is False
