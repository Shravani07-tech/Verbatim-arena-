/** Turn a pasted transcript or speech-to-text pieces into segments. */
import type { TranscriptPiece } from "./clients/base";
import { cpLen, cpSlice, pyRe, pyStrip } from "./text";

export const SENTENCES_PER_SEGMENT = 3;
export const SEGMENT_SECONDS = 30.0;
export const MAX_TRANSCRIPT_CHARS = 30_000;

const SENT = new RegExp(pyRe("(?<=[.!?])\\s+"), "u");
const SPEAKER = new RegExp(pyRe("^\\s*([A-Z][\\p{L}\\p{N}_ .'-]{0,30}):\\s+(.*)$"), "u");
// Python's str.splitlines() boundaries
const LINES = /\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/;

export interface Seg {
  text: string;
  speaker: string | null;
  start_s: number | null;
  end_s: number | null;
}

export const seg = (text: string, speaker: string | null = null, start_s: number | null = null, end_s: number | null = null): Seg =>
  ({ text, speaker, start_s, end_s });

/** Split into ~3-sentence segments. Lines like "Alice: ..." keep their speaker label. */
export function splitTranscript(text: string): Seg[] {
  const segs: Seg[] = [];
  for (let line of cpSlice(text, MAX_TRANSCRIPT_CHARS).split(LINES)) {
    line = pyStrip(line);
    if (!line) continue;
    let speaker: string | null = null;
    const m = SPEAKER.exec(line);
    if (m) {
      speaker = pyStrip(m[1]);
      line = m[2];
    }
    const sents = line.split(SENT).map(pyStrip).filter(Boolean);
    for (let i = 0; i < sents.length; i += SENTENCES_PER_SEGMENT) {
      const chunk = sents.slice(i, i + SENTENCES_PER_SEGMENT).join(" ");
      const last = segs[segs.length - 1];
      if (last && speaker === last.speaker && cpLen(last.text) < 80) {
        last.text += " " + chunk; // merge tiny fragments from the same speaker
      } else {
        segs.push(seg(chunk, speaker));
      }
    }
  }
  return segs;
}

/** Group speech-to-text pieces into ~30 s segments with timestamps. */
export function groupPieces(pieces: TranscriptPiece[], seconds = SEGMENT_SECONDS): Seg[] {
  const segs: Seg[] = [];
  let cur: TranscriptPiece[] = [];
  const flush = () => segs.push(seg(cur.map((x) => x.text).join(" "), null, cur[0].start, cur[cur.length - 1].end));
  for (const p of pieces) {
    if (cur.length && p.end - cur[0].start > seconds) {
      flush();
      cur = [];
    }
    cur.push(p);
  }
  if (cur.length) flush();
  return segs;
}
