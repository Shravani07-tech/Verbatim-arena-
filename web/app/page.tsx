"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { Health, SessionSummary } from "@/lib/types";

type Mode = "paste" | "upload" | "record";

export default function Home() {
  const router = useRouter();
  const [health, setHealth] = useState<Health | null>(null);
  const [healthErr, setHealthErr] = useState("");
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [mode, setMode] = useState<Mode>("paste");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // recording
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch((e) => setHealthErr(e.message));
    api.sessions().then(setSessions).catch(() => {});
  }, []);

  async function startRecording() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: rec.mimeType || "audio/webm" });
        setFile(new File([blob], "recording.webm", { type: blob.type }));
      };
      rec.start();
      recorder.current = rec;
      setRecording(true);
      setSeconds(0);
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setError("Microphone access was denied or is unavailable.");
    }
  }

  function stopRecording() {
    recorder.current?.stop();
    setRecording(false);
    if (timer.current) clearInterval(timer.current);
  }

  async function submit() {
    setError("");
    setBusy(true);
    try {
      const name = title.trim() || (mode === "paste" ? "Pasted transcript" : file?.name || "Audio session");
      const { id } = await api.createSession(name);
      if (mode === "paste") await api.sendTranscript(id, text);
      else if (file) await api.sendAudio(id, file, file.name);
      router.push(`/session/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const ready = !busy && !recording && (mode === "paste" ? text.trim().length >= 10 : !!file);
  const keysMissing = health && !health.keys_configured;

  return (
    <div className="grid-bg">
      <section className="mx-auto max-w-7xl px-5 pt-14 pb-10 grid lg:grid-cols-[1.05fr_1fr] gap-12 items-start">
        <div className="enter">
          <p className="font-mono text-xs tracking-[0.2em] text-ok/80 mb-4">CODE OLYMPICS · ENDURANCE</p>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.05]">
            The fact-checker that
            <br />
            <span className="text-ok">can&apos;t make things up.</span>
          </h1>
          <p className="mt-5 text-muted text-lg max-w-xl leading-relaxed">
            An LLM may propose a verdict, but it must copy an exact sentence from a real source. Plain code, the{" "}
            <span className="text-fg">Verbatim Gate</span>, then checks that the sentence exists, that its numbers match, and that
            it&apos;s about the claim&apos;s subject. Fail any check and the verdict becomes{" "}
            <span className="font-mono text-unk">UNVERIFIABLE</span>.
          </p>
          <ol className="mt-8 grid sm:grid-cols-3 gap-3 text-sm">
            {[
              ["01", "Quote exists", "character-checked against the source page"],
              ["02", "Numbers match", "8.2% ≠ 8.7%, FY22 ≠ FY24"],
              ["03", "Subject anchored", "the quote is about the same thing"],
            ].map(([n, h, d]) => (
              <li key={n} className="rounded-lg border border-line bg-panel/70 p-3.5">
                <div className="font-mono text-[11px] text-ok/70">{n}</div>
                <div className="font-medium mt-1">{h}</div>
                <div className="text-muted text-xs mt-1 leading-snug">{d}</div>
              </li>
            ))}
          </ol>
        </div>

        <div className="enter rounded-xl border border-line bg-panel/90 shadow-2xl shadow-black/40">
          {(keysMissing || healthErr) && (
            <div className="m-4 mb-0 rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">
              {healthErr || "API keys missing: add GROQ_API_KEY and TAVILY_API_KEY to .env and restart the API."}
            </div>
          )}
          <div className="flex border-b border-line px-2 pt-2">
            {(["paste", "upload", "record"] as Mode[]).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition ${
                  mode === m ? "border-ok text-fg" : "border-transparent text-muted hover:text-fg"
                }`}
              >
                {m === "paste" ? "Paste transcript" : m === "upload" ? "Upload audio" : "Record"}
              </button>
            ))}
          </div>
          <div className="p-4 space-y-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Session title (optional)"
              className="w-full rounded-md bg-ink/60 border border-line px-3 py-2 text-sm outline-none focus:border-live/60"
            />
            {mode === "paste" && (
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={10}
                placeholder={"Paste a transcript. Lines like \"Alice: ...\" keep the speaker.\n\nAlice: India overtook China as the most populous country in 2023.\nBob: And the Great Wall is visible from the Moon."}
                className="w-full rounded-md bg-ink/60 border border-line px-3 py-2.5 text-sm leading-relaxed outline-none focus:border-live/60 font-mono"
              />
            )}
            {mode === "upload" && (
              <label className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line bg-ink/40 py-12 cursor-pointer hover:border-live/50">
                <span className="text-sm">{file ? file.name : "Choose an audio file"}</span>
                <span className="text-xs text-muted">mp3, wav, m4a, webm, ogg · up to 25 MB</span>
                <input type="file" accept="audio/*,video/mp4,video/webm" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            )}
            {mode === "record" && (
              <div className="flex flex-col items-center gap-3 rounded-md border border-line bg-ink/40 py-10">
                <button
                  onClick={recording ? stopRecording : startRecording}
                  className={`size-16 rounded-full grid place-items-center ring-4 transition ${
                    recording ? "bg-bad ring-bad/30 animate-pulse" : "bg-panel2 ring-line hover:ring-bad/40"
                  }`}
                  aria-label={recording ? "Stop recording" : "Start recording"}
                >
                  <span className={recording ? "size-5 rounded-sm bg-white" : "size-5 rounded-full bg-bad"} />
                </button>
                <span className="font-mono text-sm text-muted">
                  {recording ? `recording ${seconds}s` : file ? `${file.name} ready` : "tap to record, tap again to stop"}
                </span>
              </div>
            )}
            {error && <p className="text-sm text-bad">{error}</p>}
            <button
              disabled={!ready || !!keysMissing}
              onClick={submit}
              className="w-full rounded-md bg-ok text-ink font-semibold py-2.5 text-sm transition hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {busy ? "Starting…" : "Check claims →"}
            </button>
            {health && (
              <p className="text-[11px] font-mono text-muted/70 text-center">
                LLM {health.llm_model} · speech {health.stt_model} · search Tavily
              </p>
            )}
          </div>
        </div>
      </section>

      {sessions.length > 0 && (
        <section className="mx-auto max-w-7xl px-5 pb-16">
          <h2 className="font-mono text-xs tracking-[0.2em] text-muted mb-3">RECENT SESSIONS</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {sessions.slice(0, 9).map((s) => (
              <Link key={s.id} href={`/session/${s.id}`} className="rounded-lg border border-line bg-panel/70 p-4 hover:border-live/40 transition">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{s.title}</span>
                  <span className="font-mono text-[10px] text-muted uppercase">{s.source_type}</span>
                </div>
                <div className="mt-2 flex gap-3 font-mono text-xs">
                  <span className="text-muted">{s.n_claims} claims</span>
                  <span className="text-ok">✓ {s.n_supported ?? 0}</span>
                  <span className="text-bad">✗ {s.n_contradicted ?? 0}</span>
                  <span className="text-muted ml-auto">{s.status}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
