/**
 * VANDAL — Monochrome Xerox, Bone Paper & Weaponized Hot-Pink Screenprint Engine.
 * Strict 3-ink punk zine palette: Toner Black + Aged Bone + Fluorescent Hot Pink.
 * Pure TypeScript / Canvas2D math with zero React or playback side effects.
 */

export const VANDAL_INK = {
  black: '#0A0A0C',
  charcoal: '#141418',
  bone: '#EDE8DD',
  boneMuted: '#C9C2B3',
  pink: '#FF1683',
  pinkHot: '#FF2D91',
  pinkDark: '#9D004C',
} as const;

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'is', 'it', 'i', 'my', 'me',
  'we', 'us', 'be', 'do', 'so', 'no', 'or', 'by', 'up', 'if', 'and', 'but',
  'for', 'not', 'you', 'your', 'that', 'this', 'with', 'from', 'have', 'just',
  'like', 'im', "i'm", 'oh', 'uh', 'ya', 'yeah', 'got', 'get', 'was', 'are',
]);

/** Pick the single most impactful keyword in a lyric line for giant poster treatment. */
export function pickHeroWordIndex(words: string[]): number {
  if (words.length === 0) return -1;
  if (words.length === 1) return 0;
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < words.length; i++) {
    const clean = words[i].toLowerCase().replace(/[^a-z0-9']/g, '');
    if (!clean) continue;
    const isStop = STOP_WORDS.has(clean);
    // Favor substantive longer words, slightly favoring mid-line anchor balance
    const posBonus = i > 0 && i < words.length - 1 ? 0.6 : 0;
    const score = clean.length * (isStop ? 0.35 : 1.15) + posBonus;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export interface CutoutWordStyle {
  fontFamily: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  textTransform: 'uppercase' | 'lowercase' | 'none';
  kind: 'hero' | 'bone' | 'redacted' | 'hollow';
  bg: string;
  fg: string;
  activeBg: string;
  activeFg: string;
  borderColor: string;
  rotationDeg: number;
  offsetYPx: number;
  scale: number;
  clipPath: string;
  shadowX: number;
  shadowY: number;
  hasTapeTab: boolean;
  tapeAngleDeg: number;
  isHero: boolean;
}

const FONT_VOICES = [
  { family: '"Archivo", "Arial Black", sans-serif', weight: 900, style: 'italic' as const, scale: 1.03 },
  { family: '"Bowlby One SC", "Archivo", Impact, sans-serif', weight: 400, style: 'normal' as const, scale: 0.94 },
  { family: '"Playfair Display", Georgia, serif', weight: 700, style: 'italic' as const, scale: 1.08 },
  { family: '"Special Elite", "Courier Prime", monospace', weight: 400, style: 'normal' as const, scale: 0.96 },
  { family: '"Permanent Marker", "Archivo", cursive', weight: 400, style: 'normal' as const, scale: 0.98 },
  { family: '"Space Mono", monospace', weight: 700, style: 'normal' as const, scale: 0.86 },
] as const;

const NON_LATIN_RE = /[\u0600-\u06FF\u0900-\u0DFF\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;

export function hasNonLatinScript(text: string): boolean {
  return NON_LATIN_RE.test(text);
}

/** Generate a rough hand-torn paper polygon clip-path. */
export function buildTornClipPath(rand: () => number, jitterPct = 2.8): string {
  const r = (mul = 1) => (rand() * jitterPct * mul).toFixed(1);
  return `polygon(${r(0.9)}% ${r(1.5)}%, ${(28 + rand() * 44).toFixed(1)}% ${r(0.8)}%, ${(100 - rand() * jitterPct * 1.1).toFixed(1)}% ${r(1.6)}%, ${(100 - rand() * jitterPct * 0.8).toFixed(1)}% ${(32 + rand() * 36).toFixed(1)}%, ${(100 - rand() * jitterPct * 1.2).toFixed(1)}% ${(100 - rand() * jitterPct * 1.5).toFixed(1)}%, ${(28 + rand() * 44).toFixed(1)}% ${(100 - rand() * jitterPct * 0.9).toFixed(1)}%, ${r(1.2)}% ${(100 - rand() * jitterPct * 1.4).toFixed(1)}%, ${r(0.8)}% ${(30 + rand() * 40).toFixed(1)}%)`;
}

/** Deterministic monochrome + single hot-pink editorial cutout styling per word. */
export function buildCutoutWordStyle(
  trackSeed: string,
  lineIndex: number,
  wordIndex: number,
  totalWords: number,
  wordText: string,
  heroIndex: number
): CutoutWordStyle {
  const rand = mulberry32(hashString(`${trackSeed}|${lineIndex}|${wordIndex}|${wordText}`));
  const isHero = wordIndex === heroIndex;
  const nonLatin = hasNonLatinScript(wordText);
  const voice = nonLatin
    ? { family: 'var(--font-sans), "Inter", sans-serif', weight: 900, style: 'normal' as const, scale: 0.98 }
    : isHero
      ? FONT_VOICES[(Math.floor(rand() * 2) === 0 ? 0 : 1)] // Massive display voice for hero
      : FONT_VOICES[(Math.floor(rand() * FONT_VOICES.length) + wordIndex) % FONT_VOICES.length];

  const crowding = totalWords >= 9 ? 0.55 : totalWords >= 6 ? 0.78 : 1;
  const maxAngle = (isHero ? 3.2 : wordText.length >= 8 ? 2.6 : 4.8) * crowding;
  const rotationDeg = (rand() * 2 - 1) * maxAngle;
  const offsetYPx = (rand() * 2 - 1) * (isHero ? 4 : totalWords >= 8 ? 4 : 7);

  // Strict 3-ink editorial distribution: bone paper, redacted black, hollow outline — pink reserved for LIVE accent!
  const roll = rand();
  const kind: CutoutWordStyle['kind'] = isHero
    ? 'hero'
    : roll < 0.44
      ? 'bone'
      : roll < 0.84
        ? 'redacted'
        : 'hollow';

  const textTransform = nonLatin
    ? 'none'
    : isHero
      ? 'uppercase'
      : roll < 0.62
        ? 'uppercase'
        : roll < 0.84
          ? 'none'
          : 'lowercase';

  const palette =
    kind === 'hero'
      ? { bg: 'transparent', fg: VANDAL_INK.bone, activeBg: VANDAL_INK.pink, activeFg: VANDAL_INK.black, border: 'transparent' }
      : kind === 'bone'
        ? { bg: VANDAL_INK.bone, fg: VANDAL_INK.black, activeBg: VANDAL_INK.pink, activeFg: VANDAL_INK.black, border: VANDAL_INK.black }
        : kind === 'redacted'
          ? { bg: VANDAL_INK.black, fg: VANDAL_INK.bone, activeBg: VANDAL_INK.pink, activeFg: VANDAL_INK.bone, border: VANDAL_INK.boneMuted }
          : { bg: 'transparent', fg: VANDAL_INK.bone, activeBg: VANDAL_INK.bone, activeFg: VANDAL_INK.black, border: VANDAL_INK.bone };

  const baseScale = isHero
    ? 1.0
    : (0.88 + rand() * 0.12) * voice.scale;

  return {
    fontFamily: voice.family,
    fontWeight: voice.weight,
    fontStyle: voice.style,
    textTransform,
    kind,
    bg: palette.bg,
    fg: palette.fg,
    activeBg: palette.activeBg,
    activeFg: palette.activeFg,
    borderColor: palette.border,
    rotationDeg,
    offsetYPx,
    scale: baseScale,
    clipPath: buildTornClipPath(rand, isHero ? 2.2 : 2.9),
    shadowX: isHero ? 6 : 3 + Math.round(rand() * 2),
    shadowY: isHero ? 6 : 3 + Math.round(rand() * 2),
    hasTapeTab: !isHero && kind === 'bone' && rand() < 0.28,
    tapeAngleDeg: (rand() * 2 - 1) * 16,
    isHero,
  };
}

export function buildBarcodeBars(seedText: string, count = 30): Array<{ x: number; w: number }> {
  const rand = mulberry32(hashString(seedText || 'vandal-press'));
  const bars: Array<{ x: number; w: number }> = [];
  let x = 0;
  for (let i = 0; i < count; i++) {
    const w = i === 0 || i === count - 1 ? 2.4 : rand() > 0.65 ? 2.1 : rand() > 0.3 ? 1.2 : 0.7;
    bars.push({ x, w });
    x += w + (rand() > 0.55 ? 2.0 : 1.1);
  }
  return bars;
}

export function formatIssueCode(seedText: string): string {
  const num = 1000 + (hashString(seedText || 'vandal-press') % 9000);
  return `NO.${num}`;
}

export function formatPunkTime(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// =========================================================================
// HARD-EDGED INK, DRY-BRUSH SLASH, SPRAY STROKE & DRIP CANVAS ENGINE
// (Zero blurry airbrush gradients — crisp screenprint / xerox ink only!)
// =========================================================================

export type StampKind = 'cross' | 'star' | 'target' | 'slash' | 'word';

export const RANDOM_STAMP_WORDS = [
  'RAW',
  'LOUD',
  'STAR',
  'COPY',
  'BURN',
  'NOISE',
  'SIDE A',
  'BOOTLEG',
  'NO SKIP',
  'PROOF',
] as const;

export const RANDOM_MARGIN_NOTES = [
  'TURN IT UP ↑',
  'NO SKIP!!',
  'PRINT THIS',
  'RAW CUT // 01',
  'CHECK PROOF',
  'LOUD AS HELL',
  'SIDE A ONLY',
  'DO NOT CROP',
] as const;

export function pickRandomNote(seed: string, salt: number): string {
  const idx = hashString(`${seed}|note|${salt}`) % RANDOM_MARGIN_NOTES.length;
  return RANDOM_MARGIN_NOTES[idx];
}

export interface InkBlot {
  x: number;
  y: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  rotation: number;
  poly: Array<{ x: number; y: number }>; // Pre-computed crisp organic blot vertices
  flecks: Array<{ dx: number; dy: number; r: number; sx: number }>;
  stamp?: StampKind;
  stampWord?: string;
  stampSize: number;
  isUser: boolean;
}

export interface BrushSlash {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  bristles: Array<{ offset: number; alpha: number; dashLen: number }>;
  life: number;
  maxLife: number;
}

export interface SprayNode {
  x: number;
  y: number;
  r: number;
  color: string;
  alpha: number;
  specks: Array<{ dx: number; dy: number; r: number }>;
  life: number;
  maxLife: number;
}

export interface InkDrip {
  x: number;
  y: number;
  vy: number;
  length: number;
  maxLength: number;
  width: number;
  color: string;
  alpha: number;
  wobble: number;
}

export interface TearShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  rot: number;
  vrot: number;
  kind: 'shard' | 'star' | 'line';
}

export interface VandalInkState {
  blots: InkBlot[];
  slashes: BrushSlash[];
  sprayNodes: SprayNode[];
  drips: InkDrip[];
  shards: TearShard[];
  negSliceLife: number; // Brief B&W/pink xerox negative flash on heavy drops
  negSliceY: number;
  negSliceH: number;
  negSliceAngle: number;
  seed: number;
}

export function createVandalInkState(): VandalInkState {
  return {
    blots: [],
    slashes: [],
    sprayNodes: [],
    drips: [],
    shards: [],
    negSliceLife: 0,
    negSliceY: 0.4,
    negSliceH: 0.2,
    negSliceAngle: -0.06,
    seed: 909,
  };
}

function nextRand(state: VandalInkState): () => number {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return mulberry32(state.seed);
}

/** Build a sharp-edged organic ink blot polygon (no soft radial blobs!). */
function makeInkPolygon(rand: () => number, radius: number, lobes = 16): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const spike = rand() > 0.7 ? 1.25 + rand() * 0.65 : 0.42 + rand() * 0.55;
    pts.push({ x: Math.cos(a) * radius * spike, y: Math.sin(a) * radius * spike });
  }
  return pts;
}

const STAMP_CYCLE: StampKind[] = ['cross', 'star', 'target', 'slash', 'word'];

/** Stamp a hard-edged ink blot with sharp flicked flecks and viscous vertical drips. */
export function spawnInkBlot(
  state: VandalInkState,
  x: number,
  y: number,
  color: string,
  options: {
    radius?: number;
    dripCount?: number;
    includeStamp?: boolean;
    isUser?: boolean;
    maxBlots?: number;
    maxDrips?: number;
    lifeSec?: number;
  } = {}
): void {
  const rand = nextRand(state);
  const radius = options.radius ?? 18 + rand() * 20;
  const maxBlots = options.maxBlots ?? 24;
  const maxDrips = options.maxDrips ?? 40;
  const fleckCount = 10 + Math.floor(rand() * 14);
  const flecks: InkBlot['flecks'] = [];
  for (let i = 0; i < fleckCount; i++) {
    const a = rand() * Math.PI * 2;
    const d = radius * (0.9 + rand() * 2.1);
    flecks.push({
      dx: Math.cos(a) * d,
      dy: Math.sin(a) * d,
      r: 1.0 + rand() * (rand() > 0.8 ? 4.4 : 2.2),
      sx: 1 + rand() * 1.6,
    });
  }

  const pickedStamp = options.includeStamp
    ? STAMP_CYCLE[Math.floor(rand() * STAMP_CYCLE.length)]
    : undefined;
  state.blots.push({
    x,
    y,
    color,
    alpha: options.isUser ? 0.96 : 0.84,
    life: 0,
    maxLife: options.lifeSec ?? (options.isUser ? 34 : 9),
    rotation: rand() * Math.PI * 2,
    poly: makeInkPolygon(rand, radius * 0.65, 18),
    flecks,
    stamp: pickedStamp,
    stampWord: pickedStamp === 'word' ? RANDOM_STAMP_WORDS[Math.floor(rand() * RANDOM_STAMP_WORDS.length)] : undefined,
    stampSize: radius * 1.15,
    isUser: Boolean(options.isUser),
  });

  if (state.blots.length > maxBlots) {
    const idx = state.blots.findIndex((b) => !b.isUser);
    state.blots.splice(idx >= 0 ? idx : 0, 1);
  }

  const drips = options.dripCount ?? 3;
  for (let i = 0; i < drips; i++) {
    state.drips.push({
      x: x + (rand() * 2 - 1) * radius * 0.62,
      y: y + rand() * radius * 0.3,
      vy: 18 + rand() * 44,
      length: 4 + rand() * 8,
      maxLength: 38 + rand() * 145,
      width: 1.8 + rand() * 3.4,
      color,
      alpha: options.isUser ? 0.96 : 0.82,
      wobble: rand() * Math.PI * 2,
    });
  }
  if (state.drips.length > maxDrips) {
    state.drips.splice(0, state.drips.length - maxDrips);
  }
}

/** Add a live freehand aerosol spray node (for dragging on the wall!). */
export function spawnSprayStrokeNode(
  state: VandalInkState,
  x: number,
  y: number,
  color: string,
  radius: number,
  allowDrip: boolean,
  maxNodes = 260,
  maxDrips = 58
): void {
  const rand = nextRand(state);
  const specks: SprayNode['specks'] = [];
  const count = 9 + Math.floor(rand() * 8);
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.pow(rand(), 0.72) * radius;
    specks.push({
      dx: Math.cos(a) * d,
      dy: Math.sin(a) * d,
      r: 0.9 + rand() * 2.6,
    });
  }

  state.sprayNodes.push({
    x,
    y,
    r: radius,
    color,
    alpha: 0.92,
    specks,
    life: 0,
    maxLife: 32,
  });

  if (state.sprayNodes.length > maxNodes) {
    state.sprayNodes.shift();
  }

  if (allowDrip && rand() < 0.24) {
    state.drips.push({
      x: x + (rand() * 2 - 1) * radius * 0.45,
      y,
      vy: 20 + rand() * 36,
      length: 3,
      maxLength: 28 + rand() * 110,
      width: 1.8 + rand() * 2.8,
      color,
      alpha: 0.92,
      wobble: rand() * Math.PI * 2,
    });
    if (state.drips.length > maxDrips) state.drips.splice(0, state.drips.length - maxDrips);
  }
}

/** Spawn a raw multi-bristle dry-brush marker slash across coordinates. */
export function spawnDryBrushSlash(
  state: VandalInkState,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width = 16,
  lifeSec = 6.5
): void {
  const rand = nextRand(state);
  const count = 7;
  const bristles: BrushSlash['bristles'] = [];
  for (let i = 0; i < count; i++) {
    bristles.push({
      offset: ((i / (count - 1)) - 0.5) * width,
      alpha: 0.45 + rand() * 0.55,
      dashLen: 0.72 + rand() * 0.28,
    });
  }
  state.slashes.push({ x1, y1, x2, y2, color, width, bristles, life: 0, maxLife: lifeSec });
  if (state.slashes.length > 14) state.slashes.shift();
}

/** Spawn sharp angular shards / scratch strokes on beat hits. */
export function spawnTearShards(
  state: VandalInkState,
  x: number,
  y: number,
  intensity: number,
  maxShards = 52
): void {
  const rand = nextRand(state);
  const count = Math.max(4, Math.min(14, Math.round(4 + intensity * 10)));
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const speed = (140 + rand() * 360) * (0.65 + intensity * 0.75);
    const kindRoll = rand();
    const colorRoll = rand();
    const color =
      colorRoll < 0.52 ? VANDAL_INK.pink : colorRoll < 0.84 ? VANDAL_INK.bone : VANDAL_INK.black;
    state.shards.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 40,
      size: 5 + rand() * 11,
      color,
      life: 0,
      maxLife: 0.36 + rand() * 0.46,
      rot: rand() * Math.PI * 2,
      vrot: (rand() * 2 - 1) * 11,
      kind: kindRoll < 0.35 ? 'star' : kindRoll < 0.7 ? 'shard' : 'line',
    });
  }
  if (state.shards.length > maxShards) {
    state.shards.splice(0, state.shards.length - maxShards);
  }
}

/** Trigger a brief violent diagonal xerox-negative inversion slice on bass drops. */
export function triggerNegSlice(state: VandalInkState): void {
  const rand = nextRand(state);
  state.negSliceLife = 0.095; // ~6 frames razor flash!
  state.negSliceY = 0.22 + rand() * 0.48;
  state.negSliceH = 0.07 + rand() * 0.16;
  state.negSliceAngle = (rand() * 2 - 1) * 0.09;
}

export function stepVandalInkState(state: VandalInkState, dtSec: number, isPlaying: boolean): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dtSec));
  const rate = isPlaying ? 1 : 0.35;

  for (let i = state.blots.length - 1; i >= 0; i--) {
    const b = state.blots[i];
    b.life += safeDt * (b.isUser ? 0.45 : rate);
    if (b.life >= b.maxLife) state.blots.splice(i, 1);
  }
  for (let i = state.slashes.length - 1; i >= 0; i--) {
    state.slashes[i].life += safeDt * rate;
    if (state.slashes[i].life >= state.slashes[i].maxLife) state.slashes.splice(i, 1);
  }
  for (let i = state.sprayNodes.length - 1; i >= 0; i--) {
    state.sprayNodes[i].life += safeDt * 0.35;
    if (state.sprayNodes[i].life >= state.sprayNodes[i].maxLife) state.sprayNodes.splice(i, 1);
  }
  for (let i = state.drips.length - 1; i >= 0; i--) {
    const d = state.drips[i];
    if (d.length < d.maxLength) {
      d.length += d.vy * (1 - d.length / d.maxLength) * safeDt * (isPlaying ? 1.15 : 0.6);
      d.wobble += safeDt * 2.4;
    } else {
      d.alpha -= safeDt * 0.1;
      if (d.alpha <= 0.02) state.drips.splice(i, 1);
    }
  }
  for (let i = state.shards.length - 1; i >= 0; i--) {
    const p = state.shards[i];
    p.life += safeDt;
    if (p.life >= p.maxLife) {
      state.shards.splice(i, 1);
      continue;
    }
    p.x += p.vx * safeDt;
    p.y += p.vy * safeDt;
    p.vy += 290 * safeDt;
    p.vx *= Math.pow(0.24, safeDt);
    p.rot += p.vrot * safeDt;
  }
  if (state.negSliceLife > 0) {
    state.negSliceLife = Math.max(0, state.negSliceLife - safeDt);
  }
}

function drawFourPointSpark(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.24;
    const a = (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
}

/** Draw crisp hard-edged ink splatters, dry-brush slashes, freehand spray, drips & negative flash. */
export function renderVandalInkCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: VandalInkState
): void {
  ctx.clearRect(0, 0, width, height);

  // 1. Freehand aerosol spray strokes (crisp micro-specks, NO blurry circles)
  for (const n of state.sprayNodes) {
    const t = n.life / n.maxLife;
    const a = n.alpha * (t > 0.7 ? (1 - t) / 0.3 : 1);
    if (a <= 0.01) continue;
    ctx.fillStyle = n.color;
    ctx.globalAlpha = a * 0.88;
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    for (const sp of n.specks) {
      ctx.beginPath();
      ctx.arc(n.x + sp.dx, n.y + sp.dy, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // 2. Dry-brush multi-bristle slashes
  for (const sl of state.slashes) {
    const t = sl.life / sl.maxLife;
    const fade = t > 0.65 ? (1 - t) / 0.35 : 1;
    const drawProg = Math.min(1, sl.life / 0.14);
    const dx = sl.x2 - sl.x1;
    const dy = sl.y2 - sl.y1;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    ctx.save();
    ctx.strokeStyle = sl.color;
    ctx.lineCap = 'square';
    for (const br of sl.bristles) {
      ctx.globalAlpha = Math.max(0, br.alpha * fade);
      ctx.lineWidth = Math.max(1.2, sl.width / 5.5);
      const frac = Math.min(drawProg, br.dashLen);
      ctx.beginPath();
      ctx.moveTo(sl.x1 + nx * br.offset, sl.y1 + ny * br.offset);
      ctx.lineTo(sl.x1 + dx * frac + nx * br.offset, sl.y1 + dy * frac + ny * br.offset);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Hard-edged organic ink blots & stencil marks
  for (const b of state.blots) {
    const t = b.life / b.maxLife;
    const fade = t > 0.7 ? (1 - t) / 0.3 : 1;
    const alpha = Math.max(0, b.alpha * fade);
    if (alpha <= 0.01) continue;

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rotation);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = b.color;
    ctx.beginPath();
    b.poly.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();

    for (const fl of b.flecks) {
      ctx.save();
      ctx.translate(fl.dx, fl.dy);
      ctx.scale(fl.sx, 1);
      ctx.beginPath();
      ctx.arc(0, 0, fl.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (b.stamp) {
      const s = b.stampSize * 0.48;
      ctx.strokeStyle = b.color === VANDAL_INK.bone ? VANDAL_INK.black : VANDAL_INK.bone;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'square';
      if (b.stamp === 'cross') {
        ctx.beginPath();
        ctx.moveTo(-s, -s); ctx.lineTo(s, s);
        ctx.moveTo(s, -s); ctx.lineTo(-s, s);
        ctx.stroke();
      } else if (b.stamp === 'star') {
        drawFourPointSpark(ctx, s * 1.15);
        ctx.fillStyle = VANDAL_INK.bone;
        ctx.fill();
      } else if (b.stamp === 'target') {
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.85, 0, Math.PI * 2);
        ctx.moveTo(-s * 1.2, 0); ctx.lineTo(s * 1.2, 0);
        ctx.moveTo(0, -s * 1.2); ctx.lineTo(0, s * 1.2);
        ctx.stroke();
      } else if (b.stamp === 'slash') {
        ctx.beginPath();
        ctx.moveTo(-s * 1.2, s * 0.8);
        ctx.lineTo(s * 1.2, -s * 0.8);
        ctx.stroke();
      } else if (b.stamp === 'word' && b.stampWord) {
        const label = b.stampWord;
        const padX = Math.max(24, label.length * 6.5);
        ctx.rotate(-b.rotation * 0.82); // Keep stamped word readable
        ctx.fillStyle = VANDAL_INK.bone;
        ctx.fillRect(-padX, -12, padX * 2, 24);
        ctx.strokeStyle = VANDAL_INK.black;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-padX, -12, padX * 2, 24);
        ctx.fillStyle = VANDAL_INK.black;
        ctx.font = '900 13px "Space Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, 1);
      }
    }
    ctx.restore();
  }

  // 4. Viscous flat-ink gravity drips
  for (const d of state.drips) {
    if (d.alpha <= 0.01) continue;
    ctx.save();
    ctx.globalAlpha = d.alpha;
    ctx.fillStyle = d.color;
    const x = d.x + Math.sin(d.wobble) * 0.7;
    const w = d.width;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.5, d.y);
    ctx.lineTo(x + w * 0.5, d.y);
    ctx.lineTo(x + w * 0.34, d.y + d.length);
    ctx.arc(x, d.y + d.length, w * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Crisp angular hit shards & 4-point punk sparks
  for (const p of state.shards) {
    const fade = 1 - p.life / p.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.strokeStyle = VANDAL_INK.black;
    ctx.lineWidth = 1.5;
    if (p.kind === 'star') {
      drawFourPointSpark(ctx, p.size);
      ctx.fill();
    } else if (p.kind === 'shard') {
      ctx.beginPath();
      ctx.moveTo(-p.size, -p.size * 0.28);
      ctx.lineTo(p.size, -p.size * 0.12);
      ctx.lineTo(p.size * 0.25, p.size * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-p.size, 0);
      ctx.lineTo(p.size, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Brief razor diagonal xerox negative inversion slice on hard drops
  if (state.negSliceLife > 0) {
    const strength = state.negSliceLife / 0.095;
    ctx.save();
    ctx.translate(width * 0.5, height * state.negSliceY);
    ctx.rotate(state.negSliceAngle);
    ctx.globalCompositeOperation = 'difference';
    ctx.globalAlpha = Math.min(0.85, strength);
    ctx.fillStyle = VANDAL_INK.bone;
    ctx.fillRect(-width, -height * state.negSliceH * 0.5, width * 2, height * state.negSliceH);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = VANDAL_INK.pink;
    ctx.fillRect(-width, -height * state.negSliceH * 0.5 - 3, width * 2, 4);
    ctx.fillRect(-width, height * state.negSliceH * 0.5, width * 2, 4);
    ctx.restore();
  }
}

/**
 * Real-time Canvas2D Ben-Day dot halftone + pink duotone misregistration renderer!
 * Converts any CORS-allowed album cover into a true bootleg punk gig-flyer print.
 * Returns false if sampling failed (e.g., CORS taint) so caller falls back gracefully.
 */
export function renderHalftoneAlbumPrint(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  cellSize = 5
): boolean {
  const w = canvas.width;
  const h = canvas.height;
  if (w < 8 || h < 8) return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const sample = document.createElement('canvas');
  sample.width = w;
  sample.height = h;
  const sctx = sample.getContext('2d');
  if (!sctx) return false;

  let pixels: Uint8ClampedArray;
  try {
    // Center-crop image into square
    const iw = img.naturalWidth || w;
    const ih = img.naturalHeight || h;
    const side = Math.min(iw, ih);
    const sx = (iw - side) * 0.5;
    const sy = (ih - side) * 0.5;
    sctx.drawImage(img, sx, sy, side, side, 0, 0, w, h);
    pixels = sctx.getImageData(0, 0, w, h).data;
  } catch {
    return false;
  }

  // Bone paper base
  ctx.fillStyle = VANDAL_INK.bone;
  ctx.fillRect(0, 0, w, h);

  // Pass 1: Offset hot-pink misregistration halftone pass (mid-shadows)
  ctx.fillStyle = VANDAL_INK.pink;
  for (let y = cellSize * 0.5; y < h; y += cellSize) {
    for (let x = cellSize * 0.5; x < w; x += cellSize) {
      const ix = Math.min(w - 1, Math.floor(x));
      const iy = Math.min(h - 1, Math.floor(y));
      const o = (iy * w + ix) * 4;
      const lum = (0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2]) / 255;
      const dark = Math.max(0, Math.min(1, (0.72 - lum) * 1.45));
      if (dark > 0.18) {
        const r = cellSize * 0.52 * dark;
        ctx.beginPath();
        ctx.arc(x + 2.5, y + 1.5, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Pass 2: Crisp toner-black primary halftone dots
  ctx.fillStyle = VANDAL_INK.black;
  const half = cellSize * 0.5;
  for (let row = 0, y = half; y < h; row++, y += cellSize) {
    const stagger = (row % 2) * half * 0.5;
    for (let x = half; x < w; x += cellSize) {
      const ix = Math.min(w - 1, Math.floor(x));
      const iy = Math.min(h - 1, Math.floor(y));
      const o = (iy * w + ix) * 4;
      const lum = (0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2]) / 255;
      // High-contrast xerox curve
      const contrast = Math.max(0, Math.min(1, 1 - (lum - 0.12) * 1.38));
      if (contrast > 0.08) {
        const r = cellSize * 0.62 * contrast;
        ctx.beginPath();
        ctx.arc(x + stagger * 0.5, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return true;
}
