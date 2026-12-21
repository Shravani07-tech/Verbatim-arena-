"""Turn a pasted transcript or Whisper pieces into segments."""
from __future__ import annotations

import re
from dataclasses import dataclass

from app.clients.base import TranscriptPiece

SENTENCES_PER_SEGMENT = 3
SEGMENT_SECONDS = 30.0
MAX_TRANSCRIPT_CHARS = 30_000

_SENT = re.compile(r"(?<=[.!?])\s+")
_SPEAKER = re.compile(r"^\s*([A-Z][\w .'-]{0,30}):\s+(.*)$")


@dataclass
class Seg:
    text: str
    speaker: str | None = None
    start_s: float | None = None
    end_s: float | None = None


def split_transcript(text: str) -> list[Seg]:
    """Split into ~3-sentence segments. Lines like "Alice: ..." keep their speaker label."""
    segs: list[Seg] = []
    for line in text[:MAX_TRANSCRIPT_CHARS].splitlines():
        line = line.strip()
        if not line:
            continue
        speaker = None
        m = _SPEAKER.match(line)
        if m:
            speaker, line = m.group(1).strip(), m.group(2)
        sents = [s.strip() for s in _SENT.split(line) if s.strip()]
        for i in range(0, len(sents), SENTENCES_PER_SEGMENT):
            chunk = " ".join(sents[i : i + SENTENCES_PER_SEGMENT])
            if segs and speaker == segs[-1].speaker and len(segs[-1].text) < 80:
                segs[-1].text += " " + chunk  # merge tiny fragments from the same speaker
            else:
                segs.append(Seg(chunk, speaker))
    return segs


def group_pieces(pieces: list[TranscriptPiece], seconds: float = SEGMENT_SECONDS) -> list[Seg]:
    """Group Whisper pieces into ~30 s segments with timestamps."""
    segs: list[Seg] = []
    cur: list[TranscriptPiece] = []
    for p in pieces:
        if cur and p.end - cur[0].start > seconds:
            segs.append(Seg(" ".join(x.text for x in cur), None, cur[0].start, cur[-1].end))
            cur = []
        cur.append(p)
    if cur:
        segs.append(Seg(" ".join(x.text for x in cur), None, cur[0].start, cur[-1].end))
    return segs
