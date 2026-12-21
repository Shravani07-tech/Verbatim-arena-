"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import GlassSurface from "./GlassSurface";

export interface LiquidDragItem {
  title: string;
  subtitle?: string;
  badge?: string;
  href?: string;
  ctaLabel?: string;
  image?: string;
  illustration?: "sheet" | "arena" | "gate" | "report";
  background: string;
  color: string;
  imageScale?: number;
}

export interface LiquidDragProps {
  items: LiquidDragItem[];
  initialIndex?: number;
  duration?: number;
  dragSensitivity?: number;
  distortion?: number;
  dispersion?: number;
  shine?: number;
  titleSize?: number;
  imageSize?: number;
  rotateImages?: boolean;
  fontFamily?: string;
  fontWeight?: number;
  maxDpr?: number;
  draggable?: boolean;
  keyboard?: boolean;
  showArrows?: boolean;
  loop?: boolean;
  className?: string;
  onIndexChange?: (index: number) => void;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;

uniform sampler2D u_texFrom;
uniform sampler2D u_texTo;
uniform float u_progress;
uniform float u_dir;
uniform float u_time;
uniform float u_distortion;
uniform float u_dispersion;
uniform float u_shine;
uniform float u_rotate;

vec2 rotateUv(vec2 uv, float angle) {
  vec2 c = uv - 0.5;
  float s = sin(angle);
  float co = cos(angle);
  return vec2(c.x * co - c.y * s, c.x * s + c.y * co) + 0.5;
}

void main() {
  float p = clamp(u_progress, 0.0, 1.0);
  float bell = sin(p * 3.14159265);

  // Organic multi-wave liquid meniscus
  float wave = sin(v_uv.y * 7.0 + u_time * 2.2) * 0.045
             + sin(v_uv.y * 15.0 - u_time * 3.1) * 0.02
             + cos(v_uv.x * 5.0 + v_uv.y * 4.0) * 0.015;

  float edgeWidth = 0.22;
  float sweepPos = mix(-edgeWidth, 1.0 + edgeWidth, p);
  float coord = u_dir > 0.0 ? (1.0 - v_uv.x) : v_uv.x;
  float signedDist = coord - (sweepPos + wave * bell * u_distortion);

  float mask = smoothstep(-0.085, 0.085, signedDist);
  float edgeBand = exp(-pow(signedDist * 11.5, 2.0)) * bell;

  // Fluid displacement vector perpendicular & tangential to meniscus
  float dispStrength = 0.095 * u_distortion * bell;
  vec2 flow = vec2(
    -u_dir * dispStrength * (0.45 + 0.55 * edgeBand),
    sin(v_uv.x * 10.0 + u_time * 2.5) * 0.025 * u_distortion * edgeBand
  );

  vec2 uvFrom = v_uv + flow * (1.0 - mask * 0.35);
  vec2 uvTo = v_uv - flow * (0.35 + 0.65 * (1.0 - mask));

  if (u_rotate > 0.5) {
    uvFrom = rotateUv(uvFrom, -u_dir * 0.06 * p);
    uvTo = rotateUv(uvTo, u_dir * 0.06 * (1.0 - p));
  }

  // Chromatic dispersion along the moving liquid boundary
  float chroma = 0.018 * u_dispersion * edgeBand;
  vec2 chromaVec = vec2(u_dir * chroma, chroma * 0.35);

  vec4 colFrom = vec4(
    texture2D(u_texFrom, clamp(uvFrom + chromaVec, 0.002, 0.998)).r,
    texture2D(u_texFrom, clamp(uvFrom, 0.002, 0.998)).g,
    texture2D(u_texFrom, clamp(uvFrom - chromaVec, 0.002, 0.998)).b,
    1.0
  );

  vec4 colTo = vec4(
    texture2D(u_texTo, clamp(uvTo + chromaVec, 0.002, 0.998)).r,
    texture2D(u_texTo, clamp(uvTo, 0.002, 0.998)).g,
    texture2D(u_texTo, clamp(uvTo - chromaVec, 0.002, 0.998)).b,
    1.0
  );

  vec4 blended = mix(colTo, colFrom, mask);

  // Specular liquid glass shine tracking the wave front
  float shineBand = exp(-pow((signedDist - 0.012 * u_dir) * 20.0, 2.0)) * bell;
  vec3 shineTint = vec3(0.863, 0.918, 0.941); // Frost blue sheen (#DCEAF0)
  blended.rgb += (shineTint * 0.42 + vec3(0.18)) * shineBand * u_shine;

  gl_FragColor = blended;
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function drawSlideArtwork(
  ctx: CanvasRenderingContext2D,
  item: LiquidDragItem,
  cx: number,
  cy: number,
  w: number,
  h: number,
  scale: number,
  imgMap: Map<string, HTMLImageElement>,
) {
  const loaded = item.image ? imgMap.get(item.image) : undefined;
  if (loaded && loaded.complete && loaded.naturalWidth > 0) {
    const targetH = h * 0.46 * scale;
    const ratio = loaded.naturalWidth / loaded.naturalHeight;
    const targetW = targetH * ratio;
    ctx.save();
    ctx.shadowColor = "rgba(38, 51, 45, 0.16)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 14;
    ctx.drawImage(loaded, cx - targetW / 2, cy - targetH / 2, targetW, targetH);
    ctx.restore();
    return;
  }

  // Crisp vector editorial cards in Arctic Sage palette
  const cardW = Math.min(w * 0.46, 380) * scale;
  const cardH = Math.min(h * 0.42, 220) * scale;
  const x = cx - cardW / 2;
  const y = cy - cardH / 2;
  const isDark = item.background.toLowerCase() === "#354b40";

  ctx.save();
  ctx.shadowColor = "rgba(38, 51, 45, 0.16)";
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = isDark ? "#283A31" : "#FFFFFF";
  ctx.beginPath();
  ctx.roundRect(x, y, cardW, cardH, 18);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = isDark ? "rgba(163, 185, 165, 0.35)" : "#D5E0D6";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, cardW, cardH, 18);
  ctx.stroke();

  // Top frost-to-sage accent bar
  const grad = ctx.createLinearGradient(x, y, x + cardW, y);
  grad.addColorStop(0, "#DCEAF0");
  grad.addColorStop(0.5, "#A3B9A5");
  grad.addColorStop(1, "#526F70");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, cardW - 2, 6, [16, 16, 0, 0]);
  ctx.fill();

  const pad = 22 * scale;
  const kind = item.illustration ?? "sheet";

  if (kind === "sheet") {
    // Evidence sheet with highlighted quote
    ctx.fillStyle = "#E6F0E8";
    ctx.beginPath();
    ctx.roundRect(x + pad, y + pad + 8, 92 * scale, 22 * scale, 11 * scale);
    ctx.fill();
    ctx.fillStyle = "#2E6248";
    ctx.font = `600 ${Math.round(11 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("✓ Supported", x + pad + 12 * scale, y + pad + 23 * scale);

    ctx.fillStyle = "#DCEAF0";
    ctx.beginPath();
    ctx.roundRect(x + pad, y + pad + 48 * scale, cardW - pad * 2, 26 * scale, 6);
    ctx.fill();
    ctx.fillStyle = "#26332D";
    ctx.font = `500 ${Math.round(13 * scale)}px "Source Serif 4", Georgia, serif`;
    ctx.fillText("“Verbatim quote located in source”", x + pad + 10 * scale, y + pad + 65 * scale);

    ctx.fillStyle = "#4B5B53";
    ctx.font = `500 ${Math.round(11 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("✓ Exact match   ✓ Numbers match   ✓ Same subject", x + pad, y + cardH - pad - 8 * scale);
  } else if (kind === "arena") {
    // PRO vs CON scoreboard bars
    const halfW = (cardW - pad * 2.5) / 2;
    ctx.fillStyle = "#E6F0E8";
    ctx.beginPath();
    ctx.roundRect(x + pad, y + pad + 12, halfW, cardH - pad * 2 - 22, 12);
    ctx.fill();
    ctx.fillStyle = "#2E6248";
    ctx.font = `700 ${Math.round(28 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("+4", x + pad + 16 * scale, y + pad + 52 * scale);
    ctx.font = `600 ${Math.round(11 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("PRO · Sourced", x + pad + 16 * scale, y + pad + 76 * scale);

    ctx.fillStyle = "#F7EAE9";
    ctx.beginPath();
    ctx.roundRect(x + pad * 1.5 + halfW, y + pad + 12, halfW, cardH - pad * 2 - 22, 12);
    ctx.fill();
    ctx.fillStyle = "#964141";
    ctx.font = `700 ${Math.round(28 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("−3", x + pad * 1.5 + halfW + 16 * scale, y + pad + 52 * scale);
    ctx.font = `600 ${Math.round(11 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("CON · Contradicted", x + pad * 1.5 + halfW + 16 * scale, y + pad + 76 * scale);
  } else if (kind === "gate") {
    // Deterministic 3-stage pipeline ring + gate pass
    ctx.strokeStyle = "#A3B9A5";
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.arc(x + pad + 26 * scale, cy + 4, 20 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#526F70";
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.arc(x + pad + 26 * scale, cy + 4, 20 * scale, -Math.PI / 2, Math.PI * 0.9);
    ctx.stroke();

    ctx.fillStyle = "#26332D";
    ctx.font = `600 ${Math.round(15 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("Deterministic Verbatim Gate", x + pad + 62 * scale, cy - 8 * scale);
    ctx.fillStyle = "#526F70";
    ctx.font = `500 ${Math.round(12 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("Existence → Entity Anchor → Numeric Check", x + pad + 62 * scale, cy + 16 * scale);
  } else {
    // Report sheet lines
    ctx.fillStyle = "#F4F7F2";
    ctx.font = `600 ${Math.round(14 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("Fact-Check Evidence Report", x + pad, y + pad + 24 * scale);

    ctx.fillStyle = "rgba(220, 234, 240, 0.2)";
    ctx.beginPath();
    ctx.roundRect(x + pad, y + pad + 42 * scale, cardW - pad * 2, 16 * scale, 5);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + pad, y + pad + 68 * scale, (cardW - pad * 2) * 0.78, 16 * scale, 5);
    ctx.fill();

    ctx.fillStyle = "#A3B9A5";
    ctx.font = `500 ${Math.round(11 * scale)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText("Print / Save as PDF · Source URLs & Offsets", x + pad, y + cardH - pad - 8 * scale);
  }

  ctx.restore();
}

function renderSlideToCanvas(
  item: LiquidDragItem,
  width: number,
  height: number,
  dpr: number,
  titleSize: number,
  imageSize: number,
  fontFamily: string,
  fontWeight: number,
  imgMap: Map<string, HTMLImageElement>,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.floor(width * dpr));
  canvas.height = Math.max(2, Math.floor(height * dpr));
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.scale(dpr, dpr);

  // Background fill + subtle Arctic Sage radial depth
  ctx.fillStyle = item.background;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.5, height * 0.35, 10, width * 0.5, height * 0.4, width * 0.65);
  glow.addColorStop(0, "rgba(255, 255, 255, 0.34)");
  glow.addColorStop(1, "rgba(38, 51, 45, 0.04)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Center illustration / image
  const imgScale = (item.imageScale ?? 1) * imageSize * Math.min(1, width / 760);
  drawSlideArtwork(ctx, item, width * 0.5, height * 0.39, width, height, Math.max(0.65, imgScale), imgMap);

  // Slide Title
  const baseFontPx = Math.max(24, Math.min(54, width * 0.052)) * titleSize;
  ctx.fillStyle = item.color;
  ctx.font = `${fontWeight} ${Math.round(baseFontPx)}px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(item.title, width * 0.5, height * 0.74);

  return canvas;
}

export default function LiquidDrag({
  items,
  initialIndex = 0,
  duration = 0.85,
  dragSensitivity = 1,
  distortion = 1,
  dispersion = 1,
  shine = 1,
  titleSize = 1,
  imageSize = 1,
  rotateImages = false,
  fontFamily = '"IBM Plex Sans", system-ui, -apple-system, sans-serif',
  fontWeight = 600,
  maxDpr = 2,
  draggable = true,
  keyboard = true,
  showArrows = true,
  loop = true,
  className = "",
  onIndexChange,
}: LiquidDragProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const safeInitial = items.length > 0 ? ((initialIndex % items.length) + items.length) % items.length : 0;
  const [activeIndex, setActiveIndex] = useState(safeInitial);
  const [isDragging, setIsDragging] = useState(false);

  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const glStateRef = useRef<{
    gl: WebGLRenderingContext;
    program: WebGLProgram;
    textures: WebGLTexture[];
    uniforms: Record<string, WebGLUniformLocation | null>;
    fallback2d: boolean;
    slideCanvases: HTMLCanvasElement[];
  } | null>(null);

  const animRef = useRef({
    from: safeInitial,
    to: safeInitial,
    progress: 0,
    dir: 1,
    dragging: false,
    startX: 0,
    animating: false,
    animStart: 0,
    animFromProgress: 0,
    targetProgress: 0,
    snapIndex: safeInitial,
  });

  const activeIndexRef = useRef(safeInitial);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const wrapIndex = useCallback(
    (idx: number) => {
      const len = itemsRef.current.length;
      if (len === 0) return 0;
      if (loop) return ((idx % len) + len) % len;
      return Math.max(0, Math.min(len - 1, idx));
    },
    [loop],
  );

  const rebuildTextures = useCallback(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const state = glStateRef.current;
    if (!container || !canvas || !state) return;

    const rect = container.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(260, Math.floor(rect.height));
    const dpr = Math.min(maxDpr, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);

    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);

    const canvases = itemsRef.current.map((item) =>
      renderSlideToCanvas(item, w, h, dpr, titleSize, imageSize, fontFamily, fontWeight, imgCacheRef.current),
    );
    state.slideCanvases = canvases;

    if (!state.fallback2d) {
      const { gl, textures } = state;
      gl.viewport(0, 0, canvas.width, canvas.height);
      textures.forEach((t) => gl.deleteTexture(t));
      state.textures = canvases.map((sc) => {
        const tex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sc);
        return tex;
      });
    }
  }, [fontFamily, fontWeight, imageSize, maxDpr, titleSize]);

  // Preload optional external images safely
  useEffect(() => {
    items.forEach((item) => {
      if (!item.image || imgCacheRef.current.has(item.image)) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => rebuildTextures();
      img.src = item.image;
      imgCacheRef.current.set(item.image, img);
    });
  }, [items, rebuildTextures]);

  // Initialize WebGL + animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || items.length === 0) return;

    const gl = canvas.getContext("webgl", { alpha: false, antialias: true });
    let fallback2d = !gl;
    let program: WebGLProgram | null = null;

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (vs && fs) {
        program = gl.createProgram();
        if (program) {
          gl.attachShader(program, vs);
          gl.attachShader(program, fs);
          gl.linkProgram(program);
          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            fallback2d = true;
          }
        } else {
          fallback2d = true;
        }
      } else {
        fallback2d = true;
      }
    }

    if (gl && program && !fallback2d) {
      gl.useProgram(program);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(program, "a_pos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      glStateRef.current = {
        gl,
        program,
        textures: [],
        slideCanvases: [],
        fallback2d: false,
        uniforms: {
          u_texFrom: gl.getUniformLocation(program, "u_texFrom"),
          u_texTo: gl.getUniformLocation(program, "u_texTo"),
          u_progress: gl.getUniformLocation(program, "u_progress"),
          u_dir: gl.getUniformLocation(program, "u_dir"),
          u_time: gl.getUniformLocation(program, "u_time"),
          u_distortion: gl.getUniformLocation(program, "u_distortion"),
          u_dispersion: gl.getUniformLocation(program, "u_dispersion"),
          u_shine: gl.getUniformLocation(program, "u_shine"),
          u_rotate: gl.getUniformLocation(program, "u_rotate"),
        },
      };
    } else {
      glStateRef.current = {
        gl: gl as unknown as WebGLRenderingContext,
        program: program as unknown as WebGLProgram,
        textures: [],
        slideCanvases: [],
        fallback2d: true,
        uniforms: {},
      };
    }

    rebuildTextures();
    const ro = new ResizeObserver(() => rebuildTextures());
    ro.observe(container);

    let rafId = 0;
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const renderFrame = (now: number) => {
      const st = glStateRef.current;
      const a = animRef.current;
      if (!st) return;

      if (a.animating) {
        const durMs = reduced ? 1 : Math.max(120, duration * 1000);
        const t = Math.min(1, (now - a.animStart) / durMs);
        const eased = 1 - Math.pow(1 - t, 3);
        a.progress = a.animFromProgress + (a.targetProgress - a.animFromProgress) * eased;
        if (t >= 1) {
          a.animating = false;
          a.from = a.snapIndex;
          a.to = a.snapIndex;
          a.progress = 0;
          if (activeIndexRef.current !== a.snapIndex) {
            activeIndexRef.current = a.snapIndex;
            setActiveIndex(a.snapIndex);
            onIndexChange?.(a.snapIndex);
          }
        }
      }

      if (st.fallback2d) {
        const ctx2d = canvas.getContext("2d");
        const sc = st.slideCanvases[a.to] ?? st.slideCanvases[a.from];
        if (ctx2d && sc) {
          ctx2d.clearRect(0, 0, canvas.width, canvas.height);
          ctx2d.drawImage(sc, 0, 0, canvas.width, canvas.height);
        }
      } else if (st.textures.length > 0) {
        const { gl: g, uniforms, textures } = st;
        const fromTex = textures[a.from] ?? textures[0];
        const toTex = textures[a.to] ?? textures[0];

        g.activeTexture(g.TEXTURE0);
        g.bindTexture(g.TEXTURE_2D, fromTex);
        g.uniform1i(uniforms.u_texFrom, 0);

        g.activeTexture(g.TEXTURE1);
        g.bindTexture(g.TEXTURE_2D, toTex);
        g.uniform1i(uniforms.u_texTo, 1);

        g.uniform1f(uniforms.u_progress, a.progress);
        g.uniform1f(uniforms.u_dir, a.dir);
        g.uniform1f(uniforms.u_time, now * 0.001);
        g.uniform1f(uniforms.u_distortion, reduced ? 0 : distortion);
        g.uniform1f(uniforms.u_dispersion, reduced ? 0 : dispersion);
        g.uniform1f(uniforms.u_shine, reduced ? 0 : shine);
        g.uniform1f(uniforms.u_rotate, rotateImages ? 1.0 : 0.0);

        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      const st = glStateRef.current;
      if (st && !st.fallback2d) {
        st.textures.forEach((t) => st.gl.deleteTexture(t));
      }
      glStateRef.current = null;
    };
  }, [dispersion, distortion, duration, items.length, onIndexChange, rebuildTextures, rotateImages, shine]);

  const goTo = useCallback(
    (targetIdx: number, direction?: number) => {
      if (itemsRef.current.length <= 1) return;
      const next = wrapIndex(targetIdx);
      const curr = animRef.current.animating ? animRef.current.snapIndex : activeIndexRef.current;
      if (next === curr) return;

      const inferredDir = direction ?? (next > curr ? 1 : -1);
      const a = animRef.current;
      a.from = curr;
      a.to = next;
      a.dir = inferredDir;
      a.animFromProgress = a.dragging ? a.progress : 0;
      a.targetProgress = 1;
      a.snapIndex = next;
      a.animStart = performance.now();
      a.animating = true;

      activeIndexRef.current = next;
      setActiveIndex(next);
      onIndexChange?.(next);
    },
    [onIndexChange, wrapIndex],
  );

  // Keyboard support
  useEffect(() => {
    if (!keyboard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const activeEl = document.activeElement;
      if (activeEl && !el.contains(activeEl) && activeEl !== document.body) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goTo(activeIndexRef.current + 1, 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goTo(activeIndexRef.current - 1, -1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goTo, keyboard]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggable || items.length <= 1) return;
    if ((e.target as HTMLElement).closest("a, button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const a = animRef.current;
    a.dragging = true;
    a.animating = false;
    a.startX = e.clientX;
    a.from = activeIndexRef.current;
    a.to = activeIndexRef.current;
    a.progress = 0;
    setIsDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const a = animRef.current;
    if (!a.dragging || !containerRef.current) return;
    const width = Math.max(280, containerRef.current.clientWidth);
    const dx = e.clientX - a.startX;
    const dir = dx < 0 ? 1 : -1;
    const nextIdx = wrapIndex(activeIndexRef.current + dir);
    if (nextIdx === activeIndexRef.current && !loop) {
      a.progress = 0;
      return;
    }
    a.dir = dir;
    a.from = activeIndexRef.current;
    a.to = nextIdx;
    a.progress = Math.min(0.98, (Math.abs(dx) / (width * 0.48)) * dragSensitivity);
  };

  const endDrag = () => {
    const a = animRef.current;
    if (!a.dragging) return;
    a.dragging = false;
    setIsDragging(false);

    const threshold = 0.22;
    if (a.progress >= threshold && a.to !== a.from) {
      a.animFromProgress = a.progress;
      a.targetProgress = 1;
      a.snapIndex = a.to;
      a.animStart = performance.now();
      a.animating = true;
      activeIndexRef.current = a.to;
      setActiveIndex(a.to);
      onIndexChange?.(a.to);
    } else {
      a.animFromProgress = a.progress;
      a.targetProgress = 0;
      a.snapIndex = a.from;
      a.animStart = performance.now();
      a.animating = true;
    }
  };

  if (items.length === 0) return null;
  const current = items[activeIndex] ?? items[0];
  const isDarkSlide = current.background.toLowerCase() === "#354b40";

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="region"
      aria-roledescription="carousel"
      aria-label="Interactive page showcase"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className={`relative w-full h-full select-none overflow-hidden rounded-2xl border border-line shadow-[0_24px_52px_-26px_rgba(38,51,45,0.28)] touch-pan-y ${
        draggable ? (isDragging ? "cursor-grabbing" : "cursor-grab") : ""
      } ${className}`}
    >
      <canvas ref={canvasRef} className="block size-full" aria-hidden />

      {/* Accessible Top Badge & Slide Counter */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-4 sm:p-6">
        {current.badge && (
          <span
            className={`rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-xs ${
              isDarkSlide
                ? "border-sage/35 bg-ink/35 text-frost"
                : "border-sage/55 bg-sheet/80 text-forest"
            }`}
          >
            {current.badge}
          </span>
        )}
        <span
          className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium num ${
            isDarkSlide ? "bg-ink/35 text-paper/85" : "bg-sheet/75 text-soft"
          }`}
        >
          {activeIndex + 1} / {items.length}
        </span>
      </div>

      {/* Interactive Bottom Bar: Subtitle + Destination Link + Controls */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center justify-end gap-3 p-5 sm:p-6 text-center">
        {current.subtitle && (
          <p className={`max-w-lg text-sm font-medium ${isDarkSlide ? "text-paper/85" : "text-soft"}`}>
            {current.subtitle}
          </p>
        )}

        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3">
          {current.href && (
            <button
              type="button"
              onClick={() => {
                if (current.href!.startsWith("#")) {
                  document.getElementById(current.href!.slice(1))?.scrollIntoView({ behavior: "smooth" });
                } else {
                  router.push(current.href!);
                }
              }}
              className={`rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 ${
                isDarkSlide
                  ? "bg-frost text-ink hover:bg-sheet shadow-sm"
                  : "bg-forest text-paper hover:bg-[#2B3E35] shadow-sm"
              }`}
            >
              {current.ctaLabel ?? "Open page →"}
            </button>
          )}

          <GlassSurface
            borderRadius={999}
            backgroundOpacity={0.32}
            blur={10}
            refraction
          >
            <div className="flex items-center gap-1.5 px-2.5 py-1.5">
              {items.map((item, idx) => (
                <button
                  key={item.title}
                  type="button"
                  aria-label={`Go to ${item.title}`}
                  aria-current={idx === activeIndex}
                  onClick={() => goTo(idx, idx >= activeIndex ? 1 : -1)}
                  className={`h-2 rounded-full transition-all duration-200 ${
                    idx === activeIndex ? "w-6 bg-forest" : "w-2 bg-sage/85 hover:bg-teal"
                  }`}
                />
              ))}
            </div>
          </GlassSurface>
        </div>
      </div>

      {/* Left / Right Navigation Arrows */}
      {showArrows && items.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => goTo(activeIndex - 1, -1)}
            className="pointer-events-auto absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 grid size-10 place-items-center rounded-full border border-line bg-sheet/85 text-forest shadow-sm backdrop-blur-xs transition-all hover:scale-105 hover:border-teal hover:bg-sheet"
          >
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.9">
              <path d="M10 3.5L5.5 8 10 12.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => goTo(activeIndex + 1, 1)}
            className="pointer-events-auto absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 grid size-10 place-items-center rounded-full border border-line bg-sheet/85 text-forest shadow-sm backdrop-blur-xs transition-all hover:scale-105 hover:border-teal hover:bg-sheet"
          >
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.9">
              <path d="M6 3.5L10.5 8 6 12.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}
