import Link from "next/link";
import BorderGlow from "@/components/BorderGlow";
import GlassSurface from "@/components/GlassSurface";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-20">
      <BorderGlow
        edgeSensitivity={30}
        glowColor="160 32 52"
        backgroundColor="#FFFFFF"
        borderRadius={16}
        glowRadius={40}
        glowIntensity={1}
        coneSpread={25}
        colors={["#A3B9A5", "#526F70", "#DCEAF0"]}
        className="p-8 sm:p-10"
      >
        <GlassSurface borderRadius={999} backgroundOpacity={0.32} blur={9} refraction>
          <span className="inline-flex items-center px-3 py-1 text-xs font-medium text-teal">
            404 · Page not found
          </span>
        </GlassSurface>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-ink">There&apos;s no page here</h1>
        <p className="mt-3 text-soft leading-relaxed">
          The link may be mistyped. You can check a transcript or watch two AIs debate.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/" className="arctic-btn-primary rounded-lg px-5 py-2.5 text-sm font-semibold">
            Check a transcript
          </Link>
          <Link href="/arena" className="arctic-btn-secondary rounded-lg px-5 py-2.5 text-sm font-semibold">
            Debate arena
          </Link>
        </div>
      </BorderGlow>
    </div>
  );
}
