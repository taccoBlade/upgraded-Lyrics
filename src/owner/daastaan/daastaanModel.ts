/**
 * DAASTAAN — Pure Cinematic Direction Model
 * Zero DOM/WebGL side effects so every transition, atmosphere, camera preset,
 * THE MOMENT cooldown, and MEHFIL unlock rule can be unit-tested deterministically.
 */

export const DAASTAAN_PALETTE = Object.freeze({
  skyIndigo: '#0B1020',
  horizonMist: '#202D45',
  sandstoneShadow: '#1D1512',
  sandstoneMid: '#3B2922',
  sandstoneLit: '#604335',
  agedIvory: '#EDE4D3',
  mutedAlabaster: '#BEB4A2',
  antiqueGold: '#C89B54',
  goldHighlight: '#E2BE7E',
  brassPatina: '#6B502B',
  maroonSilk: '#4E1621',
  maroonLit: '#86303D',
  flameAmber: '#E89238',
  poolSlate: '#0A111D',
});

export type DaastaanTransitionId =
  | 'curtain'
  | 'reflection'
  | 'passage'
  | 'manuscript'
  | 'monsoon'
  | 'embers'
  | 'jharokha';

export type DaastaanTransitionAct =
  | 'anticipation'
  | 'approach'
  | 'handover'
  | 'reveal'
  | 'settle';

export interface DaastaanTransitionSpec {
  readonly id: DaastaanTransitionId;
  readonly label: string;
  readonly variantId: string;
  readonly preferredCamera: DaastaanCameraId;
  readonly moodBias: DaastaanAtmosphereId;
  readonly artworkEffect: 'silk-occlusion' | 'water-ripple' | 'arch-shadow' | 'ink-wash' | 'rain-veil' | 'ember-drift' | 'jharokha-frame';
}

export const DAASTAAN_TRANSITIONS: Readonly<Record<DaastaanTransitionId, DaastaanTransitionSpec>> = Object.freeze({
  curtain: {
    id: 'curtain',
    label: 'The Curtain',
    variantId: 'the-curtain',
    preferredCamera: 'curtain-foreground',
    moodBias: 'crimson',
    artworkEffect: 'silk-occlusion',
  },
  reflection: {
    id: 'reflection',
    label: 'The Reflection',
    variantId: 'the-reflection',
    preferredCamera: 'water-reflection',
    moodBias: 'moonlit',
    artworkEffect: 'water-ripple',
  },
  passage: {
    id: 'passage',
    label: 'The Passage',
    variantId: 'the-passage',
    preferredCamera: 'arch-closeup',
    moodBias: 'midnight',
    artworkEffect: 'arch-shadow',
  },
  manuscript: {
    id: 'manuscript',
    label: 'The Manuscript',
    variantId: 'the-manuscript',
    preferredCamera: 'courtyard-wide',
    moodBias: 'mist',
    artworkEffect: 'ink-wash',
  },
  monsoon: {
    id: 'monsoon',
    label: 'The Monsoon',
    variantId: 'the-monsoon',
    preferredCamera: 'monsoon-courtyard',
    moodBias: 'monsoon',
    artworkEffect: 'rain-veil',
  },
  embers: {
    id: 'embers',
    label: 'The Embers',
    variantId: 'the-embers',
    preferredCamera: 'courtyard-wide',
    moodBias: 'amber',
    artworkEffect: 'ember-drift',
  },
  jharokha: {
    id: 'jharokha',
    label: 'The Jharokha',
    variantId: 'the-jharokha',
    preferredCamera: 'jharokha-window',
    moodBias: 'dawn',
    artworkEffect: 'jharokha-frame',
  },
});

export const DAASTAAN_TRANSITION_LIST: readonly DaastaanTransitionId[] = Object.freeze([
  'curtain',
  'reflection',
  'passage',
  'manuscript',
  'monsoon',
  'embers',
  'jharokha',
]);

export type DaastaanAtmosphereId =
  | 'moonlit'
  | 'monsoon'
  | 'amber'
  | 'midnight'
  | 'crimson'
  | 'mist'
  | 'dawn';

export interface DaastaanAtmosphereParams {
  readonly id: DaastaanAtmosphereId;
  readonly skyTint: readonly [number, number, number];
  readonly horizonTint: readonly [number, number, number];
  readonly gradeWarmth: number;     // -1 cool .. +1 warm
  readonly moonStrength: number;    // 0..1.4
  readonly lampIntensity: number;   // 0..1.5
  readonly rainIntensity: number;   // 0..1
  readonly waterMotion: number;     // 0.2..1.6
  readonly hazeDensity: number;     // 0..1
  readonly curtainBreeze: number;   // 0.1..1.4
  readonly shadowDepth: number;     // 0.3..1.0
  readonly exposure: number;        // 0.78..1.25
}

export const DAASTAAN_ATMOSPHERES: Readonly<Record<DaastaanAtmosphereId, DaastaanAtmosphereParams>> = Object.freeze({
  moonlit: {
    id: 'moonlit',
    skyTint: [0.80, 0.88, 1.05],
    horizonTint: [0.18, 0.26, 0.42],
    gradeWarmth: -0.18,
    moonStrength: 1.05,
    lampIntensity: 0.92,
    rainIntensity: 0.0,
    waterMotion: 0.42,
    hazeDensity: 0.34,
    curtainBreeze: 0.35,
    shadowDepth: 0.62,
    exposure: 1.04,
  },
  monsoon: {
    id: 'monsoon',
    skyTint: [0.66, 0.77, 0.92],
    horizonTint: [0.13, 0.20, 0.30],
    gradeWarmth: -0.35,
    moonStrength: 0.72,
    lampIntensity: 1.08,
    rainIntensity: 0.92,
    waterMotion: 1.38,
    hazeDensity: 0.62,
    curtainBreeze: 1.15,
    shadowDepth: 0.72,
    exposure: 0.98,
  },
  amber: {
    id: 'amber',
    skyTint: [0.95, 0.82, 0.68],
    horizonTint: [0.28, 0.19, 0.14],
    gradeWarmth: 0.46,
    moonStrength: 0.68,
    lampIntensity: 1.42,
    rainIntensity: 0.0,
    waterMotion: 0.38,
    hazeDensity: 0.38,
    curtainBreeze: 0.30,
    shadowDepth: 0.56,
    exposure: 1.08,
  },
  midnight: {
    id: 'midnight',
    skyTint: [0.62, 0.70, 0.90],
    horizonTint: [0.09, 0.13, 0.25],
    gradeWarmth: -0.40,
    moonStrength: 0.82,
    lampIntensity: 0.76,
    rainIntensity: 0.08,
    waterMotion: 0.30,
    hazeDensity: 0.28,
    curtainBreeze: 0.24,
    shadowDepth: 0.82,
    exposure: 0.92,
  },
  crimson: {
    id: 'crimson',
    skyTint: [0.92, 0.72, 0.74],
    horizonTint: [0.24, 0.11, 0.16],
    gradeWarmth: 0.28,
    moonStrength: 0.74,
    lampIntensity: 1.16,
    rainIntensity: 0.0,
    waterMotion: 0.50,
    hazeDensity: 0.42,
    curtainBreeze: 0.58,
    shadowDepth: 0.68,
    exposure: 1.0,
  },
  mist: {
    id: 'mist',
    skyTint: [0.84, 0.89, 0.96],
    horizonTint: [0.25, 0.30, 0.39],
    gradeWarmth: -0.08,
    moonStrength: 0.86,
    lampIntensity: 0.84,
    rainIntensity: 0.18,
    waterMotion: 0.26,
    hazeDensity: 0.78,
    curtainBreeze: 0.22,
    shadowDepth: 0.44,
    exposure: 1.02,
  },
  dawn: {
    id: 'dawn',
    skyTint: [0.98, 0.86, 0.82],
    horizonTint: [0.33, 0.24, 0.28],
    gradeWarmth: 0.32,
    moonStrength: 0.92,
    lampIntensity: 0.62,
    rainIntensity: 0.0,
    waterMotion: 0.32,
    hazeDensity: 0.52,
    curtainBreeze: 0.28,
    shadowDepth: 0.48,
    exposure: 1.08,
  },
});

export type DaastaanCameraId =
  | 'courtyard-wide'
  | 'arch-closeup'
  | 'water-reflection'
  | 'jharokha-window'
  | 'curtain-foreground'
  | 'monsoon-courtyard'
  | 'instrumental-panoramic'
  | 'mehfil-lake';

export interface DaastaanCameraPose {
  readonly panX: number;     // normalized UV offset
  readonly panY: number;     // normalized UV offset
  readonly zoom: number;     // >= 1.0 safe overscan so plate edges never leak
  readonly parallax: number; // Z-depth displacement gain
  readonly vignette: number; // subtle framing darkness
  readonly focusBlur: number; // 0..1 gentle optical edge softening
}

export const DAASTAAN_CAMERAS: Readonly<Record<DaastaanCameraId, { desktop: DaastaanCameraPose; portrait: DaastaanCameraPose }>> = Object.freeze({
  'courtyard-wide': {
    desktop: { panX: 0.0, panY: 0.0, zoom: 1.05, parallax: 0.018, vignette: 0.46, focusBlur: 0.0 },
    portrait: { panX: 0.0, panY: 0.0, zoom: 1.06, parallax: 0.015, vignette: 0.48, focusBlur: 0.0 },
  },
  'arch-closeup': {
    desktop: { panX: -0.012, panY: 0.032, zoom: 1.18, parallax: 0.026, vignette: 0.56, focusBlur: 0.14 },
    portrait: { panX: 0.0, panY: 0.028, zoom: 1.16, parallax: 0.020, vignette: 0.55, focusBlur: 0.12 },
  },
  'water-reflection': {
    desktop: { panX: 0.006, panY: -0.068, zoom: 1.22, parallax: 0.022, vignette: 0.50, focusBlur: 0.08 },
    portrait: { panX: 0.0, panY: -0.056, zoom: 1.18, parallax: 0.018, vignette: 0.50, focusBlur: 0.08 },
  },
  'jharokha-window': {
    desktop: { panX: 0.046, panY: 0.036, zoom: 1.19, parallax: 0.024, vignette: 0.54, focusBlur: 0.12 },
    portrait: { panX: 0.025, panY: 0.032, zoom: 1.16, parallax: 0.018, vignette: 0.52, focusBlur: 0.10 },
  },
  'curtain-foreground': {
    desktop: { panX: -0.032, panY: 0.005, zoom: 1.12, parallax: 0.028, vignette: 0.52, focusBlur: 0.06 },
    portrait: { panX: -0.020, panY: 0.0, zoom: 1.11, parallax: 0.020, vignette: 0.52, focusBlur: 0.06 },
  },
  'monsoon-courtyard': {
    desktop: { panX: 0.0, panY: 0.014, zoom: 1.09, parallax: 0.020, vignette: 0.54, focusBlur: 0.05 },
    portrait: { panX: 0.0, panY: 0.012, zoom: 1.10, parallax: 0.016, vignette: 0.54, focusBlur: 0.05 },
  },
  'instrumental-panoramic': {
    desktop: { panX: 0.0, panY: 0.018, zoom: 1.08, parallax: 0.030, vignette: 0.42, focusBlur: 0.0 },
    portrait: { panX: 0.0, panY: 0.020, zoom: 1.08, parallax: 0.022, vignette: 0.44, focusBlur: 0.0 },
  },
  'mehfil-lake': {
    desktop: { panX: 0.0, panY: 0.0, zoom: 1.06, parallax: 0.022, vignette: 0.38, focusBlur: 0.0 },
    portrait: { panX: 0.0, panY: 0.0, zoom: 1.08, parallax: 0.016, vignette: 0.40, focusBlur: 0.0 },
  },
});

export interface DaastaanTransitionSignals {
  readonly outgoingTrackId?: string | null;
  readonly incomingTrackId?: string | null;
  readonly durationMs?: number;
  readonly strategy?: string | null;
  readonly choreographyStyle?: string | null;
  readonly bpmOut?: number;
  readonly bpmIn?: number;
  readonly tempoLocked?: boolean;
  readonly harmonicScore?: number;
  readonly energyOut?: number;
  readonly energyIn?: number;
  readonly outgoingCamelot?: string | null;
  readonly incomingCamelot?: string | null;
  readonly vocalProtected?: boolean;
  readonly lyricLineCount?: number;
  readonly incomingIntroMs?: number;
  readonly confidence?: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Selects one of the 7 authored DAASTAAN FLOW transitions using strictly musical,
 * structural, and environmental signals — NEVER song language or artist name.
 * Avoids repeating recent transitions whenever alternatives exist.
 */
export function selectDaastaanTransition(
  signals: DaastaanTransitionSignals,
  recentHistory: readonly DaastaanTransitionId[] = []
): DaastaanTransitionId {
  const scores: Record<DaastaanTransitionId, number> = {
    curtain: 1.0,
    reflection: 1.0,
    passage: 1.0,
    manuscript: 1.0,
    monsoon: 1.0,
    embers: 1.0,
    jharokha: 1.0,
  };

  const strategy = signals.strategy ?? '';
  const durationMs = signals.durationMs ?? 0;
  const energyOut = signals.energyOut;
  const energyIn = signals.energyIn;
  const energyDelta =
    typeof energyOut === 'number' && typeof energyIn === 'number' ? energyIn - energyOut : 0;
  const harmonic = typeof signals.harmonicScore === 'number' ? signals.harmonicScore : 0.55;
  const hasMinorKey =
    (signals.outgoingCamelot?.endsWith('A') ?? false) ||
    (signals.incomingCamelot?.endsWith('A') ?? false);
  const keyShift =
    signals.outgoingCamelot &&
    signals.incomingCamelot &&
    signals.outgoingCamelot !== signals.incomingCamelot;

  // Long instrumental handover -> Jharokha window reveal
  if (durationMs >= 7_200 || (signals.incomingIntroMs ?? 0) >= 7_500) {
    scores.jharokha += 3.2;
  }

  // Rising energy -> Embers
  if (
    energyDelta >= 0.14 ||
    strategy === 'breakdown_lift' ||
    strategy === 'bass_exchange' ||
    strategy === 'half_double_time'
  ) {
    scores.embers += 3.0;
  }

  // Strong rhythmic / beat-cut -> Curtain
  if (
    signals.tempoLocked ||
    strategy === 'drop_handover' ||
    strategy === 'rhythm_lock' ||
    strategy === 'percussive_handoff' ||
    strategy === 'stutter_drop' ||
    strategy === 'sidechain_pulse'
  ) {
    scores.curtain += 2.8;
  }

  // Low-energy emotional handover -> Reflection
  if (
    (typeof energyOut === 'number' && energyOut <= 0.45) ||
    (typeof energyIn === 'number' && energyIn <= 0.45) ||
    strategy === 'velvet_blend' ||
    strategy === 'vocal_relay' ||
    harmonic >= 0.8
  ) {
    scores.reflection += 2.7;
  }

  // Poetry-heavy or vocal-protected -> Manuscript
  if (signals.vocalProtected || (signals.lyricLineCount ?? 0) >= 34) {
    scores.manuscript += 2.9;
  }

  // Melancholic / minor / atmospheric echoes -> Monsoon
  if (
    hasMinorKey ||
    strategy === 'echo_out' ||
    strategy === 'dub_bridge' ||
    strategy === 'filter_echo_wash'
  ) {
    scores.monsoon += 2.9;
  }

  // Major atmospheric / harmonic change -> Passage (do not steal rising-energy Embers builds)
  if (
    strategy === 'atmospheric_passage' ||
    (keyShift && harmonic < 0.52) ||
    energyDelta <= -0.28
  ) {
    scores.passage += 3.1;
  }

  // Deterministic tie-breaker when analysis is sparse (never Math.random)
  const seed = hashSeed(`${signals.outgoingTrackId ?? ''}|${signals.incomingTrackId ?? ''}|${durationMs}`);
  for (let i = 0; i < DAASTAAN_TRANSITION_LIST.length; i++) {
    const id = DAASTAAN_TRANSITION_LIST[i];
    const jitter = ((seed >>> (i * 4)) & 0xf) / 100;
    scores[id] += jitter;
  }

  // Strictly penalize immediate repeat and lightly penalize 2nd-most-recent
  if (recentHistory.length > 0) {
    scores[recentHistory[recentHistory.length - 1]] -= 100;
  }
  if (recentHistory.length > 1) {
    scores[recentHistory[recentHistory.length - 2]] -= 2.2;
  }

  let best: DaastaanTransitionId = 'reflection';
  let bestScore = -Infinity;
  for (const id of DAASTAAN_TRANSITION_LIST) {
    if (scores[id] > bestScore) {
      bestScore = scores[id];
      best = id;
    }
  }
  return best;
}

export function mapVariantIndexToTransition(variantIndex: number): DaastaanTransitionId {
  const n = DAASTAAN_TRANSITION_LIST.length;
  const idx = ((Math.trunc(variantIndex) % n) + n) % n;
  return DAASTAAN_TRANSITION_LIST[idx];
}

export interface DaastaanEnvelopeState {
  readonly act: DaastaanTransitionAct;
  readonly progress: number;         // clamped 0..1
  readonly anticipation: number;     // 0..1 peaks around 15%
  readonly movement: number;         // 0..1 eases in 15..40%, holds, eases out 85..100%
  readonly handoverMask: number;     // 0..1 occlusion peak around 50% (curtain/arch/rain/ink)
  readonly swapProgress: number;     // 0..1 artwork/mood handover across 40..65%
  readonly incomingReveal: number;   // 0..1 rises across 65..85%
  readonly settle: number;           // 0..1 rises across 85..100%
}

/**
 * Authored 5-act FLOW timeline envelope matching the specification:
 *  0–15%:  environmental anticipation
 * 15–40%:  camera and foreground movement
 * 40–65%:  artwork & atmosphere handover around actual musical crossover
 * 65–85%:  incoming visual identity & lyric presentation
 * 85–100%: settle into new listening composition
 */
export function evaluateDaastaanEnvelope(rawProgress: number): DaastaanEnvelopeState {
  const p = clamp01(rawProgress);

  let act: DaastaanTransitionAct = 'anticipation';
  if (p >= 0.85) act = 'settle';
  else if (p >= 0.65) act = 'reveal';
  else if (p >= 0.40) act = 'handover';
  else if (p >= 0.15) act = 'approach';

  const anticipation = smoothstep(0.0, 0.15, p) * (1.0 - smoothstep(0.45, 0.90, p) * 0.65);
  const movement = smoothstep(0.10, 0.42, p) * (1.0 - smoothstep(0.76, 1.0, p));
  const handoverMask = smoothstep(0.24, 0.50, p) * (1.0 - smoothstep(0.55, 0.86, p));
  const swapProgress = smoothstep(0.40, 0.65, p);
  const incomingReveal = smoothstep(0.65, 0.85, p);
  const settle = smoothstep(0.85, 1.0, p);

  return {
    act,
    progress: p,
    anticipation,
    movement,
    handoverMask,
    swapProgress,
    incomingReveal,
    settle,
  };
}

/**
 * Deterministically picks one of the 7 restrained palace atmospheres using musical metadata only.
 */
export function resolveDaastaanAtmosphere(input: {
  trackId?: string;
  energy?: number;
  bpm?: number;
  musicalKey?: string;
  camelot?: string;
  trackProgress?: number;
}): DaastaanAtmosphereId {
  const progress = clamp01(input.trackProgress ?? 0);
  const keyText = (input.musicalKey || '').toLowerCase();
  const isMinor = keyText.includes('minor') || Boolean(input.camelot?.endsWith('A'));
  const isMajor = keyText.includes('major') || Boolean(input.camelot?.endsWith('B'));
  const energy = typeof input.energy === 'number' ? input.energy : undefined;
  const bpm = typeof input.bpm === 'number' ? input.bpm : undefined;

  // Late track coda may soften into dawn only on warm/calm songs
  if (progress > 0.86 && isMajor && (energy ?? 0.5) < 0.58) {
    return 'dawn';
  }
  if (energy !== undefined) {
    if (energy >= 0.72 && (bpm ?? 110) >= 115) return 'crimson';
    if (energy >= 0.64) return 'amber';
    if (energy <= 0.30 && isMinor) return 'monsoon';
    if (energy <= 0.36) return 'mist';
  }
  if (isMinor) {
    const h = hashSeed(input.trackId || 'daastaan') % 3;
    return h === 0 ? 'monsoon' : h === 1 ? 'midnight' : 'moonlit';
  }
  if (isMajor) {
    const h = hashSeed(input.trackId || 'daastaan') % 3;
    return h === 0 ? 'moonlit' : h === 1 ? 'amber' : 'dawn';
  }
  // Sparse metadata fallback: always recognizable moonlit courtyard with subtle track variety
  const fallbackPool: DaastaanAtmosphereId[] = ['moonlit', 'moonlit', 'midnight', 'mist', 'amber', 'monsoon'];
  return fallbackPool[hashSeed(input.trackId || 'daastaan') % fallbackPool.length];
}

export interface MutableAtmosphereState {
  skyTint: [number, number, number];
  horizonTint: [number, number, number];
  gradeWarmth: number;
  moonStrength: number;
  lampIntensity: number;
  rainIntensity: number;
  waterMotion: number;
  hazeDensity: number;
  curtainBreeze: number;
  shadowDepth: number;
  exposure: number;
}

export function cloneAtmosphere(params: DaastaanAtmosphereParams): MutableAtmosphereState {
  return {
    skyTint: [params.skyTint[0], params.skyTint[1], params.skyTint[2]],
    horizonTint: [params.horizonTint[0], params.horizonTint[1], params.horizonTint[2]],
    gradeWarmth: params.gradeWarmth,
    moonStrength: params.moonStrength,
    lampIntensity: params.lampIntensity,
    rainIntensity: params.rainIntensity,
    waterMotion: params.waterMotion,
    hazeDensity: params.hazeDensity,
    curtainBreeze: params.curtainBreeze,
    shadowDepth: params.shadowDepth,
    exposure: params.exposure,
  };
}

export function lerpAtmosphere(
  current: MutableAtmosphereState,
  target: DaastaanAtmosphereParams,
  dtSec: number,
  timeConstantSec = 3.2
): void {
  const k = 1 - Math.exp(-Math.max(0, dtSec) / Math.max(0.25, timeConstantSec));
  for (let i = 0; i < 3; i++) {
    current.skyTint[i] += (target.skyTint[i] - current.skyTint[i]) * k;
    current.horizonTint[i] += (target.horizonTint[i] - current.horizonTint[i]) * k;
  }
  current.gradeWarmth += (target.gradeWarmth - current.gradeWarmth) * k;
  current.moonStrength += (target.moonStrength - current.moonStrength) * k;
  current.lampIntensity += (target.lampIntensity - current.lampIntensity) * k;
  current.rainIntensity += (target.rainIntensity - current.rainIntensity) * k;
  current.waterMotion += (target.waterMotion - current.waterMotion) * k;
  current.hazeDensity += (target.hazeDensity - current.hazeDensity) * k;
  current.curtainBreeze += (target.curtainBreeze - current.curtainBreeze) * k;
  current.shadowDepth += (target.shadowDepth - current.shadowDepth) * k;
  current.exposure += (target.exposure - current.exposure) * k;
}

// ---------------------------------------------------------------------------
// THE MOMENT — Rare Intentional Highlight Events (strict 45s cooldown)
// ---------------------------------------------------------------------------
export type DaastaanMomentKind =
  | 'cloud-parting'
  | 'shadow-shift'
  | 'flower-petal'
  | 'lamp-swell'
  | 'reflection-reveal'
  | 'camera-expansion';

export const DAASTAAN_MOMENT_COOLDOWN_MS = 45_000;
export const DAASTAAN_MOMENT_KINDS: readonly DaastaanMomentKind[] = Object.freeze([
  'cloud-parting',
  'shadow-shift',
  'flower-petal',
  'lamp-swell',
  'reflection-reveal',
  'camera-expansion',
]);

export function resolveDaastaanMomentTrigger(params: {
  momentId: string;
  nowMs: number;
  lastTriggeredAtMs: number;
  lastMomentId: string | null;
  isFlowTransitionActive: boolean;
  seedHint: number;
}): { fire: boolean; kind: DaastaanMomentKind | null } {
  if (params.isFlowTransitionActive) return { fire: false, kind: null };
  if (!params.momentId || params.momentId === params.lastMomentId) return { fire: false, kind: null };
  if (params.lastTriggeredAtMs > 0 && params.nowMs - params.lastTriggeredAtMs < DAASTAAN_MOMENT_COOLDOWN_MS) {
    return { fire: false, kind: null };
  }
  const idx = Math.abs(Math.trunc(params.seedHint)) % DAASTAAN_MOMENT_KINDS.length;
  return { fire: true, kind: DAASTAAN_MOMENT_KINDS[idx] };
}

// ---------------------------------------------------------------------------
// MEHFIL — Secret Rare Extended Instrumental Lake-City Reveal
// ---------------------------------------------------------------------------
export const MEHFIL_MIN_UNINTERRUPTED_SONGS = 3;
export const MEHFIL_MIN_INSTRUMENTAL_MS = 10_000;

export interface MehfilSessionState {
  uninterruptedSongs: number;
  lastCompletedTrackId: string | null;
  skipBurstTimestamps: number[];
  lastTriggeredSongCount: number;
  active: boolean;
}

export function createMehfilState(): MehfilSessionState {
  return {
    uninterruptedSongs: 0,
    lastCompletedTrackId: null,
    skipBurstTimestamps: [],
    lastTriggeredSongCount: -10,
    active: false,
  };
}

export function recordMehfilTrackTransition(
  state: MehfilSessionState,
  event: { kind: 'completed' | 'manual_skip' | 'flow_mix'; trackId: string; nowMs: number }
): MehfilSessionState {
  if (event.kind === 'manual_skip') {
    const recent = [...state.skipBurstTimestamps.filter((t) => event.nowMs - t < 20_000), event.nowMs];
    // Rapid skip burst resets uninterrupted listening quietly
    const reset = recent.length >= 3;
    return {
      ...state,
      uninterruptedSongs: reset ? 0 : state.uninterruptedSongs,
      skipBurstTimestamps: recent,
      active: false,
    };
  }
  if (!event.trackId || event.trackId === state.lastCompletedTrackId) {
    return { ...state, active: false };
  }
  return {
    ...state,
    uninterruptedSongs: state.uninterruptedSongs + 1,
    lastCompletedTrackId: event.trackId,
    skipBurstTimestamps: state.skipBurstTimestamps.filter((t) => event.nowMs - t < 20_000),
    active: false,
  };
}

export function shouldTriggerMehfilScene(params: {
  state: MehfilSessionState;
  isInstrumentalGap: boolean;
  gapDurationMs: number | null;
  remainingMs: number | null;
  isFlowTransitionActive: boolean;
  isReducedMotion: boolean;
}): boolean {
  if (params.isReducedMotion || params.isFlowTransitionActive) return false;
  if (!params.isInstrumentalGap) return false;
  if (params.state.uninterruptedSongs < MEHFIL_MIN_UNINTERRUPTED_SONGS) return false;
  // Wait at least 1 song after previous MEHFIL revelation so it stays rare
  if (params.state.uninterruptedSongs <= params.state.lastTriggeredSongCount) return false;
  const isLongEnough =
    params.gapDurationMs === null || params.gapDurationMs >= MEHFIL_MIN_INSTRUMENTAL_MS;
  const hasTimeBeforeVocal = params.remainingMs === null || params.remainingMs >= 3_800;
  return isLongEnough && hasTimeBeforeVocal;
}

// ---------------------------------------------------------------------------
// Adaptive Performance Quality Tiers
// ---------------------------------------------------------------------------
export type DaastaanQualityTier = 'high' | 'medium' | 'low' | 'fallback';

export function resolveDaastaanQualityTier(input: {
  width: number;
  height: number;
  hardwareConcurrency?: number;
  saveData?: boolean;
  reducedMotion?: boolean;
  liteMode?: boolean;
  webglAvailable?: boolean;
}): DaastaanQualityTier {
  if (input.liteMode || input.webglAvailable === false) return 'fallback';
  if (input.saveData || input.reducedMotion) return 'low';
  const cores = input.hardwareConcurrency ?? 8;
  const isMobile = input.width < 768;
  if (cores <= 4 || input.width < 480) return 'low';
  if (isMobile || cores <= 6 || input.width < 1100) return 'medium';
  return 'high';
}

export interface DaastaanScriptMetrics {
  readonly isRTL: boolean;
  readonly isIndic: boolean;
  readonly isNastaliq: boolean;
  readonly lineHeight: string;
  readonly letterSpacing: string;
  readonly fontFamily: string;
}

const DA_DEVANAGARI = /[\u0900-\u097F\uA8E0-\uA8FF]/;
const DA_GURMUKHI = /[\u0A00-\u0A7F]/;
const DA_URDU_ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const DA_OTHER_INDIC = /[\u0980-\u09FF\u0A80-\u0AFF\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/;

/**
 * Script-aware typographic metrics guaranteeing intact Devanagari matras/conjuncts,
 * Gurmukhi shaping, and RTL Nastaliq Urdu descenders without splitting graphemes.
 */
export function resolveDaastaanScriptMetrics(text: string): DaastaanScriptMetrics {
  if (DA_URDU_ARABIC.test(text)) {
    return {
      isRTL: true,
      isIndic: false,
      isNastaliq: true,
      lineHeight: '1.82',
      letterSpacing: '0em',
      fontFamily: '"Noto Nastaliq Urdu", "Noto Sans Arabic", serif',
    };
  }
  if (DA_DEVANAGARI.test(text)) {
    return {
      isRTL: false,
      isIndic: true,
      isNastaliq: false,
      lineHeight: '1.52',
      letterSpacing: '0em',
      fontFamily: '"Noto Serif Devanagari", "Noto Sans Devanagari", serif',
    };
  }
  if (DA_GURMUKHI.test(text)) {
    return {
      isRTL: false,
      isIndic: true,
      isNastaliq: false,
      lineHeight: '1.50',
      letterSpacing: '0em',
      fontFamily: '"Noto Sans Gurmukhi", serif',
    };
  }
  if (DA_OTHER_INDIC.test(text)) {
    return {
      isRTL: false,
      isIndic: true,
      isNastaliq: false,
      lineHeight: '1.50',
      letterSpacing: '0em',
      fontFamily: '"Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", serif',
    };
  }
  return {
    isRTL: false,
    isIndic: false,
    isNastaliq: false,
    lineHeight: '1.22',
    letterSpacing: '0.012em',
    fontFamily: '"Cormorant Garamond", "Playfair Display", Georgia, serif',
  };
}

/**
 * Splits text strictly on whitespace boundaries so Indic conjuncts & matras
 * and RTL Arabic/Urdu shaping tokens are NEVER broken mid-grapheme cluster.
 */
export function splitSafeLyricWords(text: string): string[] {
  if (!text) return [];
  return text.trim().split(/\s+/).filter(Boolean);
}
