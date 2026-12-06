'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import type { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { getDailyVariation } from '@/engine/director';
import { isFeatureEntitledForCurrentIdentity } from '@/lib/account/entitlements';
import {
  resolveHiddenWorldScene,
  clamp01,
  smoothstep,
  easeInOutSine,
  type HiddenWorldSceneState,
} from '@/engine/hiddenWorlds';
import { runTrackMomentAnalysis, cancelPendingMomentAnalysis } from '@/engine/moments';
import type { PredictedMoment } from '@/engine/moments/types';
import {
  getFloraMotionProfile,
  hashCompositionSeed,
  hasProtectedDiacritics,
  resolveFloraVisualState,
  selectDecoratedWordIndices,
  type FloraMotionProfile,
} from './floraComposition';
import { FloraTakeoverOverlay } from './FloraTakeoverOverlay';
import {
  getLoadedFloraImage,
  pickFloraLeafSprite,
  pickFloraRoseSprite,
  preloadAllFloraSprites,
} from './floraAssets';

/**
 * Type Garden — Minimal botanical typography theme inspired by Akshat Agarwal's Type Garden.
 * As lyrics unfold word by word in Playfair Display Bold, royal-blue stems, compound leaves,
 * tendrils, and crimson roses bloom smoothly out of the typed letters; spaces cut stems to
 * crown new clusters while completed lines wither cleanly into obsidian darkness.
 */

const FONT_STACK =
  '"Playfair Display", "Noto Sans Devanagari", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Sans Gurmukhi", "Noto Sans Arabic", "Noto Sans JP", "Noto Sans KR", "Noto Sans SC", "Noto Sans TC", "Noto Sans Thai", Georgia, sans-serif';

const INDIC_VIRAMA_RE = /[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D\u200D]$/;
const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/**
 * Splits lyric text into shaping-safe grapheme/akshara units across Latin, Devanagari/Indic,
 * Arabic, CJK, and Thai scripts so combining marks (matras/halants) never render with dotted circles.
 */
export function segmentBotanicalUnits(text: string): string[] {
  if (!text) return [];
  // Keep Indic (Devanagari/Gurmukhi/etc.) words intact so HarfBuzz shaping & matras never split across frames
  if (/[\u0900-\u0D7F]/.test(text)) {
    return text.split(/( )/).filter((s) => s.length > 0);
  }
  const rawGraphemes: string[] = graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(text), (s) => s.segment)
    : text.match(/\P{M}\p{M}*/gu) ?? Array.from(text);

  const units: string[] = [];
  for (let i = 0; i < rawGraphemes.length; i++) {
    let cluster = rawGraphemes[i];
    // Join Indic halant/virama conjuncts and ZWJ ligatures into one atomic akshara
    while (INDIC_VIRAMA_RE.test(cluster) && i + 1 < rawGraphemes.length) {
      i += 1;
      cluster += rawGraphemes[i];
    }
    units.push(cluster);
  }
  return units;
}

const ROSE_NOIR = {
  bg: '#030304',
  red: '#850910',
  blue: '#2948BD',
  line: '#C41620',
  text: '#F5F2EE',
  vein: '#040714',
};

interface VineSeg {
  u0: number;
  u1: number;
  layer: number;
}

interface ThornEl {
  u: number;
  s: number;
}

interface StemEl {
  t: 'stem';
  id: number;
  pts: [number, number][];
  segs: VineSeg[];
  d0: number;
  dur: number;
  w: number;
  thorns: ThornEl[];
}

interface LeafEl {
  t: 'leaf';
  id: number;
  x: number;
  y: number;
  a: number;
  L: number;
  bend: number;
  layer: number;
  d0: number;
}

interface RoseEl {
  t: 'rose';
  id: number;
  x: number;
  y: number;
  R: number;
  rot: number;
  tipAngle?: number;
  ph1: number;
  ph2: number;
  turns: number;
  layer: number;
  d0: number;
}

type GardenEl = StemEl | LeafEl | RoseEl;

interface GardenLetter {
  ch: string;
  id: number;
  birth: number;
  tb: number;
  ws: number;
  wi: number;
  prev: GardenLetter | null;
  els: GardenEl[];
  endEls: GardenEl[] | null;
  tend?: StemEl[];
  cut?: number | null;
  dead?: number | null;
  tx?: number;
  ty?: number;
  tw?: number;
  line?: number;
  x?: number;
  y?: number;
  lean?: [number, number];
}

function spr(t: number, k = 7, w = 16): number {
  if (t <= 0) return 0;
  return 1 - Math.exp(-t * k) * Math.cos(t * w);
}

function eo(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(1 - t, 3);
}

function createRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function bez(a: [number, number], b: [number, number], c: [number, number], d: [number, number], n: number): [number, number][] {
  const P: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    P.push([
      u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
      u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
    ]);
  }
  return P;
}

function sampleAt(P: readonly [number, number][], u: number): [[number, number], number] {
  const n = P.length;
  const i = Math.min(n - 2, Math.max(1, Math.round(u * (n - 1))));
  return [P[i], Math.atan2(P[i + 1][1] - P[i - 1][1], P[i + 1][0] - P[i - 1][0])];
}

function traceSmooth(c: CanvasRenderingContext2D, p: readonly [number, number][], closed: boolean): void {
  const n = p.length;
  if (n < 2) return;
  const m = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
  if (closed) {
    const s = m(p[n - 1], p[0]);
    c.moveTo(s[0], s[1]);
    for (let i = 0; i < n; i++) {
      const q = m(p[i], p[(i + 1) % n]);
      c.quadraticCurveTo(p[i][0], p[i][1], q[0], q[1]);
    }
    c.closePath();
  } else {
    c.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < n - 1; i++) {
      const q = m(p[i], p[i + 1]);
      c.quadraticCurveTo(p[i][0], p[i][1], q[0], q[1]);
    }
    c.lineTo(p[n - 1][0], p[n - 1][1]);
  }
}

function vinePts(
  base: [number, number],
  dir: number,
  len: number,
  amp: number,
  waves: number,
  ph: number,
  bend: number,
  n = 36
): [number, number][] {
  const P: [number, number][] = [[base[0], base[1]]];
  const step = len / n;
  let x = base[0];
  let y = base[1];
  for (let i = 1; i <= n; i++) {
    const u = i / n;
    const a = dir + bend * u + amp * Math.sin(u * Math.PI * waves + ph) * Math.min(1, u * 3);
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    P.push([x, y]);
  }
  return P;
}

function curlTip(P: [number, number][], sign: number, rad: number): [number, number][] {
  const n = P.length;
  const e = P[n - 1];
  const a = Math.atan2(e[1] - P[n - 2][1], e[0] - P[n - 2][0]);
  const c: [number, number] = [e[0] - Math.sin(a) * sign * rad, e[1] + Math.cos(a) * sign * rad];
  const a0 = Math.atan2(e[1] - c[1], e[0] - c[0]);
  for (let i = 1; i <= 14; i++) {
    const u = i / 14;
    const t = a0 + sign * u * Math.PI * 1.6;
    const rr = rad * (1 - 0.5 * u);
    P.push([c[0] + Math.cos(t) * rr, c[1] + Math.sin(t) * rr]);
  }
  return P;
}

function weaveSegments(r: () => number, startLayer: number, continuousLayer?: number): VineSeg[] {
  if (continuousLayer != null) {
    return [{ u0: 0, u1: 1, layer: continuousLayer }];
  }
  const cuts: number[] = [];
  const nc = 1 + Math.floor(r() * 2);
  for (let i = 0; i < nc; i++) cuts.push(0.22 + r() * 0.58);
  cuts.sort((a, b) => a - b);
  const segs: VineSeg[] = [];
  let u0 = 0;
  let layer = startLayer;
  for (const c of cuts) {
    if (c <= u0 + 0.04) continue;
    segs.push({ u0, u1: c, layer });
    // Keep stems completely connected across layer weaves (no missing gaps)
    u0 = c;
    layer = 1 - layer;
  }
  segs.push({ u0, u1: 1, layer });
  return segs;
}

function layerAt(segs: readonly VineSeg[], u: number): number {
  for (const s of segs) {
    if (u >= s.u0 && u <= s.u1) return s.layer;
  }
  return segs[segs.length - 1].layer;
}

function strokePts(g: CanvasRenderingContext2D, pts: readonly [number, number][], col: string, w: number): void {
  if (pts.length < 2) return;
  g.beginPath();
  traceSmooth(g, pts, false);
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke();
}

function fillPts(g: CanvasRenderingContext2D, pts: readonly [number, number][], col: string): void {
  if (pts.length < 3) return;
  g.beginPath();
  traceSmooth(g, pts, true);
  g.fillStyle = col;
  g.fill();
}

function strokeRange(
  g: CanvasRenderingContext2D,
  P: readonly [number, number][],
  a: number,
  b: number,
  col: string,
  w: number
): void {
  const n = P.length - 1;
  if (n <= 0) return;
  const ia = a * n;
  const ib = b * n;
  const lerp = (t: number): [number, number] => {
    const i = Math.min(n - 1, Math.max(0, Math.floor(t)));
    const f = t - i;
    return [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f];
  };
  const pts: [number, number][] = [lerp(ia)];
  for (let i = Math.floor(ia) + 1; i < ib; i++) pts.push(P[i]);
  pts.push(lerp(ib));
  strokePts(g, pts, col, w);
}

function drawTaperedStemRange(
  g: CanvasRenderingContext2D,
  P: readonly [number, number][],
  u0: number,
  u1: number,
  col: string,
  baseWidth: number
): void {
  if (P.length < 2 || u1 <= u0) return;
  const bands: ReadonlyArray<readonly [number, number, number]> = [
    [0, 0.36, 1.38],
    [0.32, 0.72, 1.0],
    [0.68, 1.0, 0.68],
  ];
  for (const [b0, b1, mul] of bands) {
    const s0 = Math.max(u0, b0);
    const s1 = Math.min(u1, b1);
    if (s1 <= s0) continue;
    const w = Math.max(1.35, baseWidth * mul);
    strokeRange(g, P, s0, s1, 'rgba(3, 8, 28, 0.78)', w + 1.4);
    strokeRange(g, P, s0, s1, col, w);
  }
}

function drawLeaf(
  g: CanvasRenderingContext2D,
  bx: number,
  by: number,
  a: number,
  Llen: number,
  bend: number,
  spriteSeed = 0
): void {
  if (Llen < 0.5) return;
  if (Llen > 5) {
    const sprite = pickFloraLeafSprite(spriteSeed);
    const img = getLoadedFloraImage(sprite.src);
    if (img) {
      const targetH = Llen * 1.48;
      const targetW = (sprite.w / sprite.h) * targetH;
      const rot = a - (sprite.naturalAngleDeg * Math.PI) / 180;
      g.save();
      g.translate(bx, by);
      // Petiole bridge so leaf base fuses smoothly onto the stem curve
      const petLen = Math.min(5, Llen * 0.2);
      g.beginPath();
      g.moveTo(-Math.cos(a) * 1.5, -Math.sin(a) * 1.5);
      g.lineTo(Math.cos(a) * petLen, Math.sin(a) * petLen);
      g.strokeStyle = ROSE_NOIR.blue;
      g.lineWidth = Math.max(1.2, Llen * 0.08);
      g.lineCap = 'round';
      g.stroke();
      g.rotate(rot);
      g.drawImage(img, -sprite.anchorX * targetW, -sprite.anchorY * targetH, targetW, targetH);
      g.restore();
      return;
    }
  }
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const px = -sa;
  const py = ca;
  const ax = (u: number): [number, number] => {
    const b = Math.sin(Math.PI * u) * bend * 0.15 * Llen;
    return [bx + ca * u * Llen + px * b, by + sa * u * Llen + py * b];
  };
  const hw = (u: number) => Llen * 0.18 * Math.sin(Math.PI * Math.pow(u, 0.8));
  const N = 12;
  const s1: [number, number][] = [];
  const s2: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const c = ax(u);
    const w = hw(u);
    s1.push([c[0] + px * w, c[1] + py * w]);
    s2.push([c[0] - px * w, c[1] - py * w]);
  }
  const tip = ax(1);
  const base = ax(0);
  const poly = [base, ...s1.slice(1, N), tip, tip, ...s2.slice(1, N).reverse(), base];
  fillPts(g, poly, '#1C42E2');
  strokePts(g, poly, 'rgba(3, 8, 32, 0.72)', Math.max(0.7, Llen * 0.025));
  if (Llen > 6) {
    const v: [number, number][] = [];
    for (let i = 0; i <= 8; i++) v.push(ax(0.08 + (0.76 * i) / 8));
    strokePts(g, v, ROSE_NOIR.vein, Math.max(0.85, Llen * 0.032));
  }
}

function drawRose(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  rot: number,
  e: RoseEl,
  age: number,
  tl: [number, number] | null
): void {
  const variant = R >= 8.5 ? 'full' : R >= 5 ? 'half' : 'bud';
  const sprite = pickFloraRoseSprite(variant, e.id);
  const img = getLoadedFloraImage(sprite.src);
  if (img) {
    const bloomT = spr(age / 1000, 7, 13);
    if (bloomT <= 0.01) return;
    const maxSide = R * (variant === 'full' ? 2.55 : variant === 'half' ? 2.45 : 2.3) * Math.min(1.06, bloomT);
    const aspect = sprite.w / sprite.h;
    const targetW = aspect >= 1 ? maxSide : maxSide * aspect;
    const targetH = aspect >= 1 ? maxSide / aspect : maxSide;
    const tm = tl ? Math.hypot(tl[0], tl[1]) : 0;
    const alignedRot =
      variant !== 'full' && e.tipAngle != null
        ? e.tipAngle - (sprite.naturalAngleDeg * Math.PI) / 180 + rot * 0.25
        : rot;
    const calyxDir = e.tipAngle != null ? e.tipAngle : -Math.PI / 2;

    g.save();
    g.globalAlpha *= clamp01(age / 240);
    // Keep anchor pinned strictly to the stem endpoint (never detach the rose off its stem)
    g.translate(cx, cy);

    // Draw tapered cobalt calyx socket at (0, 0) fusing stem directly into petals
    const cupR = Math.max(2.6, R * 0.34) * Math.min(1, bloomT);
    g.save();
    g.rotate(calyxDir);
    g.beginPath();
    g.moveTo(-cupR * 0.55, -cupR * 0.32);
    g.quadraticCurveTo(cupR * 0.45, -cupR * 0.85, cupR * 1.15, -cupR * 0.42);
    g.lineTo(cupR * 0.85, 0);
    g.lineTo(cupR * 1.15, cupR * 0.42);
    g.quadraticCurveTo(cupR * 0.45, cupR * 0.85, -cupR * 0.55, cupR * 0.32);
    g.closePath();
    g.fillStyle = ROSE_NOIR.blue;
    g.fill();
    g.strokeStyle = 'rgba(3, 8, 28, 0.78)';
    g.lineWidth = 1;
    g.stroke();
    g.restore();

    g.rotate(alignedRot + (1 - Math.min(1, bloomT)) * -0.22 + (tl ? tl[0] * 0.14 : 0));
    if (tm > 0.01) {
      g.scale(1 - tm * 0.04, 1 - tm * 0.07);
    }
    g.drawImage(img, -sprite.anchorX * targetW, -sprite.anchorY * targetH, targetW, targetH);
    g.restore();
    return;
  }

  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  const tm = tl ? Math.hypot(tl[0], tl[1]) : 0;
  const ux = tm ? tl![0] / tm : 0;
  const uy = tm ? tl![1] / tm : 0;
  const sq = -0.28 * tm;
  const T = (x: number, y: number, z = 0): [number, number] => {
    let dx = x * cr - y * sr;
    let dy = x * sr + y * cr;
    if (tm && tl) {
      const k = (dx * ux + dy * uy) * sq;
      dx += k * ux + tl[0] * R * z;
      dy += k * uy + tl[1] * R * z;
    }
    return [cx + dx, cy + dy];
  };

  // 10 asymmetric overlapping petals (shadowed outer -> mid velvety -> crisp inner heart, zero flat center dot)
  const petals = [
    [-0.12, -0.44, 0.56, 0.52, -0.25, 0, 0],
    [0.24, -0.38, 0.58, 0.50, 0.32, 0, 0],
    [-0.54, -0.04, 0.62, 0.58, -0.42, 0.04, 0],
    [0.54, -0.02, 0.62, 0.58, 0.42, 0.04, 0],
    [-0.36, 0.36, 0.60, 0.48, 0.25, 0.10, 1],
    [0.42, 0.34, 0.60, 0.48, -0.24, 0.10, 1],
    [-0.22, -0.18, 0.46, 0.44, -0.18, 0.14, 0],
    [0.22, -0.16, 0.46, 0.44, 0.22, 0.14, 0],
    [-0.16, 0.14, 0.44, 0.38, 0.14, 0.18, 1],
    [0.18, 0.14, 0.42, 0.36, -0.14, 0.20, 1],
  ];
  const petalShades = [
    '#350306', '#3A0407', '#4D0509', '#5A060A', '#73070D',
    '#850910', '#8F0A12', '#9E0E17', '#B2121B', '#C41620',
  ];
  const lw = Math.max(0.75, R * 0.034);
  const stDelay = 58;
  petals.forEach((q, i) => {
    const s = spr((age - i * stDelay) / 1000, 8, 14);
    if (s <= 0.001) return;
    const open = (1 - Math.min(1, s)) * (q[0] < 0 ? 0.45 : -0.45);
    const ang = q[4] + open;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const pt = (th: number) => {
      const rr = 1 + 0.1 * Math.sin(3 * th + e.ph1 + i) + 0.05 * Math.sin(5 * th + e.ph2);
      const lx = Math.cos(th) * q[2] * rr;
      const ly = Math.sin(th) * q[3] * rr;
      const px = q[0] + lx * ca - ly * sa;
      const py = q[1] + lx * sa + ly * ca;
      return T(px * s * R, (0.5 + (py - 0.5) * s) * R, q[5]);
    };
    const pts: [number, number][] = [];
    for (let k = 0; k < 20; k++) pts.push(pt((k / 20) * Math.PI * 2));
    fillPts(g, pts, petalShades[i] ?? '#850910');
    strokePts(g, [...pts, pts[0]], 'rgba(18, 0, 2, 0.68)', Math.max(0.7, lw * 0.75));
    if (q[6] && R >= 9 && s > 0.4) {
      const arc: [number, number][] = [];
      for (let k = 0; k <= 10; k++) arc.push(pt(Math.PI * (1.18 + (0.64 * k) / 10)));
      strokeRange(g, arc, 0, Math.min(1, (s - 0.4) / 0.5), 'rgba(218, 36, 46, 0.58)', lw * 0.52);
    }
  });

  const fr = eo((age - petals.length * stDelay - 40) / 480);
  if (fr > 0 && R > 3) {
    const sp: [number, number][] = [];
    const scl: [number, number][] = [];
    const turns = R < 18 ? Math.min(e.turns, 1.3) : R < 30 ? e.turns * 0.8 : e.turns;
    for (let i = 0; i <= 48; i++) {
      const u = i / 48;
      const th = e.ph1 + u * turns * Math.PI * 2;
      const rr = R * (0.06 + 0.52 * u);
      sp.push(T(Math.cos(th) * rr * 1.05, Math.sin(th) * rr * 0.72 - 0.1 * R, 0.34 - 0.24 * u));
    }
    strokeRange(g, sp, 0, fr, 'rgba(26, 2, 4, 0.82)', lw * 1.15);
    strokeRange(g, sp, 0, fr, 'rgba(196, 22, 32, 0.72)', lw * 0.58);
    if (R >= 12) {
      for (let i = 0; i <= 30; i++) {
        const u = i / 30;
        scl.push(T((-0.72 + 1.5 * u) * R, 0.36 * R + 0.16 * R * Math.abs(Math.sin(u * Math.PI * 3)), 0.18));
      }
      strokeRange(g, scl, 0, fr, 'rgba(220, 40, 35, 0.52)', lw * 0.55);
    }
  }
}

function computeFaceTurn(
  fa: Record<number, [number, number]>,
  id: number,
  mx: number | null,
  my: number | null,
  x: number,
  y: number
): [number, number] | null {
  if (mx == null || my == null) return null;
  const dx = mx - x;
  const dy = my - y;
  const d = Math.hypot(dx, dy);
  let wx = 0;
  let wy = 0;
  if (d < 280 && d > 0.001) {
    const w = 1 - d / 280;
    const s = w * w * (3 - 2 * w) * Math.min(1, d / 40);
    wx = (dx / d) * s;
    wy = (dy / d) * s;
  }
  const c = fa[id] || [0, 0];
  c[0] += (wx - c[0]) * 0.09;
  c[1] += (wy - c[1]) * 0.09;
  fa[id] = c;
  return c;
}

interface CoverPetalParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
  color: string;
}

interface CoverBotanicalSpec {
  key: string;
  birthWallMs: number;
  vines: Array<{ pts: [number, number][]; thorns: ThornEl[]; delayMs: number; durMs: number; width: number; alpha?: number }>;
  leaves: Array<{ x: number; y: number; a: number; L: number; bend: number; delayMs: number; alpha?: number }>;
  roses: Array<{ el: RoseEl; x: number; y: number; R: number; delayMs: number; alpha?: number }>;
}

export function TypeGardenTheme({
  lyrics: propLyrics,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);
  const transition = useThemeTransition();
  const activeTrack = currentTrack?.id || currentTrack?.albumArt ? currentTrack : transition?.displayedTrack || currentTrack;

  const rawLyrics = propLyrics || storeLyrics;
  const activeLine = activeLineIndex >= 0 && activeLineIndex < rawLyrics.length ? rawLyrics[activeLineIndex] : null;
  const nextLine = activeLineIndex >= 0 && activeLineIndex + 1 < rawLyrics.length ? rawLyrics[activeLineIndex + 1] : null;

  const lineWords = useMemo(
    () => (activeLine ? computeLineWordTimings(activeLine, nextLine?.timeMs, durationMs) : []),
    [activeLine, nextLine?.timeMs, durationMs]
  );

  const daily = useMemo(
    () => getDailyVariation('type-garden', activeTrack?.id || 'default'),
    [activeTrack?.id]
  );

  const reducedMotion = useReducedMotion() ?? false;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const coverWrapRef = useRef<HTMLDivElement | null>(null);
  const coverBoxRef = useRef<HTMLDivElement | null>(null);
  const coverOpacityRef = useRef<number>(0);
  const coverTiltRef = useRef<{ rx: number; ry: number; sc: number }>({ rx: 0, ry: 0, sc: 1 });
  const coverSpecRef = useRef<CoverBotanicalSpec | null>(null);
  const precomputedSlotsRef = useRef<{
    lineKey: string;
    S: number;
    slots: Array<{ tx: number; ty: number; tw: number }>;
  }>({ lineKey: '', S: 64, slots: [] });
  const coverFaRef = useRef<Record<number, [number, number]>>({});
  const momentsRef = useRef<readonly PredictedMoment[]>([]);
  const decoratedWordsRef = useRef<{ set: Set<number>; hero: number; lineSeed: number }>({
    set: new Set(),
    hero: -1,
    lineSeed: 1,
  });
  const floraProfileRef = useRef<FloraMotionProfile>(
    getFloraMotionProfile('LYRICAL_SPARSE', { dropTension: 0, dropRelease: 0, isLineTransition: false })
  );
  const lettersRef = useRef<GardenLetter[]>([]);
  const widthCacheRef = useRef<Record<string, number>>({});
  const retainedAnchorsRef = useRef<Array<{ nx: number; ny: number }>>([]);
  const prevHwModeRef = useRef<string>('LYRICS_ACTIVE');
  const activeTrackKeyRef = useRef<string>('');
  const wallClockRef = useRef<number>(0);
  const caretSmoothRef = useRef<{ x: number; y: number; alpha: number; ready: boolean }>({
    x: 0,
    y: 0,
    alpha: 0,
    ready: false,
  });
  const petalsRef = useRef<
    Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      rot: number;
      vr: number;
      size: number;
      life: number;
      maxLife: number;
      crimson: boolean;
    }>
  >([]);
  const gardenSpecRef = useRef<{
    key: string;
    stems: Array<{ pts: [number, number][]; segs: VineSeg[]; thorns: ThornEl[]; w: number; start: number; span: number; pruneAt: number }>;
    leaves: Array<{ x: number; y: number; a: number; L: number; bend: number; layer: number; at: number; pruneAt: number; id: number }>;
    roses: Array<{ el: RoseEl; at: number; pruneAt: number; shedAt: number; shedDx: number; shedRot: number }>;
  } | null>(null);
  const stateRef = useRef({
    W: 0,
    H: 0,
    dpr: 1,
    Sd: 64,
    St: 64,
    wrapped: false,
    uid: 1,
    fa: {} as Record<number, [number, number]>,
    mx: null as number | null,
    my: null as number | null,
    typedLineKey: '',
    typedCharCount: 0,
    lastTypeAtMs: 0,
    lastClock: 0,
  });

  const lineWordsRef = useRef(lineWords);
  lineWordsRef.current = lineWords;
  const activeLineRef = useRef(activeLine);
  activeLineRef.current = activeLine;
  const activeTrackRef = useRef(activeTrack);
  activeTrackRef.current = activeTrack;
  const dailySeedRef = useRef(daily.seed);
  dailySeedRef.current = daily.seed;

  // Clear residual letters immediately on track change & run Moments analysis once per track
  useEffect(() => {
    preloadAllFloraSprites();
    const trackKey = activeTrack?.id || activeTrack?.title || '';
    if (activeTrackKeyRef.current !== trackKey) {
      activeTrackKeyRef.current = trackKey;
      lettersRef.current = [];
      retainedAnchorsRef.current = [];
      gardenSpecRef.current = null;
      coverSpecRef.current = null;
      momentsRef.current = [];
      prevHwModeRef.current = 'LYRICS_ACTIVE';
      stateRef.current.typedLineKey = '';
      stateRef.current.typedCharCount = 0;
      stateRef.current.lastTypeAtMs = 0;
    }
    if (!trackKey || durationMs <= 0) return;
    let alive = true;
    void runTrackMomentAnalysis(trackKey, rawLyrics, durationMs, activeTrack?.audioSrc)
      .then((res) => {
        if (alive) momentsRef.current = res.moments;
      })
      .catch(() => {});
    return () => {
      alive = false;
      cancelPendingMomentAnalysis();
    };
  }, [activeTrack?.id, activeTrack?.title, activeTrack?.audioSrc, rawLyrics, durationMs]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const measureChar = (ch: string): number => {
      const cache = widthCacheRef.current;
      if (cache[ch] != null) return cache[ch];
      ctx.font = `700 100px ${FONT_STACK}`;
      let w = ctx.measureText(ch).width / 100;
      if (ch === ' ') w *= 1.4;
      cache[ch] = w;
      return w;
    };

    const layoutGarden = (snap: boolean) => {
      const st = stateRef.current;
      if (!st.W) return;
      const A = lettersRef.current.filter((l) => !l.dead);
      const maxW = st.W * 0.78;
      // Balanced editorial lyric sizing: never overwhelming, always leaves lush stem headroom
      const S0 = Math.max(30, Math.min(92, st.H * 0.135));
      const LH = 1.95;
      const ws = A.map((l) => measureChar(l.ch));

      const words: { sp?: boolean; idx: number[] }[] = [];
      let cur: { idx: number[] } | null = null;
      A.forEach((l, i) => {
        if (l.ch === ' ') {
          if (cur) {
            words.push(cur);
            cur = null;
          }
          words.push({ sp: true, idx: [i] });
        } else {
          if (!cur) cur = { idx: [] };
          cur.idx.push(i);
        }
      });
      if (cur) words.push(cur);

      const lineW = (li: number[], S: number) => {
        let e = li.length;
        while (e > 0 && A[li[e - 1]].ch === ' ') e--;
        let w = 0;
        for (let k = 0; k < e; k++) w += ws[li[k]];
        return w * S;
      };

      const wrapLines = (S: number) => {
        const lines: number[][] = [[]];
        let lw = 0;
        for (const w of words) {
          const ww = w.idx.reduce((s, i) => s + ws[i], 0) * S;
          if (!w.sp && lw > 0 && lw + ww > maxW) {
            lines.push([]);
            lw = 0;
          }
          lines[lines.length - 1].push(...w.idx);
          lw += ww;
        }
        return lines;
      };

      let lines = [A.map((_, i) => i)];
      const unit = lineW(lines[0], 1);
      let S = unit > 0 ? Math.min(S0, maxW / unit) : S0;
      const minComfort = Math.max(24, Math.min(44, st.H * 0.058));
      const multi = words.filter((w) => !w.sp).length > 1;
      let wrapped = multi && (S < minComfort || (st.wrapped && S < minComfort * 1.28));

      if (wrapped) {
        let lo = Math.max(22, st.H * 0.032);
        let hi = Math.min(S0, st.H * 0.095);
        for (let k = 0; k < 20; k++) {
          const mid = (lo + hi) / 2;
          const ls = wrapLines(mid);
          const ok = ls.every((li) => lineW(li, mid) <= maxW) && ls.length * LH * mid <= st.H * 0.64;
          if (ok) lo = mid;
          else hi = mid;
        }
        S = lo;
        lines = wrapLines(S);
        if (lines.length < 2) wrapped = false;
      }

      st.wrapped = wrapped;
      const n = lines.length;
      const lh = LH * S;
      lines.forEach((li, k) => {
        let x = st.W / 2 - lineW(li, S) / 2;
        const y = st.H / 2 + (k - (n - 1) / 2) * lh + 0.33 * S;
        li.forEach((idx) => {
          const l = A[idx];
          const w = ws[idx] * S;
          l.tx = x + w / 2;
          l.ty = y;
          l.tw = w;
          l.line = k;
          if (l.x == null || snap) {
            l.x = l.tx;
            l.y = l.ty;
          }
          x += w;
        });
      });

      st.St = S;
      if (snap || !st.Sd) st.Sd = S;
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      stateRef.current.W = rect.width;
      stateRef.current.H = rect.height;
      stateRef.current.dpr = dpr;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      precomputedSlotsRef.current.lineKey = '';
      layoutGarden(true);
    };

    resize();
    window.addEventListener('resize', resize);

    const onMove = (e: PointerEvent) => {
      stateRef.current.mx = e.clientX;
      stateRef.current.my = e.clientY;
    };
    const onLeave = () => {
      stateRef.current.mx = null;
      stateRef.current.my = null;
    };
    window.addEventListener('pointermove', onMove);
    document.addEventListener('pointerleave', onLeave);

    if (document.fonts) {
      document.fonts
        .load(`700 72px ${FONT_STACK}`)
        .then(() => {
          widthCacheRef.current = {};
          layoutGarden(true);
        })
        .catch(() => {});
    }

    (canvas as unknown as { _layoutGarden?: (snap: boolean) => void })._layoutGarden = layoutGarden;

    const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = rmQuery.matches;
    const onRmChange = () => {
      reducedMotionRef.current = rmQuery.matches;
    };
    rmQuery.addEventListener('change', onRmChange);

    return () => {
      rmQuery.removeEventListener('change', onRmChange);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  const reducedMotionRef = useRef(false);
  const segmentedUnitsCacheRef = useRef<{ key: string; units: string[] }>({ key: '', units: [] });

  useThemeLifecycle({
    onFrame: (snap) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const g = canvas.getContext('2d');
      if (!g) return;

      const st = stateRef.current;
      if (!st.W) return;

      const clockNow = snap.clockTimeMs;
      const rawWallDt = Math.min(48, Math.max(8, snap.deltaTimeMs || 16.67));
      wallClockRef.current += rawWallDt;
      const wallNow = wallClockRef.current;
      const dt = st.lastClock > 0 ? Math.min(48, Math.max(8, clockNow - st.lastClock)) : 16.67;
      st.lastClock = clockNow;

      const reduced = reducedMotionRef.current;

      const curLine = activeLineRef.current;
      const words = lineWordsRef.current;
      const lineKey = curLine ? `${curLine.timeMs}|${curLine.text}` : '';
      let cachedUnits: string[] = [];
      if (curLine?.text) {
        if (segmentedUnitsCacheRef.current.key !== lineKey) {
          segmentedUnitsCacheRef.current = { key: lineKey, units: segmentBotanicalUnits(curLine.text) };
        }
        cachedUnits = segmentedUnitsCacheRef.current.units;
      }

      const measureChar = (ch: string): number => {
        const cache = widthCacheRef.current;
        if (cache[ch] != null) return cache[ch];
        g.font = `700 100px ${FONT_STACK}`;
        let w = g.measureText(ch).width / 100;
        if (ch === ' ') w *= 1.4;
        cache[ch] = w;
        return w;
      };

      const wordParams = (ws: number) => {
        const r = createRng(ws * 7 + 13);
        const prof = floraProfileRef.current;
        return {
          roseP: (0.14 + r() * 0.14) * (prof.state === 'CHORUS_PEAK' ? 1.35 : 1),
          leafy: (0.5 + r() * 0.6) * (prof.state === 'CHORUS_PEAK' ? 1.25 : 0.95),
          dens: 1,
          lean: (r() - 0.5) * 0.55,
          big: (0.85 + r() * 0.4) * prof.roseScaleMul,
          curvy: 0.8 + r() * 0.55,
          bridgeP: 0.45 + r() * 0.35,
          lenMul: prof.vineLengthMul,
          w: 0.5,
        };
      };

      const growEls = (
        r: () => number,
        E: GardenEl[],
        nid: () => number,
        p: ReturnType<typeof wordParams>,
        o: {
          base?: [number, number];
          dir?: number;
          len?: number;
          pts?: [number, number][];
          d0: number;
          tip?: string | null;
          depth?: number;
          layer0?: number;
        }
      ) => {
        const tip = o.tip || (r() < p.roseP ? 'rose' : r() < 0.45 ? 'fan' : r() < 0.6 ? 'leaf' : 'curl');
        const effectiveLen = (o.len ?? 0.7) * p.lenMul;
        let P =
          o.pts ||
          vinePts(
            o.base ?? [0, 0],
            o.dir ?? -Math.PI / 2,
            effectiveLen,
            (0.35 + r() * 0.42) * p.curvy,
            1 + r() * 1.5,
            r() * 6.28,
            (r() - 0.5) * 1.15,
            34
          );
        if (tip === 'curl') P = curlTip(P, r() < 0.5 ? -1 : 1, 0.05 + r() * 0.05);
        const tipLayer = o.layer0 ?? (r() < 0.55 ? 0 : 1);
        const segs = weaveSegments(r, tipLayer, tip === 'rose' || o.depth ? tipLayer : undefined);
        const dur = Math.max(300, (o.len || 0.75) * 560);
        const thorns: ThornEl[] = [];
        const nt = Math.floor(r() * 2.2);
        for (let i = 0; i < nt; i++) thorns.push({ u: 0.18 + r() * 0.62, s: r() < 0.5 ? -1 : 1 });
        E.push({ t: 'stem', id: nid(), pts: P, segs, d0: o.d0, dur, w: o.depth ? 0.85 : 1, thorns });

        const nl = Math.floor(r() * 2.6 * p.leafy);
        let sd = r() < 0.5 ? -1 : 1;
        for (let i = 0; i < nl; i++) {
          const u = 0.25 + r() * 0.6;
          const [q, a] = sampleAt(P, u);
          sd = -sd;
          const overGlyph = q[1] > -0.8 && q[1] < 0.1;
          E.push({
            t: 'leaf',
            id: nid(),
            x: q[0],
            y: q[1],
            a: a + sd * (0.55 + r() * 0.5),
            L: (0.12 + r() * 0.15) * (o.depth ? 0.82 : 1),
            bend: (r() - 0.5) * 1.05,
            layer: overGlyph ? 0 : layerAt(segs, u),
            d0: o.d0 + dur * u,
          });
        }

        const [tp, ta] = sampleAt(P, 1);
        const td = o.d0 + dur * 0.9;
        const tl = layerAt(segs, 1);

        if (tip === 'rose') {
          const R = (0.145 + r() * 0.115) * p.big * (o.depth ? 0.78 : 1);
          // Match rose layer to stem tip layer so flower and stem fuse seamlessly
          const layer = tl;
          E.push({
            t: 'rose',
            id: nid(),
            x: tp[0],
            y: tp[1],
            R,
            rot: (r() - 0.5) * 0.85,
            tipAngle: ta,
            ph1: r() * 6.28,
            ph2: r() * 6.28,
            turns: 1.8 + r(),
            layer,
            d0: td,
          });
          if (r() < 0.08) {
            const oo = ta + (r() < 0.5 ? 1 : -1) * 1.3;
            E.push({
              t: 'rose',
              id: nid(),
              x: tp[0] + Math.cos(oo) * R * 1.35,
              y: tp[1] + Math.sin(oo) * R * 1.35,
              R: R * (0.58 + r() * 0.28),
              rot: (r() - 0.5) * 1.2,
              ph1: r() * 6.28,
              ph2: r() * 6.28,
              turns: 1.8 + r(),
              layer,
              d0: td + 110,
            });
          }
        } else if (tip === 'fan') {
          const spread = 0.6 + r() * 0.3;
          for (let j = 0; j < 2; j++) {
            E.push({
              t: 'leaf',
              id: nid(),
              x: tp[0],
              y: tp[1],
              a: ta + (j - 0.5) * spread,
              L: 0.18 + r() * 0.18,
              bend: (j - 0.5) * 0.8,
              layer: tl,
              d0: td + j * 60,
            });
          }
        } else if (tip === 'leaf') {
          E.push({
            t: 'leaf',
            id: nid(),
            x: tp[0],
            y: tp[1],
            a: ta + (r() - 0.5) * 0.3,
            L: 0.15 + r() * 0.15,
            bend: r() - 0.5,
            layer: tl,
            d0: td,
          });
        }

        if (!o.depth && r() < 0.16) {
          const u = 0.35 + r() * 0.35;
          const [q, a] = sampleAt(P, u);
          growEls(r, E, nid, p, {
            base: q,
            dir: a + (r() < 0.5 ? -1 : 1) * (0.7 + r() * 0.4),
            len: (o.len || 0.75) * (0.35 + r() * 0.2),
            d0: o.d0 + dur * u,
            depth: 1,
            layer0: layerAt(segs, u),
          });
        }
      };

      const populateLetter = (l: GardenLetter, wordIdx: number) => {
        const { set: decoratedSet, hero: heroWordIdx } = decoratedWordsRef.current;
        const diacriticProtected = hasProtectedDiacritics(l.ch);
        const r = createRng((l.ws ^ Math.imul(l.wi + 1, 2654435761)) + (dailySeedRef.current & 0xffff));
        const p = wordParams(l.ws);
        const E: GardenEl[] = [];
        let k0 = 0;
        const nid = () => l.id * 100 + k0++;
        const w = measureChar(l.ch);
        const inX = () => (r() - 0.5) * w * 0.7;
        p.w = w;

        // Non-keyword words get 1–2 subtle botanical accents distributed across the line
        if (!decoratedSet.has(wordIdx)) {
          const isAccentLetter = !diacriticProtected && (l.wi === 0 || (l.wi === 3 && r() < 0.45));
          if (isAccentLetter) {
            growEls(r, E, nid, p, {
              base: [inX(), -r() * 0.22],
              dir: -Math.PI / 2 + p.lean * 0.4 + (r() - 0.5) * 0.6,
              len: 0.32 + r() * 0.24,
              d0: 45 + l.wi * 40,
              tip: null,
            });
          }
          l.els = E;
          l.endEls = null;
          l.tend = [];
          return;
        }

        const isHeroWord = wordIdx === heroWordIdx;

        // Root upward stems inside headline/shirorekha contour (`-0.58`) so Indic matras & glyphs stay crisp while stems visibly emerge out of letters
        const nUp = r() < (isHeroWord ? 0.85 : diacriticProtected ? 0.42 : 0.58) ? 1 : 0;
        for (let i = 0; i < nUp; i++) {
          growEls(r, E, nid, p, {
            base: [inX() * (diacriticProtected ? 0.55 : 1), diacriticProtected ? -0.58 - r() * 0.06 : -0.60 - r() * 0.10],
            dir: -Math.PI / 2 + p.lean * 0.45 + (r() - 0.5) * 0.55,
            len: 0.54 + r() * 0.34,
            d0: 35 + i * 110,
            layer0: 0,
            tip: isHeroWord && l.wi === 0 && i === 0 ? 'rose' : null,
          });
        }
        if (!diacriticProtected && r() < 0.28) {
          growEls(r, E, nid, p, {
            base: [inX(), 0.05 + r() * 0.06],
            dir: Math.PI / 2 + (r() - 0.5) * 0.75,
            len: 0.3 + r() * 0.26,
            d0: 140,
          });
        }
        if (!diacriticProtected && l.prev && r() < p.bridgeP * 0.75) {
          const px = -(measureChar(l.prev.ch) + w) / 2;
          const a: [number, number] = [inX(), -0.7 - r() * 0.14];
          const b: [number, number] = [px + (r() - 0.5) * 0.22, -0.7 - r() * 0.14];
          const bulge = -(0.32 + r() * 0.28);
          const dx = b[0] - a[0];
          let P = bez(a, [a[0] + dx * 0.15, a[1] + bulge], [b[0] - dx * 0.15, b[1] + bulge * 0.9], b, 34);
          if (r() < 0.45) P = P.slice(0, Math.floor(P.length * (0.7 + r() * 0.2)));
          growEls(r, E, nid, p, {
            pts: P,
            len: Math.abs(dx) + Math.abs(bulge),
            d0: 80,
            tip: r() < 0.5 ? 'curl' : r() < 0.5 ? 'leaf' : 'rose',
          });
        }
        if (l.wi === 0) {
          growEls(r, E, nid, p, {
            base: [-w * (diacriticProtected ? 0.52 : 0.3), -0.15 - r() * 0.35],
            dir: Math.PI + (r() - 0.5) * (diacriticProtected ? 0.55 : 1.1),
            len: 0.4 + r() * 0.28,
            d0: 100,
            tip: diacriticProtected ? 'leaf' : 'curl',
          });
        }
        l.els = E;
        l.endEls = null;

        const T: GardenEl[] = [];
        const tr = createRng(l.id * 977 + (dailySeedRef.current & 0xff));
        growEls(tr, T, () => l.id * 100 + 90 + T.length, p, {
          base: [w * 0.32, -0.1 - tr() * 0.35],
          dir: (tr() - 0.5) * 1.1,
          len: 0.38 + tr() * 0.22,
          d0: 0,
          tip: 'curl',
          depth: 1,
        });
        l.tend = T.filter((e): e is StemEl => e.t === 'stem').slice(0, 1);
      };

      const cutEndGarden = (l: GardenLetter, rel: number) => {
        if (!l.els || l.els.length === 0) {
          l.endEls = null;
          return;
        }
        const r = createRng(l.ws + l.wi * 31 + (dailySeedRef.current & 0xffff));
        const p = wordParams(l.ws);
        const E: GardenEl[] = [];
        let k0 = 50;
        const nid = () => l.id * 100 + k0++;
        const w = measureChar(l.ch);
        const n = 1 + (r() < 0.32 ? 1 : 0);
        p.w = w;
        for (let i = 0; i < n; i++) {
          const dir = -Math.PI / 2 + 0.44 + (i - (n - 1) / 2) * 0.66 + (r() - 0.5) * 0.32;
          growEls(r, E, nid, p, {
            base: [w * 0.24 + (r() - 0.5) * 0.14, -0.56 - r() * 0.10],
            dir,
            len: 0.44 + r() * 0.34,
            d0: rel + 35 + i * 85,
            depth: 1,
            layer0: 0,
            tip: i === 0 ? 'rose' : 'fan',
          });
        }
        l.endEls = E;
      };

      const precomputeLineSlots = (units: string[]) => {
        if (!st.W || units.length === 0) return { S: 64, slots: [] as Array<{ tx: number; ty: number; tw: number }> };
        const maxW = st.W * 0.82;
        const isCompact = st.W < 640;
        const S0 = Math.max(26, Math.min(92, st.H * 0.135, st.W * 0.135));
        const LH = isCompact ? 1.72 : 1.95;
        const ws = units.map((ch) => measureChar(ch));
        const wordsList: { sp?: boolean; idx: number[] }[] = [];
        let curW: { idx: number[] } | null = null;
        units.forEach((ch, i) => {
          if (ch === ' ') {
            if (curW) {
              wordsList.push(curW);
              curW = null;
            }
            wordsList.push({ sp: true, idx: [i] });
          } else {
            if (!curW) curW = { idx: [] };
            curW.idx.push(i);
          }
        });
        if (curW) wordsList.push(curW);

        const lineW = (li: number[], S: number) => {
          let e = li.length;
          while (e > 0 && units[li[e - 1]] === ' ') e--;
          let w = 0;
          for (let k = 0; k < e; k++) w += ws[li[k]];
          return w * S;
        };
        const wrapLines = (S: number) => {
          const lines: number[][] = [[]];
          let lw = 0;
          for (const w of wordsList) {
            const ww = w.idx.reduce((s, i) => s + ws[i], 0) * S;
            if (!w.sp && lw > 0 && lw + ww > maxW) {
              lines.push([]);
              lw = 0;
            }
            lines[lines.length - 1].push(...w.idx);
            lw += ww;
          }
          return lines;
        };

        let lines = [units.map((_, i) => i)];
        const unit = lineW(lines[0], 1);
        let S = unit > 0 ? Math.min(S0, maxW / unit) : S0;
        const minComfort = isCompact
          ? Math.max(22, Math.min(34, st.W * 0.085))
          : Math.max(24, Math.min(44, st.H * 0.058));
        const multi = wordsList.filter((w) => !w.sp).length > 1;
        let wrapped = multi && S < minComfort;
        if (wrapped) {
          let lo = Math.max(18, Math.min(st.H * 0.032, st.W * 0.055));
          let hi = Math.min(S0, st.H * 0.09, st.W * 0.105);
          const maxBlockH = isCompact ? st.H * 0.44 : st.H * 0.62;
          for (let k = 0; k < 20; k++) {
            const mid = (lo + hi) / 2;
            const ls = wrapLines(mid);
            const ok = ls.every((li) => lineW(li, mid) <= maxW) && ls.length * LH * mid <= maxBlockH;
            if (ok) lo = mid;
            else hi = mid;
          }
          S = lo;
          lines = wrapLines(S);
          if (lines.length < 2) wrapped = false;
        }
        const slots: Array<{ tx: number; ty: number; tw: number }> = new Array(units.length);
        const n = lines.length;
        const lh = LH * S;
        const centerY = isCompact ? st.H * 0.46 : st.H / 2;
        lines.forEach((li, k) => {
          let x = st.W / 2 - lineW(li, S) / 2;
          const y = centerY + (k - (n - 1) / 2) * lh + 0.33 * S;
          li.forEach((idx) => {
            const w = ws[idx] * S;
            slots[idx] = { tx: x + w / 2, ty: y, tw: w };
            x += w;
          });
        });
        st.St = S;
        st.Sd = S;
        return { S, slots };
      };

      const pushChar = (ch: string, slot?: { tx: number; ty: number; tw: number }, charBirth = clockNow) => {
        const active = lettersRef.current.filter((l) => !l.dead);
        const prev = active[active.length - 1];
        if (ch === ' ') {
          if (prev && prev.ch !== ' ') {
            prev.cut = charBirth;
            cutEndGarden(prev, charBirth - prev.birth);
          }
          lettersRef.current.push({
            ch: ' ',
            id: st.uid++,
            birth: charBirth,
            tb: charBirth,
            ws: 0,
            wi: 0,
            prev: null,
            els: [],
            endEls: null,
            tx: slot?.tx,
            ty: slot?.ty,
            tw: slot?.tw,
            x: slot?.tx,
            y: slot?.ty,
          });
          return;
        }
        const sameWord = Boolean(prev && prev.ch !== ' ');
        const wordIdx = active.filter((l) => l.ch === ' ').length;
        const letter: GardenLetter = {
          ch,
          id: st.uid++,
          birth: charBirth,
          tb: charBirth,
          ws: sameWord && prev ? prev.ws : ((decoratedWordsRef.current.lineSeed + wordIdx * 7919) >>> 0),
          wi: sameWord && prev ? prev.wi + 1 : 0,
          prev: sameWord && prev ? prev : null,
          els: [],
          endEls: null,
          tx: slot?.tx,
          ty: slot?.ty,
          tw: slot?.tw,
          x: slot?.tx,
          y: slot?.ty,
        };
        populateLetter(letter, wordIdx);
        lettersRef.current.push(letter);

        if (!reduced && slot?.tx != null && slot?.ty != null && petalsRef.current.length < 32) {
          const isDecorated = decoratedWordsRef.current.set.has(wordIdx);
          if (isDecorated || Math.random() < 0.3) {
            const count = isDecorated ? 2 : 1;
            for (let pi = 0; pi < count && petalsRef.current.length < 32; pi++) {
              petalsRef.current.push({
                x: slot.tx + (Math.random() - 0.5) * 18,
                y: slot.ty - st.Sd * (0.4 + Math.random() * 0.45),
                vx: (Math.random() - 0.5) * 0.38,
                vy: -0.35 - Math.random() * 0.55,
                rot: Math.random() * Math.PI * 2,
                vr: (Math.random() - 0.5) * 0.04,
                size: 3 + Math.random() * 4.2,
                life: 0,
                maxLife: 1900 + Math.random() * 1400,
                crimson: pi === 0 || Math.random() < 0.72,
              });
            }
          }
        }
      };

      // 0. Check Hidden World state (Protected Minimalism: Unfinished Garden on pure #000000 canvas)
      const store = usePlayerStore.getState();
      const trackKey = store.currentTrack.id || store.currentTrack.title || '';
      if (activeTrackKeyRef.current !== trackKey) {
        activeTrackKeyRef.current = trackKey;
        lettersRef.current = [];
        retainedAnchorsRef.current = [];
        gardenSpecRef.current = null;
        coverSpecRef.current = null;
        prevHwModeRef.current = 'LYRICS_ACTIVE';
        st.typedLineKey = '';
        st.typedCharCount = 0;
      }

      const hwScene: HiddenWorldSceneState | null =
        store.isHiddenWorldsEnabled && isFeatureEntitledForCurrentIdentity('hiddenWorlds')
          ? resolveHiddenWorldScene({
            trackKey: trackKey || 'unselected',
            playbackPositionMs: snap.timeMs,
            durationMs: store.durationMs || store.currentTrack.durationMs || 0,
            syncOffsetMs: store.syncOffsetMs,
            lyrics: store.lyrics,
            lyricsStatus: store.lyricsStatus,
            viewport: { width: st.W, height: st.H, isMobile: st.W < 640 },
            reducedMotion: reduced,
            isPlaying: snap.isPlaying,
            dailySeedOffset: dailySeedRef.current,
          })
        : null;

      const hwMode = hwScene ? hwScene.mode : 'LYRICS_ACTIVE';
      const inHiddenWorld = Boolean(hwScene && hwMode !== 'LYRICS_ACTIVE' && (store.currentTrack.id || store.currentTrack.title));
      const floraState = resolveFloraVisualState({
        hasActiveLyric: Boolean(curLine?.text?.trim()),
        inInstrumentalWorld: inHiddenWorld,
        timeMs: snap.timeMs,
        moments: momentsRef.current,
        dropTension: snap.director?.dropTension ?? 0,
        dropRelease: snap.director?.dropRelease ?? 0,
      });
      floraProfileRef.current = getFloraMotionProfile(floraState, {
        dropTension: snap.director?.dropTension ?? 0,
        dropRelease: snap.director?.dropRelease ?? 0,
        isLineTransition: st.typedLineKey !== lineKey,
      });

      if (prevHwModeRef.current === 'LYRICS_ACTIVE' && hwMode !== 'LYRICS_ACTIVE') {
        if (hwMode === 'GAP') {
          // Capture real vine attachment points from the final living letters before they fade
          const live = lettersRef.current.filter((l) => !l.dead && l.ch !== ' ' && l.x != null && l.y != null);
          if (live.length > 0) {
            const chosen = live.slice(-2);
            retainedAnchorsRef.current = chosen.map((l) => ({
              nx: clamp01(l.x! / Math.max(1, st.W)),
              ny: clamp01((l.y! - st.Sd * 0.45) / Math.max(1, st.H)),
            }));
          }
        }
        for (const l of lettersRef.current) {
          if (!l.dead) l.dead = wallNow;
        }
        st.typedLineKey = hwMode === 'GAP' ? '__hw_gap__' : '';
        st.typedCharCount = 0;
        st.lastTypeAtMs = 0;
      } else if (prevHwModeRef.current !== 'LYRICS_ACTIVE' && hwMode === 'LYRICS_ACTIVE') {
        st.typedLineKey = '';
        st.lastTypeAtMs = 0;
      }
      prevHwModeRef.current = hwMode;

      // 1. Line switch -> smoothly wither old line (persistent 560ms decay) & seed deterministic word selection
      if (!inHiddenWorld) {
        if (st.typedLineKey !== lineKey) {
          st.typedLineKey = lineKey;
          st.typedCharCount = 0;
          st.lastTypeAtMs = 0;
          for (const l of lettersRef.current) {
            if (!l.dead) l.dead = wallNow;
          }
          const lineSeed = hashCompositionSeed(trackKey, lineKey, dailySeedRef.current);
          const wordStrings = curLine?.text ? curLine.text.trim().split(/\s+/).filter(Boolean) : [];
          const { decoratedWords, heroWordIndex } = selectDecoratedWordIndices(
            wordStrings,
            floraProfileRef.current.state,
            lineSeed
          );
          decoratedWordsRef.current = { set: decoratedWords, hero: heroWordIndex, lineSeed };
        }

        // 2. Determine target grapheme/akshara units revealed so far based on word-by-word sync
        if (curLine && curLine.text) {
          const units = cachedUnits;
          const sync = resolveWordSyncState(words, snap.timeMs + store.syncOffsetMs);
          let targetCodeUnits = 0;

          if (words.length > 0 && sync.activeWordIndex >= 0) {
            const wordCharProgress = Math.min(1, Math.max(0, sync.wordProgress * 1.15));
            let searchStart = 0;
            for (let wi = 0; wi <= sync.activeWordIndex; wi++) {
              const wText = words[wi].text;
              const foundIdx = curLine.text.indexOf(wText, searchStart);
              if (foundIdx >= 0) {
                if (wi < sync.activeWordIndex) {
                  searchStart = foundIdx + wText.length;
                  targetCodeUnits = searchStart;
                } else {
                  const charsInActive = Math.max(1, Math.ceil(wText.length * wordCharProgress));
                  targetCodeUnits = foundIdx + charsInActive;
                }
              }
            }
          } else if (sync.activeWordIndex < 0 && words.length === 0) {
            const lineElapsed = Math.max(0, snap.timeMs + store.syncOffsetMs - curLine.timeMs);
            targetCodeUnits = Math.min(
              curLine.text.length,
              Math.max(1, Math.ceil((lineElapsed / 1800) * curLine.text.length))
            );
          }

          let targetUnits = 0;
          let accCodeUnits = 0;
          for (let i = 0; i < units.length; i++) {
            if (accCodeUnits >= targetCodeUnits) break;
            accCodeUnits += units[i].length;
            targetUnits = i + 1;
          }

          // Ensure full-line positions are precomputed so typed characters never slide sideways
          if (precomputedSlotsRef.current.lineKey !== lineKey) {
            const layout = precomputeLineSlots(units);
            precomputedSlotsRef.current = { lineKey, S: layout.S, slots: layout.slots };
          }
          const slots = precomputedSlotsRef.current.slots;

          // Typewriter character-by-character cadence so letters write onto the page instead of spawning whole words
          const typeClock = snap.isPlaying ? wallNow : clockNow;
          if (targetUnits > st.typedCharCount) {
            const pending = targetUnits - st.typedCharCount;
            if (pending > 12) {
              // Seek catch-up
              const stepUnits = Math.min(targetUnits, st.typedCharCount + Math.ceil(pending * 0.45));
              for (let u = st.typedCharCount; u < stepUnits; u++) {
                pushChar(units[u], slots[u], typeClock);
              }
              st.typedCharCount = stepUnits;
              st.lastTypeAtMs = typeClock;
            } else {
              const charIntervalMs = pending > 4 ? 14 : pending > 1 ? 22 : 0;
              if (st.lastTypeAtMs === 0 || typeClock - st.lastTypeAtMs >= charIntervalMs) {
                const u = st.typedCharCount;
                pushChar(units[u], slots[u], typeClock);
                st.typedCharCount = u + 1;
                st.lastTypeAtMs = typeClock;
              }
            }
            if (slots.length === 0) {
              const layoutFn = (canvas as unknown as { _layoutGarden?: (s: boolean) => void })._layoutGarden;
              if (layoutFn) layoutFn(false);
            }
          }
        }
      }

      // 3. Smooth spring positioning & wither cleanup
      const lerpK = 1 - Math.exp(-dt / 85);
      st.Sd += (st.St - st.Sd) * lerpK;
      for (const l of lettersRef.current) {
        if (!l.dead && l.tx != null && l.ty != null) {
          l.x = (l.x ?? l.tx) + (l.tx - (l.x ?? l.tx)) * lerpK;
          l.y = (l.y ?? l.ty) + (l.ty - (l.y ?? l.ty)) * lerpK;
        }
      }
      lettersRef.current = lettersRef.current.filter((l) => !(l.dead && wallNow - l.dead > 320));

      // 4. Clear transparent overlay canvas (root div holds obsidian #000000 & centered cover sanctuary behind canvas)
      g.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
      g.clearRect(0, 0, st.W, st.H);

      const L = lettersRef.current;
      const act = L.filter((l) => !l.dead);
      const S = inHiddenWorld ? Math.max(38, Math.min(82, st.H * 0.115)) : st.Sd;
      const tension = snap.director?.dropTension ?? 0;
      const release = snap.director?.dropRelease ?? 0;
      const outro = snap.director?.outroProgress ?? 0;
      const clockSec = (inHiddenWorld && hwScene ? hwScene.effectiveTimeMs : clockNow) / 1000;

      // Director cinematic outro calm settle + gentle release pulse
      const globalAlpha = Math.max(0.08, 1 - outro * 0.85);
      g.globalAlpha = globalAlpha;

      // Fade album artwork smoothly between veiled Constellation-style backdrop (lyrics) and clearer sanctuary (Instrumental/Intro)
      const coverBox = coverBoxRef.current;
      const hasCover = Boolean(activeTrackRef.current?.albumArt);
      const targetCoverOpacity = hasCover ? floraProfileRef.current.coverTargetOpacity : 0;
      const opacityK = 1 - Math.exp(-dt / 260);
      coverOpacityRef.current += (targetCoverOpacity - coverOpacityRef.current) * opacityK;
      if (coverWrapRef.current) {
        coverWrapRef.current.style.opacity = coverOpacityRef.current.toFixed(3);
      }

      if (coverBox && hasCover && coverOpacityRef.current > 0.02 && st.W > 20 && st.H > 20) {
        const targetRx = reduced || st.my == null ? 0 : ((st.H / 2 - st.my) / Math.max(1, st.H / 2)) * 2.4;
        const targetRy = reduced || st.mx == null ? 0 : ((st.mx - st.W / 2) / Math.max(1, st.W / 2)) * 2.8;
        const tilt = coverTiltRef.current;
        const tiltK = 1 - Math.exp(-dt / 120);
        tilt.rx += (targetRx - tilt.rx) * tiltK;
        tilt.ry += (targetRy - tilt.ry) * tiltK;
        coverBox.style.transform = `perspective(1200px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`;
      } else if (coverBox) {
        coverBox.style.transform = '';
      }

      // Early exit only when neither lyrics nor Hidden World are active
      if (L.length === 0 && !inHiddenWorld) return;

      // Smooth breeze + mouse leaning per letter
      for (const l of L) {
        let tx = 0;
        let ty = 0;
        if (!l.dead && l.ch !== ' ' && st.mx != null && st.my != null && l.x != null && l.y != null) {
          const dx = st.mx - l.x;
          const dy = st.my - (l.y - S * 0.6);
          const dist = Math.hypot(dx, dy);
          const reach = Math.max(240, S * 3.0);
          if (dist < reach && dist > 1) {
            const w = 1 - dist / reach;
            const s = w * w * (3 - 2 * w);
            tx = (dx / dist) * s;
            ty = (dy / dist) * s;
          }
        }
        const lean = l.lean || (l.lean = [0, 0]);
        lean[0] += (tx - lean[0]) * 0.08;
        lean[1] += (ty - lean[1]) * 0.08;
      }

      const warpPtInto = (l: GardenLetter, x: number, y: number, out: [number, number]): [number, number] => {
        if (l.x == null || l.y == null) {
          out[0] = x;
          out[1] = y;
          return out;
        }
        const hh = Math.min(2.5, Math.max(0, (l.y - y) / S));
        if (!reduced) {
          const t = (clockNow - l.birth) / 1000;
          if (t > 0 && t < 2.4) {
            const dmp = Math.exp(-t * 3.1);
            const dir = l.id % 2 ? 1 : -1;
            x += S * 0.065 * hh * dmp * Math.sin(t * 10.5) * dir;
            y += S * 0.03 * hh * dmp * Math.sin(t * 10.5 + 1.2);
          }
          // Gentle continuous botanical breeze (restrained during drop tension, swells softly on release)
          const breezeAmp = (0.018 + release * 0.025) * (1 - tension * 0.65);
          x += Math.sin(clockSec * 1.15 + l.x * 0.004 + hh * 1.1) * S * breezeAmp * hh;
          y += Math.cos(clockSec * 0.9 + l.x * 0.003) * S * 0.005 * hh;
        }
        if (l.lean) {
          const f = hh * hh * 0.5 + hh * 0.5;
          x += l.lean[0] * S * 0.09 * f;
          y += l.lean[1] * S * 0.045 * f;
        }
        out[0] = x;
        out[1] = y;
        return out;
      };

      const warpPt = (l: GardenLetter, x: number, y: number): [number, number] => warpPtInto(l, x, y, [0, 0]);

      const kd = (l: GardenLetter) => (l.dead ? 1 - eo((wallNow - l.dead) / 280) : 1);

      const drawStem = (e: StemEl & { _warp?: [number, number][] }, l: GardenLetter, age: number, kk: number, layer: number, frO?: number) => {
        if (l.x == null || l.y == null) return;
        const fr = frO != null ? frO : eo((age - e.d0) / e.dur) * kk;
        if (fr <= 0) return;
        let P = e._warp;
        if (!P || P.length !== e.pts.length) {
          P = e.pts.map(() => [0, 0] as [number, number]);
          e._warp = P;
        }
        for (let pi = 0; pi < e.pts.length; pi++) {
          const p = e.pts[pi];
          warpPtInto(l, l.x + p[0] * S, l.y + p[1] * S, P[pi]);
        }
        for (const sg of e.segs) {
          if (sg.layer !== layer) continue;
          const b = Math.min(sg.u1, fr);
          if (b <= sg.u0) continue;
          drawTaperedStemRange(g, P, sg.u0, b, ROSE_NOIR.blue, S * 0.028 * (e.w || 1));
        }
        for (const th of e.thorns) {
          if (fr > th.u && layerAt(e.segs, th.u) === layer) {
            const [p, a] = sampleAt(P, th.u);
            const d = a + th.s * 2.3;
            const tLen = S * 0.045;
            strokePts(g, [p, [p[0] + Math.cos(d) * tLen, p[1] + Math.sin(d) * tLen]], ROSE_NOIR.blue, S * 0.022);
          }
        }
      };

      const drawEl = (e: GardenEl, l: GardenLetter, age: number, kk: number) => {
        if (l.x == null || l.y == null) return;
        const sway = reduced ? 0 : Math.sin(clockSec * 1.4 + e.id * 0.7) * (0.09 + release * 0.14);
        if (e.t === 'leaf') {
          const sc = spr((age - e.d0) / 1000, 7, 15) * kk;
          if (sc <= 0) return;
          const p = warpPt(l, l.x + e.x * S, l.y + e.y * S);
          drawLeaf(g, p[0], p[1], e.a + sway, e.L * S * sc, e.bend, e.id);
        } else if (e.t === 'rose') {
          const a = age - e.d0;
          if (a < 0 || kk <= 0.001) return;
          const p = warpPt(l, l.x + e.x * S, l.y + e.y * S);
          const tl = computeFaceTurn(st.fa, e.id, st.mx, st.my, p[0], p[1]);
          drawRose(
            g,
            p[0],
            p[1],
            e.R * S * kk * (1 + release * 0.08),
            e.rot + sway + (tl ? tl[0] * 0.22 : 0),
            e,
            a,
            tl
          );
        }
      };

      const actIndexMap = new Map<GardenLetter, number>();
      for (let ai = 0; ai < act.length; ai++) {
        actIndexMap.set(act[ai], ai);
      }

      const drawLayer = (layer: number) => {
        for (const l of L) {
          if (l.ch === ' ' || !l.els) continue;
          const age = clockNow - l.birth;
          const kk = kd(l);
          const each = (e: GardenEl) => {
            if (e.t === 'stem') drawStem(e, l, age, kk, layer);
            else if (e.layer === layer) drawEl(e, l, age, kk);
          };
          l.els.forEach(each);
          if (l.endEls) l.endEls.forEach(each);

          const idx = actIndexMap.get(l) ?? -1;
          const nx = idx >= 0 ? act[idx + 1] : null;
          if (l.tend && (l.dead || !nx || nx.ch === ' ')) {
            let fr = eo((clockNow - l.tb - 140) / 420);
            if (l.cut != null) fr *= 1 - eo((clockNow - l.cut) / 150) * 0.55;
            for (const e of l.tend) drawStem(e, l, age, kk, layer, fr * kk);
          }
        }
      };

      drawLayer(0);

      const typeClockNow = snap.isPlaying ? wallNow : clockNow;
      for (const l of L) {
        if (l.ch === ' ' || l.x == null || l.y == null) continue;
        const rawAge = Math.max(0, typeClockNow - l.birth);
        const reveal = reduced ? 1 : eo(Math.min(1, rawAge / 260));
        const alpha = l.dead ? kd(l) : reveal;
        const floatUpY = l.dead || reduced ? 0 : (1 - reveal) * (S * 0.16);
        const settleScale = l.dead || reduced ? 1 : 0.86 + 0.14 * reveal;
        const gentleSwayY =
          l.dead || reduced ? 0 : Math.sin(clockSec * 1.15 + l.wi * 0.52) * (S * 0.014) * reveal;

        g.save();
        g.globalAlpha = globalAlpha * Math.max(0, alpha);
        g.font = `700 ${S}px ${FONT_STACK}`;
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';
        g.translate(l.x, l.y + floatUpY + gentleSwayY);
        g.scale(settleScale, settleScale);
        // Smooth left-to-right typewriter wipe for multi-char Indic shaped words
        if (!l.dead && l.ch.length > 1 && /[\u0900-\u0D7F]/.test(l.ch) && l.tw) {
          const wipe = Math.max(0.14, eo(Math.min(1, rawAge / 280)));
          g.beginPath();
          g.rect(-l.tw / 2 - 4, -S * 1.2, (l.tw + 8) * wipe, S * 1.6);
          g.clip();
        }
        // Ink separation outline (GPU-friendly strokeText instead of per-glyph shadowBlur)
        g.lineJoin = 'round';
        g.lineWidth = Math.max(2, S * 0.075);
        g.strokeStyle = 'rgba(2, 2, 5, 0.9)';
        g.strokeText(l.ch, 0, 0);
        g.fillStyle = ROSE_NOIR.text;
        g.fillText(l.ch, 0, 0);
        g.restore();
      }

      // Smooth gliding crimson nib light instead of rigid jumping rectangle caret
      const caret = caretSmoothRef.current;
      let caretTargetAlpha = 0;
      if (!inHiddenWorld && curLine?.text && act.length > 0 && !reduced) {
        const last = act[act.length - 1];
        const isIndicWiping =
          last.ch.length > 1 && /[\u0900-\u0D7F]/.test(last.ch) && typeClockNow - last.birth < 280;
        const stillTyping = st.typedCharCount < cachedUnits.length || isIndicWiping;
        if (stillTyping && last.x != null && last.y != null) {
          const w = last.tw ?? S * 0.35;
          const wipe = isIndicWiping
            ? Math.max(0.14, eo(Math.min(1, Math.max(0, typeClockNow - last.birth) / 280)))
            : 1;
          const tx = isIndicWiping ? last.x - w * 0.5 + w * wipe + 6 : last.x + w * 0.5 + 6;
          const ty = last.y - S * 0.34;
          if (!caret.ready) {
            caret.x = tx;
            caret.y = ty;
            caret.ready = true;
          } else {
            const glideK = 1 - Math.exp(-rawWallDt / 55);
            caret.x += (tx - caret.x) * glideK;
            caret.y += (ty - caret.y) * glideK;
          }
          caretTargetAlpha = 0.85;
        }
      }
      caret.alpha += (caretTargetAlpha - caret.alpha) * (1 - Math.exp(-rawWallDt / 75));
      if (caret.ready && caret.alpha > 0.02) {
        const lineW = Math.max(2, S * 0.032);
        const lineH = S * 0.84;
        const pulse = 0.65 + 0.35 * Math.sin(wallNow * 0.008);
        g.save();
        g.lineCap = 'round';
        g.globalAlpha = globalAlpha * caret.alpha * pulse * 0.32;
        g.strokeStyle = 'rgba(255, 196, 190, 0.9)';
        g.lineWidth = lineW * 3;
        g.beginPath();
        g.moveTo(caret.x, caret.y - lineH * 0.5);
        g.lineTo(caret.x, caret.y + lineH * 0.5);
        g.stroke();

        g.globalAlpha = globalAlpha * caret.alpha * pulse;
        g.strokeStyle = 'rgba(255, 248, 245, 0.96)';
        g.lineWidth = lineW;
        g.beginPath();
        g.moveTo(caret.x, caret.y - lineH * 0.5);
        g.lineTo(caret.x, caret.y + lineH * 0.5);
        g.stroke();
        g.restore();
      }

      drawLayer(1);

      // Floating rose petals & luminescent botanical spores drifting upward around blooming words
      if (!reduced && petalsRef.current.length > 0) {
        const nextPetals = [];
        for (const pt of petalsRef.current) {
          pt.life += rawWallDt;
          if (pt.life >= pt.maxLife) continue;
          const lifeFrac = pt.life / pt.maxLife;
          const fade = lifeFrac < 0.18 ? lifeFrac / 0.18 : 1 - Math.max(0, (lifeFrac - 0.45) / 0.55);
          pt.x += pt.vx + Math.sin(clockSec * 1.6 + pt.rot) * 0.25;
          pt.y += pt.vy;
          pt.rot += pt.vr;
          g.save();
          g.globalAlpha = globalAlpha * Math.max(0, fade * 0.72);
          g.translate(pt.x, pt.y);
          g.rotate(pt.rot);
          if (pt.crimson) {
            g.fillStyle = '#C41620';
            g.beginPath();
            g.ellipse(0, 0, pt.size * 1.15, pt.size * 0.62, 0, 0, Math.PI * 2);
            g.fill();
          } else {
            g.fillStyle = '#FFE4D6';
            g.beginPath();
            g.arc(0, 0, pt.size * 0.34, 0, Math.PI * 2);
            g.fill();
          }
          g.restore();
          nextPetals.push(pt);
        }
        petalsRef.current = nextPetals;
      }

      // 5. FLORA Unfinished Garden deterministic sequence (seekable normalized path-length growth)
      if (inHiddenWorld && hwScene) {
        const isFullTrack = hwScene.mode !== 'GAP';
        const cycleIdx = isFullTrack ? hwScene.chapter : Math.min(2, Math.floor(hwScene.elapsedMs / 14000));
        const specKey = `${hwScene.intervalId}:c${cycleIdx}:w${Math.round(st.W)}:h${Math.round(st.H)}`;
        if (!gardenSpecRef.current || gardenSpecRef.current.key !== specKey) {
          const r = createRng((hwScene.seed + cycleIdx * 1013) | 0);
          const anchor =
            hwScene.hasPrecedingLyric && cycleIdx === 0 && retainedAnchorsRef.current.length > 0
              ? retainedAnchorsRef.current[retainedAnchorsRef.current.length - 1]
              : { nx: 0.44 + (r() - 0.5) * 0.14, ny: 0.56 + (r() - 0.5) * 0.08 };

          // Origin in pixels
          const ox = Math.max(st.W * 0.22, Math.min(st.W * 0.78, anchor.nx * st.W));
          const oy = Math.max(st.H * 0.34, Math.min(st.H * 0.7, anchor.ny * st.H));
          const stems: NonNullable<typeof gardenSpecRef.current>['stems'] = [];
          const leaves: NonNullable<typeof gardenSpecRef.current>['leaves'] = [];
          const roses: NonNullable<typeof gardenSpecRef.current>['roses'] = [];

          // Stem 1: delicate asymmetric cobalt stem growing from anchor
          const p1 = vinePts([0, 0], -Math.PI * (0.42 + (r() - 0.5) * 0.22), 1.65 + r() * 0.45, 0.42, 1.3, r() * 6.28, (r() - 0.5) * 0.85, 36);
          const px1: [number, number][] = p1.map((pt) => [ox + pt[0] * S, oy + pt[1] * S]);
          stems.push({
            pts: px1,
            segs: [{ u0: 0, u1: 1, layer: 1 }],
            thorns: [{ u: 0.34, s: -1 }, { u: 0.64, s: 1 }],
            w: 1,
            start: 0.0,
            span: 2.6,
            pruneAt: isFullTrack ? 0.82 : 99,
          });

          // Secondary lateral stem + leaves + single crimson rose
          const [branchBase, branchAng] = sampleAt(px1, 0.46);
          const side = r() < 0.5 ? -1 : 1;
          const p2 = vinePts([0, 0], branchAng + side * 0.52, 0.95 + r() * 0.35, 0.36, 1.1, r() * 6.28, side * 0.35, 28);
          const px2: [number, number][] = p2.map((pt) => [branchBase[0] + pt[0] * S, branchBase[1] + pt[1] * S]);
          curlTip(px2, side, 12);
          stems.push({
            pts: px2,
            segs: [{ u0: 0, u1: 1, layer: 1 }],
            thorns: [{ u: 0.48, s: -side }],
            w: 0.85,
            start: 1.8,
            span: 2.4,
            pruneAt: isFullTrack ? 0.78 : 99,
          });

          // 3 compound leaves positioned delicately along main stem
          [0.28, 0.58, 0.8].forEach((u, idx) => {
            const [q, a] = sampleAt(px1, u);
            leaves.push({
              x: q[0],
              y: q[1],
              a: a + (idx % 2 === 0 ? 0.75 : -0.75),
              L: (0.16 + idx * 0.03) * S,
              bend: (idx % 2 === 0 ? 0.45 : -0.45),
              layer: 1,
              at: 1.1 + idx * 0.95,
              pruneAt: isFullTrack ? 0.76 : 99,
              id: idx + 1,
            });
          });

          // Primary crimson rose blooming cleanly along main stem tip tangent
          const [tipPt, tipAng] = sampleAt(px1, 1);
          roses.push({
            el: {
              t: 'rose',
              id: 700 + cycleIdx,
              x: tipPt[0],
              y: tipPt[1],
              R: (0.21 + r() * 0.05) * S,
              rot: (r() - 0.5) * 0.55,
              tipAngle: tipAng,
              ph1: r() * 6.28,
              ph2: r() * 6.28,
              turns: 1.9,
              layer: 1,
              d0: 0,
            },
            at: 2.5,
            pruneAt: isFullTrack ? 0.84 : 99,
            shedAt: 6.2,
            shedDx: (r() - 0.5) * 32,
            shedRot: (r() - 0.5) * 1.4,
          });

          gardenSpecRef.current = { key: specKey, stems, leaves, roses };
        }

        const spec = gardenSpecRef.current;
        const sec = hwScene.elapsedMs / 1000;
        const handoff = hwScene.phase === 'handoff' ? easeInOutSine(hwScene.handoffProgress) : 0;
        const dormancyPrune =
          isFullTrack && hwScene.chapter === 3
            ? smoothstep(0.8, 0.96, hwScene.trackProgress)
            : 0;
        const openingFade = 1 - handoff * 0.92;
        const breeze = reduced ? 0 : Math.sin(clockSec * 1.05) * 4.5 * (1 - tension * 0.65);

        // Draw delicate cobalt stems using deterministic path length progression
        spec.stems.forEach((stItem, idx) => {
          const growT = clamp01((sec - stItem.start) / stItem.span);
          const pruneT = dormancyPrune > 0 ? dormancyPrune : 0;
          const visibleFrac = clamp01(growT * (1 - pruneT) * openingFade);
          if (visibleFrac <= 0.01) return;
          const animatedPts = stItem.pts.map(
            (pt, pIdx): [number, number] => [pt[0] + breeze * (pIdx / stItem.pts.length) * (idx === 0 ? 1 : 0.7), pt[1]]
          );
          drawTaperedStemRange(g, animatedPts, 0, visibleFrac, ROSE_NOIR.blue, Math.max(1.4, S * 0.026 * stItem.w));
          for (const th of stItem.thorns) {
            if (visibleFrac > th.u) {
              const [tp, ta] = sampleAt(animatedPts, th.u);
              const d = ta + th.s * 2.25;
              strokePts(g, [tp, [tp[0] + Math.cos(d) * S * 0.042, tp[1] + Math.sin(d) * S * 0.042]], ROSE_NOIR.blue, Math.max(1.0, S * 0.018));
            }
          }
        });

        // Draw compound cobalt leaves with black veins
        for (const lf of spec.leaves) {
          const lfScale = spr(Math.max(0, sec - lf.at), 6, 12) * (1 - dormancyPrune) * openingFade;
          if (lfScale > 0.02) {
            drawLeaf(g, lf.x + breeze * 0.45, lf.y, lf.a + breeze * 0.012, lf.L * Math.min(1.05, lfScale), lf.bend, lf.id);
          }
        }

        // Draw crimson rose & single detached falling petal
        for (const rItem of spec.roses) {
          const ageMs = Math.max(-1, (sec - rItem.at) * 1000);
          const roseScale = (1 - dormancyPrune) * openingFade;
          if (ageMs >= 0 && roseScale > 0.02) {
            drawRose(
              g,
              rItem.el.x + breeze,
              rItem.el.y,
              rItem.el.R * roseScale,
              rItem.el.rot + breeze * 0.015,
              rItem.el,
              ageMs,
              null
            );

            // Sparse single detached crimson petal drifting softly into black space
            if (sec > rItem.shedAt && !reduced && dormancyPrune < 0.8) {
              const shedT = clamp01((sec - rItem.shedAt) / 4.2);
              const petalAlpha = Math.sin(shedT * Math.PI) * 0.88 * openingFade;
              if (petalAlpha > 0.02) {
                const px = rItem.el.x + rItem.shedDx * shedT + Math.sin(shedT * 4.5) * 10;
                const py = rItem.el.y + shedT * S * 1.45;
                g.save();
                g.globalAlpha = globalAlpha * petalAlpha;
                g.translate(px, py);
                g.rotate(rItem.shedRot + shedT * 1.1);
                g.fillStyle = ROSE_NOIR.red;
                g.beginPath();
                g.ellipse(0, 0, Math.max(3, S * 0.075), Math.max(2, S * 0.045), 0, 0, Math.PI * 2);
                g.fill();
                g.restore();
              }
            }
          }
        }
      }

      g.globalAlpha = 1;
    },
  });

  return (
    <div className={`fixed inset-0 w-screen h-screen bg-[#030304] overflow-hidden select-none pointer-events-none ${className}`}>
      {/* Subtle Velvet Crimson Stage Illumination */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none select-none"
        style={{
          backgroundImage: [
            'radial-gradient(ellipse 68% 60% at 50% 48%, rgba(162, 12, 22, 0.30) 0%, rgba(92, 6, 12, 0.16) 36%, rgba(42, 3, 7, 0.08) 64%, rgba(3, 3, 4, 0) 88%)',
            'radial-gradient(circle at 86% 84%, rgba(176, 14, 24, 0.18) 0%, rgba(72, 5, 10, 0.07) 26%, transparent 52%)',
            'radial-gradient(circle at 24% 88%, rgba(145, 10, 20, 0.14) 0%, rgba(56, 4, 8, 0.05) 22%, transparent 46%)',
          ].join(', '),
        }}
      />
      {/* Dim Void-meets-Constellation Centered Edge-Feathered Album Artwork */}
      {activeTrack?.albumArt && (
        <div
          ref={coverWrapRef}
          aria-hidden="true"
          style={{ opacity: 0.24, willChange: 'opacity' }}
          className="fixed inset-0 z-0 grid place-items-center pointer-events-none select-none"
        >
          <div
            ref={coverBoxRef}
            style={{ willChange: 'transform' }}
            className="relative flex items-center justify-center w-[min(86vw,78dvh)] h-[min(86vw,78dvh)] max-h-[80%] max-w-[86%] overflow-visible"
          >
            <AnimatePresence mode="wait">
              <motion.img
                key={activeTrack.albumArt}
                src={activeTrack.albumArt}
                alt=""
                draggable={false}
                initial={{ opacity: 0, scale: reducedMotion ? 1 : 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: reducedMotion ? 1 : 1.02 }}
                transition={{ duration: reducedMotion ? 0.12 : 0.55, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 block h-auto w-auto max-h-full max-w-full object-contain filter brightness-[0.76] contrast-[1.12] saturate-[0.78]"
                style={{
                  width: 'min(86vw, 78dvh)',
                  maskImage:
                    'radial-gradient(ellipse 68% 68% at 50% 48%, black 14%, rgba(0, 0, 0, 0.45) 48%, transparent 80%)',
                  WebkitMaskImage:
                    'radial-gradient(ellipse 68% 68% at 50% 48%, black 14%, rgba(0, 0, 0, 0.45) 48%, transparent 80%)',
                }}
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
            </AnimatePresence>
          </div>
        </div>
      )}
      <FloraTakeoverOverlay seed={daily.seed} />
      <canvas ref={canvasRef} className="relative z-10 w-full h-full block" />
    </div>
  );
}

export default TypeGardenTheme;
