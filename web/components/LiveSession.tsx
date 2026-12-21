"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveSession } from "@/lib/useSession";
import type { ClaimView } from "@/lib/types";
import { CheckBadges, VerdictBadge, ruleFor, wasDowngraded } from "./badges";
import { EvidencePanel } from "./EvidencePanel";
import { CopyLink } from "./CopyLink";
import { LiveRecorder } from "./LiveRecorder";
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

export function LiveSession({ id, listen = false }: { id: string; listen?: boolean }) {
  const { session, segments, claims, status, error, connected } = useLiveSession(id);
  const [selected, setSelected] = useState<string | null>(null);
  const evidenceRef = useRef<HTMLElement | null>(null);

  // follow the newest decided claim until the user picks one
  const [userPicked, setUserPicked] = useState(false);
  useEffect(() => {
    if (userPicked) return;
    const decided = [...claims].reverse().find((c) => c.status === "done");
    if (decided) setSelected(decided.id);
  }, [claims, userPicked]);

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
    const m = new Map<string, ClaimView[]>();
    for (const c of claims) m.set(c.segment_id, [...(m.get(c.segment_id) ?? []), c]);
    return m;
  }, [claims]);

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
      <div className="mx-auto max-w-2xl px-5 py-20">
        <h1 className="text-3xl font-semibold tracking-tight">This check couldn&apos;t be opened</h1>
        <p className="mt-3 text-soft leading-relaxed">
          {/not found/i.test(error)
            ? "There's no check with this link. It may have been made on another server, or the link is incomplete."
            : `The checking service didn't answer (${error}). Make sure the app is running, then reload.`}
        </p>
        <Link href="/" className="mt-6 inline-block rounded-md bg-ink px-5 py-2.5 text-sm font-semibold text-paper hover:bg-ink/90">
          Start a new check
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl px-5 pt-8 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 pb-6 border-b border-line">
        <div className="min-w-0 max-w-3xl">
          <p className="flex items-center gap-2 text-sm text-muted">
            <span
              className={`size-2 rounded-full ${
                live ? (connected ? "bg-live animate-pulse" : "bg-unk") : status === "error" ? "bg-bad" : "bg-ok"
              }`}
            />
            {STATUS_LABEL[status] ?? status}
            {session && <span className="text-line-strong">/</span>}
            {session && <span>{kind}</span>}
          </p>
          <h1 className="mt-2 text-[28px] sm:text-[34px] font-semibold tracking-tight leading-[1.15] text-balance">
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
        <div className="no-print flex shrink-0 gap-2">
          <CopyLink
            path={`/session/${id}/report`}
            className="rounded-md border border-line-strong bg-sheet px-4 py-2 text-sm font-medium hover:border-ink"
          />
          <Link
            href={`/session/${id}/report`}
            className="rounded-md border border-line-strong bg-sheet px-4 py-2 text-sm font-medium hover:border-ink"
          >
            Open report
          </Link>
        </div>
      </header>

      <dl className="flex flex-wrap gap-x-8 gap-y-3 py-5 text-sm">
        {(
          [
            ["Supported", stats.SUPPORTED, "text-ok"],
            ["Contradicted", stats.CONTRADICTED, "text-bad"],
            ["Unverifiable", stats.UNVERIFIABLE, "text-unk"],
            ...(stats.checking ? [["Checking", stats.checking, "text-live"]] : []),
            ...(stats.error ? [["Couldn't check", stats.error, "text-bad"]] : []),
          ] as [string, number, string][]
        ).map(([label, n, cls]) => (
          <div key={label} className="flex items-baseline gap-2">
            <dd className={`num text-2xl font-semibold ${cls}`}>{n}</dd>
            <dt className="text-soft">{label}</dt>
          </div>
        ))}
        <div className="flex items-baseline gap-2 sm:ml-auto" title="Verdicts the AI gave that the code downgraded">
          <dd className="num text-2xl font-semibold">{stats.overruled}</dd>
          <dt className="text-soft">overruled by the gate</dt>
        </div>
      </dl>

      {error && <p className="mb-5 border-l-2 border-bad pl-4 text-sm text-bad">{error}</p>}

      {listen && ["created", "live", "loading"].includes(status) && <LiveRecorder id={id} />}

      {isArena && <Scoreboard claims={claims} done={status === "done"} />}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6 items-start">
        <section className="min-w-0" aria-label="Transcript and claims">
          <h2 className="text-sm font-medium text-soft mb-3">
            What was said <span className="text-muted font-normal">({claims.length} claims)</span>
          </h2>
          <div className="space-y-6">
            {segments.length === 0 && (
              <p className="rounded-lg border border-dashed border-line-strong px-6 py-10 text-center text-sm text-soft">
                {status === "transcribing"
                  ? "Transcribing the audio…"
                  : status === "reading"
                    ? "Reading the page…"
                  : listen || status === "live"
                    ? "What you say will appear here, about ten seconds behind."
                    : "Waiting for the first part of the transcript…"}
              </p>
            )}
            {segments.map((seg) => (
              <div key={seg.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3">
                <div className="pt-1 text-xs text-muted leading-tight">
                  {seg.start_s !== null && <div className="num">{fmtTime(seg.start_s)}</div>}
                  {seg.speaker && (
                    <div className={`font-semibold ${seg.speaker === "PRO" ? "text-ok" : seg.speaker === "CON" ? "text-bad" : "text-ink"}`}>
                      {seg.speaker}
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-serif text-[16px] leading-[1.65] text-soft">{seg.text}</p>
                  <ul className="mt-3 space-y-2">
                    {(claimsBySegment.get(seg.id) ?? []).map((c) => (
                      <li key={c.id}>
                        <button
                          onClick={() => {
                            setSelected(c.id);
                            setUserPicked(true);
                            // on narrow screens the evidence sits below the transcript: bring it into view
                            if (window.innerWidth < 1024) evidenceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                          }}
                          aria-pressed={selected === c.id}
                          className={`w-full text-left rounded-r-md border-l-[3px] pl-3 pr-3 py-2.5 transition-colors ${ruleFor(c)} ${
                            selected === c.id ? "bg-sheet ring-1 ring-line" : "hover:bg-sheet/70"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span className="text-[15px] leading-snug">{c.text}</span>
                            <VerdictBadge claim={c} />
                          </div>
                          {c.verdict && c.status === "done" && (
                            <div className="mt-1.5">
                              <CheckBadges verdict={c.verdict} compact />
                            </div>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </section>

        <aside ref={evidenceRef} className="min-w-0 break-words lg:sticky lg:top-20 scroll-mt-20" aria-label="Evidence for the selected claim">
          <h2 className="text-sm font-medium text-soft mb-3">The evidence</h2>
          <div className="rounded-xl border border-line bg-sheet/60 lg:max-h-[calc(100vh-7rem)] lg:overflow-auto">
            <EvidencePanel claim={selectedClaim} />
          </div>
        </aside>
      </div>
    </div>
  );
}
