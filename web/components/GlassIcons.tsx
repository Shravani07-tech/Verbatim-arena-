"use client";

import Link from "next/link";
import { useState, type MouseEvent, type ReactNode } from "react";

export type GlassIconColor =
  | "sage"
  | "teal"
  | "forest"
  | "frost"
  | "amber"
  | "dusty"
  | "blue"
  | "purple"
  | "red"
  | "indigo"
  | "orange"
  | "green";

export interface GlassIconItem {
  icon: ReactNode;
  color: GlassIconColor | string;
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface GlassIconsProps {
  items: GlassIconItem[];
  size?: number;
  gap?: number;
  columns?: number;
  roundness?: number;
  refraction?: number;
  bevel?: number;
  dispersion?: number;
  frost?: number;
  shine?: number;
  tint?: string;
  tintOpacity?: number;
  iconColor?: string;
  plate?: "tilt" | "flat";
  tilt?: number;
  spread?: number;
  hover?: "press" | "lift";
  parallax?: number;
  labels?: "hover" | "always";
  intro?: boolean;
  theme?: "light" | "dark";
  className?: string;
}

const ARCTIC_GRADIENTS: Record<string, [string, string]> = {
  // Arctic Sage cohesive palettes
  forest: ["#354B40", "#4A6658"],
  teal: ["#526F70", "#3D5758"],
  sage: ["#658369", "#46614D"],
  frost: ["#526F70", "#76989D"],
  amber: ["#8A6933", "#6B532B"],
  dusty: ["#8D4B4B", "#6E3A3A"],
  // Standard color aliases mapped harmoniously into Arctic Sage
  blue: ["#526F70", "#3E585A"],
  green: ["#354B40", "#5C7B61"],
  indigo: ["#465B63", "#354B40"],
  purple: ["#5A646E", "#3F4B4E"],
  orange: ["#8A6933", "#5F4B2B"],
  red: ["#8D4B4B", "#5E3838"],
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(220, 234, 240, ${alpha})`;
}

function GlassIconButton({
  item,
  index,
  size,
  roundness,
  refraction,
  bevel,
  dispersion,
  frost,
  shine,
  tint,
  tintOpacity,
  iconColor,
  plate,
  tilt,
  spread,
  hover,
  parallax,
  labels,
  intro,
  theme,
}: {
  item: GlassIconItem;
  index: number;
  size: number;
  roundness: number;
  refraction: number;
  bevel: number;
  dispersion: number;
  frost: number;
  shine: number;
  tint: string;
  tintOpacity: number;
  iconColor: string;
  plate: "tilt" | "flat";
  tilt: number;
  spread: number;
  hover: "press" | "lift";
  parallax: number;
  labels: "hover" | "always";
  intro: boolean;
  theme: "light" | "dark";
}) {
  const [hovered, setHovered] = useState(false);
  const [pointer, setPointer] = useState({ x: 0, y: 0 });

  const [c1, c2] = ARCTIC_GRADIENTS[item.color] ?? ARCTIC_GRADIENTS.teal;
  const radiusPx = Math.round(roundness * (size * 0.42));
  const blurPx = Math.max(4, Math.round(frost * 28));
  const baseTilt = plate === "tilt" ? tilt * 0.5 : 0;
  const hoverTilt = plate === "tilt" ? baseTilt + 8 * spread : 0;

  const onMove = (e: MouseEvent<HTMLElement>) => {
    if (parallax <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    setPointer({ x: nx, y: ny });
  };

  const backTransform = hovered
    ? `rotate(${hoverTilt}deg) translate3d(${-4 * spread + pointer.x * 3 * parallax}px, ${-5 * spread + pointer.y * 3 * parallax}px, 0) scale(1.03)`
    : `rotate(${baseTilt}deg) translate3d(0, 0, 0) scale(1)`;

  const glassTransform = hovered
    ? hover === "press"
      ? `translate3d(${pointer.x * 5 * parallax}px, ${2 + pointer.y * 5 * parallax}px, 0) scale(0.96)`
      : `translate3d(${pointer.x * 5 * parallax}px, ${-4 + pointer.y * 5 * parallax}px, 0) scale(1.03)`
    : "translate3d(0, 0, 0) scale(1)";

  const innerContent = (
    <span
      className="group relative flex flex-col items-center justify-center focus-visible:outline-none"
      style={{
        animation: intro ? `hero-reveal 0.5s cubic-bezier(0.22, 1, 0.36, 1) ${index * 0.06}s both` : undefined,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        setPointer({ x: 0, y: 0 });
      }}
      onMouseMove={onMove}
    >
      <span
        className="relative block"
        style={{
          width: `clamp(60px, 17vw, ${size}px)`,
          height: `clamp(60px, 17vw, ${size}px)`,
          perspective: "600px",
        }}
      >
        {/* Back tilted Arctic Sage color plate */}
        <span
          aria-hidden
          className="absolute inset-0 block transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            borderRadius: `${radiusPx}px`,
            background: `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`,
            transformOrigin: "bottom right",
            transform: backTransform,
            boxShadow: hovered
              ? `0 ${Math.round(14 + 8 * spread)}px ${Math.round(28 + 10 * spread)}px -10px rgba(38, 51, 45, 0.48)`
              : "0 10px 20px -10px rgba(38, 51, 45, 0.36)",
          }}
        />

        {/* Front refractive frosted glass plate */}
        <span
          className="relative grid size-full place-items-center overflow-hidden transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            borderRadius: `${radiusPx}px`,
            background: hexToRgba(tint, tintOpacity),
            backdropFilter: `blur(${blurPx}px)`,
            WebkitBackdropFilter: `blur(${blurPx}px)`,
            transform: glassTransform,
            boxShadow: [
              `inset 1px 1px ${Math.round(4 + bevel * 10)}px rgba(255, 255, 255, ${0.42 + bevel * 0.35})`,
              `inset -1px -1px ${Math.round(3 + bevel * 8)}px rgba(38, 51, 45, ${0.12 + bevel * 0.14})`,
              dispersion > 0 ? `0 0 0 1px rgba(220, 234, 240, ${0.35 * dispersion})` : "0 0 0 1px rgba(255, 255, 255, 0.38)",
              "0 12px 26px -12px rgba(38, 51, 45, 0.32)",
            ].join(", "),
          }}
        >
          {/* Specular traveling refraction shine */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: hovered ? Math.min(1, shine) : shine * 0.45,
              background: `radial-gradient(circle at ${50 + pointer.x * 28}% ${25 + pointer.y * 28}%, rgba(255, 255, 255, ${
                0.36 * refraction + 0.18 * shine
              }) 0%, rgba(220, 234, 240, 0.12) 45%, transparent 72%)`,
            }}
          />

          {/* Centered icon */}
          <span
            className="relative z-10 flex items-center justify-center transition-transform duration-200"
            style={{
              color: iconColor,
              transform: hovered ? `translate3d(${pointer.x * 2}px, ${pointer.y * 2}px, 0) scale(1.06)` : "none",
            }}
          >
            {item.icon}
          </span>
        </span>
      </span>

      {/* Label */}
      <span
        className={`mt-3 text-xs sm:text-sm font-medium tracking-tight transition-all duration-200 ${
          theme === "dark" ? "text-paper" : "text-ink"
        } ${
          labels === "always"
            ? "opacity-100 translate-y-0"
            : hovered
              ? "opacity-100 translate-y-0"
              : "opacity-0 -translate-y-1 group-focus-visible:opacity-100 group-focus-visible:translate-y-0"
        }`}
      >
        {item.label}
      </span>
    </span>
  );

  if (item.href) {
    const isHash = item.href.startsWith("#");
    if (isHash) {
      return (
        <a
          href={item.href}
          aria-label={item.label}
          onClick={(e) => {
            e.preventDefault();
            document.getElementById(item.href!.slice(1))?.scrollIntoView({ behavior: "smooth" });
            item.onClick?.();
          }}
          className="inline-flex items-center justify-center rounded-2xl focus-visible:ring-2 focus-visible:ring-teal"
        >
          {innerContent}
        </a>
      );
    }
    return (
      <Link
        href={item.href}
        aria-label={item.label}
        onClick={item.onClick}
        className="inline-flex items-center justify-center rounded-2xl focus-visible:ring-2 focus-visible:ring-teal"
      >
        {innerContent}
      </Link>
    );
  }

  return (
    <button
      type="button"
      aria-label={item.label}
      onClick={item.onClick}
      className="inline-flex items-center justify-center rounded-2xl focus-visible:ring-2 focus-visible:ring-teal"
    >
      {innerContent}
    </button>
  );
}

export default function GlassIcons({
  items,
  size = 82,
  gap = 66,
  columns = 3,
  roundness = 0.6,
  refraction = 0.8,
  bevel = 0.6,
  dispersion = 0,
  frost = 0.2,
  shine = 0.85,
  tint = "#DCEAF0",
  tintOpacity = 0.24,
  iconColor = "#FFFFFF",
  plate = "tilt",
  tilt = 30,
  spread = 0.5,
  hover = "press",
  parallax = 1,
  labels = "hover",
  intro = true,
  theme = "light",
  className = "",
}: GlassIconsProps) {
  const responsiveGap = Math.min(gap, 48);

  return (
    <div
      className={`relative grid size-full place-items-center overflow-hidden rounded-2xl border p-8 sm:p-10 ${
        theme === "dark"
          ? "border-forest bg-forest/95 shadow-[0_24px_48px_-26px_rgba(38,51,45,0.48)]"
          : "border-line bg-gradient-to-br from-paper via-secondary-bg/85 to-frost/45 shadow-[0_18px_40px_-24px_rgba(38,51,45,0.18)]"
      } ${className}`}
    >
      {/* Subtle ambient Arctic Sage backdrop glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-65"
        style={{
          background:
            theme === "dark"
              ? "radial-gradient(50% 60% at 20% 20%, rgba(220, 234, 240, 0.16), transparent 70%), radial-gradient(45% 55% at 85% 80%, rgba(163, 185, 165, 0.18), transparent 70%)"
              : "radial-gradient(50% 60% at 20% 20%, rgba(220, 234, 240, 0.55), transparent 70%), radial-gradient(45% 55% at 85% 80%, rgba(163, 185, 165, 0.35), transparent 70%)",
        }}
      />

      <div
        className="relative z-10 grid place-items-center"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, columns)}, minmax(0, 1fr))`,
          rowGap: `clamp(26px, 5vw, ${responsiveGap}px)`,
          columnGap: `clamp(24px, 6vw, ${gap}px)`,
        }}
      >
        {items.map((item, idx) => (
          <GlassIconButton
            key={item.label}
            item={item}
            index={idx}
            size={size}
            roundness={roundness}
            refraction={refraction}
            bevel={bevel}
            dispersion={dispersion}
            frost={frost}
            shine={shine}
            tint={tint}
            tintOpacity={tintOpacity}
            iconColor={iconColor}
            plate={plate}
            tilt={tilt}
            spread={spread}
            hover={hover}
            parallax={parallax}
            labels={labels}
            intro={intro}
            theme={theme}
          />
        ))}
      </div>
    </div>
  );
}
