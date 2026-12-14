/**
 * Autonomous Audio Sync Aligner (Free, Open-Source Client DSP via Meyda + Web Audio)
 *
 * Detects exact YouTube MV / spoken-promo / front-ad intro delays without any manual user input:
 * 1) Normalized cross-correlation of 100ms vocal-band energy envelopes (YouTube stream vs studio stream)
 * 2) Vocal-band (300-3400Hz) spectral onset detection fallback when only YouTube audio is available
 */

import Meyda from 'meyda';

const FFT_SIZE = 1024;
const DEFAULT_BIN_MS = 100;

/**
 * Extracts a 10 Hz vocal-presence energy envelope (weighted 300-3400 Hz spectral energy + RMS)
 * from decoded mono PCM audio.
 */
export function extractVocalBandEnvelope(
  channelData: Float32Array,
  sampleRate: number,
  binMs = DEFAULT_BIN_MS
): number[] {
  if (!channelData.length || !Number.isFinite(sampleRate) || sampleRate <= 0) return [];
  const stepSamples = Math.max(FFT_SIZE, Math.round((sampleRate * binMs) / 1000));
  const hzPerBin = sampleRate / FFT_SIZE;
  const lowBin = Math.max(1, Math.floor(300 / hzPerBin));
  const highBin = Math.min(FFT_SIZE / 2 - 1, Math.ceil(3400 / hzPerBin));

  Meyda.bufferSize = FFT_SIZE;
  Meyda.sampleRate = sampleRate;
  Meyda.windowingFunction = 'hanning';

  const env: number[] = [];
  const frame = new Float32Array(FFT_SIZE);

  for (let start = 0; start + FFT_SIZE <= channelData.length; start += stepSamples) {
    frame.set(channelData.subarray(start, start + FFT_SIZE));
    const extracted = Meyda.extract(['rms', 'amplitudeSpectrum'], frame) as {
      rms?: number;
      amplitudeSpectrum?: Float32Array;
    } | null;

    let vocalEnergy = 0;
    const spec = extracted?.amplitudeSpectrum;
    if (spec && spec.length > highBin) {
      let sum = 0;
      for (let k = lowBin; k <= highBin; k++) sum += spec[k];
      vocalEnergy = sum / Math.max(1, highBin - lowBin + 1);
    }
    const rms = extracted?.rms ?? 0;
    env.push(rms * 0.45 + vocalEnergy * 0.55);
  }

  return env;
}

function pearsonAtLag(target: readonly number[], reference: readonly number[], lagBins: number): number {
  const overlap = Math.min(reference.length, target.length - lagBins, 450);
  if (overlap < 35) return 0;

  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < overlap; i++) {
    sumA += target[i + lagBins];
    sumB += reference[i];
  }
  const meanA = sumA / overlap;
  const meanB = sumB / overlap;

  let num = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < overlap; i++) {
    const da = target[i + lagBins] - meanA;
    const db = reference[i] - meanB;
    num += da * db;
    varA += da * da;
    varB += db * db;
  }
  const denom = Math.sqrt(varA * varB);
  return denom > 1e-9 ? num / denom : 0;
}

/**
 * Finds the time shift (in ms) where the studio reference envelope best aligns inside
 * the YouTube audio envelope, returning null if lag 0 already matches or correlation is weak.
 */
export function findEnvelopeCrossCorrelationShiftMs(
  youtubeEnv: readonly number[],
  studioEnv: readonly number[],
  binMs = DEFAULT_BIN_MS,
  minShiftMs = 1500,
  maxShiftMs = 60_000
): { shiftMs: number; confidence: number } | null {
  if (youtubeEnv.length < 50 || studioEnv.length < 40) return null;

  const r0 = pearsonAtLag(youtubeEnv, studioEnv, 0);
  const minLag = Math.max(1, Math.round(minShiftMs / binMs));
  const maxLag = Math.min(youtubeEnv.length - 40, Math.round(maxShiftMs / binMs));
  if (maxLag < minLag) return null;

  let bestR = r0;
  let bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const r = pearsonAtLag(youtubeEnv, studioEnv, lag);
    if (r > bestR) {
      bestR = r;
      bestLag = lag;
    }
  }

  if (bestLag >= minLag && bestR >= 0.48 && bestR - r0 >= 0.14) {
    return {
      shiftMs: Math.round(bestLag * binMs),
      confidence: Number(bestR.toFixed(3)),
    };
  }
  return null;
}

/**
 * Fallback vocal-band onset detector when no studio reference stream is available:
 * finds a pronounced quiet/promo break followed by sustained vocal-band music energy.
 */
export function detectVocalEntryShiftMs(
  youtubeEnv: readonly number[],
  firstLyricMs: number,
  binMs = DEFAULT_BIN_MS
): number | null {
  if (youtubeEnv.length < 60 || !Number.isFinite(firstLyricMs)) return null;
  const sorted = [...youtubeEnv].sort((a, b) => a - b);
  const peakRef = sorted[Math.floor(sorted.length * 0.9)] || 0;
  if (peakRef <= 0.005) return null;

  const norm = youtubeEnv.map(v => v / peakRef);
  // Look for first sustained active vocal block (5 consecutive bins >= 0.34 peak)
  let entryBin = -1;
  for (let i = 0; i <= norm.length - 5; i++) {
    if (norm[i] >= 0.34 && norm[i + 1] >= 0.32 && norm[i + 2] >= 0.3 && norm[i + 3] >= 0.3 && norm[i + 4] >= 0.28) {
      entryBin = i;
      break;
    }
  }
  if (entryBin <= 0) return null;

  // Verify preceding window actually contains low energy / promo dip before entryBin
  const preceding = norm.slice(0, entryBin);
  const lowBins = preceding.filter(v => v < 0.16).length;
  if (lowBins < Math.max(8, Math.floor(preceding.length * 0.35))) return null;

  const entryMs = entryBin * binMs;
  const deltaMs = entryMs - Math.max(0, firstLyricMs);
  if (deltaMs >= 2500 && deltaMs <= 55_000) {
    return Math.round(deltaMs);
  }
  return null;
}

async function decodeStreamEnvelope(url: string, rangeBytes: number, signal?: AbortSignal): Promise<number[] | null> {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3800);
  const merged = signal ? AbortSignal.any([signal, ctrl.signal]) : ctrl.signal;

  let ctx: AudioContext | null = null;
  try {
    const res = await fetch(url, {
      headers: { Range: `bytes=0-${rangeBytes}` },
      signal: merged,
      cache: 'no-store',
    });
    if (!res.ok && res.status !== 206) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 8192) return null;
    ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    return extractVocalBandEnvelope(decoded.getChannelData(0), decoded.sampleRate, DEFAULT_BIN_MS);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {});
    }
  }
}

/**
 * Decodes opening chunks of the live YouTube stream (and studio stream when available) to compute
 * an autonomous millisecond lyric alignment offset.
 */
export async function alignYouTubeStreamWithAudioAnalysis(
  youtubeUrl: string,
  studioUrl: string | null,
  firstLyricMs: number,
  signal?: AbortSignal
): Promise<{ shiftMs: number; method: 'cross-correlation' | 'vocal-onset'; confidence: number } | null> {
  const [ytEnv, studioEnv] = await Promise.all([
    decodeStreamEnvelope(youtubeUrl, 786_431, signal),
    studioUrl ? decodeStreamEnvelope(studioUrl, 524_287, signal) : Promise.resolve(null),
  ]);
  if (!ytEnv) return null;

  if (studioEnv) {
    const matched = findEnvelopeCrossCorrelationShiftMs(ytEnv, studioEnv);
    if (matched) return { ...matched, method: 'cross-correlation' };
  }

  const onsetShift = detectVocalEntryShiftMs(ytEnv, firstLyricMs);
  if (onsetShift !== null) {
    return { shiftMs: onsetShift, method: 'vocal-onset', confidence: 0.65 };
  }
  return null;
}
