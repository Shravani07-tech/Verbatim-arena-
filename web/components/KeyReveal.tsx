"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface KeyRevealProps {
  value: string;
  label?: string;
  mode?: "hold" | "toggle";
  hideAfter?: number;
  prefix?: number;
  suffix?: number;
  background?: string;
  color?: string;
  accent?: string;
  width?: number | string;
  radius?: number;
  stagger?: number;
  showIcon?: boolean;
  copyable?: boolean;
  disabled?: boolean;
  className?: string;
}

export default function KeyReveal({
  value,
  label = "API key",
  mode = "hold",
  hideAfter = 5000,
  prefix = 3,
  suffix = 4,
  background = "#354B40",
  color = "#F4F7F2",
  accent = "#A3B9A5",
  width = 352,
  radius = 18,
  stagger = 16,
  showIcon = true,
  copyable = true,
  disabled = false,
  className = "",
}: KeyRevealProps) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const holdStartRef = useRef<number>(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearHideTimer();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [clearHideTimer]);

  const scheduleAutoHide = useCallback(() => {
    clearHideTimer();
    if (hideAfter > 0) {
      hideTimerRef.current = setTimeout(() => {
        setRevealed(false);
      }, hideAfter);
    }
  }, [clearHideTimer, hideAfter]);

  const startHold = () => {
    if (disabled) return;
    if (mode === "toggle") {
      setRevealed((prev) => {
        const next = !prev;
        if (next) scheduleAutoHide();
        else clearHideTimer();
        return next;
      });
      return;
    }
    clearHideTimer();
    holdStartRef.current = performance.now();
    setRevealed(true);
  };

  const endHold = () => {
    if (disabled || mode === "toggle") return;
    const heldMs = performance.now() - holdStartRef.current;
    // Quick tap reveals for hideAfter ms; sustained hold hides immediately on release
    if (heldMs < 240 && hideAfter > 0) {
      scheduleAutoHide();
    } else {
      clearHideTimer();
      setRevealed(false);
    }
  };

  const handleCopy = async () => {
    if (disabled || !copyable) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  const chars = value.split("");
  const safePrefix = Math.max(0, Math.min(prefix, chars.length));
  const safeSuffix = Math.max(0, Math.min(suffix, Math.max(0, chars.length - safePrefix)));

  return (
    <div
      style={{
        width: "100%",
        maxWidth: typeof width === "number" ? `${width}px` : width,
        borderRadius: `${radius}px`,
        backgroundColor: background,
        color,
        border: "1px solid rgba(163, 185, 165, 0.35)",
      }}
      className={`relative overflow-hidden px-3 sm:px-4 py-3 shadow-[0_14px_30px_-18px_rgba(38,51,45,0.45)] transition-opacity ${
        disabled ? "opacity-50 pointer-events-none" : ""
      } ${className}`}
    >
      {/* Top accent line when revealed */}
      <span
        aria-hidden
        style={{
          backgroundColor: accent,
          transform: revealed ? "scaleX(1)" : "scaleX(0)",
          transformOrigin: "left",
        }}
        className="pointer-events-none absolute inset-x-0 top-0 h-0.5 transition-transform duration-300"
      />

      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {showIcon && (
            <span
              aria-hidden
              style={{ color: accent, backgroundColor: "rgba(220, 234, 240, 0.1)" }}
              className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/10"
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.9">
                <circle cx="8" cy="14" r="4" />
                <path d="M11 11l8-8M16 6l2 2M19 3l2 2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          )}

          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider opacity-70">{label}</div>
            <div
              aria-label={revealed ? value : `${label} hidden`}
              className="mt-0.5 flex items-center whitespace-nowrap font-mono text-[11px] sm:text-[13px] tracking-tight sm:tracking-wider"
            >
              {chars.map((ch, idx) => {
                const isPinned = idx < safePrefix || idx >= chars.length - safeSuffix;
                const showChar = isPinned || revealed;
                return (
                  <span
                    key={idx}
                    style={{
                      transitionDelay: `${idx * stagger}ms`,
                      color: showChar ? (isPinned ? color : accent) : "rgba(244, 247, 242, 0.45)",
                      transform: showChar ? "translateY(0)" : "translateY(1px)",
                    }}
                    className="inline-block transition-all duration-200"
                  >
                    {showChar ? ch : "•"}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onPointerDown={startHold}
            onPointerUp={endHold}
            onPointerLeave={() => {
              if (mode === "hold" && revealed && performance.now() - holdStartRef.current >= 240) {
                clearHideTimer();
                setRevealed(false);
              }
            }}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                e.preventDefault();
                startHold();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                endHold();
              }
            }}
            aria-label={revealed ? `Hide ${label}` : `Hold to reveal ${label}`}
            style={{
              backgroundColor: revealed ? accent : "rgba(255, 255, 255, 0.1)",
              color: revealed ? "#26332D" : color,
            }}
            className="rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all duration-150 hover:opacity-90 active:scale-95"
          >
            {revealed ? "Shown" : mode === "hold" ? "Hold" : "Show"}
          </button>

          {copyable && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleCopy}
              aria-label={copied ? "Copied" : `Copy ${label}`}
              className="grid size-8 place-items-center rounded-lg border border-white/15 bg-white/10 transition-colors hover:bg-white/20"
            >
              {copied ? (
                <svg viewBox="0 0 16 16" style={{ color: accent }} className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <rect x="5" y="5" width="8" height="8" rx="1.5" />
                  <path d="M3 11V3.5A1.5 1.5 0 0 1 4.5 2H11" strokeLinecap="round" />
                </svg>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
