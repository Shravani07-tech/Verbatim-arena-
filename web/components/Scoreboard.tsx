import type { ClaimView } from "@/lib/types";

const POINTS = { SUPPORTED: 2, UNVERIFIABLE: -1, CONTRADICTED: -3 } as const;
const SIDES = [
  { id: "PRO", label: "PRO · argues for", color: "text-ok", bar: "bg-ok" },
  { id: "CON", label: "CON · argues against", color: "text-bad", bar: "bg-bad" },
] as const;

export function Scoreboard({ claims, topic, done }: { claims: ClaimView[]; topic: string; done: boolean }) {
  const stats = SIDES.map((s) => {
    const mine = claims.filter((c) => c.speaker === s.id);
    const decided = mine.filter((c) => c.status === "done" && c.verdict);
    const score = decided.reduce((t, c) => t + POINTS[c.verdict!.final_verdict], 0);
    const count = (v: keyof typeof POINTS) => decided.filter((c) => c.verdict!.final_verdict === v).length;
    const factual = mine.filter((c) => c.type === "factual").length;
    const honesty = decided.length ? Math.round((100 * count("SUPPORTED")) / decided.length) : 0;
    return { ...s, score, sup: count("SUPPORTED"), unv: count("UNVERIFIABLE"), con: count("CONTRADICTED"), factual, honesty,
      pending: mine.filter((c) => c.status === "checking").length };
  });
  const leader = stats[0].score === stats[1].score ? null : stats[0].score > stats[1].score ? stats[0] : stats[1];

  return (
    <div className="rounded-xl border border-line bg-panel/80 mb-5 overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="font-mono text-xs tracking-[0.18em] text-muted">ARENA · {topic}</span>
        <span className="font-mono text-xs text-muted">
          {done ? (leader ? <>winner: <span className={leader.color}>{leader.id}</span></> : "tie") : "scoring live…"}
        </span>
      </div>
      <div className="grid sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-line">
        {stats.map((s) => (
          <div key={s.id} className="p-4">
            <div className="flex items-baseline justify-between">
              <span className={`font-mono text-sm ${s.color}`}>{s.label}</span>
              <span className={`text-4xl font-semibold tabular-nums ${s.color}`}>{s.score > 0 ? `+${s.score}` : s.score}</span>
            </div>
            <div className="mt-3 h-1.5 rounded-full bg-line overflow-hidden">
              <div className={`h-full ${s.bar} transition-all duration-700`} style={{ width: `${s.honesty}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted">
              <span>honesty {s.honesty}%</span>
              <span className="text-ok">✓ {s.sup} checked</span>
              <span className="text-unk">? {s.unv} unbacked</span>
              <span className="text-bad">✗ {s.con} contradicted</span>
              {s.pending > 0 && <span className="text-live">{s.pending} checking</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
