"use client";

import Link from "next/link";
import { CopyLink } from "./CopyLink";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { SessionView } from "@/lib/types";
import { CheckBadges, VERDICT_WORD, VerdictBadge, ruleFor, wasDowngraded } from "./badges";

export function Report({ id }: { id: string }) {
  const [s, setS] = useState<SessionView | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.session(id).then(setS).catch((e) => setErr(e.message));
  }, [id]);

  if (err) return <p className="mx-auto max-w-3xl px-5 py-12 text-bad">This report couldn&apos;t load: {err}</p>;
  if (!s) return <p className="mx-auto max-w-3xl px-5 py-12 text-muted">Loading the report…</p>;

  const factual = s.claims.filter((c) => c.type === "factual");
  const count = (v: string) => factual.filter((c) => c.verdict?.final_verdict === v).length;
  const overruled = factual.filter((c) => wasDowngraded(c.verdict)).length;
  const errors = factual.filter((c) => c.status === "error").length;
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const heading = s.source_type === "arena" ? String(s.meta?.topic ?? s.title) : s.title;

  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <div className="no-print flex justify-between items-center mb-10 text-sm">
        <Link href={`/session/${id}`} className="text-soft hover:text-ink">Back to the live view</Link>
        <div className="flex gap-2">
          <CopyLink path={`/session/${id}/report`} className="rounded-md border border-line-strong bg-sheet px-4 py-2 font-medium hover:border-ink" />
          <button onClick={() => window.print()} className="rounded-md border border-line-strong bg-sheet px-4 py-2 font-medium hover:border-ink">
            Print or save as PDF
          </button>
        </div>
      </div>

      <header className="border-b-2 border-ink pb-6">
        <p className="text-sm text-muted">
          Fact-check report, {new Date(s.created_at).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" })}
        </p>
        <h1 className="mt-2 text-[32px] font-semibold tracking-tight leading-tight text-balance">{heading}</h1>
        <p className="mt-4 font-serif text-[18px] leading-relaxed text-soft">
          Of {n(factual.length, "factual claim", "factual claims")}, {count("SUPPORTED")} {count("SUPPORTED") === 1 ? "was" : "were"}{" "}
          supported and {count("CONTRADICTED")} contradicted by a quote that code found in the source.{" "}
          {count("UNVERIFIABLE")} could not be verified
          {overruled > 0 && `, including ${overruled} where the AI's answer was overruled because its evidence didn't hold up`}.
          {errors > 0 && ` ${errors} could not be checked because a service failed.`}
        </p>
      </header>

      <ol className="divide-y divide-line">
        {s.claims.map((c, i) => (
          <li key={c.id} className="py-6 break-inside-avoid">
            <div className={`border-l-[3px] pl-4 ${ruleFor(c)}`}>
              <div className="flex items-start justify-between gap-4">
                <p className="text-[16px] leading-snug">
                  <span className="num text-muted mr-2">{i + 1}.</span>
                  {c.speaker && <span className="font-semibold mr-1.5">{c.speaker}:</span>}
                  {c.text}
                </p>
                <VerdictBadge claim={c} />
              </div>
              {c.verdict && (
                <div className="mt-3 space-y-3">
                  <CheckBadges verdict={c.verdict} compact />
                  {wasDowngraded(c.verdict) && (
                    <p className="text-sm text-soft">
                      The AI answered {VERDICT_WORD[c.verdict.model_verdict].toLowerCase()}. The gate overruled it:{" "}
                      {c.verdict.reason}.
                    </p>
                  )}
                  {c.source?.evidence && (
                    <blockquote className="font-serif text-[16px] leading-[1.65] text-soft">
                      <mark className="hl text-ink">{c.source.evidence}</mark>
                      <a href={c.source.url} target="_blank" rel="noreferrer" className="mt-1.5 block font-sans text-xs text-live hover:underline break-all">
                        {c.source.title || c.source.url}
                      </a>
                    </blockquote>
                  )}
                </div>
              )}
              {c.status === "error" && <p className="mt-2 text-xs text-bad break-words">Not checked: {c.error}</p>}
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-8 border-t border-line pt-6 text-sm text-muted leading-relaxed">
        Every highlighted quote was located in its source by deterministic code. Verdicts whose quote couldn&apos;t be found, or
        whose numbers or subject didn&apos;t match the claim, are reported as unverifiable.
      </p>
    </div>
  );
}
