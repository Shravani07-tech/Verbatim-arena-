"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { CopyLink } from "./CopyLink";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { SessionView } from "@/lib/types";
import { CheckBadges, VERDICT_WORD, VerdictBadge, ruleFor, wasDowngraded } from "./badges";
import BorderGlow from "./BorderGlow";
import GlassSurface from "./GlassSurface";
import { SkeletonBlock, VerificationRing } from "./MotionPrimitives";

export function Report({ id }: { id: string }) {
  const [s, setS] = useState<SessionView | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.session(id).then(setS).catch((e) => setErr(e.message));
  }, [id]);

  if (err)
    return (
      <div className="mx-auto max-w-3xl px-5 py-12">
        <BorderGlow
          backgroundColor="#FAF1F0"
          borderColor="var(--color-bad-border)"
          colors={["#CFA09E", "#964141", "#DCEAF0"]}
          glowColor="0 40 52"
          borderRadius={14}
          glowRadius={32}
          className="p-6 text-bad"
        >
          This report couldn&apos;t load: {err}
        </BorderGlow>
      </div>
    );

  if (!s)
    return (
      <div className="mx-auto max-w-3xl px-5 py-12">
        <BorderGlow backgroundColor="#FFFFFF" borderRadius={16} glowRadius={36} className="p-8">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <VerificationRing size="md" />
              <p className="text-sm font-medium text-soft">Preparing the report…</p>
            </div>
            <SkeletonBlock className="h-8 w-2/3" />
            <SkeletonBlock className="h-4 w-full" />
            <SkeletonBlock className="h-4 w-5/6" />
            <SkeletonBlock className="h-24 w-full rounded-xl" />
          </div>
        </BorderGlow>
      </div>
    );

  const factual = s.claims.filter((c) => c.type === "factual");
  const count = (v: string) => factual.filter((c) => c.verdict?.final_verdict === v).length;
  const overruled = factual.filter((c) => wasDowngraded(c.verdict)).length;
  const errors = factual.filter((c) => c.status === "error").length;
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const heading = s.source_type === "arena" ? String(s.meta?.topic ?? s.title) : s.title;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto max-w-3xl px-5 py-10"
    >
      <div className="no-print flex flex-wrap justify-between items-center gap-3 mb-8 text-sm">
        <GlassSurface
          borderRadius={10}
          backgroundOpacity={0.25}
          blur={10}
          refraction
          className="transition-transform duration-150 hover:-translate-y-0.5"
        >
          <Link
            href={`/session/${id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-teal hover:text-forest transition-colors"
          >
            <span aria-hidden>←</span> Back to the live view
          </Link>
        </GlassSurface>
        <div className="flex flex-wrap items-center gap-2.5">
          <GlassSurface
            borderRadius={10}
            backgroundOpacity={0.25}
            blur={10}
            refraction
            className="transition-transform duration-150 hover:-translate-y-0.5"
          >
            <CopyLink
              path={`/session/${id}/report`}
              className="px-3.5 py-2 font-medium text-ink hover:text-forest transition-colors"
            />
          </GlassSurface>
          <GlassSurface
            borderRadius={10}
            backgroundOpacity={0.28}
            blur={10}
            refraction
            className="transition-transform duration-150 hover:-translate-y-0.5"
          >
            <button
              onClick={() => window.print()}
              className="px-4 py-2 font-medium text-ink hover:text-forest transition-colors"
            >
              Print or save as PDF
            </button>
          </GlassSurface>
        </div>
      </div>

      <BorderGlow
        backgroundColor="#FFFFFF"
        borderRadius={16}
        glowRadius={40}
        className="p-6 sm:p-10 print:border-0 print:shadow-none print:p-0"
      >
        <header className="border-b-2 border-forest pb-6">
          <p className="text-sm text-soft">
            Fact-check report, {new Date(s.created_at).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" })}
          </p>
          <h1 className="mt-2 text-[30px] sm:text-[34px] font-semibold tracking-tight leading-tight text-balance text-ink">
            {heading}
          </h1>
          <p className="mt-4 font-serif text-[18px] leading-relaxed text-soft">
            Of {n(factual.length, "factual claim", "factual claims")}, {count("SUPPORTED")} {count("SUPPORTED") === 1 ? "was" : "were"}{" "}
            supported and {count("CONTRADICTED")} contradicted by a quote that code found in the source.{" "}
            {count("UNVERIFIABLE")} could not be verified
            {overruled > 0 && `, including ${overruled} where the AI's answer was overruled because its evidence didn't hold up`}.
            {errors > 0 && ` ${errors} could not be checked because a service failed.`}
          </p>

          <div className="mt-5 flex flex-wrap gap-2 text-xs font-medium">
            <span className="rounded-full border border-ok-border bg-ok-tint px-3 py-1 text-ok">
              {count("SUPPORTED")} Supported
            </span>
            <span className="rounded-full border border-bad-border bg-bad-tint px-3 py-1 text-bad">
              {count("CONTRADICTED")} Contradicted
            </span>
            <span className="rounded-full border border-unk-border bg-unk-tint px-3 py-1 text-unk">
              {count("UNVERIFIABLE")} Unverifiable
            </span>
          </div>
        </header>

        <ol className="divide-y divide-line">
          {s.claims.map((c, i) => (
            <motion.li
              key={c.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: Math.min(i * 0.03, 0.25) }}
              className="py-6 break-inside-avoid"
            >
              <div className={`border-l-[3px] pl-4 ${ruleFor(c)}`}>
                <div className="flex items-start justify-between gap-4">
                  <p className="text-[16px] leading-snug text-ink">
                    <span className="num text-muted mr-2">{i + 1}.</span>
                    {c.speaker && <span className="font-semibold text-forest mr-1.5">{c.speaker}:</span>}
                    {c.text}
                  </p>
                  <VerdictBadge claim={c} />
                </div>
                {c.verdict && (
                  <div className="mt-3 space-y-3">
                    <CheckBadges verdict={c.verdict} compact />
                    {wasDowngraded(c.verdict) && (
                      <p className="rounded-lg border border-line bg-secondary-bg/65 px-3 py-2 text-sm text-soft">
                        The AI answered {VERDICT_WORD[c.verdict.model_verdict].toLowerCase()}. The gate overruled it:{" "}
                        {c.verdict.reason}.
                      </p>
                    )}
                    {c.source?.evidence && (
                      <blockquote className="font-serif text-[16px] leading-[1.65] text-soft">
                        <mark className={`hl text-ink ${c.verdict.final_verdict === "CONTRADICTED" ? "against" : ""}`}>
                          {c.source.evidence}
                        </mark>
                        <a
                          href={c.source.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1.5 block font-sans text-xs font-medium text-teal hover:text-forest hover:underline break-all transition-colors"
                        >
                          {c.source.title || c.source.url}
                        </a>
                      </blockquote>
                    )}
                  </div>
                )}
                {c.status === "error" && <p className="mt-2 text-xs text-bad break-words">Not checked: {c.error}</p>}
              </div>
            </motion.li>
          ))}
        </ol>

        <p className="mt-8 border-t border-line pt-6 text-sm text-soft leading-relaxed">
          Every highlighted quote was located in its source by deterministic code. Verdicts whose quote couldn&apos;t be found, or
          whose numbers or subject didn&apos;t match the claim, are reported as unverifiable.
        </p>
      </BorderGlow>
    </motion.div>
  );
}
