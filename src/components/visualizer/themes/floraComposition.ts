/**
 * Flora Composition Controller — Orchestration layer above Type Garden's botanical primitives.
 * Controls visual states (Instrumental/Intro, Lyrical Sparse, Chorus/Peak), deterministic seeds,
 * 20-30% word-coverage hierarchy, Indic diacritic protection, and connected artwork framing.
 */

import type { PredictedMoment } from '@/engine/moments/types';

export type FloraVisualState = 'INSTRUMENTAL_INTRO' | 'LYRICAL_SPARSE' | 'CHORUS_PEAK';

export type FloraMotionPreset =
  | 'Breathe'
  | 'GrowAndWither'
  | 'Typed'
  | 'Gust'
  | 'Reach'
  | 'Scatter'
  | 'Visitor';

export interface FloraMotionProfile {
  state: FloraVisualState;
  preset: FloraMotionPreset;
  coverTargetOpacity: number;
  wordCoverageTarget: number;
  roseScaleMul: number;
  vineLengthMul: number;
  swayAmpMul: number;
  allowTwoLinePeak: boolean;
}

export interface ConnectedFrameNode {
  pts: [number, number][];
  delayMs: number;
  durMs: number;
  width: number;
  alpha?: number;
  leaves: Array<{ u: number; side: -1 | 1; lengthFrac: number }>;
  roseAtEnd?: { scaleFrac: number; delayOffsetMs: number };
}

export function hashCompositionSeed(trackKey: string, lineKey: string, dailySeed: number): number {
  let h = (2166136261 ^ (dailySeed >>> 0)) >>> 0;
  const input = `${trackKey}|${lineKey}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function seededRand(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Detects combining marks, Gurmukhi/Devanagari matras, and Indic script diacritics
 * so stems and blooms avoid obstructing vowel signs.
 */
export function hasProtectedDiacritics(unit: string): boolean {
  if (!unit) return false;
  return /\p{M}/u.test(unit) || /[\u0900-\u097F\u0A00-\u0A7F]/.test(unit);
}

export function resolveFloraVisualState(input: {
  hasActiveLyric: boolean;
  inInstrumentalWorld: boolean;
  timeMs: number;
  moments: readonly PredictedMoment[];
  dropTension: number;
  dropRelease: number;
}): FloraVisualState {
  if (input.inInstrumentalWorld || !input.hasActiveLyric) {
    return 'INSTRUMENTAL_INTRO';
  }

  const inPeakMoment = input.moments.some(
    (m) =>
      input.timeMs >= m.startMs &&
      input.timeMs <= m.endMs &&
      (m.archetype === 'The Hook' || m.archetype === 'The Drop' || m.archetype === 'The Build-Up')
  );

  if (inPeakMoment || input.dropRelease > 0.25 || input.dropTension > 0.58) {
    return 'CHORUS_PEAK';
  }

  return 'LYRICAL_SPARSE';
}

export function getFloraMotionProfile(
  state: FloraVisualState,
  opts: { dropTension: number; dropRelease: number; isLineTransition: boolean }
): FloraMotionProfile {
  if (state === 'INSTRUMENTAL_INTRO') {
    return {
      state,
      preset: opts.dropRelease > 0.25 ? 'Visitor' : 'Breathe',
      coverTargetOpacity: 0.54,
      wordCoverageTarget: 0,
      roseScaleMul: 1.0,
      vineLengthMul: 1.0,
      swayAmpMul: 0.85,
      allowTwoLinePeak: false,
    };
  }

  if (state === 'CHORUS_PEAK') {
    const preset: FloraMotionPreset =
      opts.dropRelease > 0.35
        ? 'Scatter'
        : opts.dropTension > 0.45
          ? 'Reach'
          : opts.isLineTransition
            ? 'Gust'
            : 'Typed';
    return {
      state,
      preset,
      coverTargetOpacity: 0.28,
      wordCoverageTarget: 0.48,
      roseScaleMul: 1.24,
      vineLengthMul: 1.25,
      swayAmpMul: 1.15,
      allowTwoLinePeak: true,
    };
  }

  return {
    state,
    preset: opts.isLineTransition ? 'GrowAndWither' : 'Typed',
    coverTargetOpacity: 0.24,
    wordCoverageTarget: 0.26,
    roseScaleMul: 0.96,
    vineLengthMul: 0.94,
    swayAmpMul: 0.85,
    allowTwoLinePeak: false,
  };
}

/**
 * Selects a balanced subset of word indices (~20-30% in sparse mode, ~50% in peak mode)
 * using a deterministic seed so botanical decoration creates intentional negative space.
 */
export function selectDecoratedWordIndices(
  wordTexts: readonly string[],
  state: FloraVisualState,
  seed: number
): { decoratedWords: Set<number>; heroWordIndex: number } {
  const decoratedWords = new Set<number>();
  if (wordTexts.length === 0 || state === 'INSTRUMENTAL_INTRO') {
    return { decoratedWords, heroWordIndex: -1 };
  }

  const ratio = state === 'CHORUS_PEAK' ? 0.52 : 0.26;
  const targetCount = Math.max(1, Math.min(wordTexts.length, Math.round(wordTexts.length * ratio)));
  const r = seededRand(seed);

  // Score words by length + positional balance (avoid clustering only at index 0)
  const scored = wordTexts.map((text, idx) => ({
    idx,
    score:
      Math.min(10, text.replace(/\s+/g, '').length) * 0.45 +
      r() * 4.5 +
      (idx === wordTexts.length - 1 ? 1.1 : 0),
  }));
  scored.sort((a, b) => b.score - a.score);

  for (const item of scored) {
    if (decoratedWords.size >= targetCount) break;
    // Prefer spacing between decorated words when line has >= 4 words
    if (
      wordTexts.length >= 4 &&
      (decoratedWords.has(item.idx - 1) || decoratedWords.has(item.idx + 1)) &&
      scored.length > targetCount
    ) {
      continue;
    }
    decoratedWords.add(item.idx);
  }

  if (decoratedWords.size === 0) {
    decoratedWords.add(scored[0].idx);
  }

  const heroWordIndex = Array.from(decoratedWords)[0] ?? 0;
  return { decoratedWords, heroWordIndex };
}

/**
 * Builds an asymmetrical, connected living botanical frame around the album artwork
 * for Instrumental / Intro states (no disconnected floating corner blobs).
 */
export function buildConnectedArtworkFrame(
  bx: number,
  by: number,
  boxW: number,
  seed: number
): ConnectedFrameNode[] {
  const r = seededRand(seed ^ 0x51a7b3);
  const half = boxW * 0.5;
  const pad = Math.max(8, boxW * 0.04);
  const strokeW = Math.max(1.2, boxW * 0.0028);

  const makeArc = (
    startAng: number,
    endAng: number,
    radStart: number,
    radEnd: number,
    steps = 18
  ): [number, number][] =>
    Array.from({ length: steps }, (_, i) => {
      const t = i / (steps - 1);
      const a = startAng + (endAng - startAng) * t;
      const wave = Math.sin(t * Math.PI * 2 + r() * 0.2) * pad * 0.45;
      const rad = radStart + (radEnd - radStart) * t + wave;
      return [bx + Math.cos(a) * rad, by + Math.sin(a) * rad];
    });

  // Primary sweeping stem: lower-left wrapping up along left edge toward top-left
  const primaryPts = makeArc(Math.PI * 0.88, -Math.PI * 0.58, half + pad * 0.4, half + pad * 1.15, 22);
  // Connected lateral branch sprouting from primary stem out toward top-right corner
  const branchOrigin = primaryPts[Math.floor(primaryPts.length * 0.72)];
  const branchPts: [number, number][] = Array.from({ length: 12 }, (_, i) => {
    const t = i / 11;
    return [
      branchOrigin[0] + t * (boxW * 0.34),
      branchOrigin[1] - Math.sin(t * Math.PI) * pad * 1.8 - t * pad * 0.4,
    ];
  });

  // Counter-balancing stem: right edge wrapping downward toward lower-right
  const secondaryPts = makeArc(-Math.PI * 0.12, Math.PI * 0.52, half + pad * 0.5, half + pad * 1.05, 18);

  return [
    {
      pts: primaryPts,
      delayMs: 60,
      durMs: 620,
      width: strokeW * 1.1,
      leaves: [
        { u: 0.28, side: -1, lengthFrac: 0.062 },
        { u: 0.56, side: 1, lengthFrac: 0.056 },
      ],
      roseAtEnd: { scaleFrac: 0.058, delayOffsetMs: 420 },
    },
    {
      pts: branchPts,
      delayMs: 360,
      durMs: 420,
      width: strokeW * 0.82,
      leaves: [{ u: 0.52, side: 1, lengthFrac: 0.048 }],
      roseAtEnd: { scaleFrac: 0.038, delayOffsetMs: 280 },
    },
    {
      pts: secondaryPts,
      delayMs: 180,
      durMs: 560,
      width: strokeW * 0.95,
      leaves: [
        { u: 0.35, side: 1, lengthFrac: 0.058 },
        { u: 0.72, side: -1, lengthFrac: 0.05 },
      ],
      roseAtEnd: { scaleFrac: 0.048, delayOffsetMs: 360 },
    },
  ];
}

// Gatekeep's engraved artwork uses deeper colors than the lyric illustrations.
export const FLORA_PALETTE = {
  bg: '#030304',
  roseShadow: '#350306',
  roseMid: '#850910',
  roseHighlight: '#C41620',
  vineShadow: '#0D1536',
  vineMuted: '#1B2F7D',
  vineHighlight: '#2B48B8',
  text: '#F5F2EE',
} as const;

export type RoseVariant = 'full' | 'half' | 'bud';
export type BotanicalDepth = 'recessed' | 'main' | 'foreground';

export interface SvgVineSpec {
  id: string;
  root: [number, number];
  d: string;
  taperedD: string;
  tendrils: Array<{ d: string; len: number; delayMs: number }>;
  lengthEstimate: number;
  width: number;
  delayMs: number;
  durMs: number;
  layer: 'bg' | 'fg';
  depth: BotanicalDepth;
  leaves: Array<{ x: number; y: number; angleDeg: number; scale: number; delayMs: number; dark?: boolean }>;
  rose?: {
    x: number;
    y: number;
    radius: number;
    stemAngleDeg: number;
    rotDeg: number;
    delayMs: number;
    variant: RoseVariant;
  };
}
export interface HudRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

function cubicAt(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number
): { x: number; y: number; angleDeg: number } {
  const u = 1 - t;
  const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
  const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
  const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]);
  const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]);
  return { x, y, angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI };
}

function buildTaperedStemOutline(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  wStart: number,
  wEnd: number
): string {
  const steps = 18;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = cubicAt(p0, p1, p2, p3, t);
    const rad = (pt.angleDeg * Math.PI) / 180;
    const nx = -Math.sin(rad);
    const ny = Math.cos(rad);
    const half = (wStart + (wEnd - wStart) * Math.pow(t, 0.85)) * 0.5;
    left.push([pt.x + nx * half, pt.y + ny * half]);
    right.push([pt.x - nx * half, pt.y - ny * half]);
  }
  const all = [...left, ...right.reverse()];
  return (
    all.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + ' Z'
  );
}

function buildCurlingTendril(
  originX: number,
  originY: number,
  baseAngleDeg: number,
  reach: number,
  sign: -1 | 1
): { d: string; len: number } {
  const pts: string[] = [];
  const steps = 16;
  const a0 = (baseAngleDeg * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = a0 + sign * t * t * Math.PI * 2.15;
    const r = reach * t * (1 - t * 0.35);
    const x = originX + Math.cos(theta) * r * 0.8 + Math.cos(a0) * reach * t * 0.65;
    const y = originY + Math.sin(theta) * r * 0.8 + Math.sin(a0) * reach * t * 0.65;
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return { d: pts.join(' '), len: Math.round(reach * 2.4) };
}

function makeSvgVine(
  id: string,
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  opts: {
    width: number;
    tipWidth?: number;
    delayMs: number;
    durMs: number;
    layer: 'bg' | 'fg';
    depth: BotanicalDepth;
    leafStops: Array<{ t: number; side: -1 | 1; scale: number; dark?: boolean }>;
    tendrilStops?: Array<{ t: number; side: -1 | 1; reach: number; delayOffsetMs: number }>;
    rose?: { radius: number; rotDeg: number; variant: RoseVariant };
  }
): SvgVineSpec {
  const d = `M ${p0[0].toFixed(1)} ${p0[1].toFixed(1)} C ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}, ${p3[0].toFixed(1)} ${p3[1].toFixed(1)}`;
  const taperedD = buildTaperedStemOutline(p0, p1, p2, p3, opts.width, opts.tipWidth ?? 0.55);
  const len = Math.round(
    Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) +
      Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) +
      Math.hypot(p3[0] - p2[0], p3[1] - p2[1])
  );
  const leaves = opts.leafStops.map((ls) => {
    const pt = cubicAt(p0, p1, p2, p3, ls.t);
    return {
      x: pt.x,
      y: pt.y,
      angleDeg: pt.angleDeg + ls.side * 40,
      scale: ls.scale,
      delayMs: opts.delayMs + Math.round(opts.durMs * ls.t),
      dark: ls.dark,
    };
  });
  const tendrils = (opts.tendrilStops ?? []).map((ts) => {
    const pt = cubicAt(p0, p1, p2, p3, ts.t);
    const built = buildCurlingTendril(pt.x, pt.y, pt.angleDeg + ts.side * 32, ts.reach, ts.side);
    return {
      d: built.d,
      len: built.len,
      delayMs: opts.delayMs + ts.delayOffsetMs,
    };
  });
  const rose = opts.rose
    ? {
        x: p3[0],
        y: p3[1],
        stemAngleDeg: cubicAt(p0, p1, p2, p3, 1).angleDeg,
        radius: opts.rose.radius,
        rotDeg: opts.rose.rotDeg,
        delayMs: opts.delayMs + opts.durMs,
        variant: opts.rose.variant,
      }
    : undefined;
  return {
    id,
    root: p0,
    d,
    taperedD,
    tendrils,
    lengthEstimate: Math.max(80, len),
    width: opts.width,
    delayMs: opts.delayMs,
    durMs: opts.durMs,
    layer: opts.layer,
    depth: opts.depth,
    leaves,
    rose,
  };
}

/**
 * Each vine begins on a real control. Coordinates can be viewport-relative
 * or local to that control's SVG. Never invent a position for a missing HUD.
 */
export function buildSvgTakeoverScene(
  W: number,
  H: number,
  rects: { dock?: HudRect | null; topPill?: HudRect | null; upNext?: HudRect | null; logo?: HudRect | null },
  seed: number
): SvgVineSpec[] {
  const rand = seededRand(seed);
  const vines: SvgVineSpec[] = [];
  const small = W < 640 || H < 480;
  const dock = rects.dock;
  if (dock && dock.width > 120) {
    const { left, right, top, bottom, width } = dock;
    const tight = W - width < 200 || small;
    const rise = small ? 51 : 68;
    vines.push(makeSvgVine('dock-rose',
      [left + 6, top + 6], [left - 6, top - 14],
      [left + (tight ? 6 : -66), top - 18], [left + (tight ? 26 : -56), top - rise], {
        width: 2.5, layer: 'fg', depth: 'foreground', delayMs: 30, durMs: 570,
        leafStops: [
          { t: 0.42, side: 1, scale: tight ? 0.6 : 0.85 },
          { t: 0.62, side: -1, scale: tight ? 0.46 : 0.78 },
        ],
        rose: { radius: tight ? 17 : 25, rotDeg: -16 + rand() * 12, variant: 'full' },
      }));
    if (!tight) {
      vines.push(makeSvgVine('dock-trail',
        [left + 5, bottom - 6], [left - 33, bottom - 8],
        [left - 4, top - 16], [left - 80, top + 3], {
          width: 1.8, layer: 'bg', depth: 'main', delayMs: 145, durMs: 580,
          tendrilStops: [{ t: 0.52, side: -1, reach: 14, delayOffsetMs: 360 }],
          leafStops: [{ t: 0.43, side: -1, scale: 0.74 }, { t: 0.78, side: -1, scale: 0.62 }],
          rose: { radius: 12, rotDeg: -26, variant: 'bud' },
        }));
    }
    // Up Next can occupy 240px plus its right inset from the lg breakpoint.
    // Curl inward until the full card and the sprig both fit beside the dock.
    const inward = tight || (W >= 1024 && (W - width) / 2 < 340);
    vines.push(makeSvgVine('dock-sprig',
      [right - 6, top + 6], [right + 4, top - 10],
      [right - (inward ? 24 : -38), top - 12], [right - (inward ? 22 : -38), top - rise * 0.7], {
        width: 1.9, layer: 'bg', depth: 'main', delayMs: 160, durMs: 500,
        leafStops: [{ t: 0.54, side: -1, scale: 0.62 }, { t: 0.82, side: 1, scale: 0.54 }],
        rose: { radius: tight ? 11 : 15, rotDeg: 18, variant: 'half' },
      }));
  }

  if (rects.upNext && !small) {
    const { right, top, width } = rects.upNext;
    vines.push(makeSvgVine('queue-arch',
      [right - 5, top + 7], [right + 5, top - 26],
      [right - width * 0.32, top - 15], [right - width * 0.52, top - 56], {
        width: 2.35, layer: 'fg', depth: 'foreground', delayMs: 100, durMs: 620,
        leafStops: [{ t: 0.34, side: 1, scale: 0.75 }, { t: 0.63, side: -1, scale: 0.68 }],
        rose: { radius: 25, rotDeg: 12, variant: 'full' },
      }));
  }

  // At 640px both the navigation and the Account button expand.
  const headerGutter = rects.topPill ? (W - rects.topPill.width) / 2 : 0;
  if (rects.topPill && rects.topPill.width > 60 && headerGutter >= (W < 640 ? 96 : 200)) {
    const { left, right, bottom } = rects.topPill;
    const reach = small ? 28 : 47;
    vines.push(makeSvgVine('nav-curl',
      [right - 10, bottom - 3], [right + 3, bottom + 6],
      [right + reach * 0.84, bottom + 3], [right + reach, bottom - 12], {
        width: 1.9, layer: 'fg', depth: 'main', delayMs: 70, durMs: 440,
        leafStops: [{ t: 0.47, side: -1, scale: small ? 0.38 : 0.53 }],
        rose: { radius: small ? 10 : 15, rotDeg: 14, variant: 'half' },
      }));
    if (!small && W >= 800) {
      vines.push(makeSvgVine('nav-bud',
        [left + 10, bottom - 3], [left - 4, bottom + 6],
        [left - 44, bottom + 5], [left - 52, bottom - 10], {
          width: 1.7, layer: 'bg', depth: 'main', delayMs: 180, durMs: 420,
          leafStops: [{ t: 0.48, side: 1, scale: 0.52 }],
          rose: { radius: 11, rotDeg: -15, variant: 'bud' },
        }));
    }
  }

  if (rects.logo && rects.logo.width > 20) {
    const { left, right, bottom } = rects.logo;
    vines.push(makeSvgVine('logo-underline',
      [left + 3, bottom - 1], [left + 24, bottom + 12],
      [right - 28, bottom + 1], [right - (small ? 21 : 2), bottom + 13], {
        width: 1.6, layer: 'bg', depth: 'main', delayMs: 0, durMs: 480,
        leafStops: [{ t: 0.34, side: 1, scale: small ? 0.42 : 0.53 }],
        rose: { radius: small ? 9 : 13, rotDeg: 7, variant: 'bud' },
      }));
  }
  return vines;
}

/**
 * Generates organic Type Garden vines that creep across the edges and corners of live
 * HUD elements (Player Dock, Top Capsule, Up Next card) like nature reclaiming architecture.
 */
export function buildHudOvergrowth(
  rects: { dock?: HudRect | null; topPill?: HudRect | null; upNext?: HudRect | null },
  seed: number
): ConnectedFrameNode[] {
  const r = seededRand(seed ^ 0x4f1a8c2b);
  const nodes: ConnectedFrameNode[] = [];
  const curve = (
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    p3: [number, number],
    steps = 18
  ): [number, number][] =>
    Array.from({ length: steps }, (_, i) => {
      const t = i / (steps - 1);
      const u = 1 - t;
      return [
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ];
    });

  if (rects.dock && rects.dock.width > 120) {
    const d = rects.dock;
    // Left creeping vine climbing from bottom edge across the dock's left corner & top lip
    nodes.push({
      pts: curve(
        [d.left - 22, d.bottom + 18],
        [d.left - 4, d.bottom - 6],
        [d.left + 8, d.top - 4],
        [d.left + Math.min(86, d.width * 0.16), d.top + 1]
      ),
      delayMs: 120,
      durMs: 820,
      width: 1.85,
      leaves: [
        { u: 0.36, side: -1, lengthFrac: 0.042 },
        { u: 0.65, side: 1, lengthFrac: 0.038 },
        { u: 0.88, side: -1, lengthFrac: 0.032 },
      ],
      roseAtEnd: { scaleFrac: 0.022, delayOffsetMs: 520 },
    });

    // Right creeping vine wrapping around the dock's right shoulder
    nodes.push({
      pts: curve(
        [d.right + 20, d.bottom + 16],
        [d.right + 6, d.bottom - 10],
        [d.right - 6, d.top - 4],
        [d.right - Math.min(72, d.width * 0.14), d.top + 2]
      ),
      delayMs: 260,
      durMs: 860,
      width: 1.9,
      leaves: [
        { u: 0.32, side: 1, lengthFrac: 0.044 },
        { u: 0.6, side: -1, lengthFrac: 0.04 },
        { u: 0.84, side: 1, lengthFrac: 0.034 },
      ],
      roseAtEnd: { scaleFrac: 0.028 + r() * 0.005, delayOffsetMs: 560 },
    });
  }

  if (rects.topPill && rects.topPill.width > 80) {
    const p = rects.topPill;
    const safeTopY = Math.max(14, p.top + 6);
    // Delicate ivy tendrils flanking the top FLORA capsule without clipping above viewport
    nodes.push({
      pts: curve(
        [p.left + 12, safeTopY],
        [p.left - 12, p.top + 10],
        [p.left - 14, p.bottom + 5],
        [p.left + 18, p.bottom + 3]
      ),
      delayMs: 380,
      durMs: 680,
      width: 1.45,
      leaves: [
        { u: 0.4, side: -1, lengthFrac: 0.03 },
        { u: 0.72, side: 1, lengthFrac: 0.028 },
      ],
    });
    nodes.push({
      pts: curve(
        [p.right - 14, safeTopY],
        [p.right + 14, p.top + 10],
        [p.right + 12, p.bottom + 6],
        [p.right - 16, p.bottom + 4]
      ),
      delayMs: 460,
      durMs: 700,
      width: 1.45,
      leaves: [
        { u: 0.38, side: 1, lengthFrac: 0.03 },
        { u: 0.75, side: -1, lengthFrac: 0.028 },
      ],
      roseAtEnd: { scaleFrac: 0.018, delayOffsetMs: 460 },
    });
  }

  if (rects.upNext && rects.upNext.width > 80) {
    const u = rects.upNext;
    // Climbing stem overtaking the Up Next bento card's upper-left and right edge
    nodes.push({
      pts: curve(
        [u.left - 14, u.bottom + 16],
        [u.left - 4, u.top + u.height * 0.45],
        [u.left + 2, u.top - 4],
        [u.left + Math.min(54, u.width * 0.32), u.top + 1]
      ),
      delayMs: 340,
      durMs: 780,
      width: 1.7,
      leaves: [
        { u: 0.35, side: -1, lengthFrac: 0.036 },
        { u: 0.68, side: 1, lengthFrac: 0.034 },
      ],
      roseAtEnd: { scaleFrac: 0.024, delayOffsetMs: 500 },
    });
  }

  return nodes;
}

export function buildViewportCornerGarden(
  W: number,
  H: number,
  seed: number
): ConnectedFrameNode[] {
  const r = seededRand(seed ^ 0x9e3779b9);
  const unit = Math.min(W, H);
  const strokeW = Math.max(1.2, unit * 0.0024);
  const curve = (
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    p3: [number, number],
    steps = 22
  ): [number, number][] =>
    Array.from({ length: steps }, (_, i) => {
      const t = i / (steps - 1);
      const u = 1 - t;
      return [
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ];
    });

  // Tight 4-corner editorial framing hugging viewport edges (clears GATEKEEP. logo, top pills, and center cover)
  const tlBranch = curve(
    [0, Math.max(105, H * 0.16)],
    [W * 0.06, Math.max(98, H * 0.14)],
    [W * 0.14, Math.max(82, H * 0.11)],
    [W * 0.22, Math.max(68, H * 0.08)]
  );
  const leftEdge = curve(
    [0, H * 0.22],
    [W * 0.035, H * 0.26],
    [W * 0.055, H * 0.31],
    [W * 0.042, H * 0.37]
  );
  const blEdge = curve(
    [0, H * 0.90],
    [W * 0.045, H * 0.86],
    [W * 0.085, H * 0.82],
    [W * 0.125, H * 0.85]
  );
  const trEdge = curve(
    [W, Math.max(92, H * 0.14)],
    [W * 0.92, Math.max(96, H * 0.14)],
    [W * 0.85, H * 0.18],
    [W * 0.80, H * 0.23]
  );
  const brHero = curve(
    [W * 0.72, H],
    [W * 0.77, H * 0.89],
    [W * 0.83, H * 0.79],
    [W * 0.89, H * 0.72]
  );
  const brTendril = curve(
    [W, H * 0.76],
    [W * 0.94, H * 0.74],
    [W * 0.88, H * 0.77],
    [W * 0.82, H * 0.82]
  );

  return [
    {
      pts: tlBranch,
      delayMs: 40,
      durMs: 520,
      width: strokeW * 0.95,
      leaves: [
        { u: 0.35, side: 1, lengthFrac: 0.046 },
        { u: 0.7, side: -1, lengthFrac: 0.042 },
      ],
      roseAtEnd: { scaleFrac: 0.032, delayOffsetMs: 320 },
    },
    {
      pts: leftEdge,
      delayMs: 80,
      durMs: 520,
      width: strokeW,
      leaves: [
        { u: 0.4, side: 1, lengthFrac: 0.048 },
        { u: 0.72, side: -1, lengthFrac: 0.044 },
      ],
      roseAtEnd: { scaleFrac: 0.05 + r() * 0.008, delayOffsetMs: 340 },
    },
    {
      pts: blEdge,
      delayMs: 120,
      durMs: 520,
      width: strokeW * 0.9,
      leaves: [
        { u: 0.35, side: -1, lengthFrac: 0.044 },
        { u: 0.68, side: 1, lengthFrac: 0.04 },
      ],
      roseAtEnd: { scaleFrac: 0.032, delayOffsetMs: 320 },
    },
    {
      pts: trEdge,
      delayMs: 120,
      durMs: 520,
      width: strokeW * 0.9,
      leaves: [
        { u: 0.38, side: 1, lengthFrac: 0.044 },
        { u: 0.72, side: -1, lengthFrac: 0.04 },
      ],
      roseAtEnd: { scaleFrac: 0.036, delayOffsetMs: 320 },
    },
    {
      pts: brHero,
      delayMs: 60,
      durMs: 580,
      width: strokeW * 1.15,
      leaves: [
        { u: 0.32, side: -1, lengthFrac: 0.058 },
        { u: 0.56, side: 1, lengthFrac: 0.06 },
        { u: 0.8, side: -1, lengthFrac: 0.05 },
      ],
      roseAtEnd: { scaleFrac: 0.068, delayOffsetMs: 360 },
    },
    {
      pts: brTendril,
      delayMs: 180,
      durMs: 480,
      width: strokeW * 0.8,
      alpha: 0.72,
      leaves: [{ u: 0.48, side: -1, lengthFrac: 0.042 }],
    },
  ];
}
