import asyncio

from app.clients.base import TranscriptPiece
from app.events import EventBus
from app.pipeline.ingest import group_pieces, split_transcript


def test_late_subscriber_gets_full_history_and_live_events():
    async def go():
        bus = EventBus()
        await bus.emit("s", "segment", {"n": 1})
        got = []

        async def reader(after=0):
            async for ev in bus.subscribe("s", after=after, keepalive_s=0.05):
                if ev is not None:
                    got.append((ev.seq, ev.type))

        task = asyncio.create_task(reader())
        await asyncio.sleep(0.01)
        await bus.emit("s", "claim", {"n": 2})
        await bus.emit("s", "done", {})
        await asyncio.wait_for(task, 1)
        return got

    assert asyncio.run(go()) == [(1, "segment"), (2, "claim"), (3, "done")]


def test_resume_after_last_event_id():
    async def go():
        bus = EventBus()
        for t in ("segment", "claim", "verdict", "done"):
            await bus.emit("s", t, {})
        return [ev.type async for ev in bus.subscribe("s", after=2) if ev]

    assert asyncio.run(go()) == ["verdict", "done"]


def test_sse_format():
    async def go():
        return (await EventBus().emit("s", "verdict", {"x": 1}, claim_id="c1")).sse()

    text = asyncio.run(go())
    assert text.startswith("id: 1\nevent: verdict\ndata: ") and text.endswith("\n\n")
    assert '"claim_id": "c1"' in text


def test_split_transcript_keeps_speakers_and_groups_sentences():
    segs = split_transcript("Alice: One. Two. Three. Four.\n\nBob: Mars has two moons and that is a fact.")
    assert [(s.speaker, s.text) for s in segs] == [
        ("Alice", "One. Two. Three. Four."),
        ("Bob", "Mars has two moons and that is a fact."),
    ]


def test_group_pieces_into_30s_segments():
    pieces = [TranscriptPiece(start=i * 10, end=i * 10 + 10, text=f"p{i}") for i in range(7)]
    segs = group_pieces(pieces)
    assert [s.text for s in segs] == ["p0 p1 p2", "p3 p4 p5", "p6"]
    assert segs[1].start_s == 30 and segs[1].end_s == 60
