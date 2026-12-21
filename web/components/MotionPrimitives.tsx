"use client";

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import BorderGlow from "./BorderGlow";

export function AppMotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function PageLiquidTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const firstRenderRef = useRef(true);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [sweepId, setSweepId] = useState(0);

  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    setHasNavigated(true);
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    setSweeping(true);
    setSweepId((n) => n + 1);
    const t = setTimeout(() => setSweeping(false), 680);
    return () => clearTimeout(t);
  }, [pathname]);

  return (
    <>
      <AnimatePresence>
        {sweeping && (
          <motion.div
            key={`liquid-curtain-${sweepId}`}
            aria-hidden
            initial={{ x: "-115%" }}
            animate={{ x: "115%" }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
            className="no-print pointer-events-none fixed inset-y-0 left-0 z-50 w-[115vw] overflow-hidden"
          >
            {/* Arctic Sage frosted liquid meniscus wave */}
            <div
              className="relative size-full"
              style={{
                background:
                  "linear-gradient(90deg, transparent 0%, rgba(220, 234, 240, 0.36) 22%, rgba(163, 185, 165, 0.42) 50%, rgba(82, 111, 112, 0.32) 72%, rgba(220, 234, 240, 0.55) 86%, transparent 100%)",
                backdropFilter: "blur(6px)",
                WebkitBackdropFilter: "blur(6px)",
              }}
            >
              <svg
                viewBox="0 0 120 1000"
                preserveAspectRatio="none"
                className="absolute inset-y-0 right-0 h-full w-24 opacity-85"
              >
                <defs>
                  <linearGradient id="arcticWaveShine" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#DCEAF0" stopOpacity="0.1" />
                    <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.7" />
                    <stop offset="100%" stopColor="#A3B9A5" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0,0 C45,140 12,260 48,400 C85,540 16,700 54,840 C74,915 34,965 0,1000 L120,1000 L120,0 Z"
                  fill="url(#arcticWaveShine)"
                />
              </svg>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        key={pathname}
        initial={hasNavigated ? { opacity: 0.72, y: 8 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </>
  );
}

export function ScrollReveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.05 }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedCounter({
  value,
  signed = false,
}: {
  value: number;
  signed?: boolean;
}) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const startVal = prevRef.current;
    if (startVal === value) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      prevRef.current = value;
      setDisplay(value);
      return;
    }

    let rafId = 0;
    const duration = 420;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = Math.round(startVal + (value - startVal) * eased);
      setDisplay(current);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = value;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  const text = signed && display > 0 ? `+${display}` : String(display);
  return <span className="num">{text}</span>;
}

export function ArcticTooltip({
  content,
  children,
  className = "",
  as = "span",
}: {
  content?: string | null;
  children: ReactNode;
  className?: string;
  as?: "span" | "div";
}) {
  const [open, setOpen] = useState(false);

  if (!content) return <>{children}</>;

  const Wrapper = as;

  return (
    <Wrapper
      className={`relative inline-flex ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      <AnimatePresence>
        {open && (
          <motion.span
            role="tooltip"
            initial={{ opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 3, scale: 0.96 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 w-max max-w-64 -translate-x-1/2 rounded-lg border border-sage/35 bg-forest px-3 py-1.5 text-xs font-normal leading-snug text-paper shadow-lg"
          >
            {content}
            <span
              aria-hidden
              className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-forest"
            />
          </motion.span>
        )}
      </AnimatePresence>
    </Wrapper>
  );
}

export function ArcticModal({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <motion.div
            aria-hidden
            onClick={onClose}
            className="absolute inset-0 bg-ink/35 backdrop-blur-xs"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="arctic-modal-title"
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-xl"
          >
            <BorderGlow
              edgeSensitivity={30}
              glowColor="160 32 52"
              backgroundColor="#FFFFFF"
              borderRadius={16}
              glowRadius={40}
              glowIntensity={1}
              coneSpread={25}
              colors={["#A3B9A5", "#526F70", "#DCEAF0"]}
              className="p-6 sm:p-7 shadow-[0_28px_64px_-24px_rgba(38,51,45,0.42)]"
            >
              <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
                <div>
                  <h2 id="arctic-modal-title" className="text-xl font-semibold tracking-tight text-ink">
                    {title}
                  </h2>
                  {subtitle && <p className="mt-1 text-sm text-soft">{subtitle}</p>}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-medium text-soft transition-colors hover:border-teal hover:bg-secondary-bg hover:text-ink"
                >
                  Esc
                </button>
              </div>
              <div className="mt-5">{children}</div>
            </BorderGlow>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function VerificationRing({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const dims = size === "sm" ? "size-4" : size === "lg" ? "size-9" : "size-6";
  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${dims}`} aria-hidden>
      <svg viewBox="0 0 36 36" className="size-full arctic-ring-outer">
        <circle cx="18" cy="18" r="15" fill="none" stroke="var(--color-frost)" strokeWidth="2.5" />
        <circle
          cx="18"
          cy="18"
          r="15"
          fill="none"
          stroke="var(--color-teal)"
          strokeWidth="2.5"
          strokeDasharray="46 52"
          strokeLinecap="round"
        />
      </svg>
      <svg viewBox="0 0 36 36" className="absolute inset-0 size-full arctic-ring-inner">
        <circle
          cx="18"
          cy="18"
          r="10"
          fill="none"
          stroke="var(--color-sage)"
          strokeWidth="2"
          strokeDasharray="24 44"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function SkeletonBlock({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`arctic-skeleton rounded-md ${className}`} aria-hidden />;
}

const PARTICLES = [
  { left: "7%", top: "16%", size: 5, dur: "8.5s", delay: "0s", tone: "bg-sage/45" },
  { left: "14%", top: "68%", size: 4, dur: "11s", delay: "1.2s", tone: "bg-teal/30" },
  { left: "24%", top: "28%", size: 6, dur: "10s", delay: "0.6s", tone: "bg-frost" },
  { left: "38%", top: "12%", size: 4, dur: "9.2s", delay: "2.1s", tone: "bg-sage/40" },
  { left: "51%", top: "76%", size: 5, dur: "12s", delay: "0.4s", tone: "bg-sage/35" },
  { left: "63%", top: "20%", size: 6, dur: "9.8s", delay: "1.7s", tone: "bg-frost" },
  { left: "77%", top: "64%", size: 4, dur: "10.6s", delay: "0.9s", tone: "bg-teal/25" },
  { left: "88%", top: "18%", size: 5, dur: "8.8s", delay: "2.4s", tone: "bg-sage/45" },
  { left: "92%", top: "52%", size: 4, dur: "11.4s", delay: "1.1s", tone: "bg-sage/30" },
  { left: "44%", top: "48%", size: 3, dur: "12.5s", delay: "3.0s", tone: "bg-teal/25" },
];

export function AmbientBackdrop({ variant = "hero" }: { variant?: "hero" | "subtle" }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let raf = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const rect = el.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--spot-x", `${x.toFixed(1)}%`);
        el.style.setProperty("--spot-y", `${y.toFixed(1)}%`);
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={
        {
          "--spot-x": "68%",
          "--spot-y": "34%",
        } as React.CSSProperties
      }
    >
      {/* Subtle drifting Arctic Sage gradient mesh */}
      <div
        className="arctic-ambient-gradient absolute -inset-16 opacity-80"
        style={{
          background:
            variant === "hero"
              ? "radial-gradient(55% 48% at 18% 18%, rgba(220, 234, 240, 0.72) 0%, transparent 72%), radial-gradient(48% 50% at 84% 24%, rgba(163, 185, 165, 0.28) 0%, transparent 72%), radial-gradient(52% 45% at 52% 88%, rgba(232, 239, 232, 0.9) 0%, transparent 75%)"
              : "radial-gradient(55% 45% at 22% 15%, rgba(220, 234, 240, 0.52) 0%, transparent 70%), radial-gradient(45% 45% at 82% 28%, rgba(163, 185, 165, 0.2) 0%, transparent 72%)",
        }}
      />
      {/* Soft spotlight responding smoothly to cursor */}
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          background:
            "radial-gradient(440px circle at var(--spot-x) var(--spot-y), rgba(220, 234, 240, 0.42), rgba(163, 185, 165, 0.12) 45%, transparent 75%)",
        }}
      />
      {/* Restrained botanical geometric grid accent */}
      <div
        className="absolute inset-0 opacity-[0.28]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(82, 111, 112, 0.22) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
          maskImage: "linear-gradient(to bottom, black 20%, transparent 92%)",
          WebkitMaskImage: "linear-gradient(to bottom, black 20%, transparent 92%)",
        }}
      />
      {/* Light floating ambient nodes */}
      {variant === "hero" &&
        PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className={`arctic-particle absolute rounded-full ${p.tone}`}
            style={
              {
                left: p.left,
                top: p.top,
                width: `${p.size}px`,
                height: `${p.size}px`,
                "--float-dur": p.dur,
                "--float-delay": p.delay,
              } as React.CSSProperties
            }
          />
        ))}
    </div>
  );
}
