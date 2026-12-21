"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { SessionView } from "@/lib/types";
import { checksFor, VerdictBadge, wasDowngraded } from "./badges";

export function Report({ id }: { id: string }) {
  const [s, setS] = useState<SessionView | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.session(id).then(setS).catch((e) => setErr(e.message));
  }, [id]);

  if (err) return <div className="mx-auto max-w-4xl p-8 text-bad">{err}</div>;
  if (!s) return <div className="mx-auto max-w-4xl p-8 text-muted">Loading…</div>;

  const factual = s.claims.filter((c) => c.type === "factual");
  const count = (v: string) => factual.filter((c) => c.verdict?.final_verdict === v).length;
  const overruled = factual.filter((c) => wasDowngraded(c.verdict)).length;
  const errors = factual.filter((c) => c.status === "error").length;

  return (
    <div className="mx-auto max-w-4xl px-5 py-8">
      <div className="no-print flex justify-between mb-6 text-sm">
        <Link href={`/session/${id}`} className="text-muted hover:text-fg">← Live view</Link>
        <button onClick={() => window.print()} className="rounded-md border border-line px-3 py-1.5 hover:border-live/50">Print / save PDF</button>
      </div>
      <p className="font-mono text-xs tracking-[0.2em] text-muted">FACT-CHECK REPORT</p>
      <h1 className="text-3xl font-semibold tracking-tight mt-1">{s.title}</h1>
      <p className="text-sm text-muted mt-1">
        {new Date(s.created_at).toLocaleString()} · {s.source_type} · {s.segments.length} segments
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-6">
        {[
          ["Factual claims", factual.length, ""],
          ["Supported", count("SUPPORTED"), "text-ok"],
          ["Contradicted", count("CONTRADICTED"), "text-bad"],
          ["Unverifiable", count("UNVERIFIABLE"), "text-unk"],
          ["Gate overruled", overruled, "text-unk"],
        ].map(([l, n, c]) => (
          <div key={l as string} className="rounded-lg border border-line bg-panel p-3">
            <div className={`text-2xl font-semibold tabular-nums ${c}`}>{n as number}</div>
            <div className="text-xs text-muted">{l as string}</div>
          </div>
        ))}
      </div>
      {errors > 0 && <p className="text-sm text-bad mt-3">{errors} claim(s) could not be checked because of an API error.</p>}

      <ol className="mt-8 space-y-4">
        {s.claims.map((c, i) => (
          <li key={c.id} className="rounded-lg border border-line bg-panel/70 p-4 break-inside-avoid">
            <div className="flex items-start justify-between gap-3">
              <div className="text-sm">
                <span className="font-mono text-muted mr-2">{i + 1}.</span>
                {c.speaker && <span className="font-mono text-live/80 mr-2">{c.speaker}</span>}
                {c.text}
              </div>
              <VerdictBadge claim={c} />
            </div>
            {c.verdict && (
              <div className="mt-3 text-sm space-y-2">
                <div className="font-mono text-[11px] text-muted">
                  {checksFor(c.verdict).map((k) => `${k.ok === true ? "✓" : k.ok === false ? "✗" : "–"} ${k.label}`).join("   ")}
                </div>
                {wasDowngraded(c.verdict) && (
                  <div className="text-unk text-xs">Model said {c.verdict.model_verdict}; gate downgraded it: {c.verdict.reason}.</div>
                )}
                {c.source?.evidence && (
                  <blockquote className="border-l-2 border-ok/60 pl-3 text-muted">
                    &ldquo;{c.source.evidence}&rdquo;
                    <div className="mt-1 text-xs">
                      <a href={c.source.url} target="_blank" rel="noreferrer" className="text-live hover:underline break-all">
                        {c.source.title || c.source.url}
                      </a>
                    </div>
                  </blockquote>
                )}
              </div>
            )}
            {c.status === "error" && <div className="mt-2 text-xs text-bad font-mono">{c.error}</div>}
          </li>
        ))}
      </ol>
      <p className="mt-10 text-xs text-muted">
        Every highlighted quote above was located in its source by deterministic code. Verdicts whose evidence could not be
        found, or whose numbers or subject did not match, are reported as UNVERIFIABLE.
      </p>
    </div>
  );
}
