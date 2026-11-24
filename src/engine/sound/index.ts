/**
 * GATEKEEPENGINE V2 - Layer 1: Sound Subsystem Contracts & DSP Math
 * 10-band ISO graphic equalizer, Q derivations, gain compensation,
 * frequency analysis, and honest degradation protocol.
 * Strictly depends ONLY on Layer 0 (types).
 */

import type {
  AudioEnergy,
  EqualizerBand,
  EqualizerPreset,
  DegradationReason,
  SoundCoreState,
  ISoundCore,
} from '../types/sound';

export type {
  AudioEnergy,
  EqualizerBand,
  EqualizerPreset,
  DegradationReason,
  SoundCoreState,
  ISoundCore,
};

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
    // Low-shelf rolloff below f0
    const ratio = f / f0;
    return gainDb / (1 + Math.pow(ratio, 2));
  }
  if (type === 'highshelf') {
    // High-shelf rolloff above f0
    const ratio = f0 / f;
    return gainDb / (1 + Math.pow(ratio, 2));
  }
  // Peaking bandpass response
  const ratio = f / f0;
  const deviation = Math.abs(ratio - 1 / ratio);
  return gainDb / (1 + Math.pow(deviation * q, 2));
}

/**
 * Computes the maximum combined transfer function gain across the 10-band
 * cascade, and returns the automated master pre-attenuation gain compensation.
 *
 * Formula: DeltaG = -max(0, peakCombinedGain - 12.0 dB)
 *
 * Prevents DAC digital clipping and numerical overflow when users boost multiple bands.
 */
export function computePreAttenuationGain(bandGainsDb: readonly number[]): number {
  if (!bandGainsDb || bandGainsDb.length === 0) return 0;

  // Sample across 30 logarithmically spaced test frequencies from 20 Hz to 20 kHz
  const testFrequencies: number[] = [];
  const minF = 20;
  const maxF = 20000;
  const steps = 30;
  for (let i = 0; i <= steps; i++) {
    testFrequencies.push(minF * Math.pow(maxF / minF, i / steps));
  }
  // Also include exact center frequencies
  for (const f0 of ISO_EQ_FREQUENCIES) {
    testFrequencies.push(f0);
  }

  let peakGain = 0;
  for (const f of testFrequencies) {
    let combinedAtF = 0;
    for (let k = 0; k < ISO_EQ_FREQUENCIES.length; k++) {
      const g = bandGainsDb[k] ?? 0;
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

  // Pre-attenuate if peak exceeds the 12.0 dB single-band maximum
  const excessGain = Math.max(0, peakGain - MAX_BAND_GAIN_DB);
  return -Math.round(excessGain * 100) / 100;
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
 * 4 normalized psychoacoustic energy bands: bass, mid, treble, and overall.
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
      analysisAvailable: false,
      degradationReason: degradationReason ?? 'CORS_RESTRICTION',
    };
  }

  const binCount = frequencyData.length;
  // Bass: Bins 0-19 (~0-3445 Hz), with extra weight on sub-bass bins 0-3 (0-689 Hz)
  const bassEnd = Math.min(20, binCount);
  let subBassSum = 0;
  let bassSum = 0;
  for (let i = 0; i < bassEnd; i++) {
    const val = frequencyData[i] / 255.0;
    bassSum += val;
    if (i < 4) subBassSum += val;
  }
  const bassVal = (bassSum / bassEnd) * 0.6 + (subBassSum / Math.min(4, bassEnd)) * 0.4;

  // Mid: Bins 20-70 (~3445-12058 Hz)
  const midStart = bassEnd;
  const midEnd = Math.min(71, binCount);
  let midSum = 0;
  for (let i = midStart; i < midEnd; i++) {
    midSum += frequencyData[i] / 255.0;
  }
  const midVal = midEnd > midStart ? midSum / (midEnd - midStart) : 0;

  // Treble: Bins 71-127 (~12230-22050 Hz)
  const trebleStart = midEnd;
  const trebleEnd = binCount;
  let trebleSum = 0;
  for (let i = trebleStart; i < trebleEnd; i++) {
    trebleSum += frequencyData[i] / 255.0;
  }
  const trebleVal = trebleEnd > trebleStart ? trebleSum / (trebleEnd - trebleStart) : 0;

  // Overall psychoacoustic weighting: 50% bass, 35% mid, 15% treble
  const overall = 0.5 * bassVal + 0.35 * midVal + 0.15 * trebleVal;

  return {
    bass: Math.max(0, Math.min(1, Math.round(bassVal * 1000) / 1000)),
    mid: Math.max(0, Math.min(1, Math.round(midVal * 1000) / 1000)),
    treble: Math.max(0, Math.min(1, Math.round(trebleVal * 1000) / 1000)),
    overall: Math.max(0, Math.min(1, Math.round(overall * 1000) / 1000)),
    analysisAvailable: true,
  };
}

/**
 * Procedural harmonic pulse fallback when real Web Audio FFT is unavailable
 * (e.g. CORS-tainted streams, suspended AudioContext, or Spotify Observer mode).
 * Emits calibrated rhythmic harmonics so visualizers maintain smooth motion.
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
      analysisAvailable: false,
      degradationReason,
    };
  }

  const t = timeMs / 1000.0;
  // Harmonic oscillations at musical intervals (120 BPM tempo base: 2.0 Hz)
  const bass = 0.35 + 0.35 * Math.sin(t * Math.PI * 2.0);
  const mid = 0.25 + 0.25 * Math.sin(t * Math.PI * 4.0 + 0.5);
  const treble = 0.2 + 0.2 * Math.sin(t * Math.PI * 6.0 + 1.0);
  const overall = 0.5 * bass + 0.35 * mid + 0.15 * treble;

  return {
    bass: Math.max(0, Math.min(1, Math.round(bass * 1000) / 1000)),
    mid: Math.max(0, Math.min(1, Math.round(mid * 1000) / 1000)),
    treble: Math.max(0, Math.min(1, Math.round(treble * 1000) / 1000)),
    overall: Math.max(0, Math.min(1, Math.round(overall * 1000) / 1000)),
    analysisAvailable: false,
    degradationReason,
  };
}

/**
 * Standard factory equalizer presets.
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

export { SoundCore } from './SoundCore';

