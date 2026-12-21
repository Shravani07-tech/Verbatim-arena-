"use client";

import { ShieldCheck } from "lucide-react";
import { useRef } from "react";
import { LiquidGlassWordmarkFooter } from "@/components/ui/liquid-glass-wordmark-footer";

const PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#DCEAF0"/>
        <stop offset="48%" stop-color="#E8EFE8"/>
        <stop offset="100%" stop-color="#A3B9A5"/>
      </linearGradient>
      <radialGradient id="orb1" cx="24%" cy="32%" r="42%">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.75"/>
        <stop offset="100%" stop-color="#DCEAF0" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="orb2" cx="76%" cy="56%" r="46%">
        <stop offset="0%" stop-color="#526F70" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#354B40" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="ridge1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#A3B9A5" stop-opacity="0.7"/>
        <stop offset="100%" stop-color="#354B40" stop-opacity="0.9"/>
      </linearGradient>
      <linearGradient id="ridge2" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#526F70" stop-opacity="0.6"/>
        <stop offset="100%" stop-color="#26332D" stop-opacity="0.88"/>
      </linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#sky)"/>
    <rect width="1600" height="900" fill="url(#orb1)"/>
    <rect width="1600" height="900" fill="url(#orb2)"/>
    <path d="M0,560 C280,440 540,620 820,490 C1100,360 1340,540 1600,430 L1600,900 L0,900 Z" fill="url(#ridge1)"/>
    <path d="M0,690 C340,580 650,760 980,620 C1240,510 1440,650 1600,590 L1600,900 L0,900 Z" fill="url(#ridge2)"/>
  </svg>`,
)}`;

export function SiteFooter() {
  const backdropRef = useRef<HTMLDivElement | null>(null);

  return (
    <section
      aria-label="Site footer"
      className="no-print relative overflow-hidden border-t border-line bg-secondary-bg/45"
    >
      <div
        ref={backdropRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-55"
        style={{ backgroundImage: `url("${PHOTO}")` }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-paper/75 via-secondary-bg/35 to-paper/65"
      />

      {/* >=32px outer spacing preserves room for elastic meniscus edges */}
      <div className="relative z-10 mx-auto max-w-6xl px-8 sm:px-10 py-10 sm:py-12">
        <LiquidGlassWordmarkFooter
          wordmark="Verbatim"
          brand="Verbatim Arena"
          brandHref="/"
          brandIcon={<ShieldCheck className="size-5 text-forest" />}
          title="Every verdict anchored in proof."
          description="Highlighted words were found in the source by code, not by the AI."
          theme="light"
          glass={{
            blur: 18,
            opacity: 0.24,
            saturation: 1.3,
            edge: 0.8,
            distortion: 34,
            tint: "#E8EFE8",
          }}
          accent="#354B40"
          depth={0.3}
          motionIntensity={1}
          rippleStrength={1}
          cursorSize={32}
          showCursor
          refractionImage={PHOTO}
          refractionTargetRef={backdropRef}
          refractionOverlay="rgba(244, 247, 242, 0.22)"
          groups={[
            {
              title: "Verify",
              links: [
                { label: "Check a transcript", href: "/#check" },
                { label: "Debate arena", href: "/arena" },
              ],
            },
            {
              title: "Explore",
              links: [
                { label: "Interactive tour", href: "/#tour" },
                { label: "Verification toolkit", href: "/#toolkit" },
              ],
            },
            {
              title: "Open source",
              links: [
                { label: "Source on GitHub", href: "https://github.com/Shravani07-tech/Verbatim-arena-" },
              ],
            },
          ]}
          copyright="Verbatim Arena · Arctic Sage"
        />
      </div>
    </section>
  );
}
