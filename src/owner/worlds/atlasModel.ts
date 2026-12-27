/**
 * ATLAS — Multi-World Adaptive Editorial Visualizer Engine.
 * Six distinct, strict 3-ink worlds inspired by VANDAL's craft discipline:
 *   - RISO: Warm Tokyo risograph press (light rice paper + Prussian ink + vermillion)
 *   - NOIR: Rain-slicked detective film (obsidian + bone + sodium amber)
 *   - BLUE: Midnight cyanotype blueprint (Prussian blue + chalk white + electric cyan)
 *   - ACID: Brutalist Berlin rave (CRT black + chrome white + volt lime)
 *   - DUSK: Golden 35mm analog film (espresso velvet + Kodak cream + apricot flare)
 *   - KINO: Vintage widescreen cinema (projection charcoal + ivory + matinee scarlet)
 *
 * Pure TypeScript / Canvas2D math with zero React or playback side effects.
 */

export type AtlasWorldId = 'riso' | 'noir' | 'blue' | 'acid' | 'dusk' | 'kino';

export const ATLAS_WORLD_ORDER: readonly AtlasWorldId[] = [
  'riso',
  'noir',
  'blue',
  'acid',
  'dusk',
  'kino',
] as const;

export interface AtlasWorldSpec {
  id: AtlasWorldId;
  label: string;
  shortLabel: string;
  vibe: string;
  isLight: boolean;
  ground: string;
  surface: string;
  ink: string;
  inkMuted: string;
  accent: string;
  shadow: string;
  heroFont: string;
  heroWeight: number;
  heroStyle: 'normal' | 'italic';
  altFonts: ReadonlyArray<{ family: string; weight: number; style: 'normal' | 'italic' }>;
  monoFont: string;
  spineLabel: string;
  sealRing: string;
  ticketTag: string;
  dragHint: string;
  stampWords: readonly string[];
  prevLineMode: 'strike' | 'redact' | 'dim' | 'bracket' | 'fade' | 'matte';
  artifactCaption: string;
  wipeBg: string;
}

export const ATLAS_WORLDS: Readonly<Record<AtlasWorldId, AtlasWorldSpec>> = Object.freeze({
  riso: {
    id: 'riso',
    label: 'RISO',
    shortLabel: 'RISO',
    vibe: 'Tokyo Risograph Press',
    isLight: true,
    ground: '#F2EAD8',
    surface: '#FAF5E8',
    ink: '#162347',
    inkMuted: '#4E5B7B',
    accent: '#FF3B2F',
    shadow: '#162347',
    heroFont: '"Bowlby One SC", "Archivo", Impact, sans-serif',
    heroWeight: 400,
    heroStyle: 'normal',
    altFonts: [
      { family: '"Playfair Display", Georgia, serif', weight: 700, style: 'italic' },
      { family: '"Archivo", "Arial Black", sans-serif', weight: 900, style: 'italic' },
      { family: '"Special Elite", monospace', weight: 400, style: 'normal' },
      { family: '"Space Mono", monospace', weight: 700, style: 'normal' },
    ],
    monoFont: '"Space Mono", monospace',
    spineLabel: 'ATLAS PRESS · RISO ED.01',
    sealRing: 'RISO DRUM · 2-INK PROOF · TOKYO ·',
    ticketTag: 'EDITION',
    dragHint: 'DRAG TO ROLL INK',
    stampWords: ['PROOF', 'INK', 'PRESS', 'ED.01', 'SIDE A'],
    prevLineMode: 'strike',
    artifactCaption: 'DRUM 02 · VERMILLION',
    wipeBg: '#FF3B2F',
  },
  noir: {
    id: 'noir',
    label: 'NOIR',
    shortLabel: 'NOIR',
    vibe: 'Rain-Slicked Pulp Film',
    isLight: false,
    ground: '#08080A',
    surface: '#141311',
    ink: '#E6E0D3',
    inkMuted: '#8B8579',
    accent: '#FF8A1F',
    shadow: '#000000',
    heroFont: '"Archivo", "Arial Black", sans-serif',
    heroWeight: 900,
    heroStyle: 'italic',
    altFonts: [
      { family: '"Special Elite", "Courier Prime", monospace', weight: 400, style: 'normal' },
      { family: '"Playfair Display", Georgia, serif', weight: 700, style: 'normal' },
      { family: '"Courier Prime", monospace', weight: 700, style: 'normal' },
    ],
    monoFont: '"Courier Prime", monospace',
    spineLabel: 'CASE FILE · NIGHT SHIFT',
    sealRing: 'EVIDENCE · CLASSIFIED · EXHIBIT A ·',
    ticketTag: 'FILE',
    dragHint: 'DRAG TO SLASH RAIN',
    stampWords: ['ALIBI', 'NIGHT', 'CASE', 'OPEN', 'NOIR'],
    prevLineMode: 'redact',
    artifactCaption: 'REEL 09 · 3 AM',
    wipeBg: '#FF8A1F',
  },
  blue: {
    id: 'blue',
    label: 'BLUE',
    shortLabel: 'BLUE',
    vibe: 'Cyanotype Blueprint',
    isLight: false,
    ground: '#072447',
    surface: '#0D3564',
    ink: '#EAF4FF',
    inkMuted: '#89B8DF',
    accent: '#44E5FF',
    shadow: '#031224',
    heroFont: '"Space Grotesk", "Archivo", sans-serif',
    heroWeight: 700,
    heroStyle: 'normal',
    altFonts: [
      { family: '"Space Mono", monospace', weight: 700, style: 'normal' },
      { family: '"IBM Plex Mono", monospace', weight: 600, style: 'normal' },
      { family: '"Archivo", sans-serif', weight: 900, style: 'normal' },
    ],
    monoFont: '"Space Mono", monospace',
    spineLabel: 'DWG-004 · SCALE 1:1 · REV C',
    sealRing: 'APPROVED DWG · CYANOTYPE · 1:1 ·',
    ticketTag: 'SHEET',
    dragHint: 'DRAG TO DRAFT',
    stampWords: ['SPEC', 'REV.C', 'NODE', 'GRID', '1:1'],
    prevLineMode: 'dim',
    artifactCaption: 'COMPASS · SECTION A',
    wipeBg: '#44E5FF',
  },
  acid: {
    id: 'acid',
    label: 'ACID',
    shortLabel: 'ACID',
    vibe: 'Brutalist Rave CRT',
    isLight: false,
    ground: '#060706',
    surface: '#11140E',
    ink: '#F3F5EF',
    inkMuted: '#99A38D',
    accent: '#B8FF00',
    shadow: '#000000',
    heroFont: '"Archivo", "Arial Black", sans-serif',
    heroWeight: 900,
    heroStyle: 'italic',
    altFonts: [
      { family: '"Silkscreen", "Space Mono", monospace', weight: 700, style: 'normal' },
      { family: '"Space Mono", monospace', weight: 700, style: 'normal' },
      { family: '"Bowlby One SC", "Archivo", sans-serif', weight: 400, style: 'normal' },
    ],
    monoFont: '"Silkscreen", "Space Mono", monospace',
    spineLabel: 'FREQ 142HZ · VOLT MODE',
    sealRing: 'SUB BASS · OVERDRIVE · RAW ·',
    ticketTag: 'PATCH',
    dragHint: 'DRAG FOR LASERS',
    stampWords: ['VOLT', '142', 'PEAK', 'RAW', 'CLIP'],
    prevLineMode: 'bracket',
    artifactCaption: 'OSC · LIVE SIGNAL',
    wipeBg: '#B8FF00',
  },
  dusk: {
    id: 'dusk',
    label: 'DUSK',
    shortLabel: 'DUSK',
    vibe: 'Golden 35mm Analog',
    isLight: false,
    ground: '#1A1016',
    surface: '#26171F',
    ink: '#F6E3CE',
    inkMuted: '#C4A58C',
    accent: '#FF9E5E',
    shadow: '#0C060A',
    heroFont: '"Playfair Display", Georgia, serif',
    heroWeight: 700,
    heroStyle: 'italic',
    altFonts: [
      { family: '"Courier Prime", monospace', weight: 400, style: 'italic' },
      { family: '"Playfair Display", Georgia, serif', weight: 700, style: 'normal' },
      { family: '"Space Grotesk", sans-serif', weight: 600, style: 'normal' },
    ],
    monoFont: '"Courier Prime", monospace',
    spineLabel: 'KODAK 400 · FRAME 36A',
    sealRing: '35MM SLIDE · GOLDEN HOUR · 400 ·',
    ticketTag: 'FRAME',
    dragHint: 'DRAG LIGHT LEAK',
    stampWords: ['36A', 'WARM', 'FILM', 'GLOW', 'DUSK'],
    prevLineMode: 'fade',
    artifactCaption: 'ISO 400 · TUNGSTEN',
    wipeBg: '#FF9E5E',
  },
  kino: {
    id: 'kino',
    label: 'KINO',
    shortLabel: 'KINO',
    vibe: 'Widescreen Cinema',
    isLight: false,
    ground: '#0B0A09',
    surface: '#161412',
    ink: '#F0EAD8',
    inkMuted: '#9B9382',
    accent: '#E62429',
    shadow: '#000000',
    heroFont: '"Playfair Display", Georgia, serif',
    heroWeight: 700,
    heroStyle: 'normal',
    altFonts: [
      { family: '"Archivo", "Arial Black", sans-serif', weight: 900, style: 'normal' },
      { family: '"DM Mono", monospace', weight: 500, style: 'normal' },
      { family: '"Playfair Display", Georgia, serif', weight: 700, style: 'italic' },
    ],
    monoFont: '"DM Mono", monospace',
    spineLabel: '2.39:1 · REEL 01 · 24 FPS',
    sealRing: 'MATINEE · 35MM PRINT · ACT I ·',
    ticketTag: 'SEAT',
    dragHint: 'DRAG CUE MARK',
    stampWords: ['ACT I', '24FPS', 'REEL', 'CUT', 'FIN'],
    prevLineMode: 'matte',
    artifactCaption: 'REEL 01 · SOUNDTRACK',
    wipeBg: '#E62429',
  },
});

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

function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  if (!hex || !/^#?[0-9a-f]{6}$/i.test(hex.trim())) return null;
  const clean = hex.trim().replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h: h * 360, s, l };
}

export interface AtlasTrackHints {
  id?: string;
  title?: string;
  artist?: string;
  album?: string;
  vibeTag?: string;
  palette?: readonly string[];
  bpm?: number | null;
}

const WORLD_KEYWORDS: Readonly<Record<AtlasWorldId, RegExp>> = {
  acid: /\b(rave|techno|house|edm|dnb|phonk|hyperpop|club|bass|acid|cyber|volt|riot|speed|hard|electronic|remix|dubstep)\b/i,
  noir: /\b(noir|night|midnight|rain|street|shadow|trap|drill|dark|ghost|smoke|alley|crime|late|cold|lonely|broke|gang)\b/i,
  blue: /\b(blue|ocean|sea|space|orbit|sky|synth|wave|neon|digital|code|future|chrome|glass|ice|winter|ambient|float|cloud|electric)\b/i,
  dusk: /\b(sunset|gold|summer|warm|dream|love|honey|peach|slow|lo-?fi|acoustic|folk|home|coffee|vintage|polaroid|fade|tender|amber|drive)\b/i,
  kino: /\b(cinema|movie|film|theme|ost|score|orchestra|symphony|rock|anthem|star|drama|curtain|stage|classic|opera|queen|king|finale|velvet)\b/i,
  riso: /\b(pop|indie|funk|disco|happy|sun|color|dance|flower|paper|bright|fresh|sweet|groovy|radio|tokyo|city|candy|youth)\b/i,
};

/**
 * Automatically pick the strongest visual world for any track from keywords,
 * BPM, and extracted album-art hue — falling back deterministically across all 6 worlds.
 */
export function resolveAtlasWorld(track: AtlasTrackHints): AtlasWorldId {
  const haystack = `${track.vibeTag ?? ''} ${track.title ?? ''} ${track.artist ?? ''} ${track.album ?? ''}`;
  const scores: Record<AtlasWorldId, number> = {
    riso: 0,
    noir: 0,
    blue: 0,
    acid: 0,
    dusk: 0,
    kino: 0,
  };

  for (const id of ATLAS_WORLD_ORDER) {
    const matches = haystack.match(new RegExp(WORLD_KEYWORDS[id].source, 'gi'));
    if (matches) scores[id] += matches.length * 3;
  }

  if (typeof track.bpm === 'number' && Number.isFinite(track.bpm) && track.bpm > 0) {
    if (track.bpm >= 134) scores.acid += 2.6;
    else if (track.bpm >= 116) scores.riso += 1.6;
    else if (track.bpm <= 84) scores.dusk += 1.8;
    else if (track.bpm <= 98) scores.noir += 1.5;
  }

  const primaryHex = track.palette?.[2] || track.palette?.[1] || track.palette?.[0] || '';
  const hsl = hexToHsl(primaryHex);
  if (hsl) {
    if (hsl.s < 0.16 && hsl.l < 0.38) scores.noir += 2.1;
    else if (hsl.h >= 180 && hsl.h <= 255) scores.blue += 2.1;
    else if (hsl.h >= 65 && hsl.h <= 145 && hsl.s > 0.35) scores.acid += 1.8;
    else if (hsl.h >= 20 && hsl.h <= 55 && hsl.s > 0.25) scores.dusk += 2.0;
    else if ((hsl.h >= 340 || hsl.h <= 18) && hsl.s > 0.4) scores.kino += 1.7;
    else if (hsl.l > 0.52) scores.riso += 1.9;
  }

  let best: AtlasWorldId = ATLAS_WORLD_ORDER[hashString(`${track.id ?? ''}|${track.title ?? ''}`) % ATLAS_WORLD_ORDER.length];
  let bestScore = 0;
  for (const id of ATLAS_WORLD_ORDER) {
    if (scores[id] > bestScore) {
      bestScore = scores[id];
      best = id;
    }
  }
  return best;
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'is', 'it', 'i', 'my', 'me',
  'we', 'us', 'be', 'do', 'so', 'no', 'or', 'by', 'up', 'if', 'and', 'but',
  'for', 'not', 'you', 'your', 'that', 'this', 'with', 'from', 'have', 'just',
  'like', 'im', "i'm", 'oh', 'uh', 'ya', 'yeah', 'got', 'get', 'was', 'are',
]);

export function pickAtlasHeroWordIndex(words: string[]): number {
  if (words.length === 0) return -1;
  if (words.length === 1) return 0;
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < words.length; i++) {
    const clean = words[i].toLowerCase().replace(/[^a-z0-9']/g, '');
    if (!clean) continue;
    const isStop = STOP_WORDS.has(clean);
    const posBonus = i > 0 && i < words.length - 1 ? 0.5 : 0;
    const score = clean.length * (isStop ? 0.35 : 1.15) + posBonus;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

const NON_LATIN_RE = /[\u0600-\u06FF\u0900-\u0DFF\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;

export function hasNonLatinScript(text: string): boolean {
  return NON_LATIN_RE.test(text);
}

export interface AtlasWordStyle {
  fontFamily: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  textTransform: 'uppercase' | 'lowercase' | 'none';
  kind: 'hero' | 'paper' | 'solid' | 'ghost';
  bg: string;
  fg: string;
  activeBg: string;
  activeFg: string;
  borderColor: string;
  rotationDeg: number;
  offsetYPx: number;
  shadowX: number;
  shadowY: number;
  clipPath?: string;
  isHero: boolean;
}

function makeTornClip(rand: () => number, j = 2.4): string {
  const r = (m = 1) => (rand() * j * m).toFixed(1);
  return `polygon(${r(0.8)}% ${r(1.3)}%, ${(28 + rand() * 44).toFixed(1)}% ${r(0.7)}%, ${(100 - rand() * j).toFixed(1)}% ${r(1.2)}%, ${(100 - rand() * j * 0.7).toFixed(1)}% ${(32 + rand() * 36).toFixed(1)}%, ${(100 - rand() * j * 1.1).toFixed(1)}% ${(100 - rand() * j * 1.3).toFixed(1)}%, ${(28 + rand() * 44).toFixed(1)}% ${(100 - rand() * j * 0.8).toFixed(1)}%, ${r(1.0)}% ${(100 - rand() * j * 1.2).toFixed(1)}%, ${r(0.7)}% ${(30 + rand() * 40).toFixed(1)}%)`;
}

export function buildAtlasWordStyle(
  worldId: AtlasWorldId,
  trackSeed: string,
  lineIndex: number,
  wordIndex: number,
  totalWords: number,
  wordText: string,
  heroIndex: number
): AtlasWordStyle {
  const w = ATLAS_WORLDS[worldId];
  const rand = mulberry32(hashString(`${worldId}|${trackSeed}|${lineIndex}|${wordIndex}|${wordText}`));
  const isHero = wordIndex === heroIndex;
  const nonLatin = hasNonLatinScript(wordText);
  const alt = w.altFonts[(Math.floor(rand() * w.altFonts.length) + wordIndex) % w.altFonts.length];

  const crowding = totalWords >= 9 ? 0.45 : totalWords >= 6 ? 0.7 : 1;
  const maxTilt = worldId === 'blue' || worldId === 'kino' ? 0.9 : worldId === 'dusk' ? 1.8 : worldId === 'acid' ? 3.2 : 3.6;
  const rotationDeg = (rand() * 2 - 1) * maxTilt * crowding;
  const offsetYPx = (rand() * 2 - 1) * (worldId === 'blue' || worldId === 'kino' ? 1.5 : 4.5) * crowding;

  const roll = rand();
  const kind: AtlasWordStyle['kind'] = isHero
    ? 'hero'
    : worldId === 'dusk' || worldId === 'kino'
      ? roll < 0.72
        ? 'ghost'
        : 'paper'
      : worldId === 'blue'
        ? roll < 0.58
          ? 'ghost'
          : 'solid'
        : roll < 0.46
          ? 'paper'
          : roll < 0.82
            ? 'solid'
            : 'ghost';

  const bg =
    kind === 'hero' || kind === 'ghost'
      ? 'transparent'
      : kind === 'paper'
        ? w.isLight
          ? w.ink
          : w.ink
        : w.isLight
          ? w.surface
          : w.surface;

  const fg =
    kind === 'hero'
      ? w.ink
      : kind === 'ghost'
        ? w.ink
        : kind === 'paper'
          ? w.ground
          : w.ink;

  const activeBg =
    kind === 'hero' || kind === 'ghost'
      ? 'transparent'
      : w.accent;
  const activeFg =
    worldId === 'noir' || worldId === 'acid' || worldId === 'blue' || worldId === 'dusk'
      ? '#0A0B0D'
      : '#FAF6EE';

  const isGeometricWorld = worldId === 'blue' || worldId === 'kino' || worldId === 'dusk';

  return {
    fontFamily: nonLatin
      ? 'var(--font-sans), "Inter", sans-serif'
      : isHero
        ? w.heroFont
        : alt.family,
    fontWeight: nonLatin ? 800 : isHero ? w.heroWeight : alt.weight,
    fontStyle: nonLatin ? 'normal' : isHero ? w.heroStyle : alt.style,
    textTransform: nonLatin
      ? 'none'
      : isHero
        ? 'uppercase'
        : worldId === 'dusk'
          ? 'none'
          : roll < 0.65
            ? 'uppercase'
            : 'none',
    kind,
    bg,
    fg,
    activeBg,
    activeFg,
    borderColor: kind === 'solid' ? w.inkMuted : w.ground,
    rotationDeg,
    offsetYPx,
    shadowX: isGeometricWorld ? 0 : isHero ? 5 : 3,
    shadowY: isGeometricWorld ? 0 : isHero ? 5 : 3,
    clipPath: !isGeometricWorld && (kind === 'paper' || kind === 'solid') ? makeTornClip(rand, 2.5) : undefined,
    isHero,
  };
}

export function buildBarcodeBars(seedText: string, count = 28): Array<{ x: number; w: number }> {
  const rand = mulberry32(hashString(seedText || 'atlas-press'));
  const bars: Array<{ x: number; w: number }> = [];
  let x = 0;
  for (let i = 0; i < count; i++) {
    const w = i === 0 || i === count - 1 ? 2.4 : rand() > 0.62 ? 2.1 : rand() > 0.3 ? 1.2 : 0.7;
    bars.push({ x, w });
    x += w + (rand() > 0.55 ? 2.0 : 1.0);
  }
  return bars;
}

export function formatCatalogCode(seedText: string, prefix = 'NO.'): string {
  return `${prefix}${1000 + (hashString(seedText || 'atlas') % 9000)}`;
}

export function formatAtlasTime(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ============================================================================
// SIX-WORLD 60FPS CANVAS2D ART & INTERACTION ENGINE
// ============================================================================

export interface AtlasAmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

export interface AtlasMark {
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  r: number;
  rot: number;
  color: string;
  life: number;
  maxLife: number;
  label?: string;
  world: AtlasWorldId;
  kind: 'stroke' | 'stamp' | 'ring';
}

export interface AtlasCanvasState {
  world: AtlasWorldId;
  ambient: AtlasAmbientParticle[];
  marks: AtlasMark[];
  flashLife: number;
  seed: number;
}

export function createAtlasCanvasState(world: AtlasWorldId = 'riso'): AtlasCanvasState {
  return {
    world,
    ambient: [],
    marks: [],
    flashLife: 0,
    seed: 4242,
  };
}

function nextRand(state: AtlasCanvasState): () => number {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return mulberry32(state.seed);
}

/** Populate crisp lightweight ambient motion tuned per world. */
export function seedAtlasAmbient(
  state: AtlasCanvasState,
  world: AtlasWorldId,
  w: number,
  h: number,
  lite: boolean
): void {
  state.world = world;
  const rand = nextRand(state);
  const count = lite ? 14 : world === 'noir' ? 42 : world === 'dusk' ? 30 : world === 'kino' ? 18 : 26;
  state.ambient = [];
  for (let i = 0; i < count; i++) {
    state.ambient.push({
      x: rand() * w,
      y: rand() * h,
      vx: world === 'noir' ? -24 - rand() * 32 : world === 'dusk' ? (rand() - 0.5) * 14 : (rand() - 0.5) * 20,
      vy:
        world === 'noir'
          ? 240 + rand() * 240
          : world === 'dusk'
            ? -12 - rand() * 22
            : world === 'acid'
              ? 40 + rand() * 80
              : 10 + rand() * 22,
      size: world === 'noir' ? 14 + rand() * 28 : world === 'dusk' ? 2 + rand() * 6 : 2 + rand() * 4.5,
      alpha: 0.16 + rand() * 0.42,
      phase: rand() * Math.PI * 2,
    });
  }
}

export function spawnAtlasInteractiveMark(
  state: AtlasCanvasState,
  x: number,
  y: number,
  kind: 'stroke' | 'stamp' | 'ring',
  options: { x2?: number; y2?: number; r?: number; maxMarks?: number; useInk?: boolean } = {}
): void {
  const spec = ATLAS_WORLDS[state.world];
  const rand = nextRand(state);
  const maxMarks = options.maxMarks ?? 180;
  const color = options.useInk ? spec.ink : rand() > 0.25 ? spec.accent : spec.ink;
  const label = kind === 'stamp' ? spec.stampWords[Math.floor(rand() * spec.stampWords.length)] : undefined;

  state.marks.push({
    x,
    y,
    x2: options.x2,
    y2: options.y2,
    r: options.r ?? (kind === 'stamp' ? 20 + rand() * 14 : 10 + rand() * 10),
    rot: (rand() * 2 - 1) * 0.22,
    color,
    life: 0,
    maxLife: kind === 'ring' ? 0.9 : 22,
    label,
    world: state.world,
    kind,
  });

  if (state.marks.length > maxMarks) {
    state.marks.splice(0, state.marks.length - maxMarks);
  }
}

export function triggerAtlasFlash(state: AtlasCanvasState): void {
  state.flashLife = 0.11;
}

export function stepAtlasCanvasState(
  state: AtlasCanvasState,
  dtSec: number,
  w: number,
  h: number,
  isPlaying: boolean
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dtSec));
  const rate = isPlaying ? 1 : 0.35;

  for (const p of state.ambient) {
    p.x += p.vx * safeDt * rate;
    p.y += p.vy * safeDt * rate;
    p.phase += safeDt * 1.8 * rate;
    if (p.y > h + 40) {
      p.y = -30;
      p.x = Math.random() * w;
    } else if (p.y < -40) {
      p.y = h + 30;
      p.x = Math.random() * w;
    }
    if (p.x < -40) p.x = w + 30;
    else if (p.x > w + 40) p.x = -30;
  }

  for (let i = state.marks.length - 1; i >= 0; i--) {
    const m = state.marks[i];
    m.life += safeDt * (m.kind === 'ring' ? 1 : 0.45);
    if (m.kind === 'ring') m.r += safeDt * 240;
    if (m.life >= m.maxLife) state.marks.splice(i, 1);
  }

  if (state.flashLife > 0) {
    state.flashLife = Math.max(0, state.flashLife - safeDt);
  }
}

export function renderAtlasCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: AtlasCanvasState,
  bass = 0
): void {
  const spec = ATLAS_WORLDS[state.world];
  ctx.clearRect(0, 0, w, h);

  // 1. World-native ambient atmosphere
  for (const p of state.ambient) {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    if (state.world === 'noir') {
      // Slanted sodium rain streaks
      ctx.strokeStyle = p.phase % 1 > 0.78 ? spec.accent : spec.ink;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - 4, p.y + p.size);
      ctx.stroke();
    } else if (state.world === 'riso') {
      // Floating risograph halftone petal/flecks
      ctx.fillStyle = p.phase % 2 > 1 ? spec.accent : spec.ink;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase);
      ctx.fillRect(-p.size * 0.6, -p.size * 0.6, p.size * 1.2, p.size * 1.2);
    } else if (state.world === 'blue') {
      // Drafting coordinate cross nodes
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 1;
      const s = p.size * 1.1;
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y); ctx.lineTo(p.x + s, p.y);
      ctx.moveTo(p.x, p.y - s); ctx.lineTo(p.x, p.y + s);
      ctx.stroke();
    } else if (state.world === 'acid') {
      // Razor diamond telemetry sparks
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 1.4;
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeRect(-p.size, -p.size, p.size * 2, p.size * 2);
    } else if (state.world === 'dusk') {
      // Warm drifting 35mm golden bokeh dust
      ctx.fillStyle = p.phase % 2 > 0.8 ? spec.accent : spec.ink;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.9 + Math.sin(p.phase) * 0.25), 0, Math.PI * 2);
      ctx.fill();
    } else if (state.world === 'kino') {
      // Subtle vertical celluloid film dust & scratches
      ctx.fillStyle = spec.ink;
      ctx.fillRect(p.x, p.y, 1, p.size * 3.5);
    }
    ctx.restore();
  }

  // 2. Interactive pointer marks (world-specific look!)
  for (const m of state.marks) {
    const t = m.life / m.maxLife;
    const fade = m.kind === 'ring' ? 1 - t : t > 0.7 ? (1 - t) / 0.3 : 1;
    if (fade <= 0.02) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade * 0.85);

    if (m.kind === 'ring') {
      ctx.strokeStyle = m.color;
      ctx.lineWidth = state.world === 'acid' ? 2.4 : 1.6;
      if (state.world === 'blue') ctx.setLineDash([8, 6]);
      ctx.beginPath();
      if (state.world === 'acid') {
        ctx.translate(m.x, m.y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeRect(-m.r * 0.65, -m.r * 0.65, m.r * 1.3, m.r * 1.3);
      } else {
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (m.kind === 'stroke') {
      if (state.world === 'blue' && m.x2 !== undefined && m.y2 !== undefined) {
        // Crisp blueprint drafting line with endpoint ticks
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x2, m.y2);
        ctx.stroke();
        ctx.fillStyle = spec.ink;
        ctx.fillRect(m.x - 2, m.y - 2, 4, 4);
      } else if (state.world === 'acid' && m.x2 !== undefined && m.y2 !== undefined) {
        // Sharp volt laser ribbon
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x2, m.y2);
        ctx.stroke();
      } else if (state.world === 'dusk') {
        // Warm soft light-leak flare brush
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 2.2);
        g.addColorStop(0, spec.accent);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha *= 0.34;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Textured ink/chalk stamp dot
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (m.kind === 'stamp' && m.label) {
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      ctx.strokeStyle = m.color;
      ctx.fillStyle = spec.surface;
      ctx.lineWidth = 2;
      const bw = Math.max(46, m.label.length * 10 + 18);
      ctx.fillRect(-bw * 0.5, -13, bw, 26);
      ctx.strokeRect(-bw * 0.5, -13, bw, 26);
      ctx.fillStyle = m.color;
      ctx.font = `700 11px ${spec.monoFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.label, 0, 1);
    }
    ctx.restore();
  }

  // 3. World-specific beat flash (noir flashbulb, acid CRT slice, kino reel cue, dusk burn)
  if (state.flashLife > 0) {
    const a = state.flashLife / 0.11;
    ctx.save();
    if (state.world === 'acid') {
      ctx.globalCompositeOperation = 'difference';
      ctx.globalAlpha = a * 0.72;
      ctx.fillStyle = spec.accent;
      ctx.fillRect(0, h * 0.34, w, h * (0.09 + bass * 0.08));
    } else if (state.world === 'noir') {
      ctx.globalAlpha = a * 0.22;
      ctx.fillStyle = spec.ink;
      ctx.fillRect(0, 0, w, h);
    } else if (state.world === 'dusk') {
      const leak = ctx.createRadialGradient(w * 0.85, h * 0.2, 10, w * 0.85, h * 0.2, w * 0.55);
      leak.addColorStop(0, spec.accent);
      leak.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = a * 0.32;
      ctx.fillStyle = leak;
      ctx.fillRect(0, 0, w, h);
    } else if (state.world === 'kino') {
      // Classic upper-right film reel change cue dot!
      ctx.globalAlpha = a * 0.92;
      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.arc(w - 64, 96, 13, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Real-time Canvas2D world-specific album art print processor.
 * Turns any CORS-allowed cover into a true risograph, cyanotype, 1-bit acid,
 * silver gelatin noir, golden analog slide, or cinema lobby halftone print!
 */
export function renderAtlasAlbumPrint(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  worldId: AtlasWorldId,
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
    const iw = img.naturalWidth || w;
    const ih = img.naturalHeight || h;
    const side = Math.min(iw, ih);
    sctx.drawImage(img, (iw - side) * 0.5, (ih - side) * 0.5, side, side, 0, 0, w, h);
    pixels = sctx.getImageData(0, 0, w, h).data;
  } catch {
    return false;
  }

  const spec = ATLAS_WORLDS[worldId];
  ctx.fillStyle = worldId === 'riso' ? spec.surface : worldId === 'blue' ? spec.ground : worldId === 'acid' ? '#060706' : spec.ground;
  ctx.fillRect(0, 0, w, h);

  const half = cellSize * 0.5;
  for (let row = 0, y = half; y < h; row++, y += cellSize) {
    const stag = (row % 2) * half * 0.5;
    for (let x = half; x < w; x += cellSize) {
      const ix = Math.min(w - 1, Math.floor(x));
      const iy = Math.min(h - 1, Math.floor(y));
      const o = (iy * w + ix) * 4;
      const lum = (0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2]) / 255;

      if (worldId === 'riso') {
        const dark = Math.max(0, Math.min(1, (0.86 - lum) * 1.25));
        if (dark > 0.22 && dark < 0.78) {
          ctx.fillStyle = spec.accent;
          ctx.beginPath();
          ctx.arc(x + 2.2, y + 1.5, cellSize * 0.48 * dark, 0, Math.PI * 2);
          ctx.fill();
        }
        if (dark > 0.1) {
          ctx.fillStyle = spec.ink;
          ctx.beginPath();
          ctx.arc(x + stag * 0.4, y, cellSize * 0.56 * dark, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (worldId === 'blue') {
        // Cyanotype: light areas expose bright chalk/cyan dots!
        const lit = Math.max(0, Math.min(1, lum * 1.22));
        if (lit > 0.14) {
          ctx.fillStyle = lit > 0.65 ? spec.ink : spec.accent;
          ctx.beginPath();
          ctx.arc(x, y, cellSize * 0.54 * lit, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (worldId === 'acid') {
        // Brutalist 1-bit volt lime bitmap!
        if (lum > 0.44) {
          ctx.fillStyle = lum > 0.78 ? spec.ink : spec.accent;
          ctx.fillRect(x - half * 0.8, y - half * 0.8, cellSize * 0.82, cellSize * 0.82);
        }
      } else {
        // Noir / Dusk / Kino warm high-contrast silver halftone
        const lit = Math.max(0, Math.min(1, (lum - 0.08) * 1.25));
        if (lit > 0.35 && lit < 0.66) {
          ctx.fillStyle = spec.accent;
          ctx.beginPath();
          ctx.arc(x + 1.5, y + 1, cellSize * 0.44 * lit, 0, Math.PI * 2);
          ctx.fill();
        }
        if (lit > 0.12) {
          ctx.fillStyle = spec.ink;
          ctx.beginPath();
          ctx.arc(x + stag * 0.3, y, cellSize * 0.56 * lit, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  return true;
}
