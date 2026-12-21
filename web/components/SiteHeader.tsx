"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import BorderGlow from "./BorderGlow";
import GlassSurface from "./GlassSurface";
import GooeyNav, { type GooeyNavItem } from "./GooeyNav";
import { ArcticModal } from "./MotionPrimitives";

const NAV_ITEMS: (GooeyNavItem & { match: (p: string) => boolean })[] = [
  { label: "Check a transcript", href: "/", match: (p) => p === "/" },
  { label: "Debate arena", href: "/arena", match: (p) => p.startsWith("/arena") },
  { label: "Tour", href: "/#tour", match: () => false },
  { label: "Toolkit", href: "/#toolkit", match: () => false },
];

export function SiteHeader() {
  const pathname = usePathname() || "/";
  const [gateOpen, setGateOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sectionIdx, setSectionIdx] = useState<number | null>(null);

  const routeActiveIdx = NAV_ITEMS.findIndex((item) => item.match(pathname));
  const activeIdx =
    pathname === "/" && sectionIdx !== null && sectionIdx >= 2
      ? sectionIdx
      : routeActiveIdx >= 0
        ? routeActiveIdx
        : 0;

  return (
    <>
      <header className="no-print sticky top-0 z-30">
        <GlassSurface
          aria-hidden
          width="100%"
          height="100%"
          borderRadius={0}
          borderWidth={0.04}
          backgroundOpacity={0.55}
          blur={12}
          saturation={1.2}
          distortionScale={-120}
          displace={0.4}
          refraction
          className="!absolute inset-0 pointer-events-none !border-x-0 !border-t-0 !border-b !border-line/85 !shadow-none"
        />
        <div className="relative z-10 mx-auto flex h-15 max-w-6xl items-center justify-between gap-4 px-5">
          <Link
            href="/"
            onClick={() => setSectionIdx(null)}
            className="group flex items-center gap-2.5 text-[17px] tracking-tight text-ink transition-opacity hover:opacity-90"
          >
            <span
              aria-hidden
              className="grid size-8 place-items-center rounded-lg border border-sage/55 bg-sheet shadow-xs transition-transform duration-200 group-hover:scale-105"
            >
              <svg viewBox="0 0 24 24" className="size-4 text-forest" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 7V5h4M19 7V5h-4M5 17v2h4M19 17v2h-4" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M8.5 12.2l2.3 2.3 4.7-4.8" stroke="#526F70" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="flex items-baseline gap-1.5">
              <span className="font-serif italic text-[19px] text-forest">Verbatim</span>
              <span className="font-semibold text-ink">Arena</span>
            </span>
          </Link>

          <div className="hidden md:flex items-center gap-3">
            <nav aria-label="Primary">
              <GooeyNav
                items={NAV_ITEMS.map(({ label, href }) => ({ label, href }))}
                activeIndex={activeIdx}
                initialActiveIndex={0}
                theme="dark"
                size="sm"
                frame
                particleCount={15}
                spread={56}
                animationTime={600}
                timeVariance={300}
                gooeyness={0.5}
                wobble={0.5}
                hoverEffect
                onChange={(idx) => {
                  setSectionIdx(idx >= 2 ? idx : null);
                }}
              />
            </nav>

            <GlassSurface
              borderRadius={10}
              backgroundOpacity={0.22}
              blur={10}
              refraction
              className="transition-transform duration-150 hover:-translate-y-0.5"
            >
              <button
                type="button"
                onClick={() => setGateOpen(true)}
                className="px-3 py-1.5 text-xs font-medium text-teal hover:text-forest transition-colors"
              >
                How the gate works
              </button>
            </GlassSurface>
          </div>

          <div className="relative md:hidden">
            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="arctic-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium"
            >
              <span>Menu</span>
              <svg
                viewBox="0 0 16 16"
                className={`size-3.5 text-teal transition-transform duration-200 ${mobileMenuOpen ? "rotate-180" : ""}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            <AnimatePresence>
              {mobileMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute right-0 mt-2 w-56 origin-top-right rounded-xl border border-line bg-sheet p-1.5 shadow-lg"
                >
                  {NAV_ITEMS.map((item, idx) => {
                    const active = idx === activeIdx;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => {
                          setMobileMenuOpen(false);
                          setSectionIdx(idx >= 2 ? idx : null);
                        }}
                        className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                          active ? "bg-secondary-bg text-forest" : "text-soft hover:bg-paper hover:text-ink"
                        }`}
                      >
                        <span>{item.label}</span>
                        {active && <span className="size-1.5 rounded-full bg-teal" />}
                      </Link>
                    );
                  })}
                  <div className="my-1 border-t border-line" />
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setGateOpen(true);
                    }}
                    className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-teal transition-colors hover:bg-paper"
                  >
                    How the gate works
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      <ArcticModal
        open={gateOpen}
        onClose={() => setGateOpen(false)}
        title="How the Verbatim Gate works"
        subtitle="Three deterministic code checks guard every AI verdict before it reaches the screen."
      >
        <div className="space-y-4 text-sm text-soft leading-relaxed">
          <BorderGlow backgroundColor="#F4F7F2" borderRadius={12} glowRadius={28} className="p-4">
            <p className="font-semibold text-ink">1. Exact source existence</p>
            <p className="mt-1">
              Code searches the retrieved page for the AI&apos;s quote (exact, punctuation-insensitive, or ≥ 95% fuzzy
              with matching digits &amp; negation guards). On screen, you always see the source&apos;s own text slice.
            </p>
          </BorderGlow>
          <BorderGlow backgroundColor="#F4F7F2" borderRadius={12} glowRadius={28} className="p-4">
            <p className="font-semibold text-ink">2. Entity &amp; subject anchor</p>
            <p className="mt-1">
              Named subjects—people, places, acronyms—from the claim must appear in the quoted sentence or source title,
              preventing off-topic citations.
            </p>
          </BorderGlow>
          <BorderGlow backgroundColor="#F4F7F2" borderRadius={12} glowRadius={28} className="p-4">
            <p className="font-semibold text-ink">3. Number verification</p>
            <p className="mt-1">
              Percentages, years, fiscal years, currencies, and magnitudes are checked independently. If a check fails,
              the verdict is downgraded to <span className="font-semibold text-unk">Unverifiable</span>—never guessed.
            </p>
          </BorderGlow>
        </div>
      </ArcticModal>
    </>
  );
}
