"use client";

import { useEffect, useRef, type RefObject } from "react";

interface SmokeWindMenuLayerProps {
  labels: string[];
  align?: "left" | "center" | "right";
  bgColor?: string;
  containerRef?: RefObject<HTMLElement | null>;
}

const WIND_CAP = 4.5;

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function damp(cur: number, target: number, dt: number, tau: number) {
  const d = Math.min(dt, 0.1);
  return target + (cur - target) * Math.exp(-d / tau);
}

function hexToRgb01(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace("#", "");
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16) / 255;
    const g = parseInt(cleaned[1] + cleaned[1], 16) / 255;
    const b = parseInt(cleaned[2] + cleaned[2], 16) / 255;
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  } else if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16) / 255;
    const g = parseInt(cleaned.slice(2, 4), 16) / 255;
    const b = parseInt(cleaned.slice(4, 6), 16) / 255;
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return [1, 1, 1];
}

function grids(w: number, h: number) {
  const asp = w / Math.max(1, h);
  const vh = 128;
  const dh = clamp(Math.round(h), 180, 420);
  return {
    vw: Math.max(8, Math.round(vh * asp)),
    vh,
    dw: Math.max(8, Math.round(dh * asp)),
    dh,
  };
}

const VERT =
  "precision highp float;attribute vec2 p;uniform vec2 px;varying vec2 v,vL,vR,vT,vB;" +
  "void main(){v=p*.5+.5;vL=v-vec2(px.x,0.);vR=v+vec2(px.x,0.);vT=v+vec2(0.,px.y);vB=v-vec2(0.,px.y);gl_Position=vec4(p,0.,1.);}";
const HEAD = "precision highp float;precision highp sampler2D;varying vec2 v,vL,vR,vT,vB;\n";
const NOISE =
  "float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n" +
  "float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}\n" +
  "float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}\n";

const SH: Record<string, string> = {
  curl:
    HEAD +
    "uniform sampler2D u;void main(){float L=texture2D(u,vL).y,R=texture2D(u,vR).y,T=texture2D(u,vT).x,B=texture2D(u,vB).x;" +
    "gl_FragColor=vec4(.5*(R-L-T+B),0.,0.,1.);}",
  vort:
    HEAD +
    "uniform sampler2D u,c;uniform float k,dt;void main(){" +
    "float L=texture2D(c,vL).x,R=texture2D(c,vR).x,T=texture2D(c,vT).x,B=texture2D(c,vB).x,C=texture2D(c,v).x;" +
    "vec2 f=.5*vec2(abs(T)-abs(B),abs(R)-abs(L));f/=length(f)+1e-4;f*=k*C;f.y*=-1.;" +
    "vec2 w=texture2D(u,v).xy+f*dt;gl_FragColor=vec4(clamp(w,-1000.,1000.),0.,1.);}",
  force:
    HEAD +
    NOISE +
    "uniform sampler2D u,d,m;uniform float dt,t,asp,buoy,rad;uniform vec2 a,b,force;void main(){" +
    "vec2 w=texture2D(u,v).xy;float den=texture2D(d,v).r;float mk=texture2D(m,v).r;vec2 q=vec2(v.x*asp,v.y);" +
    "w.y+=den*(1.-mk)*buoy*dt;" +
    "vec2 nz=vec2(fbm(q*4.5+vec2(t*.35,0.))-.5,fbm(q*4.5+vec2(5.,t*.35))-.5);" +
    "w+=nz*mk*(1.-mk)*4.*320.*dt+vec2(0.,mk*(1.-mk)*4.*120.*dt);" +
    "w*=exp(-dt*2.2*smoothstep(.5,1.,mk));" +
    "vec2 pa=(v-a)*vec2(asp,1.),ba=(b-a)*vec2(asp,1.);" +
    "float s=clamp(dot(pa,ba)/max(dot(ba,ba),1e-6),0.,1.);float e=length(pa-ba*s);" +
    "w+=force*exp(-e*e/(rad*rad));" +
    "gl_FragColor=vec4(w,0.,1.);}",
  div:
    HEAD +
    "uniform sampler2D u;void main(){float L=texture2D(u,vL).x,R=texture2D(u,vR).x,T=texture2D(u,vT).y,B=texture2D(u,vB).y;" +
    "vec2 C=texture2D(u,v).xy;if(vL.x<0.)L=-C.x;if(vR.x>1.)R=-C.x;if(vT.y>1.)T=-C.y;if(vB.y<0.)B=-C.y;" +
    "gl_FragColor=vec4(.5*(R-L+T-B),0.,0.,1.);}",
  clr: HEAD + "uniform sampler2D p;uniform float k;void main(){gl_FragColor=k*texture2D(p,v);}",
  pres:
    HEAD +
    "uniform sampler2D p,dv;void main(){float L=texture2D(p,vL).x,R=texture2D(p,vR).x,T=texture2D(p,vT).x,B=texture2D(p,vB).x;" +
    "gl_FragColor=vec4((L+R+B+T-texture2D(dv,v).x)*.25,0.,0.,1.);}",
  grad:
    HEAD +
    "uniform sampler2D p,u;void main(){float L=texture2D(p,vL).x,R=texture2D(p,vR).x,T=texture2D(p,vT).x,B=texture2D(p,vB).x;" +
    "gl_FragColor=vec4(texture2D(u,v).xy-vec2(R-L,T-B),0.,1.);}",
  adv:
    HEAD +
    "uniform sampler2D u,s;uniform vec2 vpx;uniform float dt,diss;void main(){" +
    "vec2 c=v-dt*texture2D(u,v).xy*vpx;gl_FragColor=texture2D(s,c)/(1.+diss*dt);}",
  src:
    HEAD +
    NOISE +
    "uniform sampler2D d,m;uniform float t,asp,feed,inn;void main(){" +
    "vec2 q=vec2(v.x*asp,v.y);float den=texture2D(d,v).r;float mk=texture2D(m,v).r;" +
    "float b0=fbm(q*4.2+vec2(t*.07,-t*.22));float target=mk*(.45+.95*b0*b0)*inn;" +
    "gl_FragColor=vec4(mix(den,max(den,target),feed),0.,0.,1.);}",
  // Light-mode volumetric smoke composited into Arctic Sage (#E8EFE8 -> #A3B9A5 / #526F70 / #DCEAF0)
  showLight:
    HEAD +
    "uniform sampler2D d;uniform vec2 dpx;uniform vec3 bg;void main(){" +
    "float D=texture2D(d,v).r;" +
    "float dx=texture2D(d,v+vec2(dpx.x,0.)).r-texture2D(d,v-vec2(dpx.x,0.)).r;" +
    "float dy=texture2D(d,v+vec2(0.,dpx.y)).r-texture2D(d,v-vec2(0.,dpx.y)).r;" +
    "vec3 nrm=normalize(vec3(-dx*2.6,-dy*2.6,.075));" +
    "float lit=clamp(dot(nrm,normalize(vec3(-.4,.65,.64)))*.5+.5,0.,1.);" +
    "vec3 teal=vec3(.322,.435,.439);" +
    "vec3 sage=vec3(.639,.725,.647);" +
    "vec3 frost=vec3(.863,.918,.941);" +
    "vec3 tint=lit<.48?mix(teal,sage,lit/.48):mix(sage,frost,(lit-.48)/.52);" +
    "float a=clamp((1.-exp(-D*3.1))*.54,0.,.54);" +
    "gl_FragColor=vec4(mix(bg,tint,a),1.);}",
};

export default function SmokeWindMenuLayer({
  labels,
  align = "center",
  bgColor = "#E8EFE8",
  containerRef,
}: SmokeWindMenuLayerProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelsKey = labels.join("|");

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const pointerTarget = containerRef?.current ?? stage.parentElement ?? stage;
    const activeLabels = labelsKey ? labelsKey.split("|") : [];
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mask2d = document.createElement("canvas");
    const mctx = mask2d.getContext("2d");
    if (!mctx) return;

    type GL = WebGLRenderingContext;
    const opts = { antialias: false, alpha: false, depth: false, stencil: false };
    let gl = canvas.getContext("webgl2", opts) as GL | null;
    let internal = 0;
    let ftype = 0;
    let filter = 0;
    if (gl) {
      const g2 = gl as unknown as WebGL2RenderingContext;
      if (g2.getExtension("EXT_color_buffer_float") || g2.getExtension("EXT_color_buffer_half_float")) {
        internal = g2.RGBA16F;
        ftype = g2.HALF_FLOAT;
        filter = g2.LINEAR;
      } else {
        gl = null;
      }
    }
    if (!gl) {
      const g1 = canvas.getContext("webgl", opts) as GL | null;
      const hf = g1 && (g1.getExtension("OES_texture_half_float") as { HALF_FLOAT_OES: number } | null);
      if (g1 && hf) {
        gl = g1;
        internal = g1.RGBA;
        ftype = hf.HALF_FLOAT_OES;
        filter = g1.getExtension("OES_texture_half_float_linear") ? g1.LINEAR : g1.NEAREST;
      }
    }

    const bgRgb = hexToRgb01(bgColor);
    let W = 0;
    let H = 0;
    let raf = 0;
    let visible = true;
    let last = 0;
    let time = 0;
    let inn = 0;
    let seen = true;
    let hasPrev = false;
    let prevX = 0;
    let prevY = 0;
    let prevT = 0;
    let pending = false;
    let sa = [0, 0];
    let sb = [0, 0];
    let sf = [0, 0];

    function bake(tw: number, th: number) {
      mask2d.width = tw;
      mask2d.height = th;
      const c = mctx as CanvasRenderingContext2D;
      const s = tw / Math.max(1, W);
      c.setTransform(s, 0, 0, s, 0, 0);
      c.fillStyle = "#000";
      c.fillRect(0, 0, W, H);

      const count = Math.max(1, activeLabels.length);
      const rowH = H / count;
      const fontSize = W >= 1024 ? 31 : W >= 640 ? 26 : 22;
      c.font = `600 ${fontSize}px Manrope, "Plus Jakarta Sans", sans-serif`;
      c.textBaseline = "middle";
      const padX = W >= 640 ? 48 : 32;
      const cx = align === "left" ? padX : align === "right" ? W - padX : W / 2;
      c.textAlign = align === "left" ? "left" : align === "right" ? "right" : "center";

      for (let i = 0; i < activeLabels.length; i++) {
        const cy = rowH * (i + 0.5);
        const textWidth = Math.max(120, c.measureText(activeLabels[i]).width);
        const pillX =
          align === "left" ? cx + textWidth / 2 : align === "right" ? cx - textWidth / 2 : cx;

        // Soft ambient mist emitter halo centered behind each menu title
        const grad = c.createRadialGradient(pillX, cy, fontSize * 0.35, pillX, cy, textWidth * 0.95);
        grad.addColorStop(0, "rgba(255,255,255,0.78)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.4)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = grad;
        c.beginPath();
        c.ellipse(pillX, cy, textWidth * 0.95, Math.max(26, rowH * 0.42), 0, 0, Math.PI * 2);
        c.fill();

        // Crisp wordmask with soft glow halo so smoke wisps emerge directly from each menu title
        c.fillStyle = "rgba(255,255,255,0.96)";
        c.shadowColor = "#fff";
        c.shadowBlur = Math.max(12, fontSize * 0.65) * s;
        c.fillText(activeLabels[i], cx, cy);
        c.shadowBlur = 0;
      }
    }

    type Prog = { p: WebGLProgram; a: number; u: (k: string) => WebGLUniformLocation | null };
    type FBO = { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number };
    type Pair = { r: FBO; w: FBO; swap: () => void };
    const progs: Record<string, Prog> = {};
    let ok = false;
    let maskTex: WebGLTexture | null = null;
    let vel: Pair | null = null;
    let dye: Pair | null = null;
    let prs: Pair | null = null;
    let curlF: FBO | null = null;
    let divF: FBO | null = null;
    const made: FBO[] = [];

    if (gl) {
      const g = gl;
      const mk = (type: number, src: string) => {
        const s = g.createShader(type) as WebGLShader;
        g.shaderSource(s, src);
        g.compileShader(s);
        return s;
      };
      ok = true;
      for (const k of Object.keys(SH)) {
        const p = g.createProgram() as WebGLProgram;
        g.attachShader(p, mk(g.VERTEX_SHADER, VERT));
        g.attachShader(p, mk(g.FRAGMENT_SHADER, SH[k]));
        g.linkProgram(p);
        if (!g.getProgramParameter(p, g.LINK_STATUS)) {
          ok = false;
          break;
        }
        const cache: Record<string, WebGLUniformLocation | null> = {};
        progs[k] = {
          p,
          a: g.getAttribLocation(p, "p"),
          u: (n) => (n in cache ? cache[n] : (cache[n] = g.getUniformLocation(p, n))),
        };
      }
      if (ok) {
        g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
        g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
        maskTex = g.createTexture();
      }
    }

    function fbo(w: number, h: number): FBO {
      const g = gl as GL;
      const t = g.createTexture() as WebGLTexture;
      g.bindTexture(g.TEXTURE_2D, t);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.texImage2D(g.TEXTURE_2D, 0, internal, w, h, 0, g.RGBA, ftype, null);
      const f = g.createFramebuffer() as WebGLFramebuffer;
      g.bindFramebuffer(g.FRAMEBUFFER, f);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
      if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) ok = false;
      g.viewport(0, 0, w, h);
      g.clearColor(0, 0, 0, 1);
      g.clear(g.COLOR_BUFFER_BIT);
      const o = { t, f, w, h };
      made.push(o);
      return o;
    }

    function pair(w: number, h: number): Pair {
      const o: Pair = { r: fbo(w, h), w: fbo(w, h), swap: () => ([o.r, o.w] = [o.w, o.r]) };
      return o;
    }

    function drop() {
      const g = gl as GL;
      for (const o of made.splice(0)) {
        g.deleteTexture(o.t);
        g.deleteFramebuffer(o.f);
      }
    }

    function run(
      name: string,
      out: FBO | null,
      w: number,
      h: number,
      tex: Record<string, WebGLTexture>,
      num: Record<string, number | number[]>,
    ) {
      const g = gl as GL;
      const pr = progs[name];
      g.bindFramebuffer(g.FRAMEBUFFER, out ? out.f : null);
      g.viewport(0, 0, w, h);
      g.useProgram(pr.p);
      g.enableVertexAttribArray(pr.a);
      g.vertexAttribPointer(pr.a, 2, g.FLOAT, false, 0, 0);
      g.uniform2f(pr.u("px"), 1 / w, 1 / h);
      let i = 0;
      for (const k in tex) {
        g.activeTexture(g.TEXTURE0 + i);
        g.bindTexture(g.TEXTURE_2D, tex[k]);
        g.uniform1i(pr.u(k), i++);
      }
      for (const k in num) {
        const x = num[k];
        if (typeof x === "number") g.uniform1f(pr.u(k), x);
        else if (x.length === 2) g.uniform2f(pr.u(k), x[0], x[1]);
        else g.uniform3f(pr.u(k), x[0], x[1], x[2]);
      }
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }

    function step(dt: number) {
      if (!gl || !ok || !vel || !dye || !prs || !curlF || !divF || !maskTex) return;
      const vw = vel.r.w;
      const vh = vel.r.h;
      const asp = vw / vh;
      const f = pending ? sf : [0, 0];
      pending = false;
      run("curl", curlF, vw, vh, { u: vel.r.t }, {});
      run("vort", vel.w, vw, vh, { u: vel.r.t, c: curlF.t }, { k: 11, dt });
      vel.swap();
      run(
        "force",
        vel.w,
        vw,
        vh,
        { u: vel.r.t, d: dye.r.t, m: maskTex },
        { dt, t: time, asp, buoy: 38, rad: 0.12, a: sa, b: sb, force: [f[0] * vw * 2.2, f[1] * vh * 2.2] },
      );
      vel.swap();
      run("div", divF, vw, vh, { u: vel.r.t }, {});
      run("clr", prs.w, vw, vh, { p: prs.r.t }, { k: 0.8 });
      prs.swap();
      for (let i = 0; i < 18; i++) {
        run("pres", prs.w, vw, vh, { p: prs.r.t, dv: divF.t }, {});
        prs.swap();
      }
      run("grad", vel.w, vw, vh, { p: prs.r.t, u: vel.r.t }, {});
      vel.swap();
      run("adv", vel.w, vw, vh, { u: vel.r.t, s: vel.r.t }, { vpx: [1 / vw, 1 / vh], dt, diss: 0.4 });
      vel.swap();
      run("adv", dye.w, dye.r.w, dye.r.h, { u: vel.r.t, s: dye.r.t }, { vpx: [1 / vw, 1 / vh], dt, diss: 1.55 });
      dye.swap();
      run("src", dye.w, dye.r.w, dye.r.h, { d: dye.r.t, m: maskTex }, { t: time, asp, feed: 1 - Math.exp(-dt / 0.4), inn });
      dye.swap();
    }

    function warmUp(steps: number) {
      inn = 1;
      for (let i = 0; i < steps; i++) {
        time += 1 / 60;
        step(1 / 60);
      }
    }

    function draw() {
      const cv = canvas as HTMLCanvasElement;
      if (gl && ok && dye) {
        run("showLight", null, cv.width, cv.height, { d: dye.r.t }, { dpx: [1 / dye.r.w, 1 / dye.r.h], bg: bgRgb });
        return;
      }
      const c = cv.getContext("2d");
      if (c) {
        c.fillStyle = bgColor;
        c.fillRect(0, 0, cv.width, cv.height);
        c.save();
        c.filter = `blur(${Math.max(4, Math.round(cv.width / 160))}px)`;
        c.globalAlpha = 0.16;
        c.drawImage(mask2d, 0, 0, cv.width, cv.height);
        c.restore();
      }
    }

    function resize() {
      const rect = (stage as HTMLDivElement).getBoundingClientRect();
      W = Math.max(1, Math.round(rect.width));
      H = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const cv = canvas as HTMLCanvasElement;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.width = W + "px";
      cv.style.height = H + "px";
      const gs = grids(W, H);
      if (gl && ok && maskTex) {
        const g = gl;
        bake(gs.dw, gs.dh);
        g.bindTexture(g.TEXTURE_2D, maskTex);
        g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, mask2d);
        g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
        drop();
        vel = pair(gs.vw, gs.vh);
        prs = pair(gs.vw, gs.vh);
        dye = pair(gs.dw, gs.dh);
        curlF = fbo(gs.vw, gs.vh);
        divF = fbo(gs.vw, gs.vh);
        warmUp(still ? 160 : 65);
      } else {
        bake(cv.width, cv.height);
      }
      draw();
    }

    function frame(now: number) {
      raf = 0;
      if (!visible) return;
      const dt = last ? Math.min((now - last) / 1000, 1 / 40) : 1 / 60;
      last = now;
      time += dt;
      inn = damp(inn, seen ? 1 : 0, dt, 0.5);
      step(dt);
      draw();
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (raf || still) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    function move(e: PointerEvent) {
      const r = (stage as HTMLDivElement).getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const x = (e.clientX - r.left) / r.width;
      const y = 1 - (e.clientY - r.top) / r.height;
      const now = performance.now();
      if (hasPrev) {
        const dtm = Math.max((now - prevT) / 1000, 1 / 120);
        let fx = (x - prevX) / dtm;
        let fy = (y - prevY) / dtm;
        const m = Math.hypot(fx * (r.width / r.height), fy);
        if (m > WIND_CAP) {
          fx *= WIND_CAP / m;
          fy *= WIND_CAP / m;
        }
        if (!pending) sa = [prevX, prevY];
        sb = [x, y];
        sf = [fx, fy];
        pending = true;
      }
      prevX = x;
      prevY = y;
      prevT = now;
      hasPrev = true;
    }

    function leave() {
      hasPrev = false;
    }

    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          visible = e.isIntersecting;
          if (visible) {
            seen = true;
            if (still) draw();
            else start();
          }
        }
      },
      { threshold: 0.08 },
    );
    io.observe(stage);
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();
    pointerTarget.addEventListener("pointermove", move, { passive: true });
    pointerTarget.addEventListener("pointerleave", leave);
    pointerTarget.addEventListener("pointercancel", leave);

    return () => {
      io.disconnect();
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
      pointerTarget.removeEventListener("pointermove", move);
      pointerTarget.removeEventListener("pointerleave", leave);
      pointerTarget.removeEventListener("pointercancel", leave);
      if (gl && ok) drop();
    };
  }, [labelsKey, align, bgColor, containerRef]);

  return (
    <div ref={stageRef} aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <canvas ref={canvasRef} className="block size-full" style={{ maxWidth: "none" }} />
    </div>
  );
}
