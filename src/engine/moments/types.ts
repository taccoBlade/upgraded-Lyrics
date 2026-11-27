/**
 * THE MOMENT — Predicted Highlight Detection Domain Types
 */

export type MomentArchetype =
  | 'The Hook'
  | 'The Drop'
  | 'The Verse'
  | 'The Build-Up'
  | 'The Atmosphere';

export interface MomentScoringWeights {
  readonly chorusRepetition: number;
  readonly energyDynamics: number;
  readonly vocalLyricalIntensity: number;
  readonly musicalStructure: number;
}

export const DEFAULT_MOMENT_WEIGHTS: MomentScoringWeights = Object.freeze({
  chorusRepetition: 0.30,
  energyDynamics: 0.30,
  vocalLyricalIntensity: 0.25,
  musicalStructure: 0.15,
});

export type MomentProvenance = 'audio+lyrics' | 'lyrics-only' | 'audio-only';

export interface PredictedMoment {
  readonly id: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  readonly archetype: MomentArchetype;
  /** Concise non-numeric signal explanations (no fabricated virality scores) */
  readonly signals: readonly string[];
  /** Internal ranking heuristic only (never shown as virality %) */
  readonly rankScore: number;
  readonly provenance: MomentProvenance;
}

export interface MomentAnalysisResult {
  readonly trackId: string;
  readonly lyricHash: string;
  readonly analyzerVersion: string;
  readonly provenance: MomentProvenance;
  readonly moments: readonly PredictedMoment[];
}

export interface PreextractedAudioTimeline {
  readonly sampleRate: number;
  readonly durationMs: number;
  readonly hopMs: number;
  /** Normalized per-frame RMS energy (0..1 relative to track dynamic range) */
  readonly normEnergy: Float32Array;
  /** Energy change / transient derivative (0..1) */
  readonly energyDelta: Float32Array;
  /** Mid/tonal activity estimate (combines flatness + centroid stability, not raw mid gain) */
  readonly tonalActivity: Float32Array;
  /** Precomputed drop timestamps from DropAnticipationEngine */
  readonly dropTimesMs: readonly number[];
}
