/**
 * THE DROP — Cinematic Anticipation Engine
 * Uses Meyda audio feature extraction on full PCM timelines to predict drops,
 * building restrained tension beforehand and releasing accumulated energy at impact.
 * Falls back cleanly to reactive mode when full timeline lookahead is unavailable.
 */

import Meyda from 'meyda';
import type { AudioEnergy } from '@/engine/types/sound';
import type { AudioTimelineAnalysis, TimelineDropEvent } from './types';

const FRAME_SIZE = 1024;
const ANALYSIS_HOP_HZ = 10;
const BUILDUP_WINDOW_MS = 3500;
const RELEASE_DECAY_MS = 900;

const timelineCache = new Map<string, AudioTimelineAnalysis>();
const inflightTimelines = new Map<string, Promise<AudioTimelineAnalysis>>();

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

/**
 * Pure PCM timeline drop analyzer using Meyda RMS + low-band energy envelopes.
 * Safe in both browser AudioBuffer decoding and Node unit tests.
 */
export function analyzeTimelineFromPCM(
  trackId: string,
  samples: Float32Array,
  sampleRate = 44100
): AudioTimelineAnalysis {
  if (!samples || samples.length < FRAME_SIZE * 4 || sampleRate <= 0) {
    return { trackId, timelineAvailable: false, drops: [], durationMs: 0 };
  }

  const durationMs = Math.round((samples.length / sampleRate) * 1000);
  const stepSamples = Math.max(FRAME_SIZE, Math.floor(sampleRate / ANALYSIS_HOP_HZ));
  const frameCount = Math.floor((samples.length - FRAME_SIZE) / stepSamples);
  if (frameCount < 25) {
    return { trackId, timelineAvailable: true, drops: [], durationMs };
  }

  const rmsSeries = new Float32Array(frameCount);
  const bassSeries = new Float32Array(frameCount);

  Meyda.bufferSize = FRAME_SIZE;
  Meyda.sampleRate = sampleRate;
  Meyda.windowingFunction = 'hanning';

  for (let i = 0; i < frameCount; i++) {
    const start = i * stepSamples;
    const slice = samples.subarray(start, start + FRAME_SIZE);
    const extracted = Meyda.extract(['rms', 'amplitudeSpectrum'], slice);
    const rms = extracted?.rms ?? 0;
    rmsSeries[i] = rms;

    const spec = extracted?.amplitudeSpectrum;
    if (spec && spec.length >= 12) {
      let bassSum = 0;
      for (let b = 1; b < 10; b++) bassSum += spec[b] || 0;
      bassSeries[i] = bassSum / 9;
    } else {
      bassSeries[i] = rms;
    }
  }

  // Smooth & detect strong buildup -> drop energy transitions
  const preFrames = Math.round(2.4 * ANALYSIS_HOP_HZ);
  const postFrames = Math.round(1.6 * ANALYSIS_HOP_HZ);
  const minSpacingMs = 11000;
  const drops: TimelineDropEvent[] = [];

  for (let i = preFrames; i < frameCount - postFrames; i++) {
    let preMean = 0;
    let preBass = 0;
    for (let k = i - preFrames; k < i; k++) {
      preMean += rmsSeries[k];
      preBass += bassSeries[k];
    }
    preMean /= preFrames;
    preBass /= preFrames;

    let postMean = 0;
    let postBass = 0;
    for (let k = i; k < i + postFrames; k++) {
      postMean += rmsSeries[k];
      postBass += bassSeries[k];
    }
    postMean /= postFrames;
    postBass /= postFrames;

    const rmsJump = postMean - preMean;
    const bassJump = postBass - preBass;
    const ratio = postMean / Math.max(0.015, preMean);

    // Significant sustained surge from quiet/restrained buildup into heavy section
    if (rmsJump >= 0.055 && ratio >= 1.55 && bassJump >= 0.02) {
      const timeMs = Math.round(((i * stepSamples) / sampleRate) * 1000);
      const lastDrop = drops[drops.length - 1];
      if (!lastDrop || timeMs - lastDrop.timeMs >= minSpacingMs) {
        const intensity = clamp01(rmsJump * 4.5 + (ratio - 1.5) * 0.35);
        drops.push({
          timeMs,
          buildupStartMs: Math.max(0, timeMs - BUILDUP_WINDOW_MS),
          intensity,
        });
      }
    }
  }

  return {
    trackId,
    timelineAvailable: true,
    drops,
    durationMs,
  };
}

/**
 * Extracts mono PCM from a Web AudioBuffer and runs timeline drop analysis.
 */
export function analyzeTimelineFromAudioBuffer(
  trackId: string,
  buffer: AudioBuffer
): AudioTimelineAnalysis {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const mono = new Float32Array(ch0.length);
  for (let i = 0; i < ch0.length; i++) {
    mono[i] = ch1 ? 0.5 * (ch0[i] + ch1[i]) : ch0[i];
  }
  const result = analyzeTimelineFromPCM(trackId, mono, buffer.sampleRate || 44100);
  timelineCache.set(trackId, result);
  return result;
}

export function getCachedTrackTimeline(trackId: string): AudioTimelineAnalysis | undefined {
  return timelineCache.get(trackId);
}

/**
 * Fetches and decodes an authorized/CORS-accessible audio URL once for predictive drop timeline analysis.
 */
export function ensureTrackTimelineAnalysis(
  trackId: string,
  audioSrc?: string
): Promise<AudioTimelineAnalysis> {
  if (!trackId) {
    return Promise.resolve({ trackId: '', timelineAvailable: false, drops: [], durationMs: 0 });
  }
  const cached = timelineCache.get(trackId);
  if (cached) return Promise.resolve(cached);

  if (!audioSrc || typeof window === 'undefined' || typeof fetch === 'undefined') {
    const fallback: AudioTimelineAnalysis = {
      trackId,
      timelineAvailable: false,
      drops: [],
      durationMs: 0,
    };
    return Promise.resolve(fallback);
  }

  const existing = inflightTimelines.get(trackId);
  if (existing) return existing;

  const promise = (async (): Promise<AudioTimelineAnalysis> => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return { trackId, timelineAvailable: false, drops: [], durationMs: 0 };
    }
    let ctx: AudioContext | null = null;
    try {
      const res = await fetch(audioSrc, { mode: 'cors' });
      if (!res.ok) throw new Error('Audio fetch failed');
      const arr = await res.arrayBuffer();
      ctx = new AudioCtx();
      const buffer = await ctx.decodeAudioData(arr);
      return analyzeTimelineFromAudioBuffer(trackId, buffer);
    } catch {
      const unavailable: AudioTimelineAnalysis = {
        trackId,
        timelineAvailable: false,
        drops: [],
        durationMs: 0,
      };
      timelineCache.set(trackId, unavailable);
      return unavailable;
    } finally {
      if (ctx && ctx.state !== 'closed') {
        ctx.close().catch(() => {});
      }
      inflightTimelines.delete(trackId);
    }
  })();

  inflightTimelines.set(trackId, promise);
  return promise;
}

/**
 * Evaluates instantaneous anticipation tension and drop release envelopes.
 * Uses predictive timeline scheduling when available, and simpler reactive energy behavior otherwise.
 */
export function evaluateDropEnvelope(
  analysis: AudioTimelineAnalysis | undefined,
  timeMs: number,
  pulse: AudioEnergy,
  isPlaying: boolean
): {
  anticipationMode: 'predictive' | 'reactive';
  dropTension: number;
  dropRelease: number;
} {
  if (!isPlaying) {
    return {
      anticipationMode: analysis?.timelineAvailable ? 'predictive' : 'reactive',
      dropTension: 0,
      dropRelease: 0,
    };
  }

  if (analysis && analysis.timelineAvailable && analysis.drops.length > 0) {
    let dropTension = 0;
    let dropRelease = 0;

    for (let i = 0; i < analysis.drops.length; i++) {
      const d = analysis.drops[i];
      if (timeMs >= d.buildupStartMs && timeMs < d.timeMs) {
        const span = Math.max(1, d.timeMs - d.buildupStartMs);
        const linear = clamp01((timeMs - d.buildupStartMs) / span);
        dropTension = Math.max(dropTension, Math.pow(linear, 1.55) * (0.65 + d.intensity * 0.35));
      } else if (timeMs >= d.timeMs && timeMs <= d.timeMs + RELEASE_DECAY_MS) {
        const elapsed = timeMs - d.timeMs;
        dropRelease = Math.max(
          dropRelease,
          Math.exp(-elapsed / 320) * (0.7 + d.intensity * 0.3)
        );
      }
    }

    return {
      anticipationMode: 'predictive',
      dropTension: clamp01(dropTension),
      dropRelease: clamp01(dropRelease),
    };
  }

  // Reactive fallback when timeline cannot be precomputed (e.g. Spotify DRM / live mic)
  const bass = clamp01(pulse.bass ?? 0);
  const overall = clamp01(pulse.overall ?? 0);
  return {
    anticipationMode: 'reactive',
    dropTension: 0,
    dropRelease: bass > 0.72 ? clamp01((bass - 0.68) * 2.5 * (0.6 + overall * 0.4)) : 0,
  };
}

export function clearTimelineAnalysisCache(): void {
  timelineCache.clear();
  inflightTimelines.clear();
}
