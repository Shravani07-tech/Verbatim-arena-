"use client";

import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import BorderGlow from "@/components/BorderGlow";
import GlassSurface from "@/components/GlassSurface";
import { AmbientBackdrop, VerificationRing } from "@/components/MotionPrimitives";
import { API_URL } from "@/lib/api";

const PRESETS = [
  "Nuclear power is the cheapest source of clean energy",
  "India will be the world's third-largest economy by 2030",
  "Electric cars are better for the environment than petrol cars",
  "Social media has harmed teenagers' mental health",
];

const SCORE_RULES = [
  { points: "+2", desc: "a claim backed by a checked quote", color: "text-ok", bg: "#EFF6F0", border: "rgba(163, 185, 165, 0.7)", glow: ["#A3B9A5", "#2E6248", "#DCEAF0"] },
  { points: "−1", desc: "a claim no source could back", color: "text-unk", bg: "#FBF5E8", border: "rgba(210, 182, 121, 0.7)", glow: ["#D2B679", "#A3B9A5", "#DCEAF0"] },
  { points: "−3", desc: "a claim a source contradicts", color: "text-bad", bg: "#FAF0EF", border: "rgba(206, 160, 158, 0.7)", glow: ["#CFA09E", "#964141", "#DCEAF0"] },
];

export default function ArenaPage() {
  const router = useRouter();
  const [topic, setTopic] = useState(PRESETS[0]);
  const [rounds, setRounds] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/arena`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topic, rounds }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(typeof body.detail === "string" ? body.detail : `The debate couldn't start (HTTP ${res.status}).`);
      router.push(`/session/${body.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="relative overflow-hidden">
      <AmbientBackdrop variant="subtle" />

      <div className="relative mx-auto max-w-6xl px-5 pt-14 sm:pt-20 pb-16 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-x-14 gap-y-10 items-start">
        <div>
          <GlassSurface
            borderRadius={999}
            backgroundOpacity={0.35}
            blur={10}
            distortionScale={-120}
            displace={0.45}
            refraction
            className="hero-reveal"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1 text-xs font-medium text-forest">
              <span className="size-1.5 rounded-full bg-teal" aria-hidden />
              Live AI vs AI verification arena
            </div>
          </GlassSurface>
          <h1 className="hero-reveal mt-5 text-[36px] sm:text-[48px] font-semibold tracking-[-0.025em] leading-[1.06] text-balance text-ink">
            Two AIs debate. Only sourced claims score.
          </h1>
          <p className="hero-reveal-delay-1 mt-5 text-lg text-soft leading-relaxed max-w-[32rem]">
            One AI argues for the motion and one argues against it. Every factual sentence either side says goes through the same
            checks as a human transcript. The winner is the side that stayed closest to its sources, not the one that sounded
            most convincing.
          </p>

          <div className="hero-reveal-delay-2 mt-8 grid gap-2.5 max-w-md">
            {SCORE_RULES.map((rule) => (
              <BorderGlow
                key={rule.points}
                backgroundColor={rule.bg}
                borderColor={rule.border}
                colors={rule.glow}
                borderRadius={12}
                glowRadius={28}
                className="arctic-card-interactive px-4 py-3"
              >
                <div className="flex items-center gap-4">
                  <span className={`num w-9 text-xl font-semibold ${rule.color}`}>{rule.points}</span>
                  <span className="text-sm font-medium text-ink">{rule.desc}</span>
                </div>
              </BorderGlow>
            ))}
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="self-start"
        >
          <BorderGlow
            edgeSensitivity={30}
            glowColor="160 32 52"
            backgroundColor="#FFFFFF"
            borderRadius={16}
            glowRadius={40}
            glowIntensity={1}
            coneSpread={25}
            colors={["#A3B9A5", "#526F70", "#DCEAF0"]}
            className="p-6 sm:p-7"
          >
            <div className="space-y-6">
          <label className="block">
            <span className="text-sm font-medium text-soft">Motion</span>
            <textarea
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              rows={2}
              className="arctic-input mt-1.5 w-full resize-none rounded-lg px-3.5 py-2.5 font-serif text-[19px] leading-snug outline-none"
            />
          </label>

          <fieldset>
            <legend className="text-sm font-medium text-soft mb-2.5">Or pick one</legend>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => {
                const selected = topic === p;
                return (
                  <button
                    key={p}
                    onClick={() => setTopic(p)}
                    aria-pressed={selected}
                    className={`rounded-lg border px-3 py-1.5 text-left text-sm transition-all duration-200 ${
                      selected
                        ? "border-forest bg-forest text-paper shadow-xs"
                        : "border-line-strong bg-paper/75 text-soft hover:border-teal hover:bg-secondary-bg/60 hover:text-ink"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-medium text-soft mb-2.5">Rounds</legend>
            <div className="flex flex-wrap items-center gap-4">
              <div className="inline-flex rounded-xl bg-secondary-bg/85 p-1 ring-1 ring-line">
                {[1, 2, 3].map((n) => {
                  const selected = rounds === n;
                  return (
                    <button
                      key={n}
                      onClick={() => setRounds(n)}
                      aria-pressed={selected}
                      className={`relative num w-11 rounded-lg py-1.5 text-sm font-medium transition-colors ${
                        selected ? "text-forest" : "text-soft hover:text-ink"
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="arena-rounds-pill"
                          transition={{ type: "spring", stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-sheet ring-1 ring-line shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{n}</span>
                    </button>
                  );
                })}
              </div>
              <span className="text-sm text-soft">In each round, the side for the motion speaks first, then the side against replies.</span>
            </div>
          </fieldset>

          {error && <p className="rounded-r-lg border-l-2 border-bad bg-bad-tint/55 py-2 pl-4 pr-3 text-sm text-bad">{error}</p>}

          <button
            onClick={start}
            disabled={busy || topic.trim().length < 5}
            className="arctic-btn-primary w-full inline-flex items-center justify-center gap-2.5 rounded-lg py-3 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none"
          >
            {busy && <VerificationRing size="sm" />}
            {busy ? "Starting the debate…" : "Start the debate"}
          </button>
            </div>
          </BorderGlow>
        </motion.div>
      </div>
    </div>
  );
}
