"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

const CHUNK_SECONDS = 10;

/**
 * Listens to the microphone and sends a complete audio file every 10 seconds.
 * Each chunk is its own recorder run (stop, then start again), so the server always gets a playable file.
 */
export function LiveRecorder({ id, onDone }: { id: string; onDone?: () => void }) {
  const [state, setState] = useState<"idle" | "listening" | "finishing" | "done">("idle");
  const [seconds, setSeconds] = useState(0);
  const [sent, setSent] = useState(0);
  const [error, setError] = useState("");
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stopping = useRef(false);
  const offset = useRef(0);
  const pending = useRef<Promise<unknown>[]>([]);
  const clock = useRef<ReturnType<typeof setInterval> | null>(null);
  const cut = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      stopping.current = true;
      if (cut.current) clearTimeout(cut.current);
      if (clock.current) clearInterval(clock.current);
      rec.current?.state === "recording" && rec.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  function recordChunk() {
    const s = stream.current;
    if (!s) return;
    const r = new MediaRecorder(s);
    const parts: Blob[] = [];
    const started = offset.current;
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    r.onstop = () => {
      const blob = new Blob(parts, { type: r.mimeType || "audio/webm" });
      offset.current = started + CHUNK_SECONDS;
      if (blob.size > 0) {
        const ext = (r.mimeType || "audio/webm").includes("mp4") ? "m4a" : r.mimeType.includes("ogg") ? "ogg" : "webm";
        const p = api
          .sendLiveChunk(id, blob, `chunk-${started}.${ext}`, started)
          .then(() => setSent((n) => n + 1))
          .catch((e: Error) => setError(e.message));
        pending.current.push(p);
      }
      if (!stopping.current) recordChunk();
    };
    r.start();
    rec.current = r;
    cut.current = setTimeout(() => r.state === "recording" && r.stop(), CHUNK_SECONDS * 1000);
  }

  async function start() {
    setError("");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("The microphone is blocked. Allow microphone access in your browser, then try again.");
      return;
    }
    stopping.current = false;
    setState("listening");
    clock.current = setInterval(() => setSeconds((n) => n + 1), 1000);
    recordChunk();
  }

  async function stop() {
    stopping.current = true;
    setState("finishing");
    if (cut.current) clearTimeout(cut.current);
    if (clock.current) clearInterval(clock.current);
    const r = rec.current;
    if (r && r.state === "recording") {
      await new Promise<void>((resolve) => {
        r.addEventListener("stop", () => resolve(), { once: true });
        r.stop();
      });
    }
    stream.current?.getTracks().forEach((t) => t.stop());
    await Promise.allSettled(pending.current);
    try {
      if (pending.current.length) await api.finishLive(id);
      setState("done");
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
      setState("done");
    }
  }

  if (state === "done") return error ? <p className="mb-5 border-l-2 border-bad pl-4 text-sm text-bad">{error}</p> : null;

  const listening = state === "listening";
  return (
    <section className="no-print mb-6 flex flex-wrap items-center gap-5 rounded-lg border border-line-strong bg-sheet px-5 py-4" aria-live="polite">
      <button
        onClick={listening ? stop : start}
        disabled={state === "finishing"}
        className={`size-12 shrink-0 rounded-full grid place-items-center transition disabled:opacity-40 ${
          listening ? "bg-bad" : "bg-sheet ring-1 ring-line-strong hover:ring-bad"
        }`}
        aria-label={listening ? "Stop listening" : "Start listening"}
      >
        <span className={listening ? "size-4 rounded-[3px] bg-sheet" : "size-4 rounded-full bg-bad"} />
      </button>
      <div className="min-w-0 text-sm">
        <p className="font-medium num">
          {state === "idle" && "Press the red button and start talking"}
          {listening && `Listening, ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
          {state === "finishing" && "Sending the last few seconds…"}
        </p>
        <p className="text-muted">
          {state === "idle"
            ? `Every ${CHUNK_SECONDS} seconds of speech is transcribed and its claims are checked while you keep talking.`
            : `${sent} ${sent === 1 ? "part" : "parts"} sent. Claims appear below a few seconds after you say them.`}
        </p>
        {error && <p className="mt-1 text-bad">{error}</p>}
      </div>
    </section>
  );
}
