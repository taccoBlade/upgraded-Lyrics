/**
 * GATEKEEPENGINE V2 - Layer 1: Sync Subsystem
 * SyncCore: Psychoacoustic lyric alignment, vocal onset calculation,
 * 60 FPS WordSyncState evaluator, and multi-language segmentation.
 * Strictly adheres to GATEKEEP Rule 3 (Frame-level synchronization).
 */

import type {
  ISyncCore,
  SyncCoreConfig,
  LyricLine,
  WordSyncState,
  SyncedWord,
} from '../types/sync';

import {
  DEFAULT_SYNC_CONFIG,
  CjkSegmenterCache,
  findActiveLineIndex,
  calculateTransitProgress,
} from './phonetics';

export class SyncCore implements ISyncCore {
  private _config: SyncCoreConfig;
  private lines: readonly LyricLine[] = [];
  private trackDurationMs = 0;
  private readonly segmenter: CjkSegmenterCache;

  constructor(initialConfig: Partial<SyncCoreConfig> = {}) {
    this._config = {
      ...DEFAULT_SYNC_CONFIG,
      ...initialConfig,
    };
    this.segmenter = CjkSegmenterCache.getInstance();
  }

  public get config(): SyncCoreConfig {
    return this._config;
  }

  public setSyncOffsetMs(offsetMs: number): void {
    const clamped = Math.max(-2000, Math.min(2000, Number.isFinite(offsetMs) ? offsetMs : 0));
    if (clamped === this._config.syncOffsetMs) return;
    this._config = {
      ...this._config,
      syncOffsetMs: clamped,
    };
  }

  public loadLyrics(lines: readonly LyricLine[], trackDurationMs = 0): void {
    this.lines = Array.isArray(lines) ? lines : [];
    this.trackDurationMs = Math.max(0, trackDurationMs);
  }

  public findActiveLineIndex(currentTimeMs: number): number {
    const effectiveTime = currentTimeMs + this._config.syncOffsetMs;
    return findActiveLineIndex(this.lines, effectiveTime);
  }

  public segmentWords(text: string): readonly string[] {
    return this.segmenter.segment(text);
  }

  public resolveWordSyncState(currentTimeMs: number, activeLineIndex: number): WordSyncState {
    const emptyState: WordSyncState = {
      words: [],
      activeWordIndex: -1,
      activeWord: null,
      progress: 0.0,
      wordProgress: 0.0,
      isWaitingForVocal: false,
      leadInProgress: 0.0,
      inTransitToNext: false,
      transitProgress: 0.0,
      nextWord: null,
    };

    if (activeLineIndex < 0 || activeLineIndex >= this.lines.length) {
      return emptyState;
    }

    const currentLine = this.lines[activeLineIndex];
    const nextLine = this.lines[activeLineIndex + 1];
    const effectiveTime = currentTimeMs + this._config.syncOffsetMs;

    const lineStartMs = currentLine.timeMs;
    const lineEndMs = nextLine ? nextLine.timeMs : (this.trackDurationMs > lineStartMs ? this.trackDurationMs : lineStartMs + 4000);
    const lineDuration = Math.max(1, lineEndMs - lineStartMs);

    // Calculate overall line progress
    const rawProgress = (effectiveTime - lineStartMs) / lineDuration;
    const progress = Math.max(0.0, Math.min(1.0, rawProgress));

    const rawWords = currentLine.words || [];
    if (rawWords.length === 0) {
      return {
        ...emptyState,
        progress,
      };
    }

    const words: SyncedWord[] = rawWords.map((w, idx) => ({
      id: w.id || `w-${lineStartMs}-${idx}`,
      text: w.text,
      startMs: w.startMs,
      endMs: w.endMs,
      charCount: w.charCount || w.text.length,
      isEstimated: Boolean(w.isEstimated),
      isPunch: (w.charCount || w.text.length) >= 7,
    }));

    const firstWordStart = words[0].startMs;
    const lastWordEnd = words[words.length - 1].endMs;

    // Check if waiting for vocal onset
    if (effectiveTime < firstWordStart) {
      const leadInDuration = Math.max(1, firstWordStart - lineStartMs);
      const leadProgress = Math.max(0.0, Math.min(1.0, (effectiveTime - lineStartMs) / leadInDuration));
      return {
        words,
        activeWordIndex: -1,
        activeWord: null,
        progress,
        wordProgress: 0.0,
        isWaitingForVocal: true,
        leadInProgress: leadProgress,
        inTransitToNext: false,
        transitProgress: 0.0,
        nextWord: words[0],
      };
    }

    // Find active word
    let activeWordIndex = -1;
    let activeWord: SyncedWord | null = null;

    for (let i = 0; i < words.length; i++) {
      if (effectiveTime >= words[i].startMs && effectiveTime <= words[i].endMs) {
        activeWordIndex = i;
        activeWord = words[i];
        break;
      }
    }

    // Active word found
    if (activeWordIndex >= 0 && activeWord) {
      const wordDur = Math.max(1, activeWord.endMs - activeWord.startMs);
      const wordProgress = Math.max(0.0, Math.min(1.0, (effectiveTime - activeWord.startMs) / wordDur));
      const nextWord = words[activeWordIndex + 1] || null;

      return {
        words,
        activeWordIndex,
        activeWord,
        progress,
        wordProgress,
        isWaitingForVocal: false,
        leadInProgress: 1.0,
        inTransitToNext: false,
        transitProgress: 0.0,
        nextWord,
      };
    }

    // In-transit between words
    for (let i = 0; i < words.length - 1; i++) {
      const curr = words[i];
      const next = words[i + 1];
      if (effectiveTime > curr.endMs && effectiveTime < next.startMs) {
        const transitProgress = calculateTransitProgress(effectiveTime, curr.endMs, next.startMs);
        return {
          words,
          activeWordIndex: i,
          activeWord: curr,
          progress,
          wordProgress: 1.0,
          isWaitingForVocal: false,
          leadInProgress: 1.0,
          inTransitToNext: true,
          transitProgress,
          nextWord: next,
        };
      }
    }

    // Past last word in current line
    if (effectiveTime >= lastWordEnd) {
      return {
        words,
        activeWordIndex: words.length - 1,
        activeWord: words[words.length - 1],
        progress,
        wordProgress: 1.0,
        isWaitingForVocal: false,
        leadInProgress: 1.0,
        inTransitToNext: false,
        transitProgress: 1.0,
        nextWord: null,
      };
    }

    return {
      words,
      activeWordIndex: 0,
      activeWord: words[0],
      progress,
      wordProgress: 0.0,
      isWaitingForVocal: false,
      leadInProgress: 1.0,
      inTransitToNext: false,
      transitProgress: 0.0,
      nextWord: words[1] || null,
    };
  }

  public dispose(): void {
    this.lines = [];
    this.trackDurationMs = 0;
  }
}
