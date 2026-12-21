"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ClaimView } from "@/lib/types";
import { CheckBadges, VERDICT_WORD, VerdictBadge, wasDowngraded } from "./badges";
import BorderGlow from "./BorderGlow";
import { SkeletonBlock, VerificationRing } from "./MotionPrimitives";

const TIER_LABEL: Record<string, string> = {
  official: "Official source",
  research: "Research",
  news: "News outlet",
  reference: "Reference",
};

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function EvidencePanel({ claim, busy = false }: { claim: ClaimView | null; busy?: boolean }) {
  if (!claim)
    return (
      <div className="px-6 py-16 text-center">
        <div className="mx-auto mb-4 grid size-11 place-items-center rounded-full border border-line bg-secondary-bg text-teal">
          {busy ? (
            <VerificationRing size="sm" />
          ) : (
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M9 12h6M9 16h4M7 4h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </div>
        <p className="font-serif text-lg text-soft max-w-xs mx-auto leading-snug">
          {busy
            ? "Checking claims against web sources… verdicts and highlighted quotes will appear here automatically."
            : "Pick a claim to see the sentence that settles it, highlighted in its source."}
        </p>
      </div>
    );

  const v = claim.verdict;
  const src = claim.source;
  const downgraded = wasDowngraded(v);
  const transitionKey = claim.id + "-" + (v?.final_verdict ?? claim.status);

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.article
        key={transitionKey}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="p-6 space-y-6"
      >
        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <VerdictBadge claim={claim} size="lg" />
            {claim.speaker && (
              <span className="rounded-full border border-line bg-secondary-bg/80 px-2.5 py-0.5 text-xs font-medium text-soft">
                said by {claim.speaker}
              </span>
            )}
          </div>
          <p className="font-serif text-[22px] leading-[1.32] text-ink">{claim.text}</p>
        </header>

        {claim.status === "checking" && (
          <BorderGlow backgroundColor="#F4F7F2" borderColor="rgba(163, 185, 165, 0.55)" borderRadius={12} glowRadius={32} className="overflow-hidden p-5">
            <div className="space-y-4">
              {/* Subtle Arctic Sage scanning beam */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-frost">
                <div className="arctic-scan-bar h-full w-1/2 bg-gradient-to-r from-transparent via-teal to-transparent" />
              </div>
              <div className="flex items-center gap-3.5">
                <VerificationRing size="md" />
                <div>
                  <p className="text-sm font-medium text-ink">Verifying claim against live web sources…</p>
                  <p className="text-xs text-soft">Searching pages, extracting a verbatim sentence, and running code checks.</p>
                </div>
              </div>
              <div className="space-y-2 pt-1">
                <SkeletonBlock className="h-3.5 w-11/12" />
                <SkeletonBlock className="h-3.5 w-4/5" />
                <SkeletonBlock className="h-3.5 w-2/3" />
              </div>
            </div>
          </BorderGlow>
        )}

        {claim.status === "opinion" && (
          <BorderGlow backgroundColor="#EEF3EE" borderRadius={12} glowRadius={28} className="p-4 text-sm text-soft">
            This is an opinion, so it isn&apos;t fact-checked.
          </BorderGlow>
        )}

        {claim.status === "error" && (
          <BorderGlow
            backgroundColor="#FBF2F1"
            borderColor="var(--color-bad-border)"
            colors={["#CFA09E", "#964141", "#DCEAF0"]}
            glowColor="0 40 52"
            borderRadius={12}
            glowRadius={30}
            className="p-4 text-sm"
          >
            <div className="space-y-1.5">
              <p className="font-semibold text-bad">This claim couldn&apos;t be checked.</p>
              <p className="text-soft">A search or AI service failed, so no verdict is shown instead of a guessed one.</p>
              <p className="text-xs text-muted break-words">{claim.error}</p>
            </div>
          </BorderGlow>
        )}

        {v && (
          <>
            <CheckBadges verdict={v} />

            {downgraded && (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.25 }}
              >
                <BorderGlow
                  backgroundColor="#354B40"
                  borderColor="rgba(163, 185, 165, 0.35)"
                  colors={["#DCEAF0", "#A3B9A5", "#526F70"]}
                  glowColor="180 32 70"
                  borderRadius={12}
                  glowRadius={32}
                  className="text-paper p-4 shadow-sm"
                >
                  <div className="space-y-1">
                    <p className="font-semibold flex items-center gap-2">
                      <span className="inline-block size-2 rounded-full bg-frost" aria-hidden />
                      The gate overruled the AI
                    </p>
                    <p className="text-sm text-paper/85 leading-relaxed">
                      The AI answered {VERDICT_WORD[v.model_verdict].toLowerCase()}. The code found a problem: {v.reason}. Without
                      evidence that holds up, the verdict is unverifiable.
                    </p>
                  </div>
                </BorderGlow>
              </motion.div>
            )}

            {src && src.evidence ? (
              <motion.figure
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              >
                <BorderGlow
                  backgroundColor="#FFFFFF"
                  borderColor="rgba(163, 185, 165, 0.55)"
                  borderRadius={12}
                  glowRadius={36}
                  className="overflow-hidden"
                >
                  <div className="h-1 w-full bg-gradient-to-r from-frost via-sage/60 to-frost" aria-hidden />
                  <blockquote className="px-5 pt-5 pb-4 font-serif text-[17px] leading-[1.72] text-soft whitespace-pre-line max-h-80 overflow-auto">
                    {src.before && <span>…{src.before}</span>}
                    <mark className={`hl sweep text-ink ${v.final_verdict === "CONTRADICTED" ? "against" : ""}`}>{src.evidence}</mark>
                    {src.after && <span>{src.after}…</span>}
                  </blockquote>
                  <figcaption className="border-t border-line bg-secondary-bg/45 px-5 py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-forest hover:text-teal underline-offset-4 hover:underline truncate max-w-full transition-colors"
                    >
                      {src.title || host(src.url)}
                    </a>
                    <span className="flex items-center gap-2 text-xs font-medium text-soft">
                      {src.tier && TIER_LABEL[src.tier] && (
                        <span className="rounded border border-line-strong bg-sheet px-1.5 py-0.5 font-medium text-forest">
                          {TIER_LABEL[src.tier]}
                        </span>
                      )}
                      {host(src.url)}
                    </span>
                  </figcaption>
                </BorderGlow>
              </motion.figure>
            ) : (
              v.model_quote && (
                <BorderGlow
                  backgroundColor="#FAF1F0"
                  borderColor="var(--color-bad-border)"
                  colors={["#CFA09E", "#964141", "#DCEAF0"]}
                  glowColor="0 40 52"
                  borderRadius={12}
                  glowRadius={30}
                  className="p-4"
                >
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-bad">The AI quoted this, but the source doesn&apos;t say it:</p>
                    <p className="font-serif text-[17px] leading-relaxed text-soft line-through decoration-bad decoration-2">
                      &ldquo;{v.model_quote}&rdquo;
                    </p>
                  </div>
                </BorderGlow>
              )
            )}

            {!!v.corroboration?.length && (
              <BorderGlow backgroundColor="#F4F7F2" borderRadius={12} glowRadius={30} className="p-4">
                <section className="space-y-3">
                  <p className="text-sm font-medium text-soft">
                    Also found on {v.corroboration.length} other {v.corroboration.length === 1 ? "site" : "sites"}, checked by code
                  </p>
                  <ul className="space-y-3">
                    {v.corroboration.map((c) => (
                      <li key={c.sid} className="border-l-2 border-line-strong pl-3">
                        <p className="font-serif text-[15px] leading-relaxed text-soft">
                          <mark className="hl text-ink">{c.sentence}</mark>
                        </p>
                        <a href={c.url} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-2 text-xs text-soft hover:text-teal transition-colors">
                          {c.tier && TIER_LABEL[c.tier] && (
                            <span className="rounded border border-line-strong bg-sheet px-1.5 py-0.5 font-medium text-forest">
                              {TIER_LABEL[c.tier]}
                            </span>
                          )}
                          {c.title || host(c.url)}
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              </BorderGlow>
            )}

            {v.explanation && (
              <BorderGlow backgroundColor="#F4F7F2" borderRadius={12} glowRadius={30} className="p-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-ink">The AI&apos;s reasoning, which code doesn&apos;t check</p>
                  <p className="text-sm text-soft leading-relaxed">{v.explanation}</p>
                </div>
              </BorderGlow>
            )}

            <p className="text-xs text-soft border-t border-line pt-3">
              {v.cached ? "Reused from an earlier check." : `Checked in ${(v.latency_ms / 1000).toFixed(1)} s.`}
              {v.relevance === "code-checked" && " The figures were compared by code."}
              {v.relevance === "LLM-judged" && " Whether the quote means what the verdict says is the AI's reading."}
            </p>
          </>
        )}
      </motion.article>
    </AnimatePresence>
  );
}
