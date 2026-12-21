import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-20">
      <h1 className="text-3xl font-semibold tracking-tight">There&apos;s no page here</h1>
      <p className="mt-3 text-soft leading-relaxed">The link may be mistyped. You can check a transcript or watch two AIs debate.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/" className="rounded-md bg-ink px-5 py-2.5 text-sm font-semibold text-paper hover:bg-ink/90">
          Check a transcript
        </Link>
        <Link href="/arena" className="rounded-md border border-line-strong bg-sheet px-5 py-2.5 text-sm font-semibold hover:border-ink">
          Debate arena
        </Link>
      </div>
    </div>
  );
}
