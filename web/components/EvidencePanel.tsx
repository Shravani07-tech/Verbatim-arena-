import type { ClaimView } from "@/lib/types";
import { CheckBadges, VerdictBadge, wasDowngraded } from "./badges";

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
      <div className="h-full grid place-items-center text-center text-muted text-sm p-10">
        <div>
          <div className="font-mono text-3xl text-line mb-3">&ldquo; &rdquo;</div>
          Select a claim to see the checked evidence, highlighted inside its source.
        </div>
      </div>
    );

  const v = claim.verdict;
  const src = claim.source;
  const downgraded = wasDowngraded(v);

  return (
    <div className="p-5 space-y-5 enter" key={claim.id + (v?.final_verdict ?? claim.status)}>
      <div>
        <div className="flex items-center gap-2 mb-2">
          <VerdictBadge claim={claim} size="lg" />
          {claim.speaker && <span className="font-mono text-xs text-muted">{claim.speaker}</span>}
        </div>
        <p className="text-lg leading-snug">{claim.text}</p>
      </div>

      {claim.status === "checking" && (
        <div className="rounded-md border border-line p-4 text-sm text-muted scanning">Searching sources and checking the quote…</div>
      )}
      {claim.status === "opinion" && (
        <p className="text-sm text-muted">This is an opinion, so it is shown but not fact-checked.</p>
      )}
      {claim.status === "error" && (
        <div className="rounded-md border border-bad/40 bg-bad/5 p-3 text-sm">
          <div className="text-bad font-medium">This claim could not be checked.</div>
          <div className="text-muted mt-1 font-mono text-xs break-words">{claim.error}</div>
          <div className="text-muted mt-2 text-xs">No verdict is shown rather than a guessed one.</div>
        </div>
      )}

      {v && (
        <>
          <CheckBadges verdict={v} />

          {downgraded && (
            <div className="rounded-lg border border-unk/40 bg-unk/5 p-3.5">
              <div className="font-mono text-[11px] tracking-wider text-unk mb-1">GATE OVERRULED THE MODEL</div>
              <div className="text-sm">
                The model said <span className="font-mono font-semibold">{v.model_verdict}</span>, but{" "}
                <span className="text-unk">{v.reason}</span>. Shown as UNVERIFIABLE instead.
              </div>
            </div>
          )}

          {src && src.evidence ? (
            <div className="rounded-lg border border-line bg-ink/50">
              <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-2">
                <a href={src.url} target="_blank" rel="noreferrer" className="text-sm truncate hover:text-live">
                  <span className="font-mono text-xs text-muted mr-2">[{src.sid}]</span>
                  {src.title || host(src.url)}
                </a>
                <span className="font-mono text-[10px] text-muted shrink-0">{host(src.url)}</span>
              </div>
              <p className="px-3.5 py-3 text-sm leading-relaxed text-muted whitespace-pre-line max-h-80 overflow-auto">
                {src.before && <span>…{src.before}</span>}
                <mark className={`evidence ${v.final_verdict === "CONTRADICTED" ? "bad" : ""}`}>{src.evidence}</mark>
                {src.after && <span>{src.after}…</span>}
              </p>
              <div className="border-t border-line px-3.5 py-2 font-mono text-[10.5px] text-muted">
                highlighted text is the source&apos;s own words, located by code ({v.match_type}
                {v.match_type === "fuzzy" ? ` ${v.score.toFixed(0)}%` : ""})
              </div>
            </div>
          ) : (
            v.model_quote && (
              <div className="rounded-lg border border-bad/30 bg-bad/5 p-3.5">
                <div className="font-mono text-[11px] tracking-wider text-bad mb-1.5">✗ REJECTED QUOTE · not found in the cited source</div>
                <p className="text-sm line-through decoration-bad/60 text-muted">&ldquo;{v.model_quote}&rdquo;</p>
              </div>
            )
          )}

          {v.explanation && (
            <div>
              <div className="font-mono text-[11px] tracking-wider text-muted mb-1">MODEL&apos;S EXPLANATION (not checked by code)</div>
              <p className="text-sm text-muted leading-relaxed">{v.explanation}</p>
            </div>
          )}
          <div className="font-mono text-[10.5px] text-muted/70">
            {v.cached ? "reused from cache" : `checked in ${(v.latency_ms / 1000).toFixed(1)}s`}
            {v.relevance && ` · meaning ${v.relevance}`}
          </div>
        </>
      )}
    </div>
  );
}
