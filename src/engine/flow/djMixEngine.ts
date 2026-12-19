import { chooseAutoMix, type MixEvidence } from './strategies/AutoMix';
import { extractBeatGridFromPcm } from './analysis/BeatGrid';
import { chooseMixWindow, INTRO_WINDOW_MS, OUTRO_WINDOW_MS, type DjMixIntensity, type MixEdge } from './planning/MixWindow';
export type { DjMixIntensity } from './planning/MixWindow';
import { getStrategyDefinition } from './strategies/StrategyLibrary';
import { DEFAULT_FLOW_PRESET } from './config/defaults';
import { clampRateWithinStretchCap, clampUnit, computeEqualPowerGainPair } from './dsp/CrossfadeCurves';
import type { FlowStrategyId } from './execution/TransitionStateMachine';
import { resolvePairGenreMixPolicy, type GenreClassifierProfileHint, type GenreMixFamily } from './strategies/GenreTransitionPolicy';

export type DjMixPresetId =
  | 'auto'
  | 'cut_in_fade_out'
  | 'bass_swap'
  | 'filter_sweep'
  | 'fade';

export type EffectiveDjPresetId = Exclude<DjMixPresetId, 'auto'>;
export type DjTransitionBars = 'auto' | 2 | 4 | 8;

export interface DjTrackInput {
  id: string;
  title: string;
  artist?: string;
  durationMs: number;
  vibeTag?: string;
  firstLyricMs?: number;
  lastLyricMs?: number;
  introOffsetMs?: number;
  flowAnalysis?: {
    bpm?: number;
    musicalKey?: string;
    energy?: number;
    mood?: string;
    genre?: string;
  };
}

export interface DjAudioCueData {
  trackId: string;
  introCueMs: number;
  outroTrimMs: number;
  detectedBpm?: number;
  outroBpm?: number;
  introLevelDb?: number;
  outroLevelDb?: number;
  introEnergy?: number;
  outroEnergy?: number;
  introBassEnergy?: number;
  outroBassEnergy?: number;
  outroLastActiveMsFromEnd?: number;
  /** Time of a detected beat, relative to the track start or end. */
  introBeatMs?: number;
  outroBeatFromEndMs?: number;
  introEdge?: MixEdge;
  outroEdge?: MixEdge;
  /** 48 normalized mid/high RMS samples (0..1) */
  midWave: number[];
  /** 48 normalized low-end bass samples (0..1) */
  bassWave: number[];
  source: 'decoded' | 'heuristic';
}

export interface DjDeckDSPTarget {
  gain: number;
  bassGainDb: number;
  highpassHz: number;
}

export interface DjAutomationFrame {
  outgoing: DjDeckDSPTarget;
  incoming: DjDeckDSPTarget;
}

export type DjChoreographyStyle =
  | 'loop_roll_drop'
  | 'stem_vocal_relay'
  | 'echo_reverb_freeze'
  | 'fakeout_drop'
  | 'vinyl_brake'
  | 'half_time_bridge'
  | 'harmonic_swap';

export interface DjFxHints {
  readonly reverbWash: boolean;
  readonly echoFreeze: boolean;
  readonly loopRoll: boolean;
  readonly vocalIsolate: boolean;
  readonly vinylBrake: boolean;
  readonly midCarve: boolean;
}

export interface DjTransitionSummary {
  outgoingTrackId: string;
  outgoingTitle: string;
  outgoingArtist: string;
  outgoingAlbumArt?: string;
  outgoingBpm: number;
  outgoingCamelot: string;
  incomingTrackId: string;
  incomingTitle: string;
  incomingArtist: string;
  incomingAlbumArt?: string;
  incomingBpm: number;
  incomingCamelot: string;
  harmonicScore: number;
  requestedPreset: DjMixPresetId;
  effectivePreset: EffectiveDjPresetId;
  requestedBars: DjTransitionBars;
  effectiveBars: 2 | 4 | 8;
  durationMs: number;
  cueOutMs: number;
  cueInMs: number;
  skipOutSec: number;
  skipInSec: number;
  rateIncoming: number;
  tempoLocked: boolean;
  /** Offset from the start of the overlap to the first outgoing beat. */
  beatOffsetMs?: number;
  cueSource: 'decoded' | 'heuristic';
  strategy?: FlowStrategyId;
  strategyLabel?: string;
  strategyReason?: string;
  /** Signed level difference between the decoded intro and outro. */
  levelDeltaDb?: number;
  genreFamily?: GenreMixFamily;
  confidence?: number;
  /** Expressive multi-stage DJ choreography descriptor for DSP & visuals. */
  choreographyStyle?: DjChoreographyStyle;
  /** Ordered musical stages inside the overlap window. */
  choreographyStages?: readonly string[];
  /** Genre-aware phrase length in bars (8 for hip-hop, 16 for electronic/pop). */
  phraseBars?: 8 | 16;
  /** True when transition overlap & cues align to clean beat/bar phrase boundaries. */
  phraseAligned?: boolean;
  /** Outgoing buildup/setup window duration in ms before drop or vocal handover. */
  setupDurationMs?: number;
  /** Duration in ms to hold incoming audio silently ducked/cued to protect early vocals. */
  incomingHoldMs?: number;
  /** Suggested bar-aligned instrumental landing-pad loop length on incoming intro (0 if none). */
  incomingIntroLoopMs?: number;
  /** Tempo relation between outgoing and incoming tracks (`1:1`, `2:1`, or `1:2`). */
  tempoRatioMode?: '1:1' | '2:1' | '1:2';
  /** True when vocal timing rules shaped the transition hold or cue bounds. */
  vocalProtected?: boolean;
  /** Lightweight Pro-FX activation telemetry for downstream DSP & visual directors. */
  fxHints?: DjFxHints;
  /** Active DJ mix intensity mode (`crossfade` 9-12s, `light` ~1m, `heavy` <=2m). */
  mixIntensity?: DjMixIntensity;
  outgoingWave: { mid: number[]; bass: number[] };
  incomingWave: { mid: number[]; bass: number[] };
}

const KEY_TO_CAMELOT: Record<string, string> = {
  'ab minor': '1A', 'g# minor': '1A', 'b major': '1B', 'cb major': '1B',
  'eb minor': '2A', 'd# minor': '2A', 'f# major': '2B', 'gb major': '2B',
  'bb minor': '3A', 'a# minor': '3A', 'db major': '3B', 'c# major': '3B',
  'f minor': '4A', 'ab major': '4B', 'g# major': '4B',
  'c minor': '5A', 'eb major': '5B', 'd# major': '5B',
  'g minor': '6A', 'bb major': '6B', 'a# major': '6B',
  'd minor': '7A', 'f major': '7B',
  'a minor': '8A', 'c major': '8B',
  'e minor': '9A', 'g major': '9B',
  'b minor': '10A', 'd major': '10B',
  'f# minor': '11A', 'gb minor': '11A', 'a major': '11B',
  'c# minor': '12A', 'db minor': '12A', 'e major': '12B',
};

const MAX_CUE_CACHE = 40;
const audioCueCache = new Map<string, DjAudioCueData>();
const inFlightCueProbes = new Map<string, Promise<DjAudioCueData | null>>();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clampUnit((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SHORTHAND_NOTE_MAP: Record<string, string> = {
  ab: 'ab', 'g#': 'ab',
  eb: 'eb', 'd#': 'eb',
  bb: 'bb', 'a#': 'bb',
  f: 'f',
  c: 'c',
  g: 'g',
  d: 'd',
  a: 'a',
  e: 'e',
  b: 'b', cb: 'b',
  'f#': 'f#', gb: 'f#',
  'c#': 'c#', db: 'db',
};

export function musicalKeyToCamelot(rawKey?: string | null): string {
  if (!rawKey) return '—';
  const cleaned = rawKey
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b')
    .replace(/\bsharp\b/gi, '#')
    .replace(/\bflat\b/gi, 'b')
    .trim();
  if (!cleaned || /^(?:unknown|none|n\/a|-+|—)$/i.test(cleaned)) return '—';

  const camelotMatch = cleaned.match(/^(1[0-2]|[1-9])([ABab])$/);
  if (camelotMatch) {
    return `${camelotMatch[1]}${camelotMatch[2].toUpperCase()}`;
  }

  const normalized = cleaned.toLowerCase().replace(/\s+/g, ' ');
  if (KEY_TO_CAMELOT[normalized]) return KEY_TO_CAMELOT[normalized];

  // Parse shorthand formats like "Am", "F#m", "C#min", "Bbmaj", "E", "G maj", "Eb min"
  const shortMatch = normalized.match(/^([a-g][#b]?)\s*(maj(?:or)?|min(?:or)?|m)?$/i);
  if (!shortMatch) return '—';
  const note = SHORTHAND_NOTE_MAP[shortMatch[1].toLowerCase()];
  if (!note) return '—';
  const qualRaw = (shortMatch[2] || '').toLowerCase();
  const mode = qualRaw === 'm' || qualRaw.startsWith('min') ? 'minor' : 'major';
  return KEY_TO_CAMELOT[`${note} ${mode}`] ?? '—';
}

export function computeCamelotCompatibility(camelotA: string, camelotB: string): number {
  const parse = (code: string) => {
    const m = code.match(/^(1[0-2]|[1-9])([AB])$/);
    return m ? { num: Number(m[1]), mode: m[2] } : null;
  };
  const a = parse(camelotA);
  const b = parse(camelotB);
  if (!a || !b) return 0.68;

  const wheelDist = Math.min(Math.abs(a.num - b.num), 12 - Math.abs(a.num - b.num));

  if (wheelDist === 0 && a.mode === b.mode) return 1.0;
  if ((wheelDist === 0 && a.mode !== b.mode) || (wheelDist === 1 && a.mode === b.mode)) return 0.92;
  if (wheelDist === 2 && a.mode === b.mode) return 0.78;
  if (wheelDist === 1 && a.mode !== b.mode) return 0.65;
  return 0.4;
}

export function resolveTrackBpm(track: DjTrackInput): number {
  const explicit = track.flowAnalysis?.bpm;
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit >= 30 && explicit <= 240) {
    let bpm = explicit;
    while (bpm < 60) bpm *= 2;
    while (bpm > 195) bpm /= 2;
    return Math.round(bpm);
  }
  const hay = `${track.title} ${track.vibeTag || ''}`.toLowerCase();
  const hash = stableHash(`${track.id}:${track.title}`);
  if (/(slowed|reverb|ballad|ambient|lofi|acoustic|ghazal|qawwali|sufi|unplugged|interlude|classical)/.test(hay)) {
    return 78 + (hash % 16);
  }
  if (/(drill|rage|trap|808|phonk|dnb|drum\s*&\s*bass)/.test(hay)) {
    return 134 + (hash % 18);
  }
  if (/(house|techno|edm|dance|bhangra|club|garba|disco|remix)/.test(hay)) {
    return 118 + (hash % 14);
  }
  return 94 + (hash % 18);
}

export function computeBeatmatchRate(
  outgoingBpm: number,
  incomingBpm: number
): {
  rateIncoming: number;
  bpmDeltaPct: number;
  tempoLocked: boolean;
  isHalfDouble: boolean;
  tempoRatioMode: '1:1' | '2:1' | '1:2';
} {
  if (!outgoingBpm || !incomingBpm) {
    return { rateIncoming: 1, bpmDeltaPct: 0, tempoLocked: false, isHalfDouble: false, tempoRatioMode: '1:1' };
  }
  // Handle half-time / double-time (e.g. ~70 vs ~140, ~85 vs ~170) cleanly within safe bounds.
  const rawCandidates: Array<{ target: number; mode: '1:1' | '2:1' | '1:2' }> = [
    { target: incomingBpm, mode: '1:1' },
    { target: incomingBpm * 2, mode: '2:1' },
    { target: incomingBpm * 0.5, mode: '1:2' },
  ];
  const candidateEntries = rawCandidates.filter((entry) => entry.target >= 30 && entry.target <= 260);

  let bestTarget = incomingBpm;
  let bestMode: '1:1' | '2:1' | '1:2' = '1:1';
  let minRatioDiff = Infinity;
  for (const cand of candidateEntries) {
    const diff = Math.abs(outgoingBpm / cand.target - 1);
    if (diff < minRatioDiff) {
      minRatioDiff = diff;
      bestTarget = cand.target;
      bestMode = cand.mode;
    }
  }
  const rawRatio = outgoingBpm / bestTarget;
  const bpmDeltaPct = Math.round(minRatioDiff * 100);
  const bpmRatio = Math.max(outgoingBpm, incomingBpm) / Math.max(1, Math.min(outgoingBpm, incomingBpm));
  const isHalfDouble = bestMode !== '1:1' && bpmRatio >= 1.82 && bpmRatio <= 2.18;

  if (rawRatio < 0.88 || rawRatio > 1.14) {
    return {
      rateIncoming: 1,
      bpmDeltaPct,
      tempoLocked: false,
      isHalfDouble: false,
      tempoRatioMode: '1:1',
    };
  }
  const clamped = Math.max(0.92, Math.min(1.08, rawRatio));
  return {
    rateIncoming: Number(clamped.toFixed(4)),
    bpmDeltaPct,
    tempoLocked: Math.abs(clamped - 1) <= 0.08,
    isHalfDouble,
    tempoRatioMode: bestMode,
  };
}

export function generateHeuristicWaveforms(
  seedKey: string,
  energy: number,
  mode: 'outro' | 'intro',
  bins = 48
): { mid: number[]; bass: number[] } {
  const hash = stableHash(seedKey);
  const mid: number[] = [];
  const bass: number[] = [];
  const baseLevel = Math.max(0.28, Math.min(0.92, 0.36 + energy * 0.5));

  for (let i = 0; i < bins; i++) {
    const t = i / Math.max(1, bins - 1);
    const beatPulse = 0.68 + 0.32 * Math.abs(Math.sin(t * Math.PI * 8 + (hash % 7)));
    const jitter = ((stableHash(`${seedKey}:${i}`) % 28) - 14) / 100;
    const envelope =
      mode === 'outro'
        ? t < 0.48
          ? 1.0
          : 1.0 - smoothstep(0.48, 1.0, t) * 0.72
        : t < 0.25
          ? 0.28 + smoothstep(0, 0.25, t) * 0.72
          : 1.0;

    const midVal = Math.max(0.1, Math.min(1, baseLevel * beatPulse * envelope + jitter));
    const bassVal = Math.max(
      0.08,
      Math.min(1, midVal * (0.65 + energy * 0.35) * (t % 0.125 < 0.06 ? 1.12 : 0.78))
    );
    mid.push(Number(midVal.toFixed(3)));
    bass.push(Number(bassVal.toFixed(3)));
  }

  return { mid, bass };
}

export function buildHeuristicCueData(track: DjTrackInput): DjAudioCueData {
  const durMs = Math.max(0, track.durationMs || 180_000);
  const energy = track.flowAnalysis?.energy ?? 0.55;
  const hay = `${track.title} ${track.vibeTag || ''} ${track.flowAnalysis?.genre || ''}`.toLowerCase();
  const isLongBalladOrAmbient = durMs >= 195_000 || /(ambient|slow|ballad|acoustic|lofi|interlude|full video)/.test(hay);
  const isRapOrPopHook = /\b(hip\s*-?hop|rap|trap|drill|pop|dance|phonk)\b/.test(hay);

  // Respect songs whose best vocals/hooks sit right at the opening or end climax
  let introCueMs = 0;
  let outroTrimMs = 0;
  if (durMs >= 110_000) {
    introCueMs = isLongBalladOrAmbient ? 14_000 : isRapOrPopHook ? 0 : energy < 0.5 ? 10_000 : 4_000;
    outroTrimMs = isLongBalladOrAmbient ? 14_000 : isRapOrPopHook ? 4_500 : energy < 0.5 ? 12_000 : 6_000;
  } else if (durMs >= 70_000) {
    introCueMs = isRapOrPopHook ? 0 : 4_000;
    outroTrimMs = 5_000;
  }

  if (typeof track.firstLyricMs === 'number' && track.firstLyricMs >= 0 && track.firstLyricMs <= 8_500) {
    introCueMs = 0;
  }
  if (typeof track.lastLyricMs === 'number' && track.lastLyricMs > 0 && durMs - track.lastLyricMs <= 10_000) {
    outroTrimMs = Math.max(0, Math.min(3_500, durMs - track.lastLyricMs - 1_500));
  }

  // Clamp safely against track bounds (never skip past 18% of incoming or 20% off outgoing)
  introCueMs = Math.min(28_000, Math.round(durMs * 0.16), introCueMs);
  outroTrimMs = Math.min(28_000, Math.round(durMs * 0.2), outroTrimMs);

  const outroWave = generateHeuristicWaveforms(`${track.id}:out`, energy, 'outro');
  return {
    trackId: track.id,
    introCueMs,
    outroTrimMs,
    midWave: outroWave.mid,
    bassWave: outroWave.bass,
    source: 'heuristic',
  };
}

/**
 * Analyzes an actual decoded AudioBuffer PCM slice to locate exact kick/RMS beat drop cues
 * and true 48-bin dual-band waveform arrays — works automatically for any newly added artist.
 */
export function analyzeDecodedPcmCues(
  trackId: string,
  channelData: Float32Array,
  sampleRate: number,
  windowDurationSec: number,
  mode: 'intro' | 'outro',
  grid = extractBeatGridFromPcm(channelData, sampleRate)
): {
  cueOffsetMs: number;
  edge: MixEdge;
  midWave: number[];
  bassWave: number[];
  detectedBpm?: number;
  beatMs?: number;
  levelDb?: number;
  energy?: number;
  bassEnergy?: number;
} {
  const totalSamples = channelData.length;
  const bins = 48;
  const step = Math.max(1, Math.floor(totalSamples / bins));
  const midWave: number[] = [];
  const bassWave: number[] = [];
  let maxRms = 1e-4;

  // Compute low-pass moving average energy (sub-160Hz) and full-band RMS per slice at full sample rate (no stride aliasing)
  const rawMid: number[] = [];
  const rawBass: number[] = [];
  const lpAlpha = Math.min(0.4, (2 * Math.PI * 160) / Math.max(8000, sampleRate));
  let lp = 0;

  for (let b = 0; b < bins; b++) {
    const start = b * step;
    const end = b === bins - 1 ? totalSamples : Math.min(totalSamples, start + step);
    let sumSq = 0;
    let lpSumSq = 0;
    let count = 0;
    for (let i = start; i < end; i++) {
      const x = channelData[i];
      lp += lpAlpha * (x - lp);
      sumSq += x * x;
      lpSumSq += lp * lp;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const bassRms = count > 0 ? Math.sqrt(lpSumSq / count) : 0;
    rawMid.push(rms);
    rawBass.push(bassRms);
    if (rms > maxRms) maxRms = rms;
  }

  for (let b = 0; b < bins; b++) {
    midWave.push(Number(Math.max(0.06, Math.min(1, rawMid[b] / maxRms)).toFixed(3)));
    bassWave.push(Number(Math.max(0.05, Math.min(1, (rawBass[b] / maxRms) * 1.45)).toFixed(3)));
  }

  // Estimate representative body RMS and bass from active bins so slow ambient openings
  // advance straight to the beat drop while immediate openings stay at 0ms.
  const activeMid = rawMid.filter((v) => v >= 0.025).sort((a, b) => a - b);
  const medianBodyRms = activeMid.length > 0 ? activeMid[Math.floor(activeMid.length * 0.65)] : maxRms * 0.5;
  const activeBassBins = rawBass.filter((_, b) => rawMid[b] >= 0.025).sort((a, b) => a - b);
  const medianBodyBass = activeBassBins.length > 0 ? activeBassBins[Math.floor(activeBassBins.length * 0.65)] : 0;
  let sumMidSq = 0;
  let sumBassSq = 0;
  for (let b = 0; b < bins; b++) {
    sumMidSq += rawMid[b] * rawMid[b];
    sumBassSq += rawBass[b] * rawBass[b];
  }
  const activeEnergy = activeMid.length >= 6 ? Number(clampUnit(medianBodyRms * 3.1).toFixed(3)) : undefined;
  const activeBass = activeMid.length >= 6 && sumMidSq > 1e-10
    ? Number(clampUnit(Math.sqrt(sumBassSq / sumMidSq)).toFixed(3))
    : undefined;

  let cueOffsetMs = 0;
  if (mode === 'intro') {
    // Preserve iconic/energetic openings: if first ~4.5s already hold body & bass punch, start at 0ms.
    const openingSlices = Math.max(3, Math.floor(bins * 0.16));
    let earlyEnergySum = 0;
    let earlyBassSum = 0;
    for (let b = 0; b < openingSlices; b++) {
      earlyEnergySum += rawMid[b];
      earlyBassSum += rawBass[b];
    }
    const earlyMeanRms = earlyEnergySum / openingSlices;
    const earlyMeanBass = earlyBassSum / openingSlices;
    const hasEarlyBody = earlyMeanRms >= Math.max(0.035, medianBodyRms * 0.65);
    const hasEarlyBass = medianBodyBass <= 1e-4 || earlyMeanBass >= medianBodyBass * 0.45;

    if (hasEarlyBody && (hasEarlyBass || earlyMeanRms >= medianBodyRms * 0.85)) {
      cueOffsetMs = 0;
    } else {
      // Scan intro slice for where sustained beat/bass body ("the moment") enters.
      let firstBeatBin = 0;
      for (let b = 0; b < bins - 2; b++) {
        const aboveNoiseFloor = rawMid[b] >= 0.028;
        const steadyEnergy = midWave[b] >= 0.48 && (midWave[b + 1] ?? 0) >= 0.45;
        const bassPresent = medianBodyBass <= 1e-4 || bassWave[b] >= 0.38 || (bassWave[b + 1] ?? 0) >= 0.42;
        if (aboveNoiseFloor && steadyEnergy && bassPresent) {
          firstBeatBin = b;
          break;
        }
      }
      const foundMs = Math.round((firstBeatBin / bins) * windowDurationSec * 1000);
      cueOffsetMs = foundMs >= 3500 ? Math.min(INTRO_WINDOW_MS, foundMs) : 0;
    }
  } else {
    // A loud ending is music. Leave it playing through the handoff.
    const climaxTailStart = Math.floor(bins * 0.7);
    let tailSum = 0;
    for (let b = climaxTailStart; b < bins; b++) tailSum += rawMid[b];
    const tailMeanRms = tailSum / Math.max(1, bins - climaxTailStart);

    if (tailMeanRms >= Math.max(0.04, medianBodyRms * 0.58)) {
      cueOffsetMs = 0;
    } else {
      // Scan backwards from tail to trim genuine trailing dead-air / ambient decay
      let activeTailBin = bins - 1;
      for (let b = bins - 1; b >= Math.floor(bins * 0.15); b--) {
        if (rawMid[b] >= 0.025 && midWave[b] >= 0.36) {
          activeTailBin = b;
          break;
        }
      }
      const trailingBins = Math.max(0, bins - 1 - activeTailBin);
      const trimmedMs = Math.round((trailingBins / bins) * windowDurationSec * 1000);
      cueOffsetMs = Math.min(OUTRO_WINDOW_MS, trimmedMs);
    }
  }

  // Keep display bins independent of tempo. A 48-bin waveform loses individual kicks.
  const trusted = grid.confidence >= 0.5 && grid.beatsMs.length >= 6 && grid.bpm !== null;
  const beats = grid.downbeatsMs.length ? grid.downbeatsMs : grid.beatsMs;
  return {
    cueOffsetMs, midWave, bassWave,
    edge: {
      durationMs: Math.round(windowDurationSec * 1000),
      phrasesMs: trusted ? grid.phraseBoundariesMs : [],
      level: midWave, bass: bassWave,
    },
    // Compare typical active levels, never a quiet fade or digital silence.
    levelDb: activeMid.length >= 6 ? 20 * Math.log10(medianBodyRms) : undefined,
    energy: activeEnergy,
    bassEnergy: activeBass,
    detectedBpm: trusted ? grid.bpm ?? undefined : undefined,
    beatMs: trusted ? beats[mode === 'intro' ? 0 : beats.length - 1] : undefined,
  };
}

export function getCachedTrackAudioCues(trackId: string): DjAudioCueData | undefined {
  return audioCueCache.get(trackId);
}

/**
 * Bound both transfer and PCM work. Allow up to 320 kbps plus some container
 * overhead, then retain only the measured time windows, never raw samples.
 */
export async function probeTrackAudioCues(
  track: DjTrackInput,
  streamUrl: string,
  externalSignal?: AbortSignal,
  onDecodedPcm?: (samples: Float32Array, sampleRate: number, durationSec: number, beatGrid: ReturnType<typeof extractBeatGridFromPcm>) => void
): Promise<DjAudioCueData | null> {
  if (!track.id || !streamUrl || externalSignal?.aborted || typeof window === 'undefined' || typeof fetch === 'undefined') {
    return null;
  }
  const existing = audioCueCache.get(track.id);
  if (existing?.source === 'decoded') return existing;

  const activePromise = inFlightCueProbes.get(track.id);
  if (activePromise) return activePromise;

  const probePromise = (async (): Promise<DjAudioCueData | null> => {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    let ctx: AudioContext | null = null;
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => ctrl.abort(), 3800) : null;
      const reqSignal =
        externalSignal && ctrl && typeof AbortSignal.any === 'function'
          ? AbortSignal.any([externalSignal, ctrl.signal])
          : (ctrl?.signal ?? externalSignal);
      let buf: ArrayBuffer;
      let totalResourceBytes = 0;
      try {
        const res = await fetch(streamUrl, {
          headers: { Range: 'bytes=0-1310719' },
          mode: 'cors',
          signal: reqSignal,
        });
        if (!res.ok && res.status !== 206) return null;
        const cr = res.headers.get('content-range');
        const crMatch = cr?.match(/\/(\d+)$/);
        if (crMatch) totalResourceBytes = Number(crMatch[1]) || 0;
        const size = Number(res.headers.get('content-length'));
        if (res.status === 200 && (!size || size > 1_310_720)) {
          await res.body?.cancel();
          return null;
        }
        buf = await res.arrayBuffer();
        if (res.status === 200) totalResourceBytes = buf.byteLength;
      } finally {
        if (tid) clearTimeout(tid);
      }

      if (buf.byteLength < 8192) return null;
      ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      const ch0 = decoded.getChannelData(0).subarray(0, decoded.sampleRate * 38);
      const headSeconds = ch0.length / decoded.sampleRate;
      if (externalSignal?.aborted) return null;
      const beatGrid = extractBeatGridFromPcm(ch0, decoded.sampleRate);
      if (onDecodedPcm) {
        try {
          onDecodedPcm(ch0, decoded.sampleRate, headSeconds, beatGrid);
        } catch {
          // Non-fatal observer hook
        }
      }
      const analyzed = analyzeDecodedPcmCues(
        track.id,
        ch0,
        decoded.sampleRate,
        headSeconds,
        'intro',
        beatGrid
      );

      // Probe true tail slice via HTTP Range when stream exposes Content-Range total size so climax endings aren't chopped
      let outroBpm: number | undefined;
      let outroLevelDb: number | undefined;
      let outroEnergy: number | undefined;
      let outroBassEnergy: number | undefined;
      let outroLastActiveMsFromEnd: number | undefined;
      let outroBeatFromEndMs: number | undefined;
      let outroEdge: MixEdge | undefined;
      let realOutroTrimMs = 0;
      if (totalResourceBytes > 0 && !externalSignal?.aborted) {
        const tailCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const tailTid = tailCtrl ? setTimeout(() => tailCtrl.abort(), 3800) : null;
        const tailSignal =
          externalSignal && tailCtrl && typeof AbortSignal.any === 'function'
            ? AbortSignal.any([externalSignal, tailCtrl.signal])
            : (tailCtrl?.signal ?? externalSignal);
        try {
          // Some providers cap every range (e.g. 512 KiB). Request the last
          // available chunk there, otherwise a capped response misses the end.
          const rangeLimit = buf.byteLength < 1_310_720 ? buf.byteLength : 1_703_936;
          const tailBytes = Math.min(rangeLimit, Math.ceil(buf.byteLength * 42 / decoded.duration));
          const tailStart = Math.max(0, totalResourceBytes - tailBytes);
          const tailRes = totalResourceBytes <= buf.byteLength ? null : await fetch(streamUrl, {
            headers: { Range: `bytes=${tailStart}-${totalResourceBytes - 1}` },
            mode: 'cors',
            signal: tailSignal,
          });
          if (!tailRes || (tailRes.status === 206 && tailRes.headers.get('content-range')?.endsWith(`-${totalResourceBytes - 1}/${totalResourceBytes}`))) {
            const tailBuf = tailRes ? await tailRes.arrayBuffer() : buf;
            if (tailBuf.byteLength >= 8192) {
              const tailDecoded = tailRes ? await ctx.decodeAudioData(tailBuf) : decoded;
              const tail = tailDecoded.getChannelData(0).subarray(-tailDecoded.sampleRate * OUTRO_WINDOW_MS / 1000);
              const tailSeconds = tail.length / tailDecoded.sampleRate;
              const tailAnalyzed = analyzeDecodedPcmCues(
                track.id,
                tail,
                tailDecoded.sampleRate,
                tailSeconds,
                'outro'
              );
              outroEdge = tailAnalyzed.edge;
              realOutroTrimMs = tailAnalyzed.cueOffsetMs;
              outroLevelDb = tailAnalyzed.levelDb;
              outroEnergy = tailAnalyzed.energy;
              outroBassEnergy = tailAnalyzed.bassEnergy;
              outroLastActiveMsFromEnd = tailAnalyzed.cueOffsetMs;
              if (tailAnalyzed.beatMs !== undefined) {
                outroBpm = tailAnalyzed.detectedBpm;
                outroBeatFromEndMs = tailSeconds * 1000 - tailAnalyzed.beatMs;
              }
            }
          } else {
            await tailRes.body?.cancel();
          }
        } catch {
          // Preserve the ending if the tail cannot be decoded in isolation.
        } finally {
          if (tailTid) clearTimeout(tailTid);
        }
      }

      const result: DjAudioCueData = {
        trackId: track.id,
        introCueMs: analyzed.cueOffsetMs,
        introEdge: analyzed.edge,
        outroEdge,
        outroTrimMs: realOutroTrimMs,
        detectedBpm: analyzed.detectedBpm,
        introBeatMs: analyzed.beatMs,
        introLevelDb: analyzed.levelDb,
        outroLevelDb,
        introEnergy: analyzed.energy,
        outroEnergy,
        introBassEnergy: analyzed.bassEnergy,
        outroBassEnergy,
        outroLastActiveMsFromEnd,
        outroBpm,
        outroBeatFromEndMs,
        midWave: analyzed.midWave,
        bassWave: analyzed.bassWave,
        source: 'decoded',
      };

      if (audioCueCache.size >= MAX_CUE_CACHE) {
        const oldest = audioCueCache.keys().next().value;
        if (oldest) audioCueCache.delete(oldest);
      }
      audioCueCache.set(track.id, result);
      return result;
    } catch {
      return null;
    } finally {
      if (ctx && ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
      inFlightCueProbes.delete(track.id);
    }
  })();

  inFlightCueProbes.set(track.id, probePromise);
  return probePromise;
}

export function resolveEffectiveDjPreset(
  requested: DjMixPresetId,
  bpmDeltaPct: number,
  harmonicScore: number,
  energyDelta: number,
  tempoLocked = true
): EffectiveDjPresetId {
  if (requested !== 'auto') return requested;
  if (!tempoLocked || bpmDeltaPct > 16) return 'filter_sweep';
  if (harmonicScore >= 0.78 && bpmDeltaPct <= 8) return 'cut_in_fade_out';
  if (energyDelta >= 0.18 || harmonicScore >= 0.65) return 'bass_swap';
  return 'cut_in_fade_out';
}

export function resolveEffectiveBars(
  requested: DjTransitionBars,
  bpmDeltaPct: number,
  harmonicScore: number
): 2 | 4 | 8 {
  if (requested !== 'auto') return requested;
  if (bpmDeltaPct <= 6 && harmonicScore >= 0.85) return 8;
  if (bpmDeltaPct <= 14) return 4;
  return 2;
}

/**
 * Evaluates exact Volume (Cyan), Bass EQ Shelf (Yellow), and High-Pass Filter (Pink)
 * curves at normalized mix progress t in [0, 1].
 */
export function evaluateDjAutomation(
  preset: EffectiveDjPresetId,
  progress: number
): DjAutomationFrame {
  const t = clampUnit(progress);

  if (preset === 'cut_in_fade_out') {
    // Matches the Spotify Mix "Cut in fade out" + "Long bass cut":
    // Outgoing holds steady first half then sweeps out; incoming enters immediately with bass cut, then swaps bass at beat drop.
    const outGain = t <= 0.45 ? 1.0 : Math.cos((Math.PI * ((t - 0.45) / 0.55)) / 2);
    const inGain =
      t < 0.06
        ? smoothstep(0, 0.06, t) * 0.88
        : 0.88 + 0.12 * smoothstep(0.06, 0.55, t);
    const outBassDb = t < 0.48 ? 0 : -22 * smoothstep(0.48, 0.88, t);
    const inBassDb = t < 0.5 ? -24 : -24 * (1 - smoothstep(0.5, 0.64, t));
    const outHpf = t < 0.42 ? 20 : 20 + 1850 * Math.pow((t - 0.42) / 0.58, 1.75);
    const inHpf = t < 0.42 ? 20 + 380 * (1 - smoothstep(0, 0.42, t)) : 20;

    return {
      outgoing: { gain: outGain, bassGainDb: outBassDb, highpassHz: outHpf },
      incoming: { gain: inGain, bassGainDb: inBassDb, highpassHz: inHpf },
    };
  }

  if (preset === 'bass_swap') {
    const pair = computeEqualPowerGainPair(t);
    const outBassDb = t < 0.44 ? 0 : -24 * smoothstep(0.44, 0.54, t);
    const inBassDb = t < 0.46 ? -24 : -24 * (1 - smoothstep(0.46, 0.56, t));
    const outHpf = t < 0.55 ? 20 : 20 + 520 * smoothstep(0.55, 1.0, t);
    const inHpf = t < 0.35 ? 20 + 260 * (1 - smoothstep(0, 0.35, t)) : 20;
    return {
      outgoing: { gain: pair.outgoingGain, bassGainDb: outBassDb, highpassHz: outHpf },
      incoming: { gain: pair.incomingGain, bassGainDb: inBassDb, highpassHz: inHpf },
    };
  }

  if (preset === 'filter_sweep') {
    const outGain = Math.cos((Math.PI * t) / 2);
    const inGain = Math.sin((Math.PI * clampUnit((t - 0.08) / 0.92)) / 2);
    const outBassDb = -20 * smoothstep(0.05, 0.6, t);
    const inBassDb = -22 * (1 - smoothstep(0.38, 0.72, t));
    const outHpf = 20 + 2400 * Math.pow(t, 1.9);
    const inHpf = 20 + 1150 * Math.pow(1 - smoothstep(0, 0.72, t), 1.6);
    return {
      outgoing: { gain: outGain, bassGainDb: outBassDb, highpassHz: outHpf },
      incoming: { gain: inGain, bassGainDb: inBassDb, highpassHz: inHpf },
    };
  }

  // 'fade' (clean constant-power crossfade)
  const pair = computeEqualPowerGainPair(t);
  return {
    outgoing: { gain: pair.outgoingGain, bassGainDb: 0, highpassHz: 20 },
    incoming: { gain: pair.incomingGain, bassGainDb: 0, highpassHz: 20 },
  };
}

/** Planning has seconds of lead time. Keep cue analysis off the frame-rate
 * path until the deck is armed. Seeks and queue edits invalidate the wait. */
export class DjPlanningClock {
  private lastPosition = -Infinity;
  private lastRevision = -1;
  private lastTrack = '';

  shouldPlan(trackId: string, revision: number, position: number): boolean {
    const elapsed = position - this.lastPosition;
    if (this.lastTrack === trackId && this.lastRevision === revision && elapsed >= 0 && elapsed < 500) {
      return false;
    }
    this.lastTrack = trackId;
    this.lastRevision = revision;
    this.lastPosition = position;
    return true;
  }
}

function quantizePhraseBarCount(rawBarsThatFit: number): number {
  return [16, 8, 4, 2, 1].find((bars) => bars <= rawBarsThatFit) ?? 0;
}

function getStrategyImpactRatio(strategy: FlowStrategyId, beats: number): number {
  if (strategy === 'drop_handover') return beats >= 4 ? 0.7 : 0.72;
  if (strategy === 'stutter_drop') return 0.72;
  if (strategy === 'breakdown_lift') return 0.625;
  return 0.5;
}

function hasExplicitTrackGenreMetadata(
  track: DjTrackInput,
  profile?: GenreClassifierProfileHint | null
): boolean {
  return Boolean(
    track.flowAnalysis?.genre?.trim() ||
      track.vibeTag?.trim() ||
      track.flowAnalysis?.mood?.trim() ||
      profile?.context?.subgenres?.length
  );
}

function resolveDjChoreographyDescriptor(params: {
  strategy: FlowStrategyId;
  volumeOnly: boolean;
  tempoLocked: boolean;
  isHalfDouble: boolean;
  tempoRatioMode: '1:1' | '2:1' | '1:2';
  bpmDeltaPct: number;
  crossGenreJump: boolean;
  energyOut: number;
  energyIn: number;
  energyRatio?: number;
  levelDeltaDb?: number;
  vocalOverlap?: boolean;
  vocalProtected: boolean;
  incomingHoldMs: number;
  setupDurationMs: number;
  barMs: number;
  firstLyricMs?: number;
  lastLyricMs?: number;
}): {
  choreographyStyle?: DjChoreographyStyle;
  choreographyStages?: readonly string[];
  fxHints?: DjFxHints;
} {
  const {
    strategy,
    volumeOnly,
    tempoLocked,
    isHalfDouble,
    tempoRatioMode,
    bpmDeltaPct,
    crossGenreJump,
    energyOut,
    energyIn,
    energyRatio,
    levelDeltaDb,
    vocalOverlap,
    vocalProtected,
    incomingHoldMs,
    setupDurationMs,
    barMs,
    firstLyricMs,
    lastLyricMs,
  } = params;
  if (volumeOnly || strategy === 'continuity' || strategy === 'energy_reset') {
    return {};
  }

  let choreographyStyle: DjChoreographyStyle;
  let choreographyStages: readonly string[];

  if (strategy === 'half_double_time' || (tempoLocked && isHalfDouble && tempoRatioMode !== '1:1')) {
    choreographyStyle = 'half_time_bridge';
    choreographyStages = ['tempo_ratio_lock', 'half_time_groove_weave', 'bass_exchange_drop', 'phrase_settle'];
  } else if (
    strategy === 'vocal_relay' ||
    ((vocalOverlap || (firstLyricMs !== undefined && firstLyricMs <= 2000 && setupDurationMs < barMs * 2)) &&
      strategy === 'velvet_blend')
  ) {
    choreographyStyle = 'stem_vocal_relay';
    choreographyStages = ['mid_carve_pocket', 'vocal_isolate_float', 'bass_handover', 'clean_release'];
  } else if (strategy === 'stutter_drop') {
    choreographyStyle = 'loop_roll_drop';
    choreographyStages = ['hpf_tension_rise', 'loop_halve_roll', 'quarter_beat_breath', 'downbeat_slam'];
  } else if (
    strategy === 'breakdown_lift' ||
    (strategy === 'drop_handover' && ((energyRatio ?? 1) >= 1.2 || (levelDeltaDb ?? 0) >= 4))
  ) {
    choreographyStyle = 'fakeout_drop';
    choreographyStages = ['spectrum_narrow_lift', 'reverb_tension_swell', 'fakeout_breath', 'full_spectrum_drop'];
  } else if (strategy === 'drop_handover') {
    choreographyStyle = 'loop_roll_drop';
    choreographyStages = ['outgoing_build_sweep', 'beat_fill_roll', 'downbeat_drop', 'echo_tail_clear'];
  } else if (
    strategy === 'percussive_handoff' ||
    (strategy === 'echo_out' && !tempoLocked && (bpmDeltaPct >= 16 || crossGenreJump) && energyOut >= 0.72 && energyOut - energyIn >= 0.12)
  ) {
    choreographyStyle = 'vinyl_brake';
    choreographyStages = ['phrase_lock', 'spin_down_brake', 'beat_one_slam'];
  } else if (
    strategy === 'filter_echo_wash' ||
    strategy === 'echo_out' ||
    strategy === 'dub_bridge' ||
    strategy === 'atmospheric_passage' ||
    (strategy === 'dissolve' && crossGenreJump)
  ) {
    choreographyStyle = 'echo_reverb_freeze';
    choreographyStages = ['resonant_filter_sweep', 'echo_reverb_wash', 'freeze_tail_hold', 'incoming_bass_open'];
  } else {
    choreographyStyle = 'harmonic_swap';
    choreographyStages = ['phrase_weave', 'high_shelf_tame', 'downbeat_bass_swap', 'tail_dissolve'];
  }

  return {
    choreographyStyle,
    choreographyStages,
    fxHints: {
      reverbWash: choreographyStyle === 'echo_reverb_freeze' || choreographyStyle === 'fakeout_drop',
      echoFreeze:
        strategy === 'filter_echo_wash' ||
        strategy === 'echo_out' ||
        strategy === 'dub_bridge' ||
        strategy === 'atmospheric_passage',
      loopRoll: choreographyStyle === 'loop_roll_drop',
      vocalIsolate: choreographyStyle === 'stem_vocal_relay' || (incomingHoldMs > 0 && lastLyricMs !== undefined),
      vinylBrake: choreographyStyle === 'vinyl_brake',
      midCarve: choreographyStyle === 'stem_vocal_relay' || choreographyStyle === 'harmonic_swap' || vocalProtected,
    },
  };
}

/** Computes full DJ transition parameters cleanly for any track pair (existing or newly added artists). */
export function computeSmartDjTransition(
  outgoing: DjTrackInput,
  incoming: DjTrackInput,
  options: {
    preset?: DjMixPresetId;
    bars?: DjTransitionBars;
    smartSkip?: boolean;
    evidence?: MixEvidence;
    outgoingCues?: DjAudioCueData | null;
    incomingCues?: DjAudioCueData | null;
    outgoingProfile?: GenreClassifierProfileHint | null;
    incomingProfile?: GenreClassifierProfileHint | null;
    outgoingAlbumArt?: string;
    incomingAlbumArt?: string;
    /** Optional vocal gap / phrase break timestamps (ms) for mid-track DJ exits. */
    outgoingPhraseBreaksMs?: readonly number[];
    /** Clean instrumental pauses right after a finished chorus/hook. */
    outgoingPostHookBreaksMs?: readonly number[];
    /** Zones where exiting would cut into or right before a chorus/hook. */
    outgoingProtectedZones?: readonly { readonly startMs: number; readonly endMs: number }[];
    /** Optional meaningful lyric word-match bridge anchored across outgoing/incoming phrases. */
    wordBridge?: { readonly word: string; readonly cueOutMs: number; readonly cueInMs: number } | null;
    /** DJ intensity setting: `crossfade` (9-12s edges), `light` (last ~1m), or `heavy` (anywhere <=2m). */
    intensity?: DjMixIntensity;
  } = {}
): DjTransitionSummary {
  const requestedPreset = options.preset ?? 'auto';
  const requestedBars = options.bars ?? 'auto';
  const smartSkip = options.smartSkip ?? true;
  const intensity: DjMixIntensity = options.intensity ?? 'heavy';

  const outCues = options.outgoingCues ?? getCachedTrackAudioCues(outgoing.id) ?? buildHeuristicCueData(outgoing);
  const inCues = options.incomingCues ?? getCachedTrackAudioCues(incoming.id) ?? buildHeuristicCueData(incoming);

  const outgoingBpm = outCues.outroBpm ?? outCues.detectedBpm ?? resolveTrackBpm(outgoing);
  const incomingBpm = inCues.detectedBpm ?? resolveTrackBpm(incoming);
  const outgoingCamelot = musicalKeyToCamelot(outgoing.flowAnalysis?.musicalKey);
  const incomingCamelot = musicalKeyToCamelot(incoming.flowAnalysis?.musicalKey);
  const harmonicScore = computeCamelotCompatibility(outgoingCamelot, incomingCamelot);

  const match = computeBeatmatchRate(outgoingBpm, incomingBpm);
  const bpmDeltaPct = match.bpmDeltaPct;
  // Estimated genre tempos can guide effects, but never pitch-shift a song based on a title.
  const measured = Boolean((outCues.outroBpm || outCues.detectedBpm || outgoing.flowAnalysis?.bpm) &&
    (inCues.detectedBpm || incoming.flowAnalysis?.bpm));
  // A capped stretch cannot lock a 6% mismatch. Only use timed moves within the live 4% limit.
  const matched = measured && match.tempoLocked && Math.abs(match.rateIncoming - 1) <= 0.04001;
  const energyOut = outgoing.flowAnalysis?.energy ?? outCues.outroEnergy ?? outCues.introEnergy ?? 0.55;
  const energyIn = incoming.flowAnalysis?.energy ?? inCues.introEnergy ?? 0.55;
  const hasEnergyPair =
    (outgoing.flowAnalysis?.energy != null || outCues.outroEnergy != null || outCues.introEnergy != null) &&
    (incoming.flowAnalysis?.energy != null || inCues.introEnergy != null);
  const hasAnyEnergyCue =
    outgoing.flowAnalysis?.energy != null ||
    outCues.outroEnergy != null ||
    outCues.introEnergy != null ||
    incoming.flowAnalysis?.energy != null ||
    inCues.introEnergy != null;
  const levelDeltaDb = inCues.introLevelDb !== undefined && outCues.outroLevelDb !== undefined
    ? inCues.introLevelDb - outCues.outroLevelDb : undefined;

  const { policy, crossGenreJump } = resolvePairGenreMixPolicy(
    { ...outgoing, artist: outgoing.artist || '' },
    { ...incoming, artist: incoming.artist || '' },
    options.outgoingProfile,
    options.incomingProfile
  );

  const durOutMs = Math.max(0, outgoing.durationMs || 180_000);
  const durInMs = Math.max(0, incoming.durationMs || 180_000);
  const inBarMs = (60_000 / incomingBpm) * 4;
  const first = incoming.firstLyricMs;
  const last = outgoing.lastLyricMs;
  const outgoingTailRoomMs = last !== undefined && durOutMs > last ? durOutMs - last : undefined;
  const instrumentalRoom = last !== undefined && durOutMs - last >= 12_000 &&
    first !== undefined && first >= 12_000;
  const resolvedLevelDelta = options.evidence?.levelDeltaDb ?? levelDeltaDb;
  const hasGenreCues =
    options.evidence?.hasGenreCues ||
    hasExplicitTrackGenreMetadata(outgoing, options.outgoingProfile) ||
    hasExplicitTrackGenreMetadata(incoming, options.incomingProfile);
  const hasEnergyCues =
    options.evidence?.hasEnergyCues || hasAnyEnergyCue || resolvedLevelDelta !== undefined;
  const hasLyricCues =
    options.evidence?.hasLyricCues || first !== undefined || last !== undefined;
  const energyRatio =
    options.evidence?.energyRatio ??
    (hasEnergyPair ? Number((energyIn / Math.max(0.08, energyOut)).toFixed(3)) : undefined);

  const slowIncomingIntro = Boolean(
    options.evidence?.slowIncomingIntro ||
      ((inCues.introCueMs ?? 0) < 1500 &&
        energyIn < 0.42 &&
        energyOut >= 0.56 &&
        energyIn <= energyOut - 0.14)
  );

  const auto = chooseAutoMix({
    ...options.evidence,
    instrumentalRoom,
    slowIncomingIntro,
    wordBridgeWord: options.wordBridge?.word,
    heavyBass: options.evidence?.heavyBass ||
      (outCues.outroBassEnergy !== undefined && inCues.introBassEnergy !== undefined &&
       Math.min(outCues.outroBassEnergy, inCues.introBassEnergy) >= 0.58),
    openingVocal: options.evidence?.openingVocal || (first !== undefined && first <= 2000),
    vocalEndMs: options.evidence?.vocalEndMs ?? last,
    firstLyricMs: options.evidence?.firstLyricMs ?? first,
    energyRatio,
    outgoingTailRoomMs: options.evidence?.outgoingTailRoomMs ?? outgoingTailRoomMs,
    hasGenreCues,
    hasEnergyCues,
    hasLyricCues,
    family: policy.family,
    crossGenre: crossGenreJump,
    matched, measured,
    halfTime: match.isHalfDouble,
    harmony: harmonicScore,
    energyOut,
    energyIn,
    levelDeltaDb: resolvedLevelDelta,
    energyChange: hasEnergyPair ? energyIn - energyOut : undefined,
    tags: [outgoing, incoming].flatMap(t => [t.title, t.vibeTag, t.flowAnalysis?.genre, t.flowAnalysis?.mood]).join(' '),
  });
  const manualStrategy: Record<EffectiveDjPresetId, FlowStrategyId> = {
    bass_swap: 'bass_exchange', cut_in_fade_out: 'percussive_handoff',
    filter_sweep: 'dissolve', fade: 'continuity',
  };
  const strategy: FlowStrategyId =
    intensity === 'crossfade' && requestedPreset === 'auto'
      ? (matched ? 'rhythm_lock' : (energyOut < 0.5 && energyIn < 0.5 ? 'velvet_blend' : 'continuity'))
      : requestedPreset === 'auto'
        ? auto.strategy
        : manualStrategy[requestedPreset];
  const definition = getStrategyDefinition(strategy);
  const tempoLocked = requestedPreset === 'auto'
    ? matched && definition.allowsTimeStretch && !options.evidence?.volumeOnly
    : measured && match.tempoLocked;
  const rateIncoming = tempoLocked ? clampRateWithinStretchCap(match.rateIncoming) : 1;
  const effectivePreset = resolveEffectiveDjPreset(
    requestedPreset, bpmDeltaPct, harmonicScore, Math.abs(energyOut - energyIn), tempoLocked
  );
  const phraseBars: 8 | 16 = policy.family === 'rap_hiphop' ? 8 : 16;
  const effectiveBars: 2 | 4 | 8 = requestedBars !== 'auto' ? requestedBars :
    instrumentalRoom && policy.family === 'rap_hiphop' && requestedPreset === 'auto' ? 4 :
    strategy === 'filter_echo_wash' && !measured && requestedPreset === 'auto' ? 8 :
    strategy === 'continuity' && requestedPreset === 'auto' ? 4 :
    strategy === 'half_double_time' && requestedPreset === 'auto' ? (outgoingBpm >= 120 ? 4 : 2) :
    policy.family === 'rap_hiphop' && strategy !== 'rhythm_lock' ? 2 :
    requestedPreset === 'auto' ? (definition.defaultOverlapBars >= 6 ? 8 : definition.defaultOverlapBars >= 4 ? 4 : 2) :
    resolveEffectiveBars(requestedBars, bpmDeltaPct, harmonicScore);

  // The outgoing deck runs at 1x throughout the overlap and owns the clock.
  const beatMs = 60_000 / outgoingBpm;
  const barMs = beatMs * 4;
  const freeTiming = !measured && requestedPreset === 'auto' && requestedBars === 'auto';
  const targetFadeMs = freeTiming && strategy === 'continuity' ? DEFAULT_FLOW_PRESET.defaultCrossfadeMs
    : freeTiming && strategy === 'filter_echo_wash' ? 14_000
    : Math.round(barMs * effectiveBars);
  // Keep the overlap within the strategy, mix intensity mode, and short-track limits.
  const intensityMaxMs =
    intensity === 'crossfade'
      ? 12_000
      : intensity === 'light'
        ? 18_000
        : DEFAULT_FLOW_PRESET.maxCrossfadeMs;
  const maxSafeFade =
    durOutMs > 30_000
      ? Math.min(intensityMaxMs, requestedPreset === 'auto' ? definition.maxDurationMs : Infinity)
      : Math.max(1200, Math.min(4000, Math.round(durOutMs * 0.35)));
  const minSafeFade =
    durOutMs > 30_000
      ? (intensity === 'crossfade' ? Math.min(9_000, maxSafeFade) : 1800)
      : Math.min(1200, maxSafeFade);
  const rawBarsThatFit = Math.floor((maxSafeFade + 0.5) / barMs);
  const snappedBars = quantizePhraseBarCount(rawBarsThatFit);
  const phraseCap = snappedBars > 0 && !freeTiming ? Math.round(snappedBars * barMs) : maxSafeFade;
  const autoMix = requestedPreset === 'auto';

  const useContinuousWindow = smartSkip && durOutMs >= 75_000 && intensity !== 'crossfade';
  // Decouple incoming opening-vocal clamping from multi-bar buildup strategies:
  // tight vocal_relay / percussive_handoff / energy_reset still shorten cleanly,
  // while buildup/FX strategies retain a 4-8 bar setup and hold incoming silent until the drop.
  const isTightVocalOrCut =
    strategy === 'vocal_relay' || strategy === 'percussive_handoff' || strategy === 'energy_reset';
  const inVocalLimit = !autoMix || intensity === 'crossfade'
    ? Infinity
    : isTightVocalOrCut
      ? first === undefined
        ? Infinity
        : first <= 2000
          ? Math.min(barMs, 2500)
          : first / rateIncoming
      : Infinity;
  const outVocalLimit =
    autoMix && last && !useContinuousWindow && intensity !== 'crossfade'
      ? Math.max(2200, (durOutMs - last) / 0.72)
      : Infinity;
  const vocalLimit = Math.min(inVocalLimit, outVocalLimit);
  const crossfadeTargetMs =
    intensity === 'crossfade' && durOutMs > 30_000
      ? Math.max(9_000, Math.min(12_000, Math.round(barMs * (Math.round(10_500 / barMs) || 4))))
      : targetFadeMs;
  const durationMs = Math.round(Math.max(minSafeFade, Math.min(
    intensity === 'crossfade' ? 12_000 : phraseCap,
    intensity === 'crossfade' ? crossfadeTargetMs : targetFadeMs,
    vocalLimit,
    durInMs * 0.4 / rateIncoming
  )));
  const maxCueOut = Math.max(0, durOutMs - durationMs);
  let cueOutMs = maxCueOut;
  let cueInMs = 0;
  let minOut = Math.max(0, durOutMs - OUTRO_WINDOW_MS);
  if (smartSkip && (autoMix || useContinuousWindow || intensity === 'crossfade')) {
    const window = chooseMixWindow({
      end: durOutMs, nextDuration: durInMs, overlap: durationMs, rate: rateIncoming,
      outgoing: outCues, incoming: inCues, firstVoice: first, lastVoice: last,
      preserveHookMs: policy.preserveHookIntroWindowMs,
      intensity,
      continuousSet: useContinuousWindow,
      phraseBreaksMs: options.outgoingPhraseBreaksMs,
      postHookBreaksMs: options.outgoingPostHookBreaksMs,
      protectedZones: options.outgoingProtectedZones,
    });
    if (durOutMs >= 45_000) {
      cueOutMs = window.cueOutMs;
      minOut = window.minOut;
    }
    if (durInMs >= 45_000) cueInMs = window.cueInMs;
  } else if (smartSkip) {
    if (durOutMs >= 45_000) cueOutMs -= Math.max(0, Math.min(
      durOutMs * 0.22, outCues.outroTrimMs || 0, durOutMs - (last || 0) - 2200
    ));
    if (durInMs >= 45_000) cueInMs = Math.min(inCues.source === 'decoded' ? INTRO_WINDOW_MS : 4000,
      durInMs * 0.22, inCues.introCueMs || 0);
  }
  const hasWordBridge = Boolean(
    useContinuousWindow &&
      options.wordBridge &&
      options.wordBridge.cueOutMs >= minOut &&
      options.wordBridge.cueOutMs <= maxCueOut &&
      options.wordBridge.cueInMs <= Math.max(0, durInMs - durationMs * rateIncoming - 4000)
  );
  if (hasWordBridge && options.wordBridge) {
    cueOutMs = options.wordBridge.cueOutMs;
    cueInMs = options.wordBridge.cueInMs;
  }
  const hookLockMs = (inCues.introCueMs ?? 0) >= 8_000
    ? Math.min(policy.preserveHookIntroWindowMs, 3_500)
    : policy.preserveHookIntroWindowMs;
  if (!hasWordBridge && first !== undefined && intensity !== 'crossfade') {
    cueInMs = first <= hookLockMs ? 0 : Math.min(cueInMs, Math.max(0, first - 1500));
  }
  // An explicit video pre-roll precedes the song's lyric timeline.
  if (smartSkip && intensity !== 'crossfade' && durInMs >= 45_000 && (incoming.introOffsetMs ?? 0) > 1500) {
    cueInMs = Math.max(cueInMs, Math.min(INTRO_WINDOW_MS, durInMs * 0.3, incoming.introOffsetMs!));
  }
  // Snap un-pinned instrumental intro skips cleanly onto 4-bar half-phrase boundaries when BPM is measured.
  if (
    smartSkip &&
    measured &&
    first === undefined &&
    (incoming.introOffsetMs ?? 0) <= 1500 &&
    !inCues.introEdge?.phrasesMs?.length &&
    cueInMs >= inBarMs * 3
  ) {
    const phraseUnitMs = inBarMs * 4;
    const snappedIn = Math.round(cueInMs / phraseUnitMs) * phraseUnitMs;
    const maxAllowedIn = Math.min(INTRO_WINDOW_MS, Math.round(durInMs * 0.35), Math.max(0, durInMs - durationMs * rateIncoming - 4000));
    if (
      snappedIn >= (cueInMs >= 10_000 ? 9_600 : 0) &&
      snappedIn <= maxAllowedIn &&
      Math.abs(snappedIn - cueInMs) <= inBarMs * 1.5
    ) {
      cueInMs = snappedIn;
    }
  }
  cueOutMs = Math.max(minOut, cueOutMs);

  // Snap un-pinned multi-bar outro/mid-track trims onto genre-aware phrase grids before fine beat-phase locking.
  const phraseBeatAnchor =
    outCues.outroBeatFromEndMs !== undefined
      ? durOutMs - outCues.outroBeatFromEndMs
      : useContinuousWindow
        ? outCues.introBeatMs
        : undefined;
  if (
    smartSkip &&
    measured &&
    (last === undefined || useContinuousWindow) &&
    !outCues.outroEdge?.phrasesMs?.length &&
    phraseBeatAnchor !== undefined &&
    maxCueOut - cueOutMs >= barMs * 2
  ) {
    const hasVocalGapSnap = Boolean(
      useContinuousWindow &&
        (hasWordBridge ||
          options.outgoingPostHookBreaksMs?.some((b) => Math.abs(b - cueOutMs) < 120) ||
          options.outgoingPhraseBreaksMs?.some((b) => Math.abs(b - cueOutMs) < 120))
    );
    const halfPhraseBars = hasVocalGapSnap ? 1 : phraseBars / 2;
    const phraseStepMs = barMs * halfPhraseBars;
    const offsetFromAnchor = phraseBeatAnchor - cueOutMs;
    const k = Math.round(offsetFromAnchor / phraseStepMs);
    const snappedOut = Math.round(phraseBeatAnchor - k * phraseStepMs);
    const snapTolerance = hasVocalGapSnap ? barMs * 0.75 : barMs * 2;
    if (snappedOut >= minOut && snappedOut <= maxCueOut && Math.abs(snappedOut - cueOutMs) <= snapTolerance) {
      cueOutMs = snappedOut;
    }
  }

  // Match beat phase by moving the overlap, leaving opening vocals and offsets intact.
  let beatOffsetMs: number | undefined;
  const fineAnchor =
    outCues.outroBeatFromEndMs !== undefined
      ? durOutMs - outCues.outroBeatFromEndMs
      : useContinuousWindow
        ? outCues.introBeatMs
        : undefined;
  if (fineAnchor !== undefined) {
    const phase = (ms: number) => ((ms % beatMs) + beatMs) % beatMs;
    if (tempoLocked && smartSkip && inCues.introBeatMs !== undefined) {
      const firstIn = (inCues.introBeatMs - cueInMs) / rateIncoming;
      const shift = phase(fineAnchor - firstIn - cueOutMs);
      if (maxCueOut - cueOutMs >= shift) {
        cueOutMs = Math.min(maxCueOut, Math.round(cueOutMs + shift));
      } else if (shift > 15 && beatMs - shift > 15 && cueOutMs >= beatMs) {
        // When ending is loud (skipOutMs = 0), step slightly earlier within 1 beat so kicks phase-lock cleanly.
        const backShift = beatMs - shift;
        cueOutMs = Math.max(minOut, Math.round(cueOutMs - backShift));
      }
    }
    beatOffsetMs = phase(fineAnchor - cueOutMs);
  }

  const beats = durationMs / beatMs;
  const impactRatio = getStrategyImpactRatio(strategy, beats);
  const impactMs = Math.round(durationMs * impactRatio);
  const preDropIntroRoomMs = first !== undefined ? Math.max(0, (first - cueInMs) / rateIncoming) : Infinity;
  const needsDecoupledHold =
    !isTightVocalOrCut && first !== undefined && preDropIntroRoomMs < durationMs * 0.72;
  const incomingHoldMs = needsDecoupledHold
    ? Math.max(
        0,
        Math.min(
          durationMs - Math.max(600, Math.round(minSafeFade * 0.5)),
          Math.round(impactMs - Math.min(preDropIntroRoomMs * 0.65, barMs * 0.25))
        )
      )
    : 0;
  const incomingIntroLoopMs =
    needsDecoupledHold && first !== undefined && first >= inBarMs && cueInMs === 0
      ? Math.min(Math.round(inBarMs * 2), Math.floor(first / inBarMs) * Math.round(inBarMs))
      : 0;
  const setupDurationMs = isTightVocalOrCut ? Math.round(durationMs * 0.5) : impactMs;
  const vocalProtected = Boolean(
    first !== undefined && (isTightVocalOrCut || needsDecoupledHold || cueInMs <= Math.max(0, first - 1500))
  ) || Boolean(last !== undefined && cueOutMs >= last - durationMs * 0.35);
  const twoBarMs = barMs * 2;
  const barRemainder = twoBarMs > 0 ? durationMs % twoBarMs : 0;
  const barAligned = measured && (barRemainder <= 35 || twoBarMs - barRemainder <= 35);
  const phraseAligned = Boolean(
    barAligned &&
      (outCues.outroBeatFromEndMs !== undefined ||
        Boolean(outCues.outroEdge?.phrasesMs?.length) ||
        Boolean(inCues.introEdge?.phrasesMs?.length) ||
        snappedBars >= 2)
  );
  const choreography = resolveDjChoreographyDescriptor({
    strategy,
    volumeOnly: Boolean(options.evidence?.volumeOnly),
    tempoLocked,
    isHalfDouble: match.isHalfDouble,
    tempoRatioMode: match.tempoRatioMode,
    bpmDeltaPct,
    crossGenreJump,
    energyOut,
    energyIn,
    energyRatio,
    levelDeltaDb: resolvedLevelDelta,
    vocalOverlap: options.evidence?.vocalOverlap,
    vocalProtected,
    incomingHoldMs,
    setupDurationMs,
    barMs,
    firstLyricMs: first,
    lastLyricMs: last,
  });

  const inWave =
    inCues.source === 'decoded'
      ? { mid: inCues.midWave, bass: inCues.bassWave }
      : generateHeuristicWaveforms(`${incoming.id}:in`, energyIn, 'intro');

  return {
    outgoingTrackId: outgoing.id,
    outgoingTitle: outgoing.title,
    outgoingArtist: outgoing.artist ?? '',
    outgoingAlbumArt: options.outgoingAlbumArt,
    outgoingBpm,
    outgoingCamelot,
    incomingTrackId: incoming.id,
    incomingTitle: incoming.title,
    incomingArtist: incoming.artist ?? '',
    incomingAlbumArt: options.incomingAlbumArt,
    incomingBpm,
    incomingCamelot,
    harmonicScore,
    requestedPreset,
    effectivePreset,
    requestedBars,
    effectiveBars,
    durationMs,
    cueOutMs,
    cueInMs,
    skipOutSec: Math.round((maxCueOut - cueOutMs) / 1000),
    skipInSec: Math.round(cueInMs / 1000),
    rateIncoming,
    tempoLocked,
    cueSource: inCues.source === 'decoded' || outCues.source === 'decoded' ? 'decoded' : 'heuristic',
    strategy,
    strategyLabel: definition.label,
    strategyReason: requestedPreset === 'auto' ? auto.reason : undefined,
    levelDeltaDb,
    beatOffsetMs,
    genreFamily: policy.family,
    phraseBars,
    phraseAligned,
    setupDurationMs,
    incomingHoldMs,
    incomingIntroLoopMs,
    tempoRatioMode: match.tempoRatioMode,
    vocalProtected,
    mixIntensity: intensity,
    ...choreography,
    outgoingWave: { mid: outCues.outroEdge?.level ?? outCues.midWave, bass: outCues.outroEdge?.bass ?? outCues.bassWave },
    incomingWave: inWave,
  };
}
