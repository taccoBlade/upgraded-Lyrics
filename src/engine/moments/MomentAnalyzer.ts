/**
 * THE MOMENT — Intelligent Highlight Selection & Adaptive Scoring Engine
 * Extracts audio features in a single pass (reusable in Web Worker or Node),
 * dynamically snaps boundaries to lyric phrases/drops, and predicts diverse
 * 10-30s highlights without fabricated virality scores.
 */

import Meyda from 'meyda';
import type { LyricLine } from '@/lib/lrclib';
import { computeLineWordTimings } from '@/lib/wordSyncEngine';
import { analyzeTimelineFromPCM } from '@/engine/director/DropAnticipationEngine';
import {
  DEFAULT_MOMENT_WEIGHTS,
  type MomentAnalysisResult,
  type MomentArchetype,
  type MomentProvenance,
  type MomentScoringWeights,
  type PreextractedAudioTimeline,
  type PredictedMoment,
} from './types';

export const MOMENT_ANALYZER_VERSION = 'v1.1.0';
const MIN_MOMENT_MS = 10000;
const MAX_MOMENT_MS = 30000;
const FRAME_SIZE = 1024;
const HOP_HZ = 4; // 250ms per timeline frame

const analysisCache = new Map<string, MomentAnalysisResult>();

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function computeLyricHash(lyrics: readonly LyricLine[]): string {
  if (!lyrics || lyrics.length === 0) return 'no-lyrics';
  let h = 0x811c9dc5;
  for (let i = 0; i < lyrics.length; i++) {
    const str = `${lyrics[i].timeMs}:${lyrics[i].text}`;
    for (let j = 0; j < str.length; j++) {
      h ^= str.charCodeAt(j);
      h = Math.imul(h, 0x01000193);
    }
  }
  return (h >>> 0).toString(16);
}

/**
 * Dynamically redistributes heuristic weights when audio PCM or lyrics are missing.
 */
export function resolveAdaptiveWeights(
  hasAudio: boolean,
  hasLyrics: boolean,
  base: MomentScoringWeights = DEFAULT_MOMENT_WEIGHTS
): MomentScoringWeights {
  if (hasAudio && hasLyrics) return base;
  if (!hasAudio && hasLyrics) {
    // Redistribute audio energy weight to repetition + lyrical delivery + structure
    const total = base.chorusRepetition + base.vocalLyricalIntensity + base.musicalStructure;
    return {
      chorusRepetition: base.chorusRepetition / total,
      energyDynamics: 0,
      vocalLyricalIntensity: base.vocalLyricalIntensity / total,
      musicalStructure: base.musicalStructure / total,
    };
  }
  if (hasAudio && !hasLyrics) {
    // Instrumental / un-synced track: redistribute chorus repetition to dynamics, tonal activity, structure
    const total = base.energyDynamics + base.vocalLyricalIntensity + base.musicalStructure;
    return {
      chorusRepetition: 0,
      energyDynamics: base.energyDynamics / total,
      vocalLyricalIntensity: base.vocalLyricalIntensity / total,
      musicalStructure: base.musicalStructure / total,
    };
  }
  return { chorusRepetition: 0, energyDynamics: 0, vocalLyricalIntensity: 0, musicalStructure: 1 };
}

/**
 * Single-pass PCM feature extraction across the entire track.
 * Uses genre-aware percentile normalization so slow acoustic tracks aren't penalized against loud EDM.
 */
export function extractAudioTimelineForMoments(
  trackId: string,
  samples: Float32Array,
  sampleRate = 44100
): PreextractedAudioTimeline | null {
  if (!samples || samples.length < FRAME_SIZE * 8 || sampleRate <= 0) return null;

  const stepSamples = Math.max(FRAME_SIZE, Math.floor(sampleRate / HOP_HZ));
  const frameCount = Math.floor((samples.length - FRAME_SIZE) / stepSamples);
  if (frameCount < 16) return null;

  const rawRms = new Float32Array(frameCount);
  const tonalActivity = new Float32Array(frameCount);

  Meyda.bufferSize = FRAME_SIZE;
  Meyda.sampleRate = sampleRate;
  Meyda.windowingFunction = 'hanning';

  for (let i = 0; i < frameCount; i++) {
    const start = i * stepSamples;
    const slice = samples.subarray(start, start + FRAME_SIZE);
    const feat = Meyda.extract(
      ['rms', 'spectralFlatness', 'spectralCentroid', 'amplitudeSpectrum'],
      slice
    );
    rawRms[i] = feat?.rms ?? 0;

    // Tonal / harmonic vocal-range presence: low flatness (tonal, not pure white noise)
    // paired with vocal-band concentration relative to full spectrum
    const flatness = clamp01(feat?.spectralFlatness ?? 0.5);
    const tonality = 1 - flatness;
    const spec = feat?.amplitudeSpectrum;
    let vocalBandRatio = 0.5;
    if (spec && spec.length >= 32) {
      let midEnergy = 0;
      let totalEnergy = 1e-6;
      const binHz = sampleRate / FRAME_SIZE;
      for (let b = 1; b < spec.length; b++) {
        const val = spec[b] || 0;
        const hz = b * binHz;
        totalEnergy += val;
        if (hz >= 280 && hz <= 3400) midEnergy += val;
      }
      vocalBandRatio = clamp01((midEnergy / totalEnergy) * 1.8);
    }
    tonalActivity[i] = clamp01(tonality * 0.55 + vocalBandRatio * 0.45);
  }

  // Genre-aware percentile normalization (10th to 95th percentile of this track)
  const sorted = Float32Array.from(rawRms).sort();
  const p10 = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0.2;
  const span = Math.max(0.015, p95 - p10);

  const normEnergy = new Float32Array(frameCount);
  const energyDelta = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    normEnergy[i] = clamp01((rawRms[i] - p10) / span);
    if (i > 0) {
      energyDelta[i] = clamp01(Math.abs(normEnergy[i] - normEnergy[i - 1]) * 2.2);
    }
  }

  const dropAnalysis = analyzeTimelineFromPCM(trackId, samples, sampleRate);
  const dropTimesMs = dropAnalysis.drops.map((d) => d.timeMs);

  return {
    sampleRate,
    durationMs: Math.round((samples.length / sampleRate) * 1000),
    hopMs: Math.round((stepSamples / sampleRate) * 1000),
    normEnergy,
    energyDelta,
    tonalActivity,
    dropTimesMs,
  };
}

function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeLineScores(lyrics: readonly LyricLine[], durationMs: number) {
  if (!lyrics || lyrics.length === 0) return [];
  const phraseCounts = new Map<string, number>();
  const normalized = lyrics.map((l) => normalizePhrase(l.text));

  for (const p of normalized) {
    if (p.length >= 6) {
      phraseCounts.set(p, (phraseCounts.get(p) ?? 0) + 1);
    }
  }

  // Also check 3-word shingle repetition across lines
  const shingleCounts = new Map<string, number>();
  for (const p of normalized) {
    const words = p.split(' ');
    for (let i = 0; i <= words.length - 3; i++) {
      const sh = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
      shingleCounts.set(sh, (shingleCounts.get(sh) ?? 0) + 1);
    }
  }

  const maxLineRepeat = Math.max(2, ...Array.from(phraseCounts.values()));

  return lyrics.map((line, idx) => {
    const nextTime = idx + 1 < lyrics.length ? lyrics[idx + 1].timeMs : durationMs;
    const words = computeLineWordTimings(line, nextTime, durationMs);
    const p = normalized[idx];
    const lineReps = phraseCounts.get(p) ?? 1;

    let maxShingle = 1;
    const pWords = p.split(' ');
    for (let i = 0; i <= pWords.length - 3; i++) {
      const sh = `${pWords[i]} ${pWords[i + 1]} ${pWords[i + 2]}`;
      maxShingle = Math.max(maxShingle, shingleCounts.get(sh) ?? 1);
    }

    const repScore = clamp01(((Math.max(lineReps, maxShingle) - 1) / (maxLineRepeat - 1)) * 0.95);
    const spanSec = Math.max(0.8, (nextTime - line.timeMs) / 1000);
    const wordsPerSec = words.length / spanSec;
    const punchRatio = words.length > 0 ? words.filter((w) => w.isPunch).length / words.length : 0;
    const hasIntensityPunct = /[!?]/.test(line.text) ? 0.15 : 0;
    const deliveryScore = clamp01((wordsPerSec / 4.2) * 0.55 + punchRatio * 0.3 + hasIntensityPunct);

    return {
      timeMs: line.timeMs,
      endMs: Math.min(durationMs, Math.max(line.timeMs + 1200, nextTime - 120)),
      repScore,
      deliveryScore,
      wordCount: words.length,
    };
  });
}

function avgRange(arr: Float32Array, hopMs: number, startMs: number, endMs: number): number {
  const i0 = Math.max(0, Math.floor(startMs / hopMs));
  const i1 = Math.min(arr.length - 1, Math.ceil(endMs / hopMs));
  if (i1 < i0) return 0;
  let sum = 0;
  for (let i = i0; i <= i1; i++) sum += arr[i];
  return sum / (i1 - i0 + 1);
}

/**
 * Analyzes track audio timeline + synchronized lyrics to detect up to 4 diverse
 * 10-30s Predicted Highlights.
 */
export function analyzeTrackMoments(
  trackId: string,
  lyrics: readonly LyricLine[],
  audioTimeline: PreextractedAudioTimeline | null,
  explicitDurationMs = 0,
  weightsOverride?: Partial<MomentScoringWeights>
): MomentAnalysisResult {
  const lyricHash = computeLyricHash(lyrics);
  const cacheKey = `${trackId}|${lyricHash}|${MOMENT_ANALYZER_VERSION}|${audioTimeline ? 'a' : 'n'}`;
  const cached = analysisCache.get(cacheKey);
  if (cached) return cached;

  const lastLyricMs = lyrics.length > 0 ? lyrics[lyrics.length - 1].timeMs + 4000 : 0;
  const durationMs = Math.max(explicitDurationMs, audioTimeline?.durationMs ?? 0, lastLyricMs);

  const hasAudio = Boolean(audioTimeline && audioTimeline.normEnergy.length > 0);
  const hasLyrics = Boolean(lyrics && lyrics.length >= 2);
  const provenance: MomentProvenance =
    hasAudio && hasLyrics ? 'audio+lyrics' : hasAudio ? 'audio-only' : 'lyrics-only';

  if (durationMs < MIN_MOMENT_MS) {
    const empty: MomentAnalysisResult = {
      trackId,
      lyricHash,
      analyzerVersion: MOMENT_ANALYZER_VERSION,
      provenance,
      moments: [],
    };
    analysisCache.set(cacheKey, empty);
    return empty;
  }

  const baseWeights: MomentScoringWeights = { ...DEFAULT_MOMENT_WEIGHTS, ...weightsOverride };
  const weights = resolveAdaptiveWeights(hasAudio, hasLyrics, baseWeights);
  const lineScores = hasLyrics ? computeLineScores(lyrics, durationMs) : [];

  // Generate candidate seeds using 15s and 24s initial probes, then snap to musical/lyrical boundaries
  const stepMs = 2500;
  const seedSpans = [15000, 23000];
  interface ScoredCandidate {
    startMs: number;
    endMs: number;
    durationMs: number;
    archetype: MomentArchetype;
    signals: string[];
    rankScore: number;
    chorusScore: number;
    energyScore: number;
    vocalScore: number;
    structureScore: number;
  }
  const candidates: ScoredCandidate[] = [];

  for (const span of seedSpans) {
    for (let rawStart = 0; rawStart + MIN_MOMENT_MS <= durationMs; rawStart += stepMs) {
      let startMs = rawStart;
      let endMs = Math.min(durationMs, rawStart + span);

      // Snap boundaries cleanly to lyric phrases & drop entrances
      if (lineScores.length > 0) {
        let bestStartLine = lineScores[0];
        let bestStartDist = Infinity;
        for (const ls of lineScores) {
          const dist = Math.abs(ls.timeMs - rawStart);
          if (dist < bestStartDist && dist <= 2600) {
            bestStartDist = dist;
            bestStartLine = ls;
          }
        }
        if (bestStartDist <= 2600) startMs = bestStartLine.timeMs;

        const targetEnd = startMs + span;
        let bestEndLine = lineScores[lineScores.length - 1];
        let bestEndDist = Infinity;
        for (const ls of lineScores) {
          const dist = Math.abs(ls.endMs - targetEnd);
          if (ls.endMs - startMs >= MIN_MOMENT_MS && ls.endMs - startMs <= MAX_MOMENT_MS && dist < bestEndDist) {
            bestEndDist = dist;
            bestEndLine = ls;
          }
        }
        if (bestEndDist <= 4200) {
          endMs = bestEndLine.endMs;
        }
      }

      if (audioTimeline) {
        // Snap start slightly before a nearby drop so the drop payoff lands inside the clip
        for (const dMs of audioTimeline.dropTimesMs) {
          if (dMs >= startMs - 2000 && dMs <= startMs + 3500) {
            startMs = Math.max(0, dMs - 2800);
            endMs = Math.min(durationMs, Math.max(startMs + 16000, endMs));
            break;
          }
        }
      }

      const clipDur = Math.max(MIN_MOMENT_MS, Math.min(MAX_MOMENT_MS, endMs - startMs));
      endMs = Math.min(durationMs, startMs + clipDur);
      if (endMs - startMs < MIN_MOMENT_MS) continue;

      // Evaluate 4 signals
      let chorusScore = 0;
      let lyricVocalScore = 0;
      if (lineScores.length > 0) {
        let repSum = 0;
        let delSum = 0;
        let count = 0;
        for (const ls of lineScores) {
          if (ls.timeMs >= startMs - 300 && ls.timeMs <= endMs) {
            repSum += ls.repScore;
            delSum += ls.deliveryScore;
            count++;
          }
        }
        if (count > 0) {
          chorusScore = clamp01(repSum / count);
          lyricVocalScore = clamp01(delSum / count);
        }
      }

      let audioEnergyScore = 0;
      let audioTonalScore = 0;
      let hasDrop = false;
      let isBuildup = false;

      if (audioTimeline) {
        const meanE = avgRange(audioTimeline.normEnergy, audioTimeline.hopMs, startMs, endMs);
        const meanDelta = avgRange(audioTimeline.energyDelta, audioTimeline.hopMs, startMs, endMs);
        audioTonalScore = avgRange(audioTimeline.tonalActivity, audioTimeline.hopMs, startMs, endMs);
        const dropInside = audioTimeline.dropTimesMs.some((d) => d >= startMs && d <= endMs);
        hasDrop = dropInside;
        const firstHalfE = avgRange(audioTimeline.normEnergy, audioTimeline.hopMs, startMs, (startMs + endMs) * 0.5);
        const secondHalfE = avgRange(audioTimeline.normEnergy, audioTimeline.hopMs, (startMs + endMs) * 0.5, endMs);
        isBuildup = secondHalfE - firstHalfE >= 0.16 && !dropInside;
        audioEnergyScore = clamp01(meanE * 0.45 + meanDelta * 0.35 + (dropInside ? 0.35 : 0));
      }

      const vocalScore = hasAudio && hasLyrics
        ? clamp01(lyricVocalScore * 0.6 + audioTonalScore * 0.4)
        : hasLyrics
        ? lyricVocalScore
        : audioTonalScore;

      // Structural preference: avoid bare intro/outro tails unless strong signal
      const midNorm = (startMs + endMs) * 0.5 / Math.max(1, durationMs);
      const structureScore = clamp01(1 - Math.abs(midNorm - 0.52) * 1.45);

      const rankScore =
        chorusScore * weights.chorusRepetition +
        audioEnergyScore * weights.energyDynamics +
        vocalScore * weights.vocalLyricalIntensity +
        structureScore * weights.musicalStructure;

      // Classify archetype
      let archetype: MomentArchetype = 'The Atmosphere';
      if (hasDrop || (audioEnergyScore > 0.65 && audioEnergyScore >= chorusScore)) {
        archetype = 'The Drop';
      } else if (isBuildup) {
        archetype = 'The Build-Up';
      } else if (chorusScore >= 0.48) {
        archetype = 'The Hook';
      } else if (vocalScore >= 0.52 && hasLyrics) {
        archetype = 'The Verse';
      }

      const signals: string[] = [];
      if (chorusScore >= 0.42) signals.push('Chorus Repetition');
      if (hasDrop || audioEnergyScore >= 0.55) signals.push('Energy Transition');
      if (isBuildup) signals.push('Rising Tension');
      if (vocalScore >= 0.5) signals.push(hasLyrics ? 'Vocal Cadence' : 'Tonal Focus');
      if (signals.length === 0) signals.push('Structural Peak');

      candidates.push({
        startMs: Math.round(startMs),
        endMs: Math.round(endMs),
        durationMs: Math.round(endMs - startMs),
        archetype,
        signals: signals.slice(0, 3),
        rankScore,
        chorusScore,
        energyScore: audioEnergyScore,
        vocalScore,
        structureScore,
      });
    }
  }

  // Greedy selection with overlap filtering & archetype diversity (avoid 4 identical chorus hooks)
  const sorted = candidates.sort((a, b) => b.rankScore - a.rankScore);
  const selected: PredictedMoment[] = [];
  const archetypeCounts = new Map<MomentArchetype, number>();

  // Multi-pass greedy diversity: encourage distinct archetypes on first pass
  for (let pass = 0; pass < 2 && selected.length < 4; pass++) {
    for (const c of sorted) {
      if (selected.length >= 4) break;
      const overlaps = selected.some((s) => {
        const inter = Math.max(0, Math.min(s.endMs, c.endMs) - Math.max(s.startMs, c.startMs));
        return inter / Math.min(s.durationMs, c.durationMs) > 0.35;
      });
      if (overlaps) continue;

      const archCount = archetypeCounts.get(c.archetype) ?? 0;
      if (pass === 0 && archCount >= 1) continue; // First pass picks unique archetypes
      if (pass === 1 && archCount >= 2) continue;

      archetypeCounts.set(c.archetype, archCount + 1);
      selected.push({
        id: `${trackId}-${c.startMs}-${c.endMs}`,
        startMs: c.startMs,
        endMs: c.endMs,
        durationMs: c.durationMs,
        archetype: c.archetype,
        signals: c.signals,
        rankScore: Number(c.rankScore.toFixed(4)),
        provenance,
      });
    }
  }

  selected.sort((a, b) => a.startMs - b.startMs);

  const result: MomentAnalysisResult = {
    trackId,
    lyricHash,
    analyzerVersion: MOMENT_ANALYZER_VERSION,
    provenance,
    moments: selected,
  };
  analysisCache.set(cacheKey, result);
  return result;
}

export function clearMomentAnalysisCache(): void {
  analysisCache.clear();
}
