/**
 * GATEKEEPENGINE V2 - Layer 1: Sync Subsystem Contracts & Algorithms
 * Vocal onset attack dynamic clamping, phonetic syllable weighting,
 * CJK segmentation singleton with caching, continuous in-transit interpolation,
 * SyncCore, lrcParser, and LyricsService.
 * Strictly depends ONLY on Layer 0 (types).
 */

import type {
  LyricLine,
  LyricWordTiming,
  SyncedWord,
  WordSyncState,
  SyncCoreConfig,
  ISyncCore,
} from '../types/sync';

export type {
  LyricLine,
  LyricWordTiming,
  SyncedWord,
  WordSyncState,
  SyncCoreConfig,
  ISyncCore,
};

export {
  DEFAULT_SYNC_CONFIG,
  FUNCTION_WORDS,
  calculateVocalOnsetMargin,
  calculateWordPhoneticWeight,
  CjkSegmenterCache,
  type ICjkSegmenterCache,
  findActiveLineIndex,
  calculateTransitProgress,
} from './phonetics';

export { SyncCore } from './SyncCore';
export { parseLrc } from './lrcParser';
export { LyricsService } from './LyricsService';
