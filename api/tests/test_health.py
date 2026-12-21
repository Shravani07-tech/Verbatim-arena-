from fastapi.testclient import TestClient

from app.main import app


def test_health_never_leaks_keys(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "secret-groq")
    monkeypatch.setenv("TAVILY_API_KEY", "secret-tavily")
    body = TestClient(app).get("/health").json()
    assert body["status"] == "ok" and body["keys_configured"] is True
    assert "secret" not in str(body)


def test_health_reports_missing_keys(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("TAVILY_API_KEY", "")
    assert TestClient(app).get("/health").json()["keys_configured"] is False
