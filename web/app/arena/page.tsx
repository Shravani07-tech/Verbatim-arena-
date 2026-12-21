"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { API_URL } from "@/lib/api";

const PRESETS = [
  "Nuclear power is the cheapest source of clean energy",
  "India will be the world's third-largest economy by 2030",
  "Electric cars are better for the environment than petrol cars",
  "Social media has harmed teenagers' mental health",
];

export default function ArenaPage() {
  const router = useRouter();
  const [topic, setTopic] = useState(PRESETS[0]);
  const [rounds, setRounds] = useState(2);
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
      if (!res.ok) throw new Error(typeof body.detail === "string" ? body.detail : `HTTP ${res.status}`);
      router.push(`/session/${body.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="grid-bg">
      <section className="mx-auto max-w-3xl px-5 pt-14 pb-16 enter">
        <p className="font-mono text-xs tracking-[0.2em] text-live/80 mb-4">VERBATIM ARENA</p>
        <h1 className="text-4xl font-semibold tracking-tight leading-tight">
          Two AI agents debate.
          <br />
          <span className="text-ok">The gate keeps score.</span>
        </h1>
        <p className="mt-4 text-muted text-lg leading-relaxed">
          Every sentence each agent says goes through the same Verbatim Gate. Claims backed by a checked quote score{" "}
          <span className="font-mono text-ok">+2</span>, unverifiable ones <span className="font-mono text-unk">−1</span>, contradicted
          ones <span className="font-mono text-bad">−3</span>. The winner is the agent that stayed honest, not the one that
          sounded convincing.
        </p>

        <div className="mt-8 rounded-xl border border-line bg-panel/90 p-5 space-y-4">
          <label className="block">
            <span className="font-mono text-xs text-muted tracking-wider">TOPIC</span>
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="mt-1.5 w-full rounded-md bg-ink/60 border border-line px-3 py-2.5 outline-none focus:border-live/60"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => setTopic(p)}
                className={`rounded-full border px-3 py-1 text-xs transition ${topic === p ? "border-live/60 text-fg" : "border-line text-muted hover:text-fg"}`}
              >
                {p}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-muted tracking-wider">ROUNDS</span>
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                onClick={() => setRounds(n)}
                className={`size-9 rounded-md border font-mono ${rounds === n ? "border-ok text-ok" : "border-line text-muted"}`}
              >
                {n}
              </button>
            ))}
            <span className="text-xs text-muted">each round: PRO speaks, then CON</span>
          </div>
          {error && <p className="text-sm text-bad">{error}</p>}
          <button
            onClick={start}
            disabled={busy || topic.trim().length < 5}
            className="w-full rounded-md bg-ok text-ink font-semibold py-2.5 transition hover:brightness-110 disabled:opacity-40"
          >
            {busy ? "Starting…" : "Start the debate →"}
          </button>
        </div>
      </section>
    </div>
  );
}
