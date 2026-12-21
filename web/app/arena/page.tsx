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
    <div className="mx-auto max-w-6xl px-5 pt-14 sm:pt-20 pb-16 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-x-14 gap-y-10">
      <div>
        <h1 className="text-[36px] sm:text-[48px] font-semibold tracking-[-0.025em] leading-[1.05] text-balance">
          Two AIs debate. Only sourced claims score.
        </h1>
        <p className="mt-5 text-lg text-soft leading-relaxed max-w-[32rem]">
          One AI argues for the motion and one argues against it. Every factual sentence either side says goes through the same
          checks as a human transcript. The winner is the side that stayed closest to its sources, not the one that sounded
          most convincing.
        </p>
        <table className="mt-8 text-sm">
          <tbody>
            {[
              ["+2", "a claim backed by a checked quote", "text-ok"],
              ["−1", "a claim no source could back", "text-unk"],
              ["−3", "a claim a source contradicts", "text-bad"],
            ].map(([p, d, c]) => (
              <tr key={p}>
                <td className={`num py-1 pr-5 text-xl font-semibold ${c}`}>{p}</td>
                <td className="py-1 text-soft">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-line bg-sheet p-6 sm:p-7 space-y-6 self-start">
        <label className="block">
          <span className="text-sm font-medium text-soft">Motion</span>
          <textarea
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            rows={2}
            className="mt-1.5 w-full resize-none rounded-md border border-line-strong bg-sheet px-3.5 py-2.5 font-serif text-[19px] leading-snug outline-none focus:border-ink"
          />
        </label>
        <fieldset>
          <legend className="text-sm font-medium text-soft mb-2">Or pick one</legend>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => setTopic(p)}
                aria-pressed={topic === p}
                className={`rounded-md border px-3 py-1.5 text-left text-sm transition-colors ${
                  topic === p ? "border-ink bg-ink text-paper" : "border-line-strong text-soft hover:border-ink hover:text-ink"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-medium text-soft mb-2">Rounds</legend>
          <div className="flex items-center gap-4">
            <div className="inline-flex rounded-lg bg-paper p-1 ring-1 ring-line">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  onClick={() => setRounds(n)}
                  aria-pressed={rounds === n}
                  className={`num w-11 rounded-md py-1.5 text-sm font-medium ${rounds === n ? "bg-sheet ring-1 ring-line shadow-sm" : "text-soft hover:text-ink"}`}
                >
                  {n}
                </button>
              ))}
            </div>
            <span className="text-sm text-muted">In each round, the side for the motion speaks first, then the side against replies.</span>
          </div>
        </fieldset>
        {error && <p className="border-l-2 border-bad pl-4 text-sm text-bad">{error}</p>}
        <button
          onClick={start}
          disabled={busy || topic.trim().length < 5}
          className="w-full rounded-md bg-ink py-3 text-sm font-semibold text-paper hover:bg-ink/90 disabled:opacity-35"
        >
          {busy ? "Starting the debate…" : "Start the debate"}
        </button>
      </div>
    </div>
  );
}
