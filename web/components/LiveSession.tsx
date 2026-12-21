"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLiveSession } from "@/lib/useSession";
import type { ClaimView } from "@/lib/types";
import { CheckBadges, VerdictBadge, wasDowngraded } from "./badges";
import { EvidencePanel } from "./EvidencePanel";
import { Scoreboard } from "./Scoreboard";

function fmtTime(s: number | null) {
  if (s === null || s === undefined) return "";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

const STATUS_LABEL: Record<string, string> = {
  loading: "loading",
  created: "waiting for input",
  queued: "queued",
  transcribing: "transcribing audio",
  running: "checking claims",
  done: "complete",
  error: "failed",
};

export function LiveSession({ id }: { id: string }) {
  const { session, segments, claims, status, error, connected } = useLiveSession(id);
  const [selected, setSelected] = useState<string | null>(null);

  // auto-select the newest decided claim until the user picks one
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

  return (
    <div className="mx-auto max-w-7xl px-5 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2 font-mono text-xs text-muted">
            <span className={`size-2 rounded-full ${live ? (connected ? "bg-live animate-pulse" : "bg-unk") : status === "error" ? "bg-bad" : "bg-ok"}`} />
            {STATUS_LABEL[status] ?? status}
            {session && <span className="uppercase">· {session.source_type}</span>}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight mt-1">{session?.title ?? "…"}</h1>
        </div>
        <div className="flex items-center gap-2">
          {[
            ["SUPPORTED", stats.SUPPORTED, "text-ok"],
            ["CONTRADICTED", stats.CONTRADICTED, "text-bad"],
            ["UNVERIFIABLE", stats.UNVERIFIABLE, "text-unk"],
            ["CHECKING", stats.checking, "text-live"],
          ].map(([label, n, cls]) => (
            <div key={label as string} className="rounded-md border border-line bg-panel px-3 py-1.5 text-center min-w-[84px]">
              <div className={`text-xl font-semibold tabular-nums ${cls}`}>{n as number}</div>
              <div className="font-mono text-[9.5px] text-muted tracking-wider">{label as string}</div>
            </div>
          ))}
          <div className="rounded-md border border-unk/30 bg-unk/5 px-3 py-1.5 text-center min-w-[84px]" title="verdicts the gate downgraded">
            <div className="text-xl font-semibold tabular-nums text-unk">{stats.overruled}</div>
            <div className="font-mono text-[9.5px] text-unk/80 tracking-wider">GATE OVERRULED</div>
          </div>
          <Link href={`/session/${id}/report`} className="no-print ml-2 rounded-md border border-line px-3 py-2 text-sm hover:border-live/50">
            Report →
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad font-mono">{error}</div>
      )}

      {session?.source_type === "arena" && (
        <Scoreboard claims={claims} topic={String(session.meta?.topic ?? "")} done={status === "done"} />
      )}

      <div className="grid lg:grid-cols-[1.1fr_1fr] gap-5 items-start">
        <section className="min-w-0 rounded-xl border border-line bg-panel/80">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h2 className="font-mono text-xs tracking-[0.18em] text-muted">TRANSCRIPT &amp; CLAIMS</h2>
            <span className="font-mono text-[11px] text-muted">{segments.length} segments · {claims.length} claims</span>
          </div>
          <div className="divide-y divide-line/70 max-h-[calc(100vh-230px)] overflow-auto">
            {segments.length === 0 && (
              <div className="p-8 text-center text-sm text-muted scanning">
                {status === "transcribing" ? "Transcribing audio with Whisper…" : "Waiting for the first segment…"}
              </div>
            )}
            {segments.map((seg) => (
              <div key={seg.id} className="px-4 py-3.5 enter">
                <div className="flex gap-3">
                  <div className="w-14 shrink-0 font-mono text-[11px] text-muted pt-0.5">
                    {seg.start_s !== null ? fmtTime(seg.start_s) : `#${seg.idx + 1}`}
                    {seg.speaker && <div className="text-live/80 truncate">{seg.speaker}</div>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-fg/80 leading-relaxed">{seg.text}</p>
                    <div className="mt-2.5 space-y-2">
                      {(claimsBySegment.get(seg.id) ?? []).map((c) => (
                        <button
                          key={c.id}
                          onClick={() => {
                            setSelected(c.id);
                            setUserPicked(true);
                          }}
                          className={`enter w-full text-left rounded-lg border px-3 py-2.5 transition ${
                            selected === c.id ? "border-live/60 bg-live/5" : "border-line bg-ink/40 hover:border-line/0 hover:bg-panel2"
                          } ${c.status === "checking" ? "scanning" : ""}`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span className="text-sm leading-snug">{c.text}</span>
                            <VerdictBadge claim={c} />
                          </div>
                          {c.verdict && c.status === "done" && (
                            <div className="mt-2">
                              <CheckBadges verdict={c.verdict} />
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <aside className="min-w-0 break-words rounded-xl border border-line bg-panel/80 lg:sticky lg:top-20 min-h-[320px]">
          <div className="border-b border-line px-4 py-2.5">
            <h2 className="font-mono text-xs tracking-[0.18em] text-muted">CHECKED EVIDENCE</h2>
          </div>
          <EvidencePanel claim={selectedClaim} />
        </aside>
      </div>
    </div>
  );
}
