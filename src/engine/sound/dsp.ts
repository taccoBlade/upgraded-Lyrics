/**
 * GATEKEEPENGINE V2 - Layer 1: Sound DSP Constants, Math & Persistence Leaf Module
 * Strictly depends ONLY on Layer 0 (../types/sound) so SoundCore.ts and index.ts
 * share these utilities with zero circular dependencies.
 */

import type {
  AudioEnergy,
  EqualizerBand,
  EqualizerPreset,
  DegradationReason,
  SoundLabPersistedSettings,
} from '../types/sound';

/**
 * ISO 266 standard preferred 1/1-octave center frequencies (31.5 Hz to 16 kHz).
 */
export const ISO_EQ_FREQUENCIES = [
  31.5,
  63,
  125,
  250,
  500,
  1000,
  2000,
  4000,
  8000,
  16000,
] as const;

/**
 * Standard quality factor Q for 1-octave peaking biquad filters
 * derived at the half-gain (G_dB / 2) crossover point:
 * Q = sqrt(2^1) / (2^1 - 1) = sqrt(2) ≈ 1.41421356
 */
export const ISO_PEAKING_Q = 1.4142135623730951;

/**
 * Minimum and maximum allowable equalizer band gain in decibels.
 */
export const MIN_BAND_GAIN_DB = -12.0;
export const MAX_BAND_GAIN_DB = 12.0;
export const MIN_PREAMP_GAIN_DB = -12.0;
export const MAX_PREAMP_GAIN_DB = 12.0;
export const MIN_STEREO_BALANCE = -1.0;
export const MAX_STEREO_BALANCE = 1.0;
export const HEADROOM_CEILING_DB = 12.0;
export const SOUND_LAB_STORAGE_KEY = 'gatekeep_sound_lab_settings_v1';

/**
 * Clamps a numeric value safely; non-finite values fall back to `fallback`.
 */
export function clampFinite(value: number, min: number, max: number, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/**
 * Derives the exact filter quality factor (Q) for a peaking biquad filter
 * with a specified octave bandwidth (N) evaluated at the half-gain point.
 *
 * Formula: Q = sqrt(2^N) / (2^N - 1)
 */
export function calculateBiquadQ(octaveBandwidth: number): number {
  if (octaveBandwidth <= 0) {
    throw new RangeError('Octave bandwidth must be greater than zero.');
  }
  const twoToN = Math.pow(2, octaveBandwidth);
  return Math.sqrt(twoToN) / (twoToN - 1);
}

/**
 * Evaluates the estimated filter response in decibels of a second-order
 * peaking or shelf filter at a test frequency f.
 */
function evaluateFilterDb(
  f: number,
  f0: number,
  type: 'lowshelf' | 'peaking' | 'highshelf',
  gainDb: number,
  q: number
): number {
  if (gainDb === 0) return 0;
  if (type === 'lowshelf') {
    const ratio = f / f0;
    return gainDb / (1 + Math.pow(ratio, 2));
  }
  if (type === 'highshelf') {
    const ratio = f0 / f;
    return gainDb / (1 + Math.pow(ratio, 2));
  }
  const ratio = f / f0;
  const deviation = Math.abs(ratio - 1 / ratio);
  return gainDb / (1 + Math.pow(deviation * q, 2));
}

/**
 * Static pre-allocated evaluation frequencies (31 log steps 20 Hz-20 kHz + 10 ISO center frequencies)
 * Pre-allocated once to eliminate per-evaluation GC pressure and allocation latency.
 */
const STATIC_TEST_FREQUENCIES: readonly number[] = (() => {
  const freqs: number[] = [];
  const minF = 20;
  const maxF = 20000;
  const steps = 30;
  for (let i = 0; i <= steps; i++) {
    freqs.push(minF * Math.pow(maxF / minF, i / steps));
  }
  for (const f0 of ISO_EQ_FREQUENCIES) {
    freqs.push(f0);
  }
  return Object.freeze(freqs);
})();

/**
 * Computes the maximum combined transfer function gain (in dB) across
 * the preamp stage + 10-band ISO equalizer cascade from 20 Hz to 20 kHz.
 */
export function computePeakCombinedGain(
  bandGainsDb: readonly number[],
  preampGainDb = 0
): number {
  const safePreamp = clampFinite(preampGainDb, MIN_PREAMP_GAIN_DB, MAX_PREAMP_GAIN_DB, 0);
  if (!bandGainsDb || bandGainsDb.length === 0) return Math.round(safePreamp * 100) / 100;

  let peakGain = -Infinity;
  for (let i = 0; i < STATIC_TEST_FREQUENCIES.length; i++) {
    const f = STATIC_TEST_FREQUENCIES[i];
    let combinedAtF = safePreamp;
    for (let k = 0; k < ISO_EQ_FREQUENCIES.length; k++) {
      const rawG = bandGainsDb[k] ?? 0;
      const g = clampFinite(rawG, MIN_BAND_GAIN_DB, MAX_BAND_GAIN_DB, 0);
      if (g === 0) continue;
      const f0 = ISO_EQ_FREQUENCIES[k];
      const type = k === 0 ? 'lowshelf' : k === 9 ? 'highshelf' : 'peaking';
      const q = k === 0 || k === 9 ? 1.0 : ISO_PEAKING_Q;
      combinedAtF += evaluateFilterDb(f, f0, type, g, q);
    }
    if (combinedAtF > peakGain) {
      peakGain = combinedAtF;
    }
  }

  if (!Number.isFinite(peakGain)) return Math.round(safePreamp * 100) / 100;
  return Math.round(peakGain * 100) / 100;
}

/**
 * Computes the maximum combined transfer function gain across the preamp + 10-band
 * cascade, and returns the automated master pre-attenuation gain compensation.
 *
 * Formula: DeltaG = -max(0, peakCombinedGain - 12.0 dB)
 */
export function computePreAttenuationGain(
  bandGainsDb: readonly number[],
  preampGainDb = 0
): number {
  const safePreamp = clampFinite(preampGainDb, MIN_PREAMP_GAIN_DB, MAX_PREAMP_GAIN_DB, 0);
  if ((!bandGainsDb || bandGainsDb.length === 0) && safePreamp <= HEADROOM_CEILING_DB) {
    return 0;
  }

  const peakGain = computePeakCombinedGain(bandGainsDb || [], safePreamp);
  const excessGain = Math.max(0, peakGain - HEADROOM_CEILING_DB);
  return excessGain === 0 ? 0 : -Math.round(excessGain * 100) / 100;
}

/**
 * Default flat 10-band equalizer configuration.
 */
export const DEFAULT_EQ_BANDS: readonly EqualizerBand[] = Object.freeze(
  ISO_EQ_FREQUENCIES.map((freq, index): EqualizerBand => ({
    index,
    frequencyHz: freq,
    type: index === 0 ? 'lowshelf' : index === 9 ? 'highshelf' : 'peaking',
    gainDb: 0.0,
    q: index === 0 || index === 9 ? 1.0 : ISO_PEAKING_Q,
  }))
);

/**
 * Decomposes raw 256-bin FFT frequency data (128 usable bins) into
 * 4 normalized psychoacoustic energy bands (subBass, lowMids, upperMids, treble)
 * plus backwards-compatible composite fields (bass, mid, treble, overall).
 */
export function calculateAudioEnergy(
  frequencyData: Uint8Array | null | undefined,
  analysisAvailable = true,
  degradationReason?: DegradationReason
): AudioEnergy {
  if (!frequencyData || frequencyData.length === 0 || !analysisAvailable) {
    return {
      bass: 0,
      mid: 0,
      treble: 0,
      overall: 0,
      subBass: 0,
      lowMids: 0,
      upperMids: 0,
      analysisAvailable: false,
      degradationReason: degradationReason ?? 'CORS_RESTRICTION',
    };
  }

  const binCount = frequencyData.length;
  const subBassEnd = Math.min(4, binCount);
  const bassEnd = Math.min(20, binCount);
  let subBassSum = 0;
  let lowMidsSum = 0;
  let bassSum = 0;
  for (let i = 0; i < bassEnd; i++) {
    const val = frequencyData[i] / 255.0;
    bassSum += val;
    if (i < subBassEnd) {
      subBassSum += val;
    } else {
      lowMidsSum += val;
    }
  }
  const subBassVal = subBassEnd > 0 ? subBassSum / subBassEnd : 0;
  const lowMidsVal = bassEnd > subBassEnd ? lowMidsSum / (bassEnd - subBassEnd) : 0;
  const bassVal = (bassSum / bassEnd) * 0.6 + subBassVal * 0.4;

  const midStart = bassEnd;
  const midEnd = Math.min(71, binCount);
  let midSum = 0;
  for (let i = midStart; i < midEnd; i++) {
    midSum += frequencyData[i] / 255.0;
  }
  const midVal = midEnd > midStart ? midSum / (midEnd - midStart) : 0;

  const trebleStart = midEnd;
  const trebleEnd = binCount;
  let trebleSum = 0;
  for (let i = trebleStart; i < trebleEnd; i++) {
    trebleSum += frequencyData[i] / 255.0;
  }
  const trebleVal = trebleEnd > trebleStart ? trebleSum / (trebleEnd - trebleStart) : 0;

  const overall = 0.5 * bassVal + 0.35 * midVal + 0.15 * trebleVal;

  const clampNorm = (v: number) => Math.max(0, Math.min(1, Math.round(v * 1000) / 1000));

  return {
    bass: clampNorm(bassVal),
    mid: clampNorm(midVal),
    treble: clampNorm(trebleVal),
    overall: clampNorm(overall),
    subBass: clampNorm(subBassVal),
    lowMids: clampNorm(lowMidsVal),
    upperMids: clampNorm(midVal),
    analysisAvailable: true,
  };
}

/**
 * Procedural harmonic pulse fallback when real Web Audio FFT is unavailable.
 */
export function generateProceduralHarmonicPulse(
  timeMs: number,
  isPlaying: boolean,
  degradationReason: DegradationReason = 'CORS_RESTRICTION'
): AudioEnergy {
  if (!isPlaying) {
    return {
      bass: 0,
      mid: 0,
      treble: 0,
      overall: 0,
      subBass: 0,
      lowMids: 0,
      upperMids: 0,
      analysisAvailable: false,
      degradationReason,
    };
  }

  const t = timeMs / 1000.0;
  const subBass = 0.38 + 0.36 * Math.sin(t * Math.PI * 2.0);
  const lowMids = 0.30 + 0.28 * Math.sin(t * Math.PI * 2.0 + 0.35);
  const bass = 0.35 + 0.35 * Math.sin(t * Math.PI * 2.0);
  const mid = 0.25 + 0.25 * Math.sin(t * Math.PI * 4.0 + 0.5);
  const treble = 0.2 + 0.2 * Math.sin(t * Math.PI * 6.0 + 1.0);
  const overall = 0.5 * bass + 0.35 * mid + 0.15 * treble;

  const clampNorm = (v: number) => Math.max(0, Math.min(1, Math.round(v * 1000) / 1000));

  return {
    bass: clampNorm(bass),
    mid: clampNorm(mid),
    treble: clampNorm(treble),
    overall: clampNorm(overall),
    subBass: clampNorm(subBass),
    lowMids: clampNorm(lowMids),
    upperMids: clampNorm(mid),
    analysisAvailable: false,
    degradationReason,
  };
}

/**
 * Standard factory equalizer presets (length 6 PoC invariant).
 */
export const EQUALIZER_PRESETS: readonly EqualizerPreset[] = Object.freeze([
  {
    id: 'flat',
    name: 'Flat',
    gainsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: 'bass-boost',
    name: 'Bass Boost',
    gainsDb: [7.0, 6.0, 5.0, 3.0, 1.0, 0, 0, 0, 0, 0],
  },
  {
    id: 'vocal-boost',
    name: 'Vocal Presence',
    gainsDb: [-2.0, -1.0, 0, 2.0, 4.0, 5.0, 3.0, 1.0, 0, -1.0],
  },
  {
    id: 'electronic',
    name: 'Electronic / Dance',
    gainsDb: [6.0, 5.0, 2.0, 0, -1.0, 2.0, 4.0, 5.0, 4.0, 3.0],
  },
  {
    id: 'rock',
    name: 'Rock / Metal',
    gainsDb: [5.0, 4.0, 3.0, 1.0, -1.0, -1.0, 2.0, 4.0, 5.0, 5.0],
  },
  {
    id: 'acoustic',
    name: 'Acoustic / Classical',
    gainsDb: [4.0, 3.0, 2.0, 1.0, 2.0, 2.0, 3.0, 3.0, 2.0, 1.0],
  },
]);

/**
 * Sound Lab curated studio equalizer profiles (M8).
 */
export const SOUND_LAB_PRESETS: readonly EqualizerPreset[] = Object.freeze([
  {
    id: 'flat',
    name: 'Flat',
    gainsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: 'bass-boost',
    name: 'Bass Boost',
    gainsDb: [7.0, 6.0, 4.5, 2.5, 0.5, 0, 0, 0, 0, 0],
  },
  {
    id: 'vocal-clarity',
    name: 'Vocal Clarity',
    gainsDb: [-2.5, -1.5, -0.5, 1.5, 3.5, 5.0, 4.5, 2.0, 0.5, -1.0],
  },
  {
    id: 'late-night',
    name: 'Late Night',
    gainsDb: [-4.0, -2.0, 0, 2.0, 2.5, 2.5, 1.5, 0, -2.0, -3.5],
  },
  {
    id: 'acoustic',
    name: 'Acoustic',
    gainsDb: [3.0, 2.0, 1.5, 1.0, 2.0, 1.5, 2.5, 3.0, 2.0, 1.5],
  },
]);

export const DEFAULT_SOUND_LAB_SETTINGS: SoundLabPersistedSettings = Object.freeze({
  activePresetId: 'flat',
  bandsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  customBandsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  preampGainDb: 0,
  stereoBalance: 0,
  isMono: false,
  savedCustomPresets: [],
});

function sanitizeBandsArray(raw: unknown): number[] {
  const result = new Array<number>(ISO_EQ_FREQUENCIES.length).fill(0);
  if (!Array.isArray(raw)) return result;
  for (let i = 0; i < ISO_EQ_FREQUENCIES.length; i++) {
    const val = raw[i];
    result[i] =
      typeof val === 'number' && Number.isFinite(val)
        ? clampFinite(val, MIN_BAND_GAIN_DB, MAX_BAND_GAIN_DB, 0)
        : 0;
  }
  return result;
}

function resolveStorage(
  explicit?: Pick<Storage, 'getItem' | 'setItem'> | null
): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (explicit) return explicit;
  try {
    if (typeof globalThis !== 'undefined' && typeof (globalThis as any).localStorage !== 'undefined') {
      return (globalThis as any).localStorage;
    }
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * SSR & Node-safe Sound Lab localStorage loader.
 * Falls back cleanly to defaults on malformed JSON or storage errors,
 * rejects non-number band values, and resolves dangling custom preset IDs.
 */
export function loadSoundLabSettings(
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): SoundLabPersistedSettings {
  const store = resolveStorage(storage);
  if (!store) {
    return {
      ...DEFAULT_SOUND_LAB_SETTINGS,
      bandsDb: [...DEFAULT_SOUND_LAB_SETTINGS.bandsDb],
      customBandsDb: [...DEFAULT_SOUND_LAB_SETTINGS.customBandsDb],
      savedCustomPresets: [],
    };
  }

  try {
    const raw = store.getItem(SOUND_LAB_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SOUND_LAB_SETTINGS,
        bandsDb: [...DEFAULT_SOUND_LAB_SETTINGS.bandsDb],
        customBandsDb: [...DEFAULT_SOUND_LAB_SETTINGS.customBandsDb],
        savedCustomPresets: [],
      };
    }

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid settings payload');
    }

    const savedCustomPresets: EqualizerPreset[] = Array.isArray(parsed.savedCustomPresets)
      ? parsed.savedCustomPresets
          .filter(
            (p: any) =>
              p &&
              typeof p.id === 'string' &&
              p.id.trim().length > 0 &&
              typeof p.name === 'string' &&
              p.name.trim().length > 0 &&
              Array.isArray(p.gainsDb)
          )
          .map((p: any) => ({
            id: p.id,
            name: p.name.trim(),
            gainsDb: sanitizeBandsArray(p.gainsDb),
          }))
      : [];

    const bandsDb = sanitizeBandsArray(parsed.bandsDb);
    const validPresetIds = new Set<string>([
      'custom',
      ...SOUND_LAB_PRESETS.map((p) => p.id),
      ...EQUALIZER_PRESETS.map((p) => p.id),
      ...savedCustomPresets.map((p) => p.id),
    ]);

    let activePresetId = 'flat';
    if (typeof parsed.activePresetId === 'string' && parsed.activePresetId.length > 0) {
      if (validPresetIds.has(parsed.activePresetId)) {
        activePresetId = parsed.activePresetId;
      } else {
        // Referenced custom preset was deleted or missing: fall back to 'custom' if non-flat, else 'flat'
        activePresetId = bandsDb.some((g) => g !== 0) ? 'custom' : 'flat';
      }
    }

    return {
      activePresetId,
      bandsDb,
      customBandsDb: sanitizeBandsArray(parsed.customBandsDb),
      preampGainDb: clampFinite(parsed.preampGainDb, MIN_PREAMP_GAIN_DB, MAX_PREAMP_GAIN_DB, 0),
      stereoBalance: clampFinite(parsed.stereoBalance, MIN_STEREO_BALANCE, MAX_STEREO_BALANCE, 0),
      isMono: parsed.isMono === true,
      savedCustomPresets,
    };
  } catch {
    return {
      ...DEFAULT_SOUND_LAB_SETTINGS,
      bandsDb: [...DEFAULT_SOUND_LAB_SETTINGS.bandsDb],
      customBandsDb: [...DEFAULT_SOUND_LAB_SETTINGS.customBandsDb],
      savedCustomPresets: [],
    };
  }
}

/**
 * SSR & Node-safe Sound Lab localStorage writer.
 */
export function saveSoundLabSettings(
  settings: SoundLabPersistedSettings,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;

  try {
    const normalized: SoundLabPersistedSettings = {
      activePresetId: settings.activePresetId || 'flat',
      bandsDb: sanitizeBandsArray(settings.bandsDb),
      customBandsDb: sanitizeBandsArray(settings.customBandsDb),
      preampGainDb: clampFinite(settings.preampGainDb, MIN_PREAMP_GAIN_DB, MAX_PREAMP_GAIN_DB, 0),
      stereoBalance: clampFinite(settings.stereoBalance, MIN_STEREO_BALANCE, MAX_STEREO_BALANCE, 0),
      isMono: settings.isMono === true,
      savedCustomPresets: (settings.savedCustomPresets ?? [])
        .filter(
          (p): p is EqualizerPreset =>
            Boolean(p) &&
            typeof p.id === 'string' &&
            p.id.trim().length > 0 &&
            typeof p.name === 'string' &&
            p.name.trim().length > 0
        )
        .map((p) => ({
          id: p.id,
          name: p.name.trim(),
          gainsDb: sanitizeBandsArray(p.gainsDb),
        })),
    };
    store.setItem(SOUND_LAB_STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}
