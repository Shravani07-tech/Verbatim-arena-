"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { Health, SessionSummary } from "@/lib/types";

type Mode = "paste" | "upload" | "record" | "link";

const MODES: { id: Mode; label: string }[] = [
  { id: "paste", label: "Paste text" },
  { id: "upload", label: "Upload audio" },
  { id: "record", label: "Record" },
  { id: "link", label: "Link" },
];

const SAMPLE = `Asha: India overtook China as the world's most populous country in 2023.
Ravi: Sure, and the Great Wall of China is visible from the Moon with the naked eye.
Asha: Chandrayaan-3 landed near the Moon's south pole in August 2023.
Ravi: Mount Everest is 9,500 metres tall, so nobody will ever climb it without oxygen.`;

const KIND: Record<string, string> = { transcript: "Transcript", audio: "Audio", arena: "AI debate", live: "Live", link: "Link" };

export default function Home() {
  const router = useRouter();
  const [health, setHealth] = useState<Health | null>(null);
  const [healthErr, setHealthErr] = useState("");
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [mode, setMode] = useState<Mode>("paste");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealthErr("The checking service isn't reachable. Start the app (npm run dev), then reload this page."));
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
      setError("The microphone is blocked. Allow microphone access in your browser, then try again.");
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
      const name =
        title.trim() ||
        (mode === "paste" ? "Pasted transcript" : mode === "link" ? link.trim().replace(/^https?:\/\/(www\.)?/, "").slice(0, 120) : file?.name || "Audio recording");
      const { id } = await api.createSession(name);
      if (mode === "paste") await api.sendTranscript(id, text);
      else if (mode === "link") await api.sendLink(id, link.trim());
      else if (file) await api.sendAudio(id, file, file.name);
      router.push(`/session/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function goLive() {
    setError("");
    setBusy(true);
    try {
      const { id } = await api.createSession(title.trim() || "Live check");
      router.push(`/session/${id}?live=1`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const ready = !busy && !recording && (mode === "paste" ? text.trim().length >= 10 : mode === "link" ? /^https?:\/\/\S+\.\S+/.test(link.trim()) : !!file);
  const keysMissing = health && !health.keys_configured;
  const noSpeech = !!health && !health.speech_configured;

  return (
    <div>
      <section className="mx-auto max-w-6xl px-5 pt-14 sm:pt-20 pb-14 grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-x-14 gap-y-10 items-center">
        <div>
          <h1 className="text-[40px] sm:text-[56px] font-semibold tracking-[-0.025em] leading-[1.02] text-balance">
            Every verdict comes with the sentence that proves it.
          </h1>
          <p className="mt-6 text-lg text-soft leading-relaxed max-w-[34rem]">
            Give it a debate, a podcast or a speech. An AI suggests a verdict for each factual claim, but it has to quote a
            real web page. Plain code then checks that quote word for word, compares its numbers and confirms it&apos;s about
            the same subject. If the quote doesn&apos;t hold up, you get <em className="font-serif">unverifiable</em>, never a
            guess.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#check" className="rounded-md bg-ink px-5 py-2.5 text-sm font-semibold text-paper hover:bg-ink/90">
              Check a transcript
            </a>
            <Link href="/arena" className="rounded-md border border-line-strong bg-sheet px-5 py-2.5 text-sm font-semibold hover:border-ink">
              Watch two AIs debate
            </Link>
          </div>
        </div>

        <figure className="rounded-xl border border-line bg-sheet p-6 sm:p-7 shadow-[0_24px_48px_-28px_rgba(24,32,46,0.35)]">
          <figcaption className="text-sm text-muted">A real result from our 40-claim benchmark</figcaption>
          <p className="mt-4 font-serif text-[24px] leading-[1.3]">Chandrayaan-3 landed on the Moon in 2019.</p>
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-bad/30 bg-bad-tint px-3 py-1 text-sm font-medium text-bad">
            <span aria-hidden>✗</span> Contradicted
          </span>
          <blockquote className="mt-5 border-t border-line pt-5 font-serif text-[17px] leading-[1.7] text-soft">
            <mark className="hl sweep against text-ink">
              On 23 August 2023, at 6:04 pm IST, Chandrayaan-3&apos;s Vikram touched down softly near the Moon&apos;s south pole
            </mark>
            , and India became the first country to land there.
          </blockquote>
          <ul className="mt-5 grid gap-1.5 text-sm">
            <li className="text-ok"><span aria-hidden className="font-semibold">✓</span> Quote found word for word in the source</li>
            <li className="text-ok"><span aria-hidden className="font-semibold">✓</span> 2023 in the source contradicts 2019 in the claim</li>
            <li className="text-ok"><span aria-hidden className="font-semibold">✓</span> Same subject: Chandrayaan-3</li>
          </ul>
        </figure>
      </section>

      <section id="check" className="scroll-mt-20 border-y border-line bg-sheet">
        <div className="mx-auto max-w-6xl px-5 py-12 grid lg:grid-cols-[16rem_minmax(0,1fr)] gap-x-14 gap-y-6">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Check a transcript</h2>
            <p className="mt-2 text-sm text-soft leading-relaxed">
              Claims appear and get checked as the text is read, a few seconds each. Opinions are shown but not checked.
            </p>
          </div>

          <div className="min-w-0 space-y-4">
            {(keysMissing || healthErr) && (
              <p className="border-l-2 border-bad pl-4 text-sm text-bad">
                {healthErr || "The API keys are missing. Add OPENROUTER_API_KEY or NVIDIA_API_KEY, and TAVILY_API_KEY, to .env (or the Vercel project settings), then restart or redeploy."}
              </p>
            )}
            <div role="tablist" aria-label="Input type" className="inline-flex rounded-lg bg-paper p-1 ring-1 ring-line">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  role="tab"
                  aria-selected={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                    mode === m.id ? "bg-sheet text-ink shadow-sm ring-1 ring-line" : "text-soft hover:text-ink"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <label className="block">
              <span className="text-sm font-medium text-soft">Title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="For example: Tuesday's panel on energy"
                className="mt-1.5 w-full rounded-md border border-line-strong bg-sheet px-3 py-2 text-[15px] outline-none focus:border-ink"
              />
            </label>

            {mode === "paste" && (
              <label className="block">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium text-soft">Transcript</span>
                  <button type="button" onClick={() => setText(SAMPLE)} className="text-sm text-live hover:underline underline-offset-2">
                    Use a sample debate
                  </button>
                </span>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={8}
                  placeholder={"Start a line with a name and a colon to keep the speaker, like this:\nAsha: India overtook China as the most populous country in 2023."}
                  className="mt-1.5 w-full rounded-md border border-line-strong bg-sheet px-3.5 py-3 font-serif text-[16px] leading-relaxed outline-none focus:border-ink"
                />
              </label>
            )}
            {mode === "upload" && !noSpeech && (
              <label className="flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line-strong bg-paper/60 py-12 cursor-pointer hover:border-ink">
                <span className="text-[15px] font-medium">{file ? file.name : "Choose an audio or video file"}</span>
                <span className="text-sm text-muted">MP3, WAV, M4A, WebM or OGG, up to 25 MB</span>
                <input type="file" accept="audio/*,video/mp4,video/webm" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            )}
            {mode === "link" && (
              <label className="block">
                <span className="text-sm font-medium text-soft">News article or YouTube video</span>
                <input
                  type="url"
                  inputMode="url"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://"
                  className="mt-1.5 w-full rounded-md border border-line-strong bg-sheet px-3 py-2 text-[15px] outline-none focus:border-ink"
                />
                <span className="mt-1.5 block text-sm text-muted">
                  Articles are read from the top, videos from their English captions. Up to 12 factual claims are
                  checked per link.
                </span>
              </label>
            )}
            {noSpeech && (mode === "upload" || mode === "record") && (
              <p className="rounded-md border border-line-strong bg-paper/60 px-6 py-8 text-sm text-soft">
                Audio can&apos;t be checked on this server because speech-to-text isn&apos;t set up. Paste a transcript or a
                link instead.
              </p>
            )}
            {mode === "record" && !noSpeech && (
              <div className="flex items-center gap-5 rounded-md border border-line-strong bg-paper/60 px-6 py-8">
                <button
                  onClick={recording ? stopRecording : startRecording}
                  className={`size-14 shrink-0 rounded-full grid place-items-center transition ${
                    recording ? "bg-bad" : "bg-sheet ring-1 ring-line-strong hover:ring-bad"
                  }`}
                  aria-label={recording ? "Stop recording" : "Start recording"}
                >
                  <span className={recording ? "size-4 rounded-[3px] bg-sheet" : "size-4 rounded-full bg-bad"} />
                </button>
                <div className="text-sm">
                  <p className="font-medium num">
                    {recording ? `Recording, ${seconds} s` : file ? "Recording ready to check" : "Record from your microphone"}
                  </p>
                  <p className="text-muted">{recording ? "Press the button again to stop." : "Press the red button to start."}</p>
                  {!recording && !file && (
                    <button
                      onClick={goLive}
                      disabled={busy || !!keysMissing}
                      className="mt-2 font-medium text-live underline underline-offset-4 hover:text-ink disabled:opacity-40"
                    >
                      Or check claims live, while you talk
                    </button>
                  )}
                </div>
              </div>
            )}
            {error && <p className="border-l-2 border-bad pl-4 text-sm text-bad">{error}</p>}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                disabled={!ready || !!keysMissing}
                onClick={submit}
                className="rounded-md bg-ink px-6 py-2.5 text-sm font-semibold text-paper hover:bg-ink/90 disabled:opacity-35 disabled:cursor-not-allowed"
              >
                {busy ? "Starting…" : "Check the claims"}
              </button>
              {health?.keys_configured && (
                <span className="text-xs text-muted">
                  Judged by {health.llm_model.replace(/^.*\//, "")} on {health.llm_providers.join(", then ")}
                  {health.speech_configured ? `, ${health.stt_model} for speech` : ""} and Tavily for search.
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {sessions.length > 0 && (
        <section className="mx-auto max-w-6xl px-5 py-12">
          <h2 className="text-lg font-semibold tracking-tight mb-4">Recent checks</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted border-b border-line">
                  <th className="py-2 pr-4 font-medium">Title</th>
                  <th className="py-2 pr-4 font-medium hidden sm:table-cell">Type</th>
                  <th className="py-2 pr-4 font-medium text-right">Claims</th>
                  <th className="py-2 pr-4 font-medium text-right">Supported</th>
                  <th className="py-2 pr-4 font-medium text-right">Contra&shy;dicted</th>
                  <th className="py-2 font-medium hidden sm:table-cell">Status</th>
                </tr>
              </thead>
              <tbody>
                {sessions.slice(0, 8).map((s) => (
                  <tr key={s.id} className="border-b border-line/70 hover:bg-sheet">
                    <td className="py-2.5 pr-4 max-w-[22rem] truncate">
                      <Link href={`/session/${s.id}`} className="font-medium hover:text-live">{s.title}</Link>
                    </td>
                    <td className="py-2.5 pr-4 text-soft hidden sm:table-cell">{KIND[s.source_type] ?? s.source_type}</td>
                    <td className="py-2.5 pr-4 text-right num">{s.n_claims}</td>
                    <td className="py-2.5 pr-4 text-right num text-ok">{s.n_supported ?? 0}</td>
                    <td className="py-2.5 pr-4 text-right num text-bad">{s.n_contradicted ?? 0}</td>
                    <td className={`py-2.5 hidden sm:table-cell ${s.status === "error" ? "text-bad" : "text-soft"}`}>
                      {s.status === "done" ? "Finished" : s.status === "error" ? "Stopped" : s.status === "created" ? "Not started" : "In progress"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
