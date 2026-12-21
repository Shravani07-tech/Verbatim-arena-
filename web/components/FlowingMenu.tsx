"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties, type MouseEvent } from "react";
import SmokeWindMenuLayer from "./SmokeWindMenuLayer";

export interface FlowingMenuItem {
  link: string;
  text: string;
  image: string;
}

export interface FlowingMenuProps {
  items: FlowingMenuItem[];
  speed?: number;
  stretch?: number;
  magnet?: number;
  followCursor?: number;
  textColor?: string;
  bgColor?: string;
  marqueeBgColor?: string;
  marqueeTextColor?: string;
  direction?: "left" | "right";
  duration?: number;
  bandInset?: number;
  bandRadius?: number;
  carryContent?: boolean;
  dividers?: boolean;
  dimInactive?: boolean;
  align?: "left" | "center" | "right";
  showIndex?: boolean;
  showArrow?: boolean;
  imageShape?: "pill" | "rounded" | "square";
  intro?: boolean;
  subtleHoverOnly?: boolean;
  hoverTextColor?: string;
  smokeWind?: boolean;
  className?: string;
}

function closestVerticalEdge(e: MouseEvent<HTMLElement>): "top" | "bottom" {
  const rect = e.currentTarget.getBoundingClientRect();
  const relY = e.clientY - rect.top;
  return relY < rect.height / 2 ? "top" : "bottom";
}

function MenuRow({
  item,
  index,
  total,
  hoveredIndex,
  onHover,
  speed,
  stretch,
  magnet,
  followCursor,
  textColor,
  marqueeBgColor,
  marqueeTextColor,
  direction,
  duration,
  bandInset,
  bandRadius,
  carryContent,
  dividers,
  dimInactive,
  align,
  showIndex,
  showArrow,
  imageShape,
  intro,
  subtleHoverOnly,
  hoverTextColor,
  smokeWind,
}: {
  item: FlowingMenuItem;
  index: number;
  total: number;
  hoveredIndex: number | null;
  onHover: (idx: number | null) => void;
  speed: number;
  stretch: number;
  magnet: number;
  followCursor: number;
  textColor: string;
  marqueeBgColor: string;
  marqueeTextColor: string;
  direction: "left" | "right";
  duration: number;
  bandInset: number;
  bandRadius: number;
  carryContent: boolean;
  dividers: boolean;
  dimInactive: boolean;
  align: "left" | "center" | "right";
  showIndex: boolean;
  showArrow: boolean;
  imageShape: "pill" | "rounded" | "square";
  intro: boolean;
  subtleHoverOnly: boolean;
  hoverTextColor: string;
  smokeWind: boolean;
}) {
  const [active, setActive] = useState(false);
  const [edge, setEdge] = useState<"top" | "bottom">("top");
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleEnter = (e: MouseEvent<HTMLElement>) => {
    if (!subtleHoverOnly) setEdge(closestVerticalEdge(e));
    setActive(true);
    onHover(index);
  };

  const handleLeave = (e: MouseEvent<HTMLElement>) => {
    if (!subtleHoverOnly) setEdge(closestVerticalEdge(e));
    setActive(false);
    setOffset({ x: 0, y: 0 });
    onHover(null);
  };

  const handleMove = (e: MouseEvent<HTMLElement>) => {
    if (subtleHoverOnly || (magnet === 0 && followCursor === 0)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    setOffset({
      x: nx * 24 * magnet,
      y: ny * 10 * followCursor,
    });
  };

  const isDimmed = dimInactive && hoveredIndex !== null && hoveredIndex !== index;
  const marqueeDurSec = Math.max(6, Math.round((480 / Math.max(12, speed)) * 10) / 10);
  const shapeCls =
    imageShape === "pill" ? "rounded-full" : imageShape === "rounded" ? "rounded-xl" : "rounded-none";
  const alignCls =
    align === "left" ? "justify-start px-8 sm:px-12" : align === "right" ? "justify-end px-8 sm:px-12" : "justify-center px-6";

  const labelTransform = active
    ? `translate3d(${offset.x}px, ${edge === "top" ? "102%" : "-102%"}, 0) scaleY(${1 + stretch * 0.14})`
    : `translate3d(${offset.x * 0.3}px, 0%, 0) scaleY(1)`;

  const marqueeTransform = active
    ? "translate3d(0%, 0%, 0)"
    : edge === "top"
      ? "translate3d(0%, -102%, 0)"
      : "translate3d(0%, 102%, 0)";

  const innerContentTransform = carryContent
    ? active
      ? "translate3d(0%, 0%, 0)"
      : edge === "top"
        ? "translate3d(0%, 102%, 0)"
        : "translate3d(0%, -102%, 0)"
    : "translate3d(0%, 0%, 0)";

  const isHash = item.link.startsWith("#");
  const LinkTag = isHash ? "a" : Link;

  return (
    <div
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onMouseMove={handleMove}
      style={{
        flex: 1,
        borderTop:
          dividers && index > 0
            ? smokeWind
              ? "1px solid color-mix(in srgb, var(--color-line-strong) 55%, transparent)"
              : "1px solid var(--color-line)"
            : undefined,
        opacity: isDimmed ? 0.45 : 1,
        transition: subtleHoverOnly ? undefined : `opacity ${duration}s cubic-bezier(0.22, 1, 0.36, 1)`,
        animation: !subtleHoverOnly && intro ? `hero-reveal 0.55s cubic-bezier(0.22, 1, 0.36, 1) ${index * 0.06}s both` : undefined,
      }}
      className="relative z-10 overflow-hidden"
    >
      <LinkTag
        href={item.link}
        onClick={(e) => {
          if (isHash) {
            e.preventDefault();
            document.getElementById(item.link.slice(1))?.scrollIntoView({ behavior: "smooth" });
          }
        }}
        className={`relative flex size-full items-center ${alignCls} focus-visible:outline-none`}
      >
        <div
          style={{
            fontFamily: "var(--font-menu)",
            fontWeight: 600,
            letterSpacing: "-0.015em",
            color: subtleHoverOnly && active ? hoverTextColor : textColor,
            transform: subtleHoverOnly ? "none" : labelTransform,
            transition: subtleHoverOnly
              ? "color 180ms ease"
              : `transform ${duration}s cubic-bezier(0.16, 1, 0.3, 1), color 180ms ease`,
          }}
          className="flex items-center gap-4 text-[22px] sm:text-[26px] lg:text-[31px] leading-tight"
        >
          {showIndex && (
            <span className="num text-xs sm:text-sm font-medium opacity-60">
              {String(index + 1).padStart(2, "0")}/{String(total).padStart(2, "0")}
            </span>
          )}
          <span>{item.text}</span>
          {showArrow && (
            <span aria-hidden className="text-[0.65em] opacity-75">
              →
            </span>
          )}
        </div>
      </LinkTag>

      {/* Flowing Hover Marquee Layer (omitted when subtleHoverOnly is enabled) */}
      {!subtleHoverOnly && (
        <div
          aria-hidden
          style={{
            top: `${bandInset}px`,
            bottom: `${bandInset}px`,
            left: `${bandInset}px`,
            right: `${bandInset}px`,
            borderRadius: `${bandRadius}px`,
            backgroundColor: marqueeBgColor,
            color: marqueeTextColor,
            transform: marqueeTransform,
            transition: `transform ${duration}s cubic-bezier(0.16, 1, 0.3, 1)`,
          }}
          className="pointer-events-none absolute overflow-hidden shadow-xs"
        >
          <div
            style={{
              transform: innerContentTransform,
              transition: `transform ${duration}s cubic-bezier(0.16, 1, 0.3, 1)`,
            }}
            className="flex size-full items-center overflow-hidden"
          >
            <div
              style={
                {
                  "--marquee-dur": `${marqueeDurSec}s`,
                  transform: `translate3d(${offset.x * 0.45}px, ${offset.y * 0.5}px, 0)`,
                } as CSSProperties
              }
              className={`flex w-max shrink-0 items-center ${
                direction === "right" ? "arctic-marquee-right" : "arctic-marquee-left"
              }`}
            >
              {[0, 1].map((dup) => (
                <div key={dup} className="flex shrink-0 items-center">
                  {[0, 1, 2, 3].map((rep) => (
                    <div key={rep} className="flex shrink-0 items-center">
                      <span
                        style={{ fontFamily: "var(--font-menu)", fontWeight: 600, letterSpacing: "-0.015em" }}
                        className="px-6 sm:px-8 text-[22px] sm:text-[26px] lg:text-[31px] whitespace-nowrap"
                      >
                        {item.text}
                      </span>
                      <span
                        className={`relative mx-2 inline-block h-[clamp(2.4rem,4.5vw,4rem)] w-[clamp(5.2rem,9.5vw,9rem)] shrink-0 overflow-hidden border border-sage/45 ${shapeCls}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={item.image} alt="" className="size-full object-cover" loading="lazy" />
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function FlowingMenu({
  items,
  speed = 60,
  stretch = 0.6,
  magnet = 0.25,
  followCursor = 0.4,
  textColor = "#354B40",
  bgColor = "#E8EFE8",
  marqueeBgColor = "#DCEAF0",
  marqueeTextColor = "#26332D",
  direction = "left",
  duration = 0.5,
  bandInset = 0,
  bandRadius = 0,
  carryContent = false,
  dividers = true,
  dimInactive = false,
  align = "center",
  showIndex = false,
  showArrow = false,
  imageShape = "pill",
  intro = true,
  subtleHoverOnly = false,
  hoverTextColor = "#526F70",
  smokeWind = false,
  className = "",
}: FlowingMenuProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  return (
    <nav
      ref={navRef}
      aria-label="Platform capabilities flowing menu"
      style={{ backgroundColor: bgColor }}
      className={`relative flex size-full flex-col overflow-hidden rounded-2xl border border-line shadow-[0_16px_38px_-24px_rgba(38,51,45,0.22)] ${className}`}
    >
      {smokeWind && (
        <SmokeWindMenuLayer
          labels={items.map((item) => item.text)}
          align={align}
          bgColor={bgColor}
          containerRef={navRef}
        />
      )}
      {items.map((item, idx) => (
        <MenuRow
          key={item.text}
          item={item}
          index={idx}
          total={items.length}
          hoveredIndex={hoveredIndex}
          onHover={setHoveredIndex}
          speed={speed}
          stretch={stretch}
          magnet={magnet}
          followCursor={followCursor}
          textColor={textColor}
          marqueeBgColor={marqueeBgColor}
          marqueeTextColor={marqueeTextColor}
          direction={direction}
          duration={duration}
          bandInset={bandInset}
          bandRadius={bandRadius}
          carryContent={carryContent}
          dividers={dividers}
          dimInactive={dimInactive}
          align={align}
          showIndex={showIndex}
          showArrow={showArrow}
          imageShape={imageShape}
          intro={intro}
          subtleHoverOnly={subtleHoverOnly}
          hoverTextColor={hoverTextColor}
          smokeWind={smokeWind}
        />
      ))}
    </nav>
  );
}
