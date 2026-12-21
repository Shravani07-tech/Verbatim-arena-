"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

export interface GlassSurfaceProps {
  children?: ReactNode;
  width?: number | string;
  height?: number | string;
  borderRadius?: number;
  borderWidth?: number;
  brightness?: number;
  opacity?: number;
  blur?: number;
  displace?: number;
  backgroundOpacity?: number;
  saturation?: number;
  distortionScale?: number;
  redOffset?: number;
  greenOffset?: number;
  blueOffset?: number;
  xChannel?: "R" | "G" | "B";
  yChannel?: "R" | "G" | "B";
  mixBlendMode?: CSSProperties["mixBlendMode"];
  refraction?: boolean;
  shape?: string;
  backdrop?: RefObject<HTMLElement | null>;
  renderer?: "auto" | "svg" | "css";
  className?: string;
  contentClassName?: string;
  style?: CSSProperties;
  "aria-hidden"?: boolean;
}

export default function GlassSurface({
  children,
  width = "auto",
  height = "auto",
  borderRadius = 24,
  borderWidth = 0.07,
  brightness = 50,
  opacity = 0.93,
  blur = 11,
  displace = 0.5,
  backgroundOpacity = 0.22,
  saturation = 1.15,
  distortionScale = -140,
  redOffset = 0,
  greenOffset = 8,
  blueOffset = 16,
  xChannel = "R",
  yChannel = "G",
  mixBlendMode = "difference",
  refraction = true,
  shape,
  renderer = "auto",
  className = "",
  contentClassName = "",
  style,
  "aria-hidden": ariaHidden,
}: GlassSurfaceProps) {
  const rawId = useId().replace(/:/g, "");
  const filterId = `glass-surface-${rawId}`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const feImageRef = useRef<SVGFEImageElement | null>(null);
  const [svgSupported, setSvgSupported] = useState(false);

  useEffect(() => {
    if (renderer === "css") {
      setSvgSupported(false);
      return;
    }
    if (typeof window === "undefined") return;
    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced || !refraction) {
      setSvgSupported(false);
      return;
    }
    // Check Chromium-style SVG URL backdrop-filter support
    const isChromium = /Chrome|Chromium|Edg/.test(navigator.userAgent) && !/Firefox/.test(navigator.userAgent);
    setSvgSupported(renderer === "svg" || isChromium);
  }, [refraction, renderer]);

  const generateDisplacementUri = useCallback(() => {
    const el = containerRef.current;
    const w = Math.max(64, Math.round(el?.clientWidth || (typeof width === "number" ? width : 240)));
    const h = Math.max(32, Math.round(el?.clientHeight || (typeof height === "number" ? height : 56)));
    const edgeSize = Math.min(w, h) * (borderWidth * 0.5);
    const rx = Math.min(borderRadius, Math.min(w, h) / 2);

    const svg = `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="rx" x1="100%" y1="0%" x2="0%" y2="0%">
          <stop offset="0%" stop-color="#0000"/>
          <stop offset="100%" stop-color="red"/>
        </linearGradient>
        <linearGradient id="by" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#0000"/>
          <stop offset="100%" stop-color="blue"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${w}" height="${h}" fill="black"/>
      <rect x="0" y="0" width="${w}" height="${h}" rx="${rx}" fill="url(#rx)"/>
      <rect x="0" y="0" width="${w}" height="${h}" rx="${rx}" fill="url(#by)" style="mix-blend-mode:${mixBlendMode}"/>
      <rect x="${edgeSize}" y="${edgeSize}" width="${Math.max(1, w - edgeSize * 2)}" height="${Math.max(
        1,
        h - edgeSize * 2,
      )}" rx="${rx}" fill="hsl(0 0% ${brightness}% / ${opacity})" style="filter:blur(${blur}px)"/>
    </svg>`;

    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }, [blur, borderRadius, borderWidth, brightness, height, mixBlendMode, opacity, width]);

  useEffect(() => {
    if (!svgSupported || !feImageRef.current) return;
    const update = () => {
      feImageRef.current?.setAttribute("href", generateDisplacementUri());
    };
    update();
    const ro = new ResizeObserver(update);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [generateDisplacementUri, svgSupported]);

  const sizeStyle: CSSProperties = {
    width: typeof width === "number" ? `${width}px` : width,
    height: typeof height === "number" ? `${height}px` : height,
    borderRadius: `${borderRadius}px`,
    background: `linear-gradient(135deg, rgba(255, 255, 255, ${Math.min(0.85, backgroundOpacity + 0.32)}) 0%, rgba(220, 234, 240, ${Math.min(
      0.85,
      backgroundOpacity + 0.24,
    )}) 55%, rgba(232, 239, 232, ${Math.min(0.85, backgroundOpacity + 0.22)}) 100%)`,
    backdropFilter: svgSupported
      ? `url(#${filterId}) saturate(${saturation})`
      : `blur(${blur}px) saturate(${saturation})`,
    WebkitBackdropFilter: `blur(${blur}px) saturate(${saturation})`,
    boxShadow: [
      "inset 0 1px 0 rgba(255, 255, 255, 0.85)",
      "inset 0 -1px 0 rgba(53, 75, 64, 0.08)",
      "0 8px 22px -14px rgba(38, 51, 45, 0.28)",
    ].join(", "),
    border: "1px solid rgba(163, 185, 165, 0.52)",
    ...(shape
      ? {
          WebkitMaskImage: `url(${shape})`,
          maskImage: `url(${shape})`,
          WebkitMaskSize: "contain",
          maskSize: "contain",
          WebkitMaskRepeat: "no-repeat",
          maskRepeat: "no-repeat",
          WebkitMaskPosition: "center",
          maskPosition: "center",
        }
      : {}),
    ...style,
  };

  return (
    <div
      ref={containerRef}
      aria-hidden={ariaHidden}
      style={sizeStyle}
      className={`relative inline-flex items-center justify-center overflow-hidden ${className}`}
    >
      {/* Inline SVG Chromatic Glass Refraction Filter */}
      <svg className="pointer-events-none absolute size-0 overflow-hidden" aria-hidden>
        <defs>
          <filter id={filterId} colorInterpolationFilters="sRGB" x="0%" y="0%" width="100%" height="100%">
            <feImage ref={feImageRef} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map" />

            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={distortionScale + redOffset}
              xChannelSelector={xChannel}
              yChannelSelector={yChannel}
              result="dispRed"
            />
            <feColorMatrix
              in="dispRed"
              type="matrix"
              values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="red"
            />

            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={distortionScale + greenOffset}
              xChannelSelector={xChannel}
              yChannelSelector={yChannel}
              result="dispGreen"
            />
            <feColorMatrix
              in="dispGreen"
              type="matrix"
              values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="green"
            />

            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={distortionScale + blueOffset}
              xChannelSelector={xChannel}
              yChannelSelector={yChannel}
              result="dispBlue"
            />
            <feColorMatrix
              in="dispBlue"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
              result="blue"
            />

            <feBlend in="red" in2="green" mode="screen" result="rg" />
            <feBlend in="rg" in2="blue" mode="screen" result="output" />
            <feGaussianBlur in="output" stdDeviation={displace} />
          </filter>
        </defs>
      </svg>

      {/* Subtle Frost Specular Rim */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/45 to-transparent"
      />

      <div className={`relative z-10 flex items-center justify-center ${contentClassName}`}>{children}</div>
    </div>
  );
}
