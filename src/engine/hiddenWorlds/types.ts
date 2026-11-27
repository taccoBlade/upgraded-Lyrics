import type { LyricLine } from '@/lib/lrclib';

export type LyricsStatus = 'idle' | 'loading' | 'loaded' | 'instrumental' | 'unavailable' | 'error';

export type HiddenWorldMode =
  | 'LYRICS_ACTIVE'
  | 'GAP'
  | 'NO_TIMED_LYRICS'
  | 'INSTRUMENTAL'
  | 'LOADING'
  | 'ERROR';

export type HiddenWorldShotTier = 'micro' | 'developed' | 'extended';

export type HiddenWorldPhase = 'entry' | 'development' | 'extended' | 'handoff';

export type HiddenWorldIntervalKind = 'intro' | 'interlude' | 'outro' | 'full-track';

export type HiddenWorldQualityTier = 'high' | 'medium' | 'low' | 'reduced';

export interface HiddenWorldViewport {
  readonly width: number;
  readonly height: number;
  readonly isMobile: boolean;
}

export interface HiddenWorldInput {
  readonly trackKey: string;
  readonly playbackPositionMs: number;
  readonly durationMs: number | null | undefined;
  readonly syncOffsetMs?: number;
  readonly lyrics: readonly LyricLine[];
  readonly lyricsStatus: LyricsStatus;
  readonly viewport?: Partial<HiddenWorldViewport>;
  readonly reducedMotion?: boolean;
  readonly hardwareConcurrency?: number;
  readonly saveData?: boolean;
  readonly webglAvailable?: boolean;
  readonly isPlaying?: boolean;
  readonly dailySeedOffset?: number;
}

export interface HiddenWorldSceneState {
  readonly trackKey: string;
  readonly playbackPositionMs: number;
  readonly effectiveTimeMs: number;
  readonly durationMs: number | null;
  readonly mode: HiddenWorldMode;
  readonly lyricsStatus: LyricsStatus;
  readonly intervalId: string;
  readonly intervalKind: HiddenWorldIntervalKind;
  readonly intervalStartMs: number;
  readonly intervalEndMs: number | null;
  readonly elapsedMs: number;
  readonly remainingMs: number | null;
  readonly gapDurationMs: number | null;
  readonly normalizedProgress: number;
  readonly trackProgress: number;
  readonly chapter: 0 | 1 | 2 | 3;
  readonly shotTier: HiddenWorldShotTier;
  readonly phase: HiddenWorldPhase;
  readonly handoffProgress: number;
  readonly seed: number;
  readonly previousLyric: LyricLine | null;
  readonly nextLyric: LyricLine | null;
  readonly recentHistory: readonly string[];
  readonly hasPrecedingLyric: boolean;
  readonly viewport: HiddenWorldViewport;
  readonly qualityTier: HiddenWorldQualityTier;
  readonly reducedMotion: boolean;
  readonly isPlaying: boolean;
}
