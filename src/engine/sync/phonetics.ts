/**
 * GATEKEEPENGINE V2 - Layer 1: Sync Phonetic & Onset Math
 * Pure mathematical algorithms for onset margins, syllable weights, CJK tokenization,
 * binary search indexing, and transit easing.
 * Strictly zero circular dependencies.
 */

import type { LyricLine, SyncCoreConfig } from '../types/sync';

/**
 * Default Sync Core configuration.
 */
export const DEFAULT_SYNC_CONFIG: SyncCoreConfig = Object.freeze({
  syncOffsetMs: 0,
  enableOnsetAttackMargin: true,
  enableCjkSegmentation: true,
});

/**
 * Common English function words spoken with unstressed, reduced vowel lengths.
 */
export const FUNCTION_WORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'up', 'about', 'into', 'over', 'after', 'and', 'but',
  'or', 'so', 'it', 'its', 'is', 'am', 'are', 'was', 'were', 'be',
  'my', 'your', 'his', 'her', 'our', 'their', 'i', 'me', 'you', 'he',
]);

/**
 * Evaluates the psychoacoustic vocal onset attack margin in milliseconds.
 *
 * GATEKEEP Rule 3 Enforcement:
 * - For word-synced lyrics (Enhanced LRC <mm:ss.xxx>, KRC, TTML), marginMs is strictly 0.
 * - For standard line-level LRC, timestamps mark instrumental measure downbeats.
 *   marginMs = min(0.18 * deltaT_gap, clamp(120ms, 380ms, round(deltaT_gap * 0.075)))
 */
export function calculateVocalOnsetMargin(
  gapMs: number,
  isWordSynced = false
): number {
  if (isWordSynced || gapMs <= 0) {
    return 0;
  }

  // 7.5% of phrase gap
  const rawMargin = Math.round(gapMs * 0.075);
  // Clamped between 120ms and 380ms
  const clampedMargin = Math.max(120, Math.min(380, rawMargin));
  // Proportional ceiling: never consume more than 18% of the line window
  const proportionalCeiling = Math.round(0.18 * gapMs);

  return Math.min(proportionalCeiling, clampedMargin);
}

/**
 * Calculates relative phonetic duration weight for a single word token.
 */
export function calculateWordPhoneticWeight(wordText: string): number {
  if (!wordText) return 1.0;

  // Clean punctuation and normalize to lowercase
  const clean = wordText.toLowerCase().replace(/[^a-z0-9]/g, '');
  const length = clean.length || 1;

  let baseWeight = length;
  if (FUNCTION_WORDS.has(clean)) {
    // Unstressed function word reduction
    baseWeight *= 0.6;
  } else if (length >= 7) {
    // Multisyllabic expansion
    baseWeight *= 1.25;
  }

  // Punctuation tail bonuses for phrasing cadence
  let punctBonus = 0;
  if (/[,\uFF0C;\uFF1B]/.test(wordText)) {
    punctBonus += 1.6;
  }
  if (/[.!?\u3002\uFF01\uFF1F]/.test(wordText)) {
    punctBonus += 2.4;
  }

  return Math.max(0.5, baseWeight + punctBonus);
}

/**
 * Interface for CJK word segmentation with caching.
 */
export interface ICjkSegmenterCache {
  segment(text: string): readonly string[];
  clearCache(): void;
  readonly size: number;
}

/**
 * Cached module-level singleton for CJK (Chinese, Japanese, Korean) word segmentation.
 * Memoizes segmented line tokens in an LRU/bounded cache.
 */
export class CjkSegmenterCache implements ICjkSegmenterCache {
  private static instance: CjkSegmenterCache | null = null;
  private segmenter: any = null;
  private readonly cache = new Map<string, string[]>();
  private readonly MAX_CACHE_ENTRIES = 500;

  private constructor() {
    if (typeof Intl !== 'undefined' && (Intl as any).Segmenter) {
      try {
        this.segmenter = new (Intl as any).Segmenter(['zh', 'ja', 'ko'], {
          granularity: 'word',
        });
      } catch {
        this.segmenter = null;
      }
    }
  }

  public static getInstance(): CjkSegmenterCache {
    if (!CjkSegmenterCache.instance) {
      CjkSegmenterCache.instance = new CjkSegmenterCache();
    }
    return CjkSegmenterCache.instance;
  }

  public segment(text: string): readonly string[] {
    if (!text) return [];

    const cached = this.cache.get(text);
    if (cached) return cached;

    let tokens: string[] = [];

    if (this.segmenter) {
      try {
        const segments = Array.from(this.segmenter.segment(text)) as Array<{ segment: string; isWordLike?: boolean }>;
        tokens = segments
          .map((s) => s.segment.trim())
          .filter((s) => Boolean(s));
      } catch {
        tokens = [];
      }
    }

    if (tokens.length === 0) {
      tokens = text
        .split(/(\s+|[,\.!?:;，。！？：；]+)/)
        .map((t) => t.trim())
        .filter((t) => Boolean(t));
    }

    if (this.cache.size >= this.MAX_CACHE_ENTRIES) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }
    this.cache.set(text, tokens);

    return tokens;
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public get size(): number {
    return this.cache.size;
  }
}

/**
 * Fast binary search finding the active lyric line index for a given timestamp.
 * Returns -1 if no line has started yet. Sub-millisecond execution (O(log N)).
 */
export function findActiveLineIndex(
  lyrics: readonly LyricLine[] | null | undefined,
  effectiveTimeMs: number
): number {
  if (!lyrics || lyrics.length === 0) return -1;
  let low = 0;
  let high = lyrics.length - 1;
  let bestIdx = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lyrics[mid].timeMs <= effectiveTimeMs) {
      bestIdx = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return bestIdx;
}

/**
 * Calculates in-transit vocal interpolation progress (0.0 to 1.0)
 * between adjacent words using cubic Bezier smoothing.
 */
export function calculateTransitProgress(
  currentTimeMs: number,
  wordEndMs: number,
  nextWordStartMs: number
): number {
  if (currentTimeMs <= wordEndMs) return 0.0;
  if (currentTimeMs >= nextWordStartMs) return 1.0;
  const gap = nextWordStartMs - wordEndMs;
  if (gap <= 0) return 1.0;
  const linear = (currentTimeMs - wordEndMs) / gap;
  // Cubic smoothstep easing: 3*t^2 - 2*t^3
  return linear * linear * (3 - 2 * linear);
}
