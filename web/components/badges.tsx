import type { ClaimView, Verdict, VerdictView } from "@/lib/types";

export const VERDICT_WORD: Record<Verdict, string> = {
  SUPPORTED: "Supported",
  CONTRADICTED: "Contradicted",
  UNVERIFIABLE: "Unverifiable",
};

const VERDICT_STYLE: Record<Verdict, string> = {
  SUPPORTED: "text-ok bg-ok-tint border-ok/30",
  CONTRADICTED: "text-bad bg-bad-tint border-bad/30",
  UNVERIFIABLE: "text-unk bg-unk-tint border-unk/25",
};

export const VERDICT_RULE: Record<Verdict, string> = {
  SUPPORTED: "border-l-ok",
  CONTRADICTED: "border-l-bad",
  UNVERIFIABLE: "border-l-unk/50",
};

const VERDICT_ICON: Record<Verdict, string> = { SUPPORTED: "✓", CONTRADICTED: "✗", UNVERIFIABLE: "?" };

export function VerdictBadge({ claim, size = "sm" }: { claim: ClaimView; size?: "sm" | "lg" }) {
  const pad = size === "lg" ? "px-3 py-1 text-sm" : "px-2 py-0.5 text-xs";
  const base = `inline-flex items-center gap-1.5 shrink-0 rounded-full border font-medium whitespace-nowrap ${pad}`;
  if (claim.status === "checking")
    return (
      <span className={`${base} text-live bg-live-tint border-live/25`}>
        <span className="size-1.5 rounded-full bg-live animate-pulse" /> Checking
      </span>
    );
  if (claim.status === "opinion") return <span className={`${base} text-muted bg-sheet border-line`}>Opinion, not checked</span>;
  if (claim.status === "error" || !claim.verdict)
    return <span className={`${base} text-bad bg-sheet border-bad/30`}>Couldn&apos;t check</span>;
  const v = claim.verdict.final_verdict;
  return (
    <span className={`${base} ${VERDICT_STYLE[v]}`}>
      <span aria-hidden>{VERDICT_ICON[v]}</span> {VERDICT_WORD[v]}
    </span>
  );
}

export function ruleFor(claim: ClaimView): string {
  if (claim.status === "checking") return "border-l-live checking-rule";
  if (claim.status === "done" && claim.verdict) return VERDICT_RULE[claim.verdict.final_verdict];
  if (claim.status === "error") return "border-l-bad/40";
  return "border-l-line";
}

type Check = { ok: boolean | null; label: string; detail?: string };

export function checksFor(v: VerdictView): Check[] {
  if (v.match_type === "abstain") return [{ ok: null, label: "No source settled it" }];
  const exists: Check = v.gate_passed
    ? { ok: true, label: v.match_type === "exact" ? "Quote found word for word" : `Quote found (${v.match_type} match)` }
    : { ok: false, label: "Quote not in source", detail: v.reason };
  if (!v.gate_passed) return [exists];
  const checks = [exists];
  if (v.num_check === null && v.entity_check === null && v.relevance === null) return checks;
  const contradicted = v.final_verdict === "CONTRADICTED";
  checks.push(
    v.num_check === "n/a"
      ? { ok: null, label: "No numbers to compare" }
      : v.num_check === "match"
        ? { ok: true, label: "Numbers match" }
        : v.num_check === "mismatch"
          ? contradicted
            ? { ok: true, label: "Numbers contradict the claim" }
            : { ok: false, label: "Numbers disagree" }
          : contradicted
            ? { ok: null, label: "Figure not in quote" }
            : { ok: false, label: "Claimed figure missing" },
  );
  checks.push(
    v.entity_check === null
      ? { ok: null, label: "No named subject" }
      : v.entity_check
        ? { ok: true, label: "Same subject" }
        : { ok: false, label: "Quote is about something else" },
  );
  return checks;
}

export function CheckBadges({ verdict, compact = false }: { verdict: VerdictView; compact?: boolean }) {
  return (
    <ul className={`flex flex-wrap ${compact ? "gap-x-3 gap-y-0.5 text-xs" : "gap-x-4 gap-y-1 text-[13px]"}`}>
      {checksFor(verdict).map((c) => (
        <li
          key={c.label}
          title={c.detail}
          className={`inline-flex items-center gap-1.5 ${c.ok === true ? "text-ok" : c.ok === false ? "text-bad" : "text-muted"}`}
        >
          <span aria-hidden className="font-semibold">{c.ok === true ? "✓" : c.ok === false ? "✗" : "–"}</span>
          {c.label}
        </li>
      ))}
      {!!verdict.corroboration?.length && (
        <li className="text-ok">
          <span aria-hidden className="font-semibold">+</span> {verdict.corroboration.length} more{" "}
          {verdict.corroboration.length === 1 ? "site agrees" : "sites agree"}
        </li>
      )}
      {verdict.cached && <li className="text-live">Reused from an earlier check</li>}
    </ul>
  );
}

export function wasDowngraded(v: VerdictView | null): boolean {
  return !!v && v.model_verdict !== "UNVERIFIABLE" && v.final_verdict === "UNVERIFIABLE";
}
