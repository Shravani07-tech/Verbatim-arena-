import type { ClaimView, Verdict, VerdictView } from "@/lib/types";

const VERDICT_STYLE: Record<Verdict, string> = {
  SUPPORTED: "text-ok bg-ok/10 ring-ok/40",
  CONTRADICTED: "text-bad bg-bad/10 ring-bad/40",
  UNVERIFIABLE: "text-unk bg-unk/10 ring-unk/40",
};

const VERDICT_ICON: Record<Verdict, string> = { SUPPORTED: "✓", CONTRADICTED: "✗", UNVERIFIABLE: "?" };

export function VerdictBadge({ claim, size = "sm" }: { claim: ClaimView; size?: "sm" | "lg" }) {
  const pad = size === "lg" ? "px-3 py-1.5 text-sm" : "px-2 py-0.5 text-[11px]";
  if (claim.status === "checking")
    return (
      <span className={`inline-flex items-center gap-1.5 rounded-md ring-1 font-mono tracking-wide text-live bg-live/10 ring-live/40 ${pad}`}>
        <span className="size-1.5 rounded-full bg-live animate-pulse" /> CHECKING
      </span>
    );
  if (claim.status === "opinion")
    return <span className={`inline-flex rounded-md ring-1 font-mono tracking-wide text-muted bg-white/5 ring-line ${pad}`}>OPINION · not checked</span>;
  if (claim.status === "error" || !claim.verdict)
    return <span className={`inline-flex rounded-md ring-1 font-mono tracking-wide text-bad bg-bad/5 ring-bad/30 ${pad}`}>ERROR</span>;
  const v = claim.verdict.final_verdict;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md ring-1 font-mono font-semibold tracking-wide ${VERDICT_STYLE[v]} ${pad}`}>
      {VERDICT_ICON[v]} {v}
    </span>
  );
}

type Check = { ok: boolean | null; label: string; detail?: string };

export function checksFor(v: VerdictView): Check[] {
  if (v.match_type === "abstain") return [{ ok: null, label: "model abstained: no clear evidence" }];
  const exists: Check = v.gate_passed
    ? { ok: true, label: `quote exists (${v.match_type})` }
    : { ok: false, label: "quote rejected", detail: v.reason };
  if (!v.gate_passed) return [exists];
  const checks = [exists];
  if (v.num_check === null && v.entity_check === null && v.relevance === null) return checks;
  const contradicted = v.final_verdict === "CONTRADICTED";
  checks.push(
    v.num_check === "n/a"
      ? { ok: null, label: "no numbers to check" }
      : v.num_check === "match"
        ? { ok: true, label: "numbers match" }
        : v.num_check === "mismatch"
          ? contradicted
            ? { ok: true, label: "numbers contradict claim" }
            : { ok: false, label: "numbers disagree" }
          : contradicted
            ? { ok: null, label: "figure not in quote" }
            : { ok: false, label: "claimed figure missing" },
  );
  checks.push(
    v.entity_check === null
      ? { ok: null, label: "no named subject" }
      : v.entity_check
        ? { ok: true, label: "subject anchored" }
        : { ok: false, label: "off-subject quote" },
  );
  return checks;
}

export function CheckBadges({ verdict }: { verdict: VerdictView }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {checksFor(verdict).map((c) => (
        <span
          key={c.label}
          title={c.detail}
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10.5px] ring-1 ${
            c.ok === true
              ? "text-ok/90 ring-ok/25 bg-ok/5"
              : c.ok === false
                ? "text-bad ring-bad/30 bg-bad/5"
                : "text-muted ring-line bg-white/[0.02]"
          }`}
        >
          {c.ok === true ? "✓" : c.ok === false ? "✗" : "–"} {c.label}
        </span>
      ))}
      {verdict.cached && (
        <span className="inline-flex rounded px-1.5 py-0.5 font-mono text-[10.5px] ring-1 text-live ring-live/30 bg-live/5">↺ cached</span>
      )}
    </div>
  );
}

export function wasDowngraded(v: VerdictView | null): boolean {
  return !!v && v.model_verdict !== "UNVERIFIABLE" && v.final_verdict === "UNVERIFIABLE";
}
