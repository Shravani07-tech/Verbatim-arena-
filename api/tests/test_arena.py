import asyncio

from app.pipeline.arena import run_arena, score

from tests.conftest import extract_handler, judge_handler


def test_arena_runs_rounds_through_the_same_pipeline(fake_deps):
    d = fake_deps
    turns = iter(["Mars has two moons, Phobos and Deimos, as NASA confirms.",
                  "The Eiffel Tower was finished in 1925, which proves my point."] * 2)
    d.llm.handlers = {"Turn": lambda _: {"text": next(turns)}, "ExtractedClaims": extract_handler,
                      "Judgment": judge_handler}
    sid = d.db.create_session("Arena: test", "arena", meta={"topic": "test", "rounds": 2})
    asyncio.run(run_arena(d, sid, "test", 2))

    view = d.db.session_view(sid)
    assert view["status"] == "done" and view["meta"]["topic"] == "test"
    assert [s["speaker"] for s in view["segments"]] == ["PRO", "CON", "PRO", "CON"]
    assert all(c["speaker"] in ("PRO", "CON") for c in view["claims"])
    # PRO: two SUPPORTED claims (+2 each). CON: invented quotes downgraded to UNVERIFIABLE (-1 each).
    assert score(view["claims"]) == {"PRO": 4, "CON": -2}


def test_score_ignores_opinions_and_errors():
    claims = [
        {"speaker": "PRO", "status": "done", "verdict": {"final_verdict": "CONTRADICTED"}},
        {"speaker": "PRO", "status": "opinion", "verdict": None},
        {"speaker": "CON", "status": "error", "verdict": None},
    ]
    assert score(claims) == {"PRO": -3, "CON": 0}
