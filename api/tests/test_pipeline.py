import asyncio

from app.pipeline.run import run_audio, run_transcript

TRANSCRIPT = (
    "Host: Welcome everyone. Mars has two moons, everyone knows that.\n"
    "Guest: Mars is the best planet. The Eiffel Tower was finished in 1925.\n"
    "Host: Mars has two moons again, by the way. And boom goes the judge."
)


def types(bus, sid):
    return [e.type for e in bus.history(sid)]


def test_full_pipeline_events_in_order_and_rows_in_db(fake_deps):
    d = fake_deps
    sid = d.db.create_session("t")
    asyncio.run(run_transcript(d, sid, TRANSCRIPT))

    evs = d.bus.history(sid)
    assert evs[0].type == "segment" and evs[-1].type == "done"
    assert [e.seq for e in evs] == list(range(1, len(evs) + 1))
    # every claim event comes before that claim's verdict
    for v in (e for e in evs if e.type == "verdict"):
        first = next(e for e in evs if e.claim_id == v.claim_id)
        assert first.type == "claim" and first.seq < v.seq

    view = d.db.session_view(sid)
    assert view["status"] == "done" and len(view["segments"]) == 3
    by_text = {c["text"]: c for c in view["claims"]}

    mars = [c for c in view["claims"] if c["text"] == "Mars has two moons."]
    assert len(mars) == 2
    assert all(c["verdict"]["final_verdict"] == "SUPPORTED" for c in mars)
    assert sorted(c["verdict"]["cached"] for c in mars) == [False, True]
    assert mars[0]["source"]["evidence"] == "Mars has two small moons, Phobos and Deimos."

    eiffel = by_text["The Eiffel Tower was completed in 1925."]["verdict"]
    assert eiffel["model_verdict"] == "CONTRADICTED" and eiffel["final_verdict"] == "UNVERIFIABLE"
    assert eiffel["gate_passed"] is False and eiffel["evidence"] == ""

    assert by_text["Mars is the best planet."]["status"] == "opinion"
    assert by_text["Mars is the best planet."]["verdict"] is None

    boom = by_text["This claim makes the judge explode."]
    assert boom["status"] == "error" and "judge exploded" in boom["error"] and boom["verdict"] is None


def test_audio_pipeline_uses_timestamps(fake_deps):
    d = fake_deps
    sid = d.db.create_session("a")
    asyncio.run(run_audio(d, sid, "clip.mp3", b"fake-bytes"))
    view = d.db.session_view(sid)
    assert view["source_type"] == "audio" and view["status"] == "done"
    assert view["segments"][0]["start_s"] == 0 and view["segments"][0]["end_s"] == 9
    assert {c["text"] for c in view["claims"]} == {"Mars has two moons.", "Mars is the best planet."}
    assert "status" in types(d.bus, sid)


def test_empty_audio_fails_honestly(fake_deps):
    d = fake_deps
    d.speech.pieces = []
    sid = d.db.create_session("a")
    asyncio.run(run_audio(d, sid, "clip.mp3", b"x"))
    assert d.db.get_session_row(sid)["status"] == "error"
    assert types(d.bus, sid)[-1] == "error"


def test_failed_session_never_leaves_claims_checking(fake_deps):
    from app.pipeline.ingest import Seg
    from app.pipeline.run import SessionRunner

    d = fake_deps
    sid = d.db.create_session("t")

    async def go():
        r = SessionRunner(d, sid)
        await r.process_segment(0, Seg("Mars has two moons, everyone knows."), [])
        await r.fail(RuntimeError("debater crashed"))

    asyncio.run(go())
    view = d.db.session_view(sid)
    assert view["status"] == "error"
    assert all(c["status"] != "checking" for c in view["claims"])


def test_speaker_label_wins_and_model_cannot_invent_one():
    from app.pipeline.extract import _speaker

    assert _speaker("S1", "Ravi", "Mount Everest is 9,500 metres tall.") == "Ravi"
    assert _speaker("S1", None, "Mount Everest is 9,500 metres tall.") is None
    assert _speaker("Asha", None, "Asha: Mars has two moons.") == "Asha"
