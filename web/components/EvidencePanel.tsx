import type { ClaimView } from "@/lib/types";
import { CheckBadges, VERDICT_WORD, VerdictBadge, wasDowngraded } from "./badges";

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

export function EvidencePanel({ claim }: { claim: ClaimView | null }) {
  if (!claim)
    return (
      <div className="px-6 py-14 text-center">
        <p className="font-serif text-lg text-soft max-w-xs mx-auto leading-snug">
          Pick a claim to see the sentence that settles it, highlighted in its source.
        </p>
      </div>
    );

  const v = claim.verdict;
  const src = claim.source;
  const downgraded = wasDowngraded(v);

  return (
    <article className="p-6 space-y-6" key={claim.id + (v?.final_verdict ?? claim.status)}>
      <header className="space-y-3">
        <div className="flex items-center gap-3">
          <VerdictBadge claim={claim} size="lg" />
          {claim.speaker && <span className="text-sm text-muted">said by {claim.speaker}</span>}
        </div>
        <p className="font-serif text-[22px] leading-[1.3] text-ink">{claim.text}</p>
      </header>

      {claim.status === "checking" && (
        <p className="text-sm text-soft">Searching the web and checking the quote the AI picks…</p>
      )}
      {claim.status === "opinion" && <p className="text-sm text-soft">This is an opinion, so it isn&apos;t fact-checked.</p>}
      {claim.status === "error" && (
        <div className="border-l-2 border-bad pl-4 text-sm space-y-1">
          <p className="font-medium text-bad">This claim couldn&apos;t be checked.</p>
          <p className="text-soft">A search or AI service failed, so no verdict is shown instead of a guessed one.</p>
          <p className="text-xs text-muted break-words">{claim.error}</p>
        </div>
      )}

      {v && (
        <>
          <CheckBadges verdict={v} />

          {downgraded && (
            <div className="rounded-lg bg-ink text-paper p-4 space-y-1">
              <p className="font-semibold">The gate overruled the AI</p>
              <p className="text-sm text-paper/80 leading-relaxed">
                The AI answered {VERDICT_WORD[v.model_verdict].toLowerCase()}. The code found a problem: {v.reason}. Without
                evidence that holds up, the verdict is unverifiable.
              </p>
            </div>
          )}

          {src && src.evidence ? (
            <figure className="rounded-lg border border-line bg-sheet">
              <blockquote className="px-5 pt-5 pb-4 font-serif text-[17px] leading-[1.7] text-soft whitespace-pre-line max-h-80 overflow-auto">
                {src.before && <span>…{src.before}</span>}
                <mark className={`hl sweep text-ink ${v.final_verdict === "CONTRADICTED" ? "against" : ""}`}>{src.evidence}</mark>
                {src.after && <span>{src.after}…</span>}
              </blockquote>
              <figcaption className="border-t border-line px-5 py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                <a href={src.url} target="_blank" rel="noreferrer" className="font-medium text-ink hover:text-live truncate max-w-full">
                  {src.title || host(src.url)}
                </a>
                <span className="flex items-center gap-2 text-xs text-muted">
                  {src.tier && TIER_LABEL[src.tier] && (
                    <span className="rounded border border-line-strong px-1.5 py-0.5 font-medium text-soft">{TIER_LABEL[src.tier]}</span>
                  )}
                  {host(src.url)}
                </span>
              </figcaption>
            </figure>
          ) : (
            v.model_quote && (
              <div className="space-y-2">
                <p className="text-sm font-medium text-bad">The AI quoted this, but the source doesn&apos;t say it:</p>
                <p className="font-serif text-[17px] leading-relaxed text-muted line-through decoration-bad decoration-2">
                  &ldquo;{v.model_quote}&rdquo;
                </p>
              </div>
            )
          )}

          {!!v.corroboration?.length && (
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
                    <a href={c.url} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-2 text-xs text-muted hover:text-live">
                      {c.tier && TIER_LABEL[c.tier] && (
                        <span className="rounded border border-line-strong px-1.5 py-0.5 font-medium text-soft">{TIER_LABEL[c.tier]}</span>
                      )}
                      {c.title || host(c.url)}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {v.explanation && (
            <div className="space-y-1">
              <p className="text-sm font-medium text-soft">The AI&apos;s reasoning, which code doesn&apos;t check</p>
              <p className="text-sm text-muted leading-relaxed">{v.explanation}</p>
            </div>
          )}
          <p className="text-xs text-muted">
            {v.cached ? "Reused from an earlier check." : `Checked in ${(v.latency_ms / 1000).toFixed(1)} s.`}
            {v.relevance === "code-checked" && " The figures were compared by code."}
            {v.relevance === "LLM-judged" && " Whether the quote means what the verdict says is the AI's reading."}
          </p>
        </>
      )}
    </article>
  );
}
