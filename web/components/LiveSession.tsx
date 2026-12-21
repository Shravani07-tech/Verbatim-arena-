"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveSession } from "@/lib/useSession";
import type { ClaimView } from "@/lib/types";
import { CheckBadges, VerdictBadge, ruleFor, wasDowngraded } from "./badges";
import BorderGlow from "./BorderGlow";
import { EvidencePanel } from "./EvidencePanel";
import { CopyLink } from "./CopyLink";
import { LiveRecorder } from "./LiveRecorder";
import GlassSurface from "./GlassSurface";
import KeyReveal from "./KeyReveal";
import { AnimatedCounter, ArcticTooltip, SkeletonBlock, VerificationRing } from "./MotionPrimitives";
import { Scoreboard } from "./Scoreboard";

function fmtTime(s: number | null) {
  if (s === null || s === undefined) return "";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

const STATUS_LABEL: Record<string, string> = {
  loading: "Loading",
  created: "Waiting for input",
  queued: "Queued",
  transcribing: "Transcribing the audio",
  running: "Checking claims live",
  live: "Listening live",
  reading: "Reading the page",
  done: "Finished",
  error: "Stopped with an error",
};

type VerdictFilter = "ALL" | "SUPPORTED" | "CONTRADICTED" | "UNVERIFIABLE" | "OVERRULED";

const FILTERS: { id: VerdictFilter; label: string }[] = [
  { id: "ALL", label: "All claims" },
  { id: "SUPPORTED", label: "Supported" },
  { id: "CONTRADICTED", label: "Contradicted" },
  { id: "UNVERIFIABLE", label: "Unverifiable" },
  { id: "OVERRULED", label: "Overruled by gate" },
];

export function LiveSession({ id, listen = false }: { id: string; listen?: boolean }) {
  const { session, segments, claims, status, error, connected } = useLiveSession(id);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<VerdictFilter>("ALL");
  const [filterOpen, setFilterOpen] = useState(false);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  const evidenceRef = useRef<HTMLElement | null>(null);

  // follow the newest decided claim until the user picks one
  const [userPicked, setUserPicked] = useState(false);
  useEffect(() => {
    if (userPicked) return;
    const decided = [...claims].reverse().find((c) => c.status === "done");
    if (decided) setSelected(decided.id);
  }, [claims, userPicked]);

  useEffect(() => {
    if (!filterOpen) return;
    const onDown = (e: MouseEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFilterOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [filterOpen]);

  const stats = useMemo(() => {
    const s = { SUPPORTED: 0, CONTRADICTED: 0, UNVERIFIABLE: 0, checking: 0, opinion: 0, error: 0, overruled: 0 };
    for (const c of claims) {
      if (c.status === "done" && c.verdict) s[c.verdict.final_verdict]++;
      else if (c.status === "checking") s.checking++;
      else if (c.status === "opinion") s.opinion++;
      else if (c.status === "error") s.error++;
      if (wasDowngraded(c.verdict)) s.overruled++;
    }
    return s;
  }, [claims]);

  const selectedClaim = claims.find((c) => c.id === selected) ?? null;

  const claimsBySegment = useMemo(() => {
    const matchesFilter = (c: ClaimView) => {
      if (filter === "ALL") return true;
      if (filter === "OVERRULED") return wasDowngraded(c.verdict);
      return c.status === "done" && c.verdict?.final_verdict === filter;
    };
    const m = new Map<string, ClaimView[]>();
    for (const c of claims) {
      if (matchesFilter(c)) {
        m.set(c.segment_id, [...(m.get(c.segment_id) ?? []), c]);
      }
    }
    return m;
  }, [claims, filter]);

  const visibleSegments = useMemo(() => {
    if (filter === "ALL") return segments;
    return segments.filter((seg) => (claimsBySegment.get(seg.id)?.length ?? 0) > 0);
  }, [segments, claimsBySegment, filter]);

  const live = !["done", "error"].includes(status);
  const isArena = session?.source_type === "arena";
  const kind = isArena
    ? "AI debate"
    : session?.source_type === "audio"
      ? "Audio"
      : session?.source_type === "live" || listen
        ? "Live microphone"
        : session?.source_type === "link"
          ? session.meta?.kind === "youtube"
            ? "YouTube captions"
            : "Article"
          : "Transcript";

  if (!session && error)
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="mx-auto max-w-2xl px-5 py-20"
      >
        <BorderGlow backgroundColor="#FFFFFF" borderRadius={16} glowRadius={40} className="p-8">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">This check couldn&apos;t be opened</h1>
          <p className="mt-3 text-soft leading-relaxed">
            {/not found/i.test(error)
              ? "There's no check with this link. It may have been made on another server, or the link is incomplete."
              : `The checking service didn't answer (${error}). Make sure the app is running, then reload.`}
          </p>
          <Link href="/" className="arctic-btn-primary mt-6 inline-block rounded-lg px-5 py-2.5 text-sm font-semibold">
            Start a new check
          </Link>
        </BorderGlow>
      </motion.div>
    );

  const statItems: [string, number, string, string, string][] = [
    ["Supported", stats.SUPPORTED, "text-ok", "rgba(163, 185, 165, 0.7)", "#EFF6F0"],
    ["Contradicted", stats.CONTRADICTED, "text-bad", "rgba(206, 160, 158, 0.7)", "#FAF0EF"],
    ["Unverifiable", stats.UNVERIFIABLE, "text-unk", "rgba(210, 182, 121, 0.7)", "#FBF5E8"],
    ...(stats.checking ? [["Checking", stats.checking, "text-teal", "rgba(82, 111, 112, 0.45)", "#EAF2F6"] as [string, number, string, string, string]] : []),
    ...(stats.error ? [["Couldn't check", stats.error, "text-bad", "rgba(206, 160, 158, 0.7)", "#FAF0EF"] as [string, number, string, string, string]] : []),
  ];

  const activeFilterLabel = FILTERS.find((f) => f.id === filter)?.label ?? "All claims";

  return (
    <div className="mx-auto max-w-6xl px-5 pt-8 pb-16">
      <motion.header
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 pb-6 border-b border-line"
      >
        <div className="min-w-0 max-w-3xl">
          <GlassSurface borderRadius={999} backgroundOpacity={0.32} blur={10} refraction>
            <p className={`flex items-center gap-2 rounded-full px-3.5 py-1 text-xs sm:text-sm ${
              live ? "bg-frost/55 text-forest ring-1 ring-teal/35" : "text-soft"
            }`}>
              <span className="relative flex size-2.5 items-center justify-center">
                {live && (
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-teal opacity-60" />
                )}
                <span
                  className={`relative size-2 rounded-full ${
                    live ? (connected ? "bg-teal" : "bg-unk") : status === "error" ? "bg-bad" : "bg-ok"
                  }`}
                />
              </span>
              <span className="font-semibold text-ink">{STATUS_LABEL[status] ?? status}</span>
              {session && <span className="text-line-strong">/</span>}
              {session && <span>{kind}</span>}
              {live && claims.length > 0 && stats.checking > 0 && (
                <span className="text-teal font-medium">· {claims.length - stats.checking}/{claims.length} checked</span>
              )}
            </p>
          </GlassSurface>
          <h1 className="mt-2.5 text-[28px] sm:text-[34px] font-semibold tracking-tight leading-[1.15] text-balance text-ink">
            {isArena ? String(session?.meta?.topic ?? session?.title) : (session?.title ?? "Loading…")}
          </h1>
          {typeof session?.meta?.url === "string" && (
            <a href={session.meta.url} target="_blank" rel="noreferrer" className="mt-1 block truncate text-sm text-muted hover:text-live">
              {String(session.meta.page_title || session.meta.url)}
            </a>
          )}
          {typeof session?.meta?.claim_limit === "number" && (
            <p className="mt-1 text-sm text-soft">
              Checked the first {session.meta.claim_limit} factual claims on the page, to stay within the free AI quota.
            </p>
          )}
        </div>
        <div className="no-print flex flex-wrap items-center gap-3">
          <KeyReveal
            value={id}
            label="Session key"
            mode="hold"
            hideAfter={5000}
            prefix={3}
            suffix={4}
            background="#354B40"
            color="#F4F7F2"
            accent="#A3B9A5"
            width={260}
            radius={14}
            stagger={16}
            showIcon
            copyable
          />
          <GlassSurface
            borderRadius={10}
            backgroundOpacity={0.25}
            blur={10}
            refraction
            className="shrink-0 transition-transform duration-150 hover:-translate-y-0.5"
          >
            <CopyLink
              path={`/session/${id}/report`}
              className="px-4 py-2 text-sm font-medium text-ink hover:text-forest transition-colors"
            />
          </GlassSurface>
          <GlassSurface
            borderRadius={10}
            backgroundOpacity={0.28}
            blur={10}
            refraction
            className="shrink-0 transition-transform duration-150 hover:-translate-y-0.5"
          >
            <Link
              href={`/session/${id}/report`}
              className="px-4 py-2 text-sm font-medium text-ink hover:text-forest transition-colors"
            >
              Open report
            </Link>
          </GlassSurface>
        </div>
      </motion.header>

      <dl className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch gap-3 py-5 text-sm">
        {statItems.map(([label, n, cls, borderCol, bgCol]) => (
          <BorderGlow
            key={label}
            backgroundColor={bgCol}
            borderColor={borderCol}
            borderRadius={12}
            glowRadius={26}
            className="arctic-card-interactive px-4 py-2.5"
          >
            <div className="flex items-baseline justify-between sm:justify-start gap-2.5">
              <dd className={`text-2xl font-semibold ${cls}`}>
                <AnimatedCounter value={n} />
              </dd>
              <dt className="text-soft font-medium">{label}</dt>
            </div>
          </BorderGlow>
        ))}
        <ArcticTooltip as="div" content="Verdicts the AI gave that the code downgraded" className="col-span-2 sm:ml-auto">
          <BorderGlow
            backgroundColor="#FFFFFF"
            borderRadius={12}
            glowRadius={28}
            className="arctic-card-interactive w-full sm:w-auto px-4 py-2.5 cursor-help"
          >
            <div tabIndex={0} className="flex items-baseline justify-between sm:justify-start gap-2.5 focus-visible:outline-none">
              <dd className="text-2xl font-semibold text-forest">
                <AnimatedCounter value={stats.overruled} />
              </dd>
              <dt className="text-soft font-medium">overruled by the gate</dt>
            </div>
          </BorderGlow>
        </ArcticTooltip>
      </dl>

      {error && <p className="mb-5 rounded-r-lg border-l-2 border-bad bg-bad-tint/50 py-2 pl-4 pr-3 text-sm text-bad">{error}</p>}

      {listen && ["created", "live", "loading"].includes(status) && <LiveRecorder id={id} />}

      {isArena && <Scoreboard claims={claims} done={status === "done"} />}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6 items-start">
        <section className="min-w-0" aria-label="Transcript and claims">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-soft">
              What was said{" "}
              <span className={live && claims.length === 0 ? "text-teal font-medium" : "text-muted font-normal"}>
                {live && claims.length === 0
                  ? "(extracting claims…)"
                  : live && stats.checking > 0
                    ? `(${claims.length - stats.checking} of ${claims.length} checked)`
                    : `(${claims.length} claims)`}
              </span>
            </h2>

            {claims.length > 0 && (
              <div ref={filterMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={filterOpen}
                  aria-haspopup="listbox"
                  onClick={() => setFilterOpen((o) => !o)}
                  className="arctic-btn-secondary inline-flex items-center gap-2 rounded-lg px-3 py-1 text-xs font-medium text-soft"
                >
                  <span>{activeFilterLabel}</span>
                  <svg
                    viewBox="0 0 16 16"
                    className={`size-3.5 text-teal transition-transform duration-200 ${filterOpen ? "rotate-180" : ""}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <AnimatePresence>
                  {filterOpen && (
                    <motion.ul
                      role="listbox"
                      aria-label="Filter claims by verdict"
                      initial={{ opacity: 0, y: -5, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute right-0 z-20 mt-1.5 w-48 origin-top-right rounded-xl border border-line bg-sheet p-1 shadow-lg"
                    >
                      {FILTERS.map((f) => (
                        <li key={f.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={filter === f.id}
                            onClick={() => {
                              setFilter(f.id);
                              setFilterOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                              filter === f.id ? "bg-secondary-bg text-forest" : "text-soft hover:bg-paper hover:text-ink"
                            }`}
                          >
                            <span>{f.label}</span>
                            {filter === f.id && <span className="size-1.5 rounded-full bg-teal" />}
                          </button>
                        </li>
                      ))}
                    </motion.ul>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>

          <div className="space-y-6">
            {segments.length === 0 && (
              <BorderGlow backgroundColor="#FFFFFF" borderRadius={14} glowRadius={32} className="p-6">
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <VerificationRing size="md" />
                    <p className="text-sm font-medium text-ink">
                      {status === "transcribing"
                        ? "Transcribing the audio…"
                        : status === "reading"
                          ? "Reading the page…"
                          : listen || status === "live"
                            ? "What you say will appear here, about ten seconds behind."
                            : "Waiting for the first part of the transcript…"}
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    <SkeletonBlock className="h-4 w-10/12" />
                    <SkeletonBlock className="h-4 w-8/12" />
                    <SkeletonBlock className="h-14 w-full rounded-lg" />
                  </div>
                </div>
              </BorderGlow>
            )}

            {segments.length > 0 && visibleSegments.length === 0 && (
              <BorderGlow backgroundColor="#FFFFFF" borderRadius={14} glowRadius={30} className="p-6 text-center">
                <div className="space-y-2">
                  <p className="text-sm text-soft">No claims match &ldquo;{activeFilterLabel}&rdquo; yet.</p>
                  <button
                    type="button"
                    onClick={() => setFilter("ALL")}
                    className="text-xs font-semibold text-teal hover:underline underline-offset-4"
                  >
                    Show all claims
                  </button>
                </div>
              </BorderGlow>
            )}

            {visibleSegments.map((seg) => (
              <motion.div
                key={seg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3"
              >
                <div className="pt-1 text-xs text-muted leading-tight">
                  {seg.start_s !== null && <div className="num font-medium text-soft">{fmtTime(seg.start_s)}</div>}
                  {seg.speaker && (
                    <div
                      className={`font-semibold ${
                        seg.speaker === "PRO" ? "text-ok" : seg.speaker === "CON" ? "text-bad" : "text-forest"
                      }`}
                    >
                      {seg.speaker}
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-serif text-[16px] leading-[1.65] text-soft">{seg.text}</p>
                  <ul className="mt-3 space-y-2.5">
                    {(claimsBySegment.get(seg.id) ?? []).map((c) => {
                      const active = selected === c.id;
                      return (
                        <motion.li
                          key={c.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        >
                          <button
                            onClick={() => {
                              setSelected(c.id);
                              setUserPicked(true);
                              // on narrow screens the evidence sits below the transcript: bring it into view
                              if (window.innerWidth < 1024) evidenceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }}
                            aria-pressed={active}
                            className={`w-full text-left rounded-r-xl border border-l-[3px] pl-3.5 pr-3.5 py-3 transition-all duration-200 ${ruleFor(c)} ${
                              active
                                ? "bg-sheet border-sage/80 shadow-[0_10px_28px_-12px_rgba(82,111,112,0.42)] ring-1 ring-frost"
                                : "bg-sheet/75 border-line/70 hover:bg-sheet hover:border-sage/70 hover:shadow-[0_8px_22px_-10px_rgba(163,185,165,0.55)] hover:-translate-y-0.5"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <span className="text-[15px] leading-snug text-ink">{c.text}</span>
                              <VerdictBadge claim={c} />
                            </div>
                            {c.verdict && c.status === "done" && (
                              <div className="mt-2">
                                <CheckBadges verdict={c.verdict} compact />
                              </div>
                            )}
                          </button>
                        </motion.li>
                      );
                    })}
                  </ul>
                </div>
              </motion.div>
            ))}

            {live && segments.length > 0 && claims.length === 0 && (
              <BorderGlow backgroundColor="#FFFFFF" borderRadius={14} glowRadius={32} className="p-5">
                <div className="space-y-3.5">
                  <div className="flex items-center gap-3">
                    <VerificationRing size="md" />
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        Extracting factual claims and searching web sources…
                      </p>
                      <p className="text-xs text-soft">
                        Claims and verdicts will appear below in a few seconds.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <SkeletonBlock className="h-12 w-full rounded-lg" />
                    <SkeletonBlock className="h-12 w-full rounded-lg" />
                  </div>
                </div>
              </BorderGlow>
            )}
          </div>
        </section>

        <aside ref={evidenceRef} className="min-w-0 break-words lg:sticky lg:top-20 scroll-mt-20" aria-label="Evidence for the selected claim">
          <h2 className="text-sm font-medium text-soft mb-3">The evidence</h2>
          <BorderGlow
            backgroundColor="#FFFFFF"
            borderRadius={16}
            glowRadius={40}
            className="lg:max-h-[calc(100vh-7rem)] lg:overflow-auto"
          >
            <EvidencePanel claim={selectedClaim} busy={live} />
          </BorderGlow>
        </aside>
      </div>
    </div>
  );
}
