import { extractBeatGridFromPcm } from './BeatGrid';
export { extractBeatGridFromPcm } from './BeatGrid';
import type { GatekeepTrack } from '../../types/track';
import type { PreextractedAudioTimeline } from '../../moments/types';
import type { LyricLine } from '../../../lib/lrclib';
import { DEFAULT_FLOW_PRESET } from '../config/defaults';
import { extractTrackContextProfile, type TrackContextProfile } from '../context/ContextRanker';
import { musicalKeyToCamelot, type DjAudioCueData } from '../djMixEngine';

export const ANALYSIS_EXTRACTOR_VERSION = '2.0.0-mir.2';

export type AnalysisMethod =
  | 'pcm_tempogram_v2'
  | 'pcm_chroma_v2'
  | 'pcm_energy_v2'
  | 'pcm_spectral_v2'
  | 'moment_timeline_reuse'
  | 'lyric_timing_fusion'
  | 'unavailable';

export interface AnalyzedMetric<T> {
  readonly value: T | null;
  readonly confidence: number; // 0..1; 0 when unknown/unavailable
  readonly coverage: number; // 0..1 fraction of track/window directly observed
  readonly method: AnalysisMethod;
  readonly version: string;
}

export type StructuralSegmentKind =
  | 'intro'
  | 'verse'
  | 'chorus'
  | 'drop'
  | 'breakdown'
  | 'outro'
  | 'unknown';

export interface StructuralSegment {
  readonly kind: StructuralSegmentKind;
  readonly startMs: number;
  readonly endMs: number;
  readonly energy: number;
  readonly vocalProbability: number;
  readonly confidence: number;
}

export interface TrackAnalysisProfile {
  /** Compact edge measurements from the same recording. Never cache PCM. */
  readonly mixCues?: DjAudioCueData;
  readonly trackId: string;
  readonly sourceVersion: string;
  readonly durationMs: number;
  readonly extractorVersion: string;
  readonly policyVersion: string;
  readonly analyzedAtMs: number;
  readonly windowStartMs: number;
  readonly windowEndMs: number;
  readonly tailSampleStartMs: number;

  // Primary analyzed descriptors (missing stays null with confidence 0)
  readonly globalBpm: AnalyzedMetric<number>;
  readonly localBpmHead: AnalyzedMetric<number>;
  readonly localBpmTail: AnalyzedMetric<number>;
  readonly timeSignature: AnalyzedMetric<'4/4' | '3/4'>;
  readonly musicalKey: AnalyzedMetric<string>;
  readonly camelotKey: AnalyzedMetric<string>;
  readonly energy: AnalyzedMetric<number>; // normalized 0..1
  readonly bassEnergy: AnalyzedMetric<number>; // normalized 0..1
  readonly percussionDensity: AnalyzedMetric<number>; // normalized 0..1
  readonly vocalProbability: AnalyzedMetric<number>; // normalized 0..1
  readonly integratedLufs: AnalyzedMetric<number>; // approx LUFS / dBFS loudness
  readonly truePeakDb: AnalyzedMetric<number>; // sample/inter-sample peak estimate dBFS
  readonly spectralCentroidHz: AnalyzedMetric<number>;

  // Event timelines (ms relative to windowStartMs)
  readonly beatTimestampsMs: readonly number[];
  readonly downbeatTimestampsMs: readonly number[];
  readonly phraseBoundariesMs: readonly number[];
  readonly chroma12: readonly number[] | null; // 12 normalized pitch class bins C..B
  readonly vocalSegmentsMs: readonly { startMs: number; endMs: number }[];
  readonly segments: readonly StructuralSegment[];

  // Compact waveform summaries (48 bins)
  readonly midWave: readonly number[];
  readonly bassWave: readonly number[];

  // Contextual/linguistic provenance
  readonly context: TrackContextProfile;
  readonly reusedMomentTimeline: boolean;
}

const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const PITCH_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function unknownMetric<T>(method: AnalysisMethod = 'unavailable'): AnalyzedMetric<T> {
  return {
    value: null,
    confidence: 0,
    coverage: 0,
    method,
    version: ANALYSIS_EXTRACTOR_VERSION,
  };
}

/**
 * Extracts 12-bin Pitch Class Profile (HPCP/chroma proxy via harmonic Goertzel bands across octaves 2..5)
 * and estimates musical key with correlation confidence. Returns null key if signal is non-pitched noise.
 */
export function extractChromaAndKeyFromPcm(
  samples: Float32Array,
  sampleRate: number
): { chroma12: number[] | null; musicalKey: string | null; camelotKey: string | null; confidence: number } {
  if (!samples || samples.length < sampleRate || sampleRate <= 0) {
    return { chroma12: null, musicalKey: null, camelotKey: null, confidence: 0 };
  }

  const winLen = Math.min(samples.length, Math.min(4096, sampleRate));
  const maxWindows = 16;
  const hop = Math.max(winLen, Math.floor((samples.length - winLen) / maxWindows));
  const chroma = new Float64Array(12);
  let windowsCount = 0;

  for (let pos = 0; pos + winLen <= samples.length && windowsCount < maxWindows; pos += hop) {
    windowsCount++;
    // Compute harmonic Goertzel energies for MIDI notes C2 (36) .. B5 (83)
    for (let midi = 36; midi <= 83; midi++) {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      if (freq >= sampleRate * 0.45) continue;
      const omega = (2 * Math.PI * freq) / sampleRate;
      const coeff = 2 * Math.cos(omega);
      let sPrev = 0;
      let sPrev2 = 0;
      const n = Math.min(winLen, 2048);
      for (let i = 0; i < n; i++) {
        const s = samples[pos + i] + coeff * sPrev - sPrev2;
        sPrev2 = sPrev;
        sPrev = s;
      }
      const power = Math.max(0, sPrev2 * sPrev2 + sPrev * sPrev - coeff * sPrev * sPrev2);
      chroma[midi % 12] += Math.sqrt(power) / n;
    }
  }

  let totalChroma = 0;
  let maxChroma = 0;
  for (let i = 0; i < 12; i++) {
    totalChroma += chroma[i];
    if (chroma[i] > maxChroma) maxChroma = chroma[i];
  }
  if (totalChroma < 1e-6 || maxChroma < 1e-6) {
    return { chroma12: null, musicalKey: null, camelotKey: null, confidence: 0 };
  }

  const chromaNorm = Array.from(chroma, (v) => Number((v / maxChroma).toFixed(4)));
  const chromaMean = chromaNorm.reduce((a, b) => a + b, 0) / 12;

  // Compute Pearson correlation against Krumhansl major/minor templates
  const corr = (template: readonly number[], shift: number): number => {
    const tMean = template.reduce((a, b) => a + b, 0) / 12;
    let num = 0;
    let denA = 0;
    let denB = 0;
    for (let i = 0; i < 12; i++) {
      const a = chromaNorm[(i + shift) % 12] - chromaMean;
      const b = template[i] - tMean;
      num += a * b;
      denA += a * a;
      denB += b * b;
    }
    const den = Math.sqrt(denA * denB);
    return den > 1e-9 ? num / den : 0;
  };

  let bestKey = '';
  let bestCorr = -2;
  let secondCorr = -2;
  for (let root = 0; root < 12; root++) {
    for (const [label, prof] of [
      [`${PITCH_NAMES[root]} Major`, MAJOR_PROFILE],
      [`${PITCH_NAMES[root]} Minor`, MINOR_PROFILE],
    ] as const) {
      const r = corr(prof, root);
      if (r > bestCorr) {
        secondCorr = bestCorr;
        bestCorr = r;
        bestKey = label;
      } else if (r > secondCorr) {
        secondCorr = r;
      }
    }
  }

  // Flat white noise yields flat chroma -> near-zero peak contrast or correlation <= 0.25
  const contrast = bestCorr - secondCorr;
  const confidence = clamp01(bestCorr * 0.72 + Math.min(0.28, contrast * 2.2));
  if (bestCorr < 0.28 || confidence < 0.25) {
    return { chroma12: chromaNorm, musicalKey: null, camelotKey: null, confidence: Number(confidence.toFixed(3)) };
  }

  const camelot = musicalKeyToCamelot(bestKey);
  return {
    chroma12: chromaNorm,
    musicalKey: bestKey,
    camelotKey: camelot === '—' ? null : camelot,
    confidence: Number(confidence.toFixed(3)),
  };
}

/**
 * Extracts versioned `TrackAnalysisProfile` from authorized PCM samples (plus optional Moment timeline
 * reuse and supplementary lyric boundaries). Missing or unavailable fields stay `null` (`confidence: 0`).
 */
export function buildTrackAnalysisProfile(input: {
  readonly track: GatekeepTrack;
  readonly sourceVersion: string;
  readonly beatGrid?: ReturnType<typeof extractBeatGridFromPcm>;
  readonly samples?: Float32Array | null;
  readonly sampleRate?: number;
  readonly windowStartMs?: number;
  readonly momentTimeline?: PreextractedAudioTimeline | null;
  readonly lyrics?: readonly LyricLine[];
}): TrackAnalysisProfile {
  const { track, sourceVersion, samples, sampleRate = 44100, windowStartMs = 0, momentTimeline, lyrics } = input;
  const context = extractTrackContextProfile(
    track,
    lyrics?.slice(0, 6).map((l) => l.text).join(' ')
  );
  const now = Date.now();
  const durationMs = Math.max(0, track.durationMs || 0);

  // Fast reuse path when `THE MOMENT` already computed valid PCM energy & vocal tonal timeline
  const momentFrames = momentTimeline?.normEnergy?.length ?? 0;
  const hasMoment = Boolean(momentTimeline && momentFrames >= 16);

  if (!samples || samples.length < 2048 || sampleRate <= 0) {
    // Do NOT fabricate audio descriptors when PCM is unavailable; only expose lyric/Moment evidence if truly present
    let vocalMetric = unknownMetric<number>();
    const vocalSegmentsMs: { startMs: number; endMs: number }[] = [];
    if (hasMoment && momentTimeline) {
      const avgTonal =
        momentTimeline.tonalActivity.reduce((a, b) => a + b, 0) / Math.max(1, momentTimeline.tonalActivity.length);
      vocalMetric = {
        value: Number(clamp01(avgTonal).toFixed(3)),
        confidence: 0.62,
        coverage: 1,
        method: 'moment_timeline_reuse',
        version: ANALYSIS_EXTRACTOR_VERSION,
      };
    }
    if (lyrics && lyrics.length > 0) {
      vocalMetric = {
        value: 0.85,
        confidence: 0.72,
        coverage: clamp01((lyrics[lyrics.length - 1].timeMs - lyrics[0].timeMs) / Math.max(1, durationMs || 180_000)),
        method: 'lyric_timing_fusion',
        version: ANALYSIS_EXTRACTOR_VERSION,
      };
      for (const line of lyrics) {
        vocalSegmentsMs.push({ startMs: line.timeMs, endMs: line.timeMs + 2800 });
      }
    }

    let energyMetric = unknownMetric<number>();
    if (hasMoment && momentTimeline) {
      const meanE =
        momentTimeline.normEnergy.reduce((a, b) => a + b, 0) / Math.max(1, momentTimeline.normEnergy.length);
      energyMetric = {
        value: Number(clamp01(meanE).toFixed(3)),
        confidence: 0.75,
        coverage: 1,
        method: 'moment_timeline_reuse',
        version: ANALYSIS_EXTRACTOR_VERSION,
      };
    }

    return {
      trackId: track.id,
      sourceVersion,
      durationMs,
      extractorVersion: ANALYSIS_EXTRACTOR_VERSION,
      policyVersion: DEFAULT_FLOW_PRESET.configVersion,
      analyzedAtMs: now,
      windowStartMs,
      windowEndMs: windowStartMs,
      tailSampleStartMs: Math.max(0, durationMs - 45_000),
      globalBpm: unknownMetric(),
      localBpmHead: unknownMetric(),
      localBpmTail: unknownMetric(),
      timeSignature: unknownMetric(),
      musicalKey: unknownMetric(),
      camelotKey: unknownMetric(),
      energy: energyMetric,
      bassEnergy: unknownMetric(),
      percussionDensity: unknownMetric(),
      vocalProbability: vocalMetric,
      integratedLufs: unknownMetric(),
      truePeakDb: unknownMetric(),
      spectralCentroidHz: unknownMetric(),
      beatTimestampsMs: [],
      downbeatTimestampsMs: [],
      phraseBoundariesMs: [],
      chroma12: null,
      vocalSegmentsMs,
      segments: [],
      midWave: [],
      bassWave: [],
      context,
      reusedMomentTimeline: hasMoment,
    };
  }

  const windowDurMs = Math.round((samples.length / sampleRate) * 1000);
  const coverage = durationMs > 0 ? clamp01(windowDurMs / durationMs) : 1;

  // 1. Beat & phrase tracker across window (+ head/tail local BPM splits when >= 16s)
  const beatRes = input.beatGrid ?? extractBeatGridFromPcm(samples, sampleRate, windowStartMs);
  const halfLen = Math.floor(samples.length / 2);
  const headBeat = samples.length >= sampleRate * 12 ? extractBeatGridFromPcm(samples.subarray(0, halfLen), sampleRate, windowStartMs) : null;
  const tailBeat =
    samples.length >= sampleRate * 12
      ? extractBeatGridFromPcm(samples.subarray(halfLen), sampleRate, windowStartMs + Math.round((halfLen / sampleRate) * 1000))
      : null;

  // 2. Chroma & local musical key
  const chromaRes = extractChromaAndKeyFromPcm(samples, sampleRate);

  // 3. Loudness, true peak, bass energy, 48-bin waves & vocal-band zero-crossing spectral texture
  const bins = 48;
  const step = Math.max(1, Math.floor(samples.length / bins));
  const lpAlpha = Math.min(0.38, (2 * Math.PI * 160) / Math.max(8000, sampleRate));
  const midRaw: number[] = [];
  const bassRaw: number[] = [];
  let sumAllSq = 0;
  let sumBassSq = 0;
  let peakAbs = 0;
  let zcrCount = 0;

  for (let b = 0; b < bins; b++) {
    const start = b * step;
    const end = Math.min(samples.length, start + step);
    let lp = 0;
    let binSq = 0;
    let binBassSq = 0;
    let cnt = 0;
    for (let i = start; i < end; i++) {
      const x = samples[i];
      const abs = Math.abs(x);
      if (abs > peakAbs) peakAbs = abs;
      lp += lpAlpha * (x - lp);
      binSq += x * x;
      binBassSq += lp * lp;
      if (i > start && ((x >= 0 && samples[i - 1] < 0) || (x < 0 && samples[i - 1] >= 0))) {
        zcrCount++;
      }
      cnt++;
    }
    sumAllSq += binSq;
    sumBassSq += binBassSq;
    midRaw.push(Math.sqrt(binSq / Math.max(1, cnt)));
    bassRaw.push(Math.sqrt(binBassSq / Math.max(1, cnt)));
  }

  const totalSamplesProcessed = Math.max(1, bins * step);
  const meanSq = sumAllSq / totalSamplesProcessed;
  const integratedLufs = meanSq > 1e-10 ? Number((-0.691 + 10 * Math.log10(meanSq)).toFixed(2)) : -60;
  const truePeakDb = peakAbs > 1e-6 ? Number((20 * Math.log10(peakAbs)).toFixed(2)) : -60;
  const bassRatio = clamp01(Math.sqrt(sumBassSq / Math.max(1e-12, sumAllSq)));

  const peakBin = Math.max(1e-4, ...midRaw);
  const midWave = midRaw.map((v) => Number(clamp01(Math.max(0.06, v / peakBin)).toFixed(3)));
  const bassWave = bassRaw.map((v) => Number(clamp01(Math.max(0.05, (v / peakBin) * 1.45)).toFixed(3)));
  const zcrRate = zcrCount / totalSamplesProcessed;
  const centroidHz = Math.round(clamp01(zcrRate * 2) * (sampleRate * 0.25));

  const rmsEnergy = clamp01(Math.sqrt(meanSq) * 3.1);
  // Vocal probability combines mid-band harmonic presence (reusing Moment timeline if passed) + spectral centroid inside vocal band
  let vocalProb = hasMoment && momentTimeline
    ? momentTimeline.tonalActivity.reduce((a, b) => a + b, 0) / Math.max(1, momentTimeline.tonalActivity.length)
    : clamp01((centroidHz >= 320 && centroidHz <= 3500 ? 0.72 : 0.32) * (1 - bassRatio * 0.35));

  const vocalSegmentsMs: { startMs: number; endMs: number }[] = [];
  if (lyrics && lyrics.length > 0) {
    vocalProb = clamp01(Math.max(vocalProb, 0.78));
    for (const line of lyrics) {
      vocalSegmentsMs.push({ startMs: line.timeMs, endMs: line.timeMs + 2800 });
    }
  } else if (vocalProb >= 0.55) {
    // Acoustic vocal regions inferred without requiring lyrics to exist
    for (let b = 0; b < bins; b++) {
      if (midWave[b] >= 0.42 && midWave[b] >= bassWave[b] * 0.75) {
        const sMs = windowStartMs + Math.round((b / bins) * windowDurMs);
        const eMs = windowStartMs + Math.round(((b + 1) / bins) * windowDurMs);
        const last = vocalSegmentsMs[vocalSegmentsMs.length - 1];
        if (last && last.endMs >= sMs - 200) last.endMs = eMs;
        else vocalSegmentsMs.push({ startMs: sMs, endMs: eMs });
      }
    }
  }

  // Build coarse probabilistic structural segments across decoded bins
  const segments: StructuralSegment[] = [];
  const quarter = Math.floor(bins / 4);
  const bandLabels: StructuralSegmentKind[] = ['intro', 'verse', 'chorus', 'outro'];
  for (let q = 0; q < 4; q++) {
    const slice = midWave.slice(q * quarter, (q + 1) * quarter);
    const avgE = slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
    let kind = bandLabels[q];
    if (q === 2 && avgE < 0.35) kind = 'breakdown';
    else if (q === 1 && avgE > 0.75) kind = 'drop';
    segments.push({
      kind,
      startMs: windowStartMs + Math.round((q / 4) * windowDurMs),
      endMs: windowStartMs + Math.round(((q + 1) / 4) * windowDurMs),
      energy: Number(avgE.toFixed(3)),
      vocalProbability: Number(vocalProb.toFixed(3)),
      confidence: Number((coverage * 0.75 + 0.2).toFixed(3)),
    });
  }

  return {
    trackId: track.id,
    sourceVersion,
    durationMs: durationMs || windowDurMs,
    extractorVersion: ANALYSIS_EXTRACTOR_VERSION,
    policyVersion: DEFAULT_FLOW_PRESET.configVersion,
    analyzedAtMs: now,
    windowStartMs,
    windowEndMs: windowStartMs + windowDurMs,
    tailSampleStartMs: Math.max(0, (durationMs || windowDurMs) - 45_000),
    globalBpm:
      beatRes.bpm !== null
        ? {
            value: beatRes.bpm,
            confidence: beatRes.confidence,
            coverage,
            method: 'pcm_tempogram_v2',
            version: ANALYSIS_EXTRACTOR_VERSION,
          }
        : unknownMetric(),
    localBpmHead:
      headBeat && headBeat.bpm !== null
        ? {
            value: headBeat.bpm,
            confidence: headBeat.confidence,
            coverage: coverage * 0.5,
            method: 'pcm_tempogram_v2',
            version: ANALYSIS_EXTRACTOR_VERSION,
          }
        : unknownMetric(),
    localBpmTail:
      tailBeat && tailBeat.bpm !== null
        ? {
            value: tailBeat.bpm,
            confidence: tailBeat.confidence,
            coverage: coverage * 0.5,
            method: 'pcm_tempogram_v2',
            version: ANALYSIS_EXTRACTOR_VERSION,
          }
        : unknownMetric(),
    timeSignature:
      beatRes.timeSignature !== null
        ? {
            value: beatRes.timeSignature,
            confidence: beatRes.confidence,
            coverage,
            method: 'pcm_tempogram_v2',
            version: ANALYSIS_EXTRACTOR_VERSION,
          }
        : unknownMetric(),
    musicalKey:
      chromaRes.musicalKey !== null
        ? {
            value: chromaRes.musicalKey,
            confidence: chromaRes.confidence,
            coverage,
            method: 'pcm_chroma_v2',
            version: ANALYSIS_EXTRACTOR_VERSION,
          }
        : unknownMetric(),
    camelotKey:
      chromaRes.camelotKey !== null
        ? {
            value: chromaRes.camelotKey,
            confidence: chromaRes.confidence,
            coverage,
            method: 'pcm_chroma_v2',
            version: ANALYSIS_EXTRACTOR_VERSION,
          }
        : unknownMetric(),
    energy: {
      value: Number(rmsEnergy.toFixed(3)),
      confidence: 0.9,
      coverage,
      method: hasMoment ? 'moment_timeline_reuse' : 'pcm_energy_v2',
      version: ANALYSIS_EXTRACTOR_VERSION,
    },
    bassEnergy: {
      value: Number(bassRatio.toFixed(3)),
      confidence: 0.88,
      coverage,
      method: 'pcm_spectral_v2',
      version: ANALYSIS_EXTRACTOR_VERSION,
    },
    percussionDensity: {
      value: beatRes.onsetDensity,
      confidence: 0.84,
      coverage,
      method: 'pcm_tempogram_v2',
      version: ANALYSIS_EXTRACTOR_VERSION,
    },
    vocalProbability: {
      value: Number(vocalProb.toFixed(3)),
      confidence: lyrics?.length ? 0.86 : 0.68,
      coverage,
      method: hasMoment ? 'moment_timeline_reuse' : lyrics?.length ? 'lyric_timing_fusion' : 'pcm_spectral_v2',
      version: ANALYSIS_EXTRACTOR_VERSION,
    },
    integratedLufs: {
      value: integratedLufs,
      confidence: 0.92,
      coverage,
      method: 'pcm_energy_v2',
      version: ANALYSIS_EXTRACTOR_VERSION,
    },
    truePeakDb: {
      value: truePeakDb,
      confidence: 0.95,
      coverage,
      method: 'pcm_energy_v2',
      version: ANALYSIS_EXTRACTOR_VERSION,
    },
    spectralCentroidHz: {
      value: centroidHz,
      confidence: 0.82,
      coverage,
      method: 'pcm_spectral_v2',
      version: ANALYSIS_EXTRACTOR_VERSION,
    },
    beatTimestampsMs: beatRes.beatsMs,
    downbeatTimestampsMs: beatRes.downbeatsMs,
    phraseBoundariesMs: beatRes.phraseBoundariesMs,
    chroma12: chromaRes.chroma12,
    vocalSegmentsMs,
    segments,
    midWave,
    bassWave,
    context,
    reusedMomentTimeline: hasMoment,
  };
}
