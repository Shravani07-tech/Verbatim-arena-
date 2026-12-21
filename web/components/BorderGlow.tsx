"use client";

import { useEffect, useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";

export interface BorderGlowProps {
  children: ReactNode;
  edgeSensitivity?: number;
  glowColor?: string;
  backgroundColor?: string;
  borderRadius?: number;
  glowRadius?: number;
  glowIntensity?: number;
  coneSpread?: number;
  animated?: boolean;
  colors?: string[];
  className?: string;
  contentClassName?: string;
  borderColor?: string;
  style?: CSSProperties;
}

function buildConicStops(colors: string[], coneSpread: number): string {
  const palette = colors.length > 0 ? colors : ["#A3B9A5", "#526F70", "#DCEAF0"];
  const span = Math.max(18, Math.min(180, coneSpread * 2.4));
  const step = span / palette.length;
  const stops = palette.map((c, idx) => `${c} ${Math.round(idx * step)}deg`);
  return `conic-gradient(from calc(var(--cursor-angle, 45deg) - ${Math.round(span / 2)}deg) at var(--pointer-x, 50%) var(--pointer-y, 50%), ${stops.join(", ")}, transparent ${Math.round(span + 18)}deg)`;
}

export default function BorderGlow({
  children,
  edgeSensitivity = 30,
  glowColor = "160 32 52",
  backgroundColor = "#FFFFFF",
  borderRadius = 16,
  glowRadius = 40,
  glowIntensity = 1,
  coneSpread = 25,
  animated = false,
  colors = ["#A3B9A5", "#526F70", "#DCEAF0"],
  className = "",
  contentClassName = "",
  borderColor = "var(--color-line)",
  style,
}: BorderGlowProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || !animated) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) * 0.001;
      const angle = (t * 48) % 360;
      const x = 50 + Math.cos(t * 0.9) * 44;
      const y = 50 + Math.sin(t * 0.9) * 44;
      el.style.setProperty("--cursor-angle", `${angle.toFixed(1)}deg`);
      el.style.setProperty("--pointer-x", `${x.toFixed(1)}%`);
      el.style.setProperty("--pointer-y", `${y.toFixed(1)}%`);
      el.style.setProperty("--edge-proximity", String(0.65 * glowIntensity));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [animated, glowIntensity]);

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = boxRef.current;
    if (!el) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);

    const px = Math.max(0, Math.min(100, (x / w) * 100));
    const py = Math.max(0, Math.min(100, (y / h) * 100));
    const angle = (Math.atan2(y - h / 2, x - w / 2) * 180) / Math.PI + 90;

    const distEdge = Math.min(x, w - x, y, h - y);
    const zone = Math.max(18, edgeSensitivity * 2.4);
    const proximity = Math.max(0.28, Math.min(1, 1 - distEdge / zone));

    el.style.setProperty("--pointer-x", `${px.toFixed(1)}%`);
    el.style.setProperty("--pointer-y", `${py.toFixed(1)}%`);
    el.style.setProperty("--cursor-angle", `${angle.toFixed(1)}deg`);
    el.style.setProperty("--edge-proximity", (proximity * glowIntensity).toFixed(3));
  };

  const onPointerLeave = () => {
    const el = boxRef.current;
    if (!el || animated) return;
    el.style.setProperty("--edge-proximity", "0");
  };

  const conicGradient = buildConicStops(colors, coneSpread);
  const ambientGlow = `radial-gradient(${Math.round(glowRadius * 5.2)}px circle at var(--pointer-x, 50%) var(--pointer-y, 50%), hsl(${glowColor} / 0.22), transparent 70%)`;

  return (
    <div
      ref={boxRef}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      style={
        {
          borderRadius: `${borderRadius}px`,
          backgroundColor,
          borderColor,
          "--pointer-x": "50%",
          "--pointer-y": "12%",
          "--cursor-angle": "45deg",
          "--edge-proximity": animated ? String(0.6 * glowIntensity) : "0",
          ...style,
        } as CSSProperties
      }
      className={`group/glow relative border shadow-[0_10px_28px_-18px_rgba(38,51,45,0.16)] transition-shadow duration-300 ${className}`}
    >
      {/* Directional border-only masked conic gradient */}
      <div
        aria-hidden
        className="no-print pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          borderRadius: `${borderRadius}px`,
          padding: "1.5px",
          background: conicGradient,
          opacity: "var(--edge-proximity, 0)",
          WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          maskComposite: "exclude",
        }}
      />

      {/* Soft perimeter halo */}
      <div
        aria-hidden
        className="no-print pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          borderRadius: `${borderRadius}px`,
          background: ambientGlow,
          opacity: "calc(var(--edge-proximity, 0) * 0.52)",
        }}
      />

      <div className={`relative z-10 ${contentClassName}`}>{children}</div>
    </div>
  );
}
