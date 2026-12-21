"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import BorderGlow from "@/components/BorderGlow";
import FlowingMenu, { type FlowingMenuItem } from "@/components/FlowingMenu";
import GlassIcons, { type GlassIconItem } from "@/components/GlassIcons";
import GlassSurface from "@/components/GlassSurface";
import KeyReveal from "@/components/KeyReveal";
import LiquidDrag, { type LiquidDragItem } from "@/components/LiquidDrag";
import { AmbientBackdrop, ArcticTooltip, ScrollReveal, VerificationRing } from "@/components/MotionPrimitives";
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

const LIQUID_PAGES: LiquidDragItem[] = [
  {
    title: "Transcript & Audio Checker",
    subtitle: "Paste a transcript, upload audio, or record from your microphone for live claim extraction.",
    badge: "Workspace · /#check",
    href: "#check",
    ctaLabel: "Open transcript checker →",
    illustration: "sheet",
    background: "#DCEAF0",
    color: "#26332D",
    imageScale: 1.05,
  },
  {
    title: "AI Debate Arena",
    subtitle: "Two AIs argue a motion while the Verbatim Gate scores only claims backed by real sources.",
    badge: "Arena · /arena",
    href: "/arena",
    ctaLabel: "Go to Debate Arena →",
    illustration: "arena",
    background: "#E8EFE8",
    color: "#26332D",
    imageScale: 1.05,
  },
  {
    title: "Deterministic Verbatim Gate",
    subtitle: "Every quote is checked word-for-word, entity-anchored, and numerically verified in code.",
    badge: "Verification Engine",
    href: "#check",
    ctaLabel: "Try a sample debate →",
    illustration: "gate",
    background: "#D8E7DC",
    color: "#26332D",
    imageScale: 1.05,
  },
  {
    title: "Printable Evidence Reports",
    subtitle: "Inspect cited spans with exact source links and export audit-ready fact-check sheets.",
    badge: "Audit Export · /report",
    href: "/arena",
    ctaLabel: "Launch a debate report →",
    illustration: "report",
    background: "#354B40",
    color: "#F4F7F2",
    imageScale: 1.05,
  },
];

const svgPill = (bg: string, accent: string, label: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160" viewBox="0 0 320 160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg}"/><stop offset="100%" stop-color="${accent}"/></linearGradient></defs><rect width="320" height="160" fill="url(#g)"/><circle cx="64" cy="80" r="34" fill="#FFFFFF" fill-opacity="0.24"/><circle cx="258" cy="80" r="46" fill="#FFFFFF" fill-opacity="0.16"/><text x="160" y="88" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" font-weight="600" fill="#26332D">${label}</text></svg>`,
  )}`;

const FLOWING_ITEMS: FlowingMenuItem[] = [
  { link: "#check", text: "Transcript Check", image: svgPill("#E8EFE8", "#A3B9A5", "Quotes") },
  { link: "/arena", text: "Debate Arena", image: svgPill("#DCEAF0", "#A3B9A5", "PRO vs CON") },
  { link: "#check", text: "Verbatim Gate", image: svgPill("#D6E5DB", "#526F70", "Code Verified") },
  { link: "/arena", text: "Live Reports", image: svgPill("#E8EFE8", "#DCEAF0", "Print PDF") },
];

const GLASS_ITEMS: GlassIconItem[] = [
  {
    color: "forest",
    label: "Transcripts",
    href: "#check",
    icon: (
      <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M7 4h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M9 13h6M9 17h4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    color: "teal",
    label: "Audio & Mic",
    href: "#check",
    icon: (
      <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    color: "sage",
    label: "Debate Arena",
    href: "/arena",
    icon: (
      <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M4 19h16M7 15V9M12 15V5M17 15v-4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    color: "frost",
    label: "Verbatim Gate",
    href: "#check",
    icon: (
      <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3Z" strokeLinejoin="round" />
        <path d="M9 12.2l2 2 4-4.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    color: "amber",
    label: "Number Check",
    href: "#check",
    icon: (
      <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M4 19V5M4 19h16" strokeLinecap="round" />
        <path d="M8 14l3-4 4 2 4-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    color: "dusty",
    label: "Audit Reports",
    href: "/arena",
    icon: (
      <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M6 9V4h12v5M6 15H4a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="6" y="14" width="12" height="6" rx="1" />
      </svg>
    ),
  },
];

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
      <section className="relative overflow-hidden">
        <AmbientBackdrop variant="hero" />

        <div className="relative mx-auto max-w-6xl px-5 pt-14 sm:pt-20 pb-16 grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-x-14 gap-y-10 items-center">
          <div>
            <GlassSurface
              borderRadius={999}
              backgroundOpacity={0.35}
              blur={10}
              distortionScale={-120}
              displace={0.45}
              refraction
              className="hero-reveal"
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1 text-xs font-medium text-forest">
                <span className="size-1.5 rounded-full bg-teal" aria-hidden />
                Deterministic evidence gate · 0% invented quotes
              </div>
            </GlassSurface>

            <h1 className="hero-reveal mt-5 text-[40px] sm:text-[56px] font-semibold tracking-[-0.025em] leading-[1.03] text-balance text-ink">
              Every verdict comes with the sentence that proves it.
            </h1>
            <p className="hero-reveal-delay-1 mt-6 text-lg text-soft leading-relaxed max-w-[34rem]">
              Give it a debate, a podcast or a speech. An AI suggests a verdict for each factual claim, but it has to quote a
              real web page. Plain code then checks that quote word for word, compares its numbers and confirms it&apos;s about
              the same subject. If the quote doesn&apos;t hold up, you get <em className="font-serif text-forest">unverifiable</em>, never a
              guess.
            </p>
            <div className="hero-reveal-delay-2 mt-8 flex flex-wrap gap-3">
              <a href="#check" className="arctic-btn-primary rounded-lg px-5 py-2.5 text-sm font-semibold">
                Check a transcript
              </a>
              <Link href="/arena" className="arctic-btn-secondary rounded-lg px-5 py-2.5 text-sm font-semibold">
                Watch two AIs debate
              </Link>
            </div>
          </div>

          <motion.figure
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
          >
            <BorderGlow
              edgeSensitivity={30}
              glowColor="160 32 52"
              backgroundColor="#FFFFFF"
              borderRadius={16}
              glowRadius={40}
              glowIntensity={1}
              coneSpread={25}
              colors={["#A3B9A5", "#526F70", "#DCEAF0"]}
              className="arctic-card-interactive p-6 sm:p-7"
            >
              <div className="-mx-6 -mt-6 sm:-mx-7 sm:-mt-7 mb-5 h-1.5 rounded-t-2xl bg-gradient-to-r from-frost via-sage to-teal/70" aria-hidden />
              <figcaption className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-wider text-soft">
                <span>A real result from our 40-claim benchmark</span>
                <span className="rounded-full bg-secondary-bg px-2.5 py-0.5 text-[11px] normal-case tracking-normal text-forest">
                  Verified by code
                </span>
              </figcaption>
              <p className="mt-4 font-serif text-[24px] leading-[1.3] text-ink">Chandrayaan-3 landed on the Moon in 2019.</p>
              <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-bad-border bg-bad-tint px-3 py-1 text-sm font-medium text-bad">
                <span aria-hidden>✗</span> Contradicted
              </span>
              <blockquote className="mt-5 border-t border-line pt-5 font-serif text-[17px] leading-[1.7] text-soft">
                <mark className="hl sweep against text-ink">
                  On 23 August 2023, at 6:04 pm IST, Chandrayaan-3&apos;s Vikram touched down softly near the Moon&apos;s south pole
                </mark>
                , and India became the first country to land there.
              </blockquote>
              <ul className="mt-5 grid gap-2 text-sm">
                <li className="text-ok flex items-center gap-2">
                  <ArcticTooltip content="Existence check located the verbatim substring in the retrieved source text.">
                    <span tabIndex={0} className="inline-flex items-center gap-2 cursor-help">
                      <span aria-hidden className="font-semibold">✓</span> Quote found word for word in the source
                    </span>
                  </ArcticTooltip>
                </li>
                <li className="text-ok flex items-center gap-2">
                  <ArcticTooltip content="Numeric gate compared 2019 in the claim against 2023 in the source span.">
                    <span tabIndex={0} className="inline-flex items-center gap-2 cursor-help">
                      <span aria-hidden className="font-semibold">✓</span> 2023 in the source contradicts 2019 in the claim
                    </span>
                  </ArcticTooltip>
                </li>
                <li className="text-ok flex items-center gap-2">
                  <ArcticTooltip content="Entity anchor verified Chandrayaan-3 appears in the cited passage.">
                    <span tabIndex={0} className="inline-flex items-center gap-2 cursor-help">
                      <span aria-hidden className="font-semibold">✓</span> Same subject: Chandrayaan-3
                    </span>
                  </ArcticTooltip>
                </li>
              </ul>
            </BorderGlow>
          </motion.figure>
        </div>
      </section>

      <section id="check" className="scroll-mt-20 border-y border-line bg-secondary-bg/65">
        <ScrollReveal className="mx-auto max-w-6xl px-5 py-14 grid lg:grid-cols-[16.5rem_minmax(0,1fr)] gap-x-14 gap-y-8">
          <div className="space-y-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-ink">Check a transcript</h2>
              <p className="mt-2 text-sm text-soft leading-relaxed">
                Claims appear and get checked as the text is read, a few seconds each. Opinions are shown but not checked.
              </p>
            </div>
            <ul className="hidden lg:grid gap-2 text-xs text-soft border-t border-line pt-4">
              <li className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-teal" aria-hidden />
                Paste text, upload audio, or record live
              </li>
              <li className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-sage" aria-hidden />
                Real-time Server-Sent Events stream
              </li>
              <li className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-forest" aria-hidden />
                Printable evidence report on completion
              </li>
            </ul>
          </div>

          <BorderGlow
            edgeSensitivity={30}
            glowColor="160 32 52"
            backgroundColor="#FFFFFF"
            borderRadius={16}
            glowRadius={40}
            glowIntensity={1}
            coneSpread={25}
            colors={["#A3B9A5", "#526F70", "#DCEAF0"]}
            className="p-6 sm:p-7 min-w-0"
          >
            <div className="space-y-5">
            {(keysMissing || healthErr) && (
              <p className="rounded-r-lg border-l-2 border-bad bg-bad-tint/55 py-2.5 pl-4 pr-3 text-sm text-bad">
                {healthErr || "The API keys are missing. Add OPENROUTER_API_KEY or NVIDIA_API_KEY, and TAVILY_API_KEY, to .env (or the Vercel project settings), then restart or redeploy."}
              </p>
            )}

            <div role="tablist" aria-label="Input type" className="inline-flex rounded-xl bg-secondary-bg/85 p-1 ring-1 ring-line">
              {MODES.map((m) => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMode(m.id)}
                    className={`relative rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${
                      active ? "text-forest" : "text-soft hover:text-ink"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="home-mode-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-sheet shadow-xs ring-1 ring-line"
                      />
                    )}
                    <span className="relative z-10">{m.label}</span>
                  </button>
                );
              })}
            </div>

            <label className="block">
              <span className="text-sm font-medium text-soft">Title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="For example: Tuesday's panel on energy"
                className="arctic-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-[15px] outline-none"
              />
            </label>

            <AnimatePresence mode="wait" initial={false}>
              {mode === "paste" && (
                <motion.label
                  key="paste"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="block"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-medium text-soft">Transcript</span>
                    <button
                      type="button"
                      onClick={() => setText(SAMPLE)}
                      className="text-sm font-medium text-teal hover:text-forest hover:underline underline-offset-4 transition-colors"
                    >
                      Use a sample debate
                    </button>
                  </span>
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={8}
                    placeholder={"Start a line with a name and a colon to keep the speaker, like this:\nAsha: India overtook China as the most populous country in 2023."}
                    className="arctic-input mt-1.5 w-full rounded-lg px-3.5 py-3 font-serif text-[16px] leading-relaxed outline-none"
                  />
                </motion.label>
              )}

              {mode === "upload" && !noSpeech && (
                <motion.label
                  key="upload"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-paper/75 py-12 px-4 text-center cursor-pointer transition-all hover:border-teal hover:bg-frost/30"
                >
                  <span className="text-[15px] font-medium text-ink">{file ? file.name : "Choose an audio or video file"}</span>
                  <span className="text-sm text-soft">MP3, WAV, M4A, WebM or OGG, up to 25 MB</span>
                  <input type="file" accept="audio/*,video/mp4,video/webm" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                </motion.label>
              )}

              {mode === "link" && (
                <motion.label
                  key="link"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="block"
                >
                  <span className="text-sm font-medium text-soft">News article or YouTube video</span>
                  <input
                    type="url"
                    inputMode="url"
                    value={link}
                    onChange={(e) => setLink(e.target.value)}
                    placeholder="https://"
                    className="arctic-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-[15px] outline-none"
                  />
                  <span className="mt-1.5 block text-sm text-soft">
                    Articles are read from the top, videos from their English captions. Up to 12 factual claims are checked per link.
                  </span>
                </motion.label>
              )}

              {noSpeech && (mode === "upload" || mode === "record") && (
                <motion.p
                  key="no-speech"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="rounded-xl border border-line-strong bg-paper/75 px-6 py-8 text-sm text-soft"
                >
                  Audio can&apos;t be checked on this server because speech-to-text isn&apos;t set up. Paste a transcript or a link instead.
                </motion.p>
              )}

              {mode === "record" && !noSpeech && (
                <motion.div
                  key="record"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="flex items-center gap-5 rounded-xl border border-line-strong bg-paper/75 px-6 py-8"
                >
                  <div className="relative shrink-0">
                    {recording && (
                      <span className="absolute -inset-1.5 rounded-full bg-bad/25 animate-ping" aria-hidden />
                    )}
                    <button
                      onClick={recording ? stopRecording : startRecording}
                      className={`relative size-14 shrink-0 rounded-full grid place-items-center transition-all duration-200 ${
                        recording
                          ? "bg-bad shadow-md scale-105"
                          : "bg-sheet ring-1 ring-line-strong hover:ring-bad hover:scale-105"
                      }`}
                      aria-label={recording ? "Stop recording" : "Start recording"}
                    >
                      <span className={recording ? "size-4 rounded-[3px] bg-sheet" : "size-4 rounded-full bg-bad"} />
                    </button>
                  </div>
                  <div className="text-sm">
                    <p className="font-medium num text-ink">
                      {recording ? `Recording, ${seconds} s` : file ? "Recording ready to check" : "Record from your microphone"}
                    </p>
                    <p className="text-soft">{recording ? "Press the button again to stop." : "Press the red button to start."}</p>
                    {!recording && !file && (
                      <button
                        onClick={goLive}
                        disabled={busy || !!keysMissing}
                        className="mt-2 font-medium text-teal underline underline-offset-4 hover:text-forest disabled:opacity-40 transition-colors"
                      >
                        Or check claims live, while you talk
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {error && <p className="rounded-r-lg border-l-2 border-bad bg-bad-tint/55 py-2 pl-4 pr-3 text-sm text-bad">{error}</p>}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                disabled={!ready || !!keysMissing}
                onClick={submit}
                className="arctic-btn-primary inline-flex items-center gap-2.5 rounded-lg px-6 py-2.5 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none"
              >
                {busy && <VerificationRing size="sm" />}
                {busy ? "Starting…" : "Check the claims"}
              </button>
              {health?.keys_configured && (
                <span className="text-xs text-soft">
                  Judged by {health.llm_model.replace(/^.*\//, "")} on {health.llm_providers.join(", then ")}
                  {health.speech_configured ? `, ${health.stt_model} for speech` : ""} and Tavily for search.
                </span>
              )}
            </div>
            <div className="border-t border-line pt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-soft">
                Sample <code className="rounded bg-secondary-bg px-1 py-0.5 font-mono text-[11px] text-forest">.env</code> key format (keys stay server-side):
              </span>
              <KeyReveal
                value="va_demo_9Vx2Lm74"
                label="API key"
                mode="hold"
                hideAfter={5000}
                prefix={3}
                suffix={4}
                background="#354B40"
                color="#F4F7F2"
                accent="#A3B9A5"
                width={352}
                radius={18}
                stagger={16}
                showIcon
                copyable
                disabled={false}
              />
            </div>
            </div>
          </BorderGlow>
        </ScrollReveal>
      </section>

      <ScrollReveal className="mx-auto max-w-6xl px-5 pt-14 pb-4">
        <div id="tour" className="scroll-mt-20 mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-teal">Interactive tour</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">Drag or swipe to explore each page</h2>
          </div>
          <p className="text-sm text-soft">Drag horizontally, use arrow keys, or click a slide action to jump straight in.</p>
        </div>
        <BorderGlow
          edgeSensitivity={30}
          glowColor="160 32 52"
          backgroundColor="#DCEAF0"
          borderRadius={16}
          glowRadius={40}
          glowIntensity={1}
          coneSpread={25}
          colors={["#A3B9A5", "#526F70", "#DCEAF0"]}
          className="h-[440px] sm:h-[500px]"
          contentClassName="h-full"
        >
          <LiquidDrag
            items={LIQUID_PAGES}
            initialIndex={0}
            duration={0.85}
            dragSensitivity={1}
            distortion={1}
            dispersion={1}
            shine={1}
            titleSize={1}
            imageSize={1}
            rotateImages={false}
            fontFamily='"IBM Plex Sans", system-ui, sans-serif'
            fontWeight={600}
            maxDpr={2}
            draggable
            keyboard
            showArrows
            loop
            className="border-0 shadow-none"
          />
        </BorderGlow>
      </ScrollReveal>

      <ScrollReveal className="mx-auto max-w-6xl px-5 pt-10 pb-8">
        <div className="h-[440px] sm:h-[520px] relative">
          <FlowingMenu
            items={FLOWING_ITEMS}
            speed={60}
            stretch={0}
            magnet={0}
            followCursor={0}
            textColor="#354B40"
            hoverTextColor="#526F70"
            bgColor="#E8EFE8"
            marqueeBgColor="#DCEAF0"
            marqueeTextColor="#26332D"
            direction="left"
            duration={0.2}
            bandInset={0}
            bandRadius={0}
            carryContent={false}
            dividers
            dimInactive={false}
            align="center"
            showIndex={false}
            showArrow={false}
            imageShape="pill"
            intro={false}
            subtleHoverOnly
            smokeWind
          />
        </div>
      </ScrollReveal>

      <ScrollReveal className="mx-auto max-w-6xl px-5 pt-4 pb-12">
        <div id="toolkit" className="scroll-mt-20 mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-teal">Verification toolkit</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">Core capabilities at a glance</h2>
          </div>
          <p className="text-sm text-soft">Hover any glass tile to inspect its action, or click to jump straight in.</p>
        </div>
        <BorderGlow
          edgeSensitivity={30}
          glowColor="160 32 52"
          backgroundColor="#F4F7F2"
          borderRadius={16}
          glowRadius={40}
          glowIntensity={1}
          coneSpread={25}
          colors={["#A3B9A5", "#526F70", "#DCEAF0"]}
          className="min-h-[420px] sm:h-[480px] relative"
          contentClassName="h-full"
        >
          <GlassIcons
            items={GLASS_ITEMS}
            size={82}
            gap={66}
            columns={3}
            roundness={0.6}
            refraction={0.8}
            bevel={0.6}
            dispersion={0}
            frost={0.2}
            shine={0.85}
            tint="#DCEAF0"
            tintOpacity={0.24}
            iconColor="#FFFFFF"
            plate="tilt"
            tilt={30}
            spread={0.5}
            hover="press"
            parallax={1}
            labels="hover"
            intro
            theme="light"
            className="border-0 shadow-none"
          />
        </BorderGlow>
      </ScrollReveal>

      {sessions.length > 0 && (
        <ScrollReveal className="mx-auto max-w-6xl px-5 py-14">
          <h2 className="text-lg font-semibold tracking-tight text-ink mb-4">Recent checks</h2>
          <BorderGlow
            edgeSensitivity={30}
            glowColor="160 32 52"
            backgroundColor="#FFFFFF"
            borderRadius={16}
            glowRadius={40}
            glowIntensity={1}
            coneSpread={25}
            colors={["#A3B9A5", "#526F70", "#DCEAF0"]}
          >
            <div className="overflow-x-auto rounded-2xl">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-secondary-bg/70 text-left text-soft border-b border-line">
                    <th className="py-3 pl-5 pr-4 font-medium">Title</th>
                    <th className="py-3 pr-4 font-medium hidden sm:table-cell">Type</th>
                    <th className="py-3 pr-4 font-medium text-right">Claims</th>
                    <th className="py-3 pr-4 font-medium text-right">Supported</th>
                    <th className="py-3 pr-4 font-medium text-right">Contra&shy;dicted</th>
                    <th className="py-3 pl-2 pr-5 font-medium hidden sm:table-cell">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {sessions.slice(0, 8).map((s) => (
                    <tr key={s.id} className="transition-colors hover:bg-paper/90">
                      <td className="py-3 pl-5 pr-4 max-w-[22rem] truncate">
                        <Link href={`/session/${s.id}`} className="font-medium text-ink hover:text-teal transition-colors">
                          {s.title}
                        </Link>
                      </td>
                      <td className="py-3 pr-4 text-soft hidden sm:table-cell">{KIND[s.source_type] ?? s.source_type}</td>
                      <td className="py-3 pr-4 text-right num text-ink">{s.n_claims}</td>
                      <td className="py-3 pr-4 text-right num font-medium text-ok">{s.n_supported ?? 0}</td>
                      <td className="py-3 pr-4 text-right num font-medium text-bad">{s.n_contradicted ?? 0}</td>
                      <td className="py-3 pl-2 pr-5 hidden sm:table-cell">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            s.status === "done"
                              ? "bg-ok-tint text-ok"
                              : s.status === "error"
                                ? "bg-bad-tint text-bad"
                                : s.status === "created"
                                  ? "bg-secondary-bg text-soft"
                                  : "bg-frost text-teal"
                          }`}
                        >
                          {s.status === "done"
                            ? "Finished"
                            : s.status === "error"
                              ? "Stopped"
                              : s.status === "created"
                                ? "Not started"
                                : "In progress"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </BorderGlow>
        </ScrollReveal>
      )}
    </div>
  );
}
