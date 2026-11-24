/**
 * GATEKEEPENGINE V2 - Domain Types: Lyrics & Psychoacoustic Synchronization Subsystem
 * Layer 0: Core Types
 */

/**
 * Word-level timing marker parsed from enhanced LRC or synthesized phonetically.
 */
export interface LyricWordTiming {
  /** The word or syllable token */
  readonly text: string;
  /** Vocal phonation onset start time in track milliseconds */
  readonly startMs: number;
  /** Vocal phonation completion end time in track milliseconds */
  readonly endMs: number;
  /** Stable identifier for DOM animation keying */
  readonly id?: string;
  /** Character count for typographic animation scaling */
  readonly charCount?: number;
  /** Whether timing was estimated via phonetic model vs explicit LRC tag */
  readonly isEstimated?: boolean;
}

/**
 * Normalized lyric line with optional syllable/word timings.
 */
export interface LyricLine {
  /** Line start timestamp in track milliseconds */
  readonly timeMs: number;
  /** Raw or cleaned lyric line text */
  readonly text: string;
  /** Optional word-level breakdown */
  readonly words?: readonly LyricWordTiming[];
  /** Whether the line timings were estimated */
  readonly isEstimated?: boolean;
}

/**
 * Active synchronized word state for visualizer rendering.
 */
export interface SyncedWord {
  readonly id: string;
  readonly text: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly charCount: number;
  readonly isPunch?: boolean;
  readonly isEstimated: boolean;
}

/**
 * High-precision word synchronization state evaluated at 60 FPS.
 */
export interface WordSyncState {
  /** All timed words within the active line */
  readonly words: readonly SyncedWord[];
  /** Index of currently sung word (-1 if in lead-in or past line) */
  readonly activeWordIndex: number;
  /** Active word object (null if between lines) */
  readonly activeWord: SyncedWord | null;
  /** 0.0 to 1.0 progress across the entire active line */
  readonly progress: number;
  /** 0.0 to 1.0 progress within the currently active word */
  readonly wordProgress: number;
  /** True if line is active but vocalist has not started articulating (vocal lead-in) */
  readonly isWaitingForVocal: boolean;
  /** 0.0 to 1.0 lead-in progress during pre-phonatory breathing/measure onset */
  readonly leadInProgress: number;
  /** True during inter-word transition */
  readonly inTransitToNext: boolean;
  /** 0.0 to 1.0 interpolation progress to the next word */
  readonly transitProgress: number;
  /** Next word to be articulated */
  readonly nextWord: SyncedWord | null;
}

/**
 * Configuration options for the Sync Core.
 */
export interface SyncCoreConfig {
  /** User-calibrated millisecond offset (-2000 to +2000 ms) */
  readonly syncOffsetMs: number;
  /** Whether to apply psychoacoustic vocal onset attack margins to line LRC */
  readonly enableOnsetAttackMargin: boolean;
  /** Whether CJK segmentation is enabled */
  readonly enableCjkSegmentation: boolean;
}

/**
 * Contract for the Vocal Lyric Synchronization Core.
 */
export interface ISyncCore {
  /** Active configuration */
  readonly config: SyncCoreConfig;

  /** Set user-calibrated sync offset in milliseconds (clamped to [-2000, 2000]) */
  setSyncOffsetMs(offsetMs: number): void;

  /** Ingest and pre-compile lyric lines for active track */
  loadLyrics(lines: readonly LyricLine[], trackDurationMs: number): void;

  /**
   * Calculate binary search active line index for current playback time.
   * Pure function, sub-millisecond execution.
   */
  findActiveLineIndex(currentTimeMs: number): number;

  /**
   * Evaluate active word-level synchronization state for the given timestamp.
   * Invoked by Frame Bus at 60 FPS.
   */
  resolveWordSyncState(currentTimeMs: number, activeLineIndex: number): WordSyncState;

  /** Segment text into semantic tokens (with CJK support and caching) */
  segmentWords(text: string): readonly string[];

  /** Clean up cached iterators and reset state */
  dispose(): void;
}
