"use client";

import { motion } from "motion/react";
import type { ClaimView } from "@/lib/types";
import BorderGlow from "./BorderGlow";
import { AnimatedCounter, ArcticTooltip } from "./MotionPrimitives";

const POINTS = { SUPPORTED: 2, UNVERIFIABLE: -1, CONTRADICTED: -3 } as const;
const SIDES = [
  { id: "PRO", label: "Arguing for", badgeBg: "bg-sage/25 text-frost border-sage/45" },
  { id: "CON", label: "Arguing against", badgeBg: "bg-bad/25 text-[#F4D3D2] border-[#CFA09E]/40" },
] as const;

const MARK: Record<string, string> = {
  SUPPORTED: "bg-sage",
  CONTRADICTED: "bg-[#D27A78]",
  UNVERIFIABLE: "bg-[#D7B36C]",
  checking: "bg-frost/75 animate-pulse",
  error: "border border-[#D27A78]/70 bg-transparent",
};

export function Scoreboard({ claims, done }: { claims: ClaimView[]; done: boolean }) {
  const stats = SIDES.map((s) => {
    const mine = claims.filter((c) => c.speaker === s.id && c.type === "factual");
    const decided = mine.filter((c) => c.status === "done" && c.verdict);
    const score = decided.reduce((t, c) => t + POINTS[c.verdict!.final_verdict], 0);
    const count = (v: keyof typeof POINTS) => decided.filter((c) => c.verdict!.final_verdict === v).length;
    return { ...s, mine, score, sup: count("SUPPORTED"), unv: count("UNVERIFIABLE"), con: count("CONTRADICTED") };
  });
  const leader = stats[0].score === stats[1].score ? null : stats[0].score > stats[1].score ? stats[0] : stats[1];

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="mb-8"
      aria-label="Debate score"
    >
      <BorderGlow
        edgeSensitivity={30}
        glowColor="180 32 70"
        backgroundColor="#354B40"
        borderColor="#354B40"
        borderRadius={16}
        glowRadius={40}
        glowIntensity={1}
        coneSpread={25}
        colors={["#DCEAF0", "#A3B9A5", "#526F70"]}
        className="text-paper shadow-[0_20px_44px_-24px_rgba(38,51,45,0.55)]"
      >
        <div className="relative overflow-hidden rounded-2xl">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
              background:
                "radial-gradient(60% 80% at 12% 0%, rgba(220, 234, 240, 0.2) 0%, transparent 65%), radial-gradient(50% 70% at 90% 100%, rgba(163, 185, 165, 0.2) 0%, transparent 70%)",
            }}
          />
          <div className="relative grid sm:grid-cols-2">
            {stats.map((s, i) => (
              <div key={s.id} className={`p-6 ${i ? "sm:border-l border-t sm:border-t-0 border-paper/15" : ""}`}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="flex items-center gap-2.5 text-lg font-semibold">
                      <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold tracking-wide ${s.badgeBg}`}>
                        {s.id}
                      </span>
                      <span className="font-normal text-paper/75">{s.label.toLowerCase()}</span>
                    </p>
                    <p className="mt-2 text-sm text-paper/75">
                      {s.sup} backed by a source, {s.unv} unbacked, {s.con} contradicted
                    </p>
                  </div>
                  <p className={`num text-5xl font-semibold tracking-tight ${s.score >= 0 ? "text-paper" : "text-[#F4B8B5]"}`}>
                    <AnimatedCounter value={s.score} signed />
                  </p>
                </div>
                <ol className="mt-5 flex flex-wrap gap-1.5" aria-label={`${s.id} claims in order`}>
                  {s.mine.map((c) => {
                    const key = c.status === "done" && c.verdict ? c.verdict.final_verdict : c.status;
                    return (
                      <li key={c.id} title={c.text}>
                        <ArcticTooltip content={c.text}>
                          <span
                            tabIndex={0}
                            aria-label={c.text}
                            className={`block h-2.5 w-7 rounded-sm transition-transform duration-150 hover:scale-y-125 focus:scale-y-125 ${
                              MARK[key] ?? "bg-paper/20"
                            }`}
                          />
                        </ArcticTooltip>
                      </li>
                    );
                  })}
                  {s.mine.length === 0 && <li className="text-sm text-paper/60">Waiting for {s.id} to speak…</li>}
                </ol>
              </div>
            ))}
          </div>
          <p className="relative border-t border-paper/15 bg-ink/25 px-6 py-3 text-sm text-paper/80">
            {done ? (
              leader ? (
                <>
                  <span className="font-semibold text-frost">{leader.id} wins</span> by staying closer to what the sources say.
                </>
              ) : (
                "A tie: both sides were equally well sourced."
              )
            ) : (
              "Scoring as each claim is checked. A sourced claim earns 2 points, an unbacked one loses 1, a contradicted one loses 3."
            )}
          </p>
        </div>
      </BorderGlow>
    </motion.section>
  );
}
