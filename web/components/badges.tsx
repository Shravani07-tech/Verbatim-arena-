"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ClaimView, Verdict, VerdictView } from "@/lib/types";
import { ArcticTooltip, VerificationRing } from "./MotionPrimitives";

export const VERDICT_WORD: Record<Verdict, string> = {
  SUPPORTED: "Supported",
  CONTRADICTED: "Contradicted",
  UNVERIFIABLE: "Unverifiable",
};

const VERDICT_STYLE: Record<Verdict, string> = {
  SUPPORTED: "text-ok bg-ok-tint border-ok-border",
  CONTRADICTED: "text-bad bg-bad-tint border-bad-border",
  UNVERIFIABLE: "text-unk bg-unk-tint border-unk-border",
};

export const VERDICT_RULE: Record<Verdict, string> = {
  SUPPORTED: "border-l-ok",
  CONTRADICTED: "border-l-bad",
  UNVERIFIABLE: "border-l-unk/65",
};

const VERDICT_ICON: Record<Verdict, string> = { SUPPORTED: "✓", CONTRADICTED: "✗", UNVERIFIABLE: "?" };

export function VerdictBadge({ claim, size = "sm" }: { claim: ClaimView; size?: "sm" | "lg" }) {
  const pad = size === "lg" ? "px-3.5 py-1.5 text-sm" : "px-2.5 py-0.5 text-xs";
  const base = `inline-flex items-center gap-1.5 shrink-0 rounded-full border font-medium whitespace-nowrap ${pad}`;
  const stateKey = `${claim.status}-${claim.verdict?.final_verdict ?? "none"}`;

  let badgeNode: React.ReactNode;
  if (claim.status === "checking") {
    badgeNode = (
      <span className={`${base} text-live bg-live-tint border-teal/35`}>
        <VerificationRing size="sm" />
        Checking
      </span>
    );
  } else if (claim.status === "opinion") {
    badgeNode = (
      <span className={`${base} text-soft bg-secondary-bg/85 border-line`}>
        Opinion, not checked
      </span>
    );
  } else if (claim.status === "error" || !claim.verdict) {
    badgeNode = (
      <span className={`${base} text-bad bg-bad-tint/65 border-bad-border`}>
        Couldn&apos;t check
      </span>
    );
  } else {
    const v = claim.verdict.final_verdict;
    badgeNode = (
      <span className={`${base} ${VERDICT_STYLE[v]}`}>
        <span aria-hidden className="font-semibold">
          {VERDICT_ICON[v]}
        </span>{" "}
        {VERDICT_WORD[v]}
      </span>
    );
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={stateKey}
        initial={{ opacity: 0, scale: 0.92, y: 2 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: -2 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="inline-flex shrink-0"
      >
        {badgeNode}
      </motion.span>
    </AnimatePresence>
  );
}

export function ruleFor(claim: ClaimView): string {
  if (claim.status === "checking") return "border-l-live checking-rule";
  if (claim.status === "done" && claim.verdict) return VERDICT_RULE[claim.verdict.final_verdict];
  if (claim.status === "error") return "border-l-bad/50";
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
    <ul className={`flex flex-wrap ${compact ? "gap-x-3 gap-y-1 text-xs" : "gap-x-3.5 gap-y-1.5 text-[13px]"}`}>
      {checksFor(verdict).map((c) => {
        const cls =
          c.ok === true
            ? "text-ok"
            : c.ok === false
              ? "text-bad"
              : "text-soft";
        const content = (
          <span
            tabIndex={c.detail ? 0 : undefined}
            className={`inline-flex items-center gap-1.5 ${c.detail ? "cursor-help underline decoration-dotted underline-offset-3" : ""} ${cls}`}
          >
            <span aria-hidden className="font-semibold">
              {c.ok === true ? "✓" : c.ok === false ? "✗" : "–"}
            </span>
            {c.label}
          </span>
        );
        return (
          <li key={c.label} title={c.detail}>
            {c.detail ? <ArcticTooltip content={c.detail}>{content}</ArcticTooltip> : content}
          </li>
        );
      })}
      {!!verdict.corroboration?.length && (
        <li className="inline-flex items-center gap-1 font-medium text-ok">
          <span aria-hidden className="font-semibold">+</span> {verdict.corroboration.length} more{" "}
          {verdict.corroboration.length === 1 ? "site agrees" : "sites agree"}
        </li>
      )}
      {verdict.cached && (
        <li className="inline-flex items-center gap-1 text-teal font-medium">
          <span aria-hidden>•</span> Reused from an earlier check
        </li>
      )}
    </ul>
  );
}

export function wasDowngraded(v: VerdictView | null): boolean {
  return !!v && v.model_verdict !== "UNVERIFIABLE" && v.final_verdict === "UNVERIFIABLE";
}
