/**
 * GATEKEEP Director Subsystem Domain Types
 * Powers THE DROP (anticipation/release), Cinematic Track Outros, and Daily Everchanging variations.
 */

export interface TimelineDropEvent {
  readonly timeMs: number;
  readonly buildupStartMs: number;
  readonly intensity: number; // 0..1
}

export interface AudioTimelineAnalysis {
  readonly trackId: string;
  readonly timelineAvailable: boolean;
  readonly drops: readonly TimelineDropEvent[];
  readonly durationMs: number;
}

export type OutroPhase = 'active' | 'outro' | 'chapter-enter';

export interface DirectorFrameState {
  readonly anticipationMode: 'predictive' | 'reactive';
  /** 0..1 ramping up across ~3.5s before a precomputed drop */
  readonly dropTension: number;
  /** 0..1 decaying burst across ~0.9s after drop impact */
  readonly dropRelease: number;
  /** 0..1 progress through the closing track outro window */
  readonly outroProgress: number;
  readonly outroPhase: OutroPhase;
}

export type EverchangingWeatherPreset = 'calm-snow' | 'flurry' | 'crosswind' | 'mist';

export interface GeometricNodeEdge {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface EverchangingVariation {
  readonly dateKey: string;
  readonly seed: number;
  readonly constellationSeedOffset: number;
  readonly inkSpreadOffset: number;
  readonly scrapAngleOffsetDeg: number;
  readonly weatherPreset: EverchangingWeatherPreset;
  readonly windBias: number;
  readonly cameraAngleDeg: number;
  readonly particleDriftBias: number;
  readonly spotlightAngleDeg: number;
  readonly rippleFreqBias: number;
  readonly sessionHex: string;
  /** Normalized [0..1] Delaunay geometric wireframe segments from Pts.js */
  readonly geometricEdges: readonly GeometricNodeEdge[];
}
