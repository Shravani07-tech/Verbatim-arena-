import type { ClaimView } from "@/lib/types";

const POINTS = { SUPPORTED: 2, UNVERIFIABLE: -1, CONTRADICTED: -3 } as const;
const SIDES = [
  { id: "PRO", label: "Arguing for", color: "text-ok" },
  { id: "CON", label: "Arguing against", color: "text-bad" },
] as const;

const MARK: Record<string, string> = {
  SUPPORTED: "bg-ok",
  CONTRADICTED: "bg-bad",
  UNVERIFIABLE: "bg-unk/35",
  checking: "bg-live/40 animate-pulse",
  error: "border border-bad/50",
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
    <section className="mb-8 rounded-xl bg-ink text-paper" aria-label="Debate score">
      <div className="grid sm:grid-cols-2">
        {stats.map((s, i) => (
          <div key={s.id} className={`p-6 ${i ? "sm:border-l border-t sm:border-t-0 border-paper/15" : ""}`}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-lg font-semibold">
                  {s.id} <span className="font-normal text-paper/60">{s.label.toLowerCase()}</span>
                </p>
                <p className="mt-1 text-sm text-paper/60">
                  {s.sup} backed by a source, {s.unv} unbacked, {s.con} contradicted
                </p>
              </div>
              <p className={`num text-5xl font-semibold tracking-tight ${s.score >= 0 ? "text-paper" : "text-[#ff8a80]"}`}>
                {s.score > 0 ? `+${s.score}` : s.score}
              </p>
            </div>
            <ol className="mt-5 flex flex-wrap gap-1.5" aria-label={`${s.id} claims in order`}>
              {s.mine.map((c) => {
                const key = c.status === "done" && c.verdict ? c.verdict.final_verdict : c.status;
                return <li key={c.id} title={c.text} className={`h-2.5 w-7 rounded-sm ${MARK[key] ?? "bg-paper/20"}`} />;
              })}
              {s.mine.length === 0 && <li className="text-sm text-paper/50">Waiting for {s.id} to speak…</li>}
            </ol>
          </div>
        ))}
      </div>
      <p className="border-t border-paper/15 px-6 py-3 text-sm text-paper/70">
        {done ? (
          leader ? (
            <>
              <span className="font-semibold text-paper">{leader.id} wins</span> by staying closer to what the sources say.
            </>
          ) : (
            "A tie: both sides were equally well sourced."
          )
        ) : (
          "Scoring as each claim is checked. A sourced claim earns 2 points, an unbacked one loses 1, a contradicted one loses 3."
        )}
      </p>
    </section>
  );
}
