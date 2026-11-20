import { useMemo } from 'react';
import { LyricLine } from '@/lib/lrclib';
import { usePlayerStore } from '@/stores/usePlayerStore';

export interface VirtualizedLyricsResult {
  /** The windowed slice of lyrics to render */
  visibleLyrics: LyricLine[];
  /** The index of the active line WITHIN the visibleLyrics array (not the global array) */
  localActiveIndex: number;
  /** The global start index (for key generation) */
  globalStartIndex: number;
  /** Total number of lyrics (for progress calculation) */
  totalCount: number;
}

/**
 * Pure computation for windowed lyrics slice.
 */
export function computeVirtualizedLyrics(
  lyrics: LyricLine[],
  activeLineIndex: number,
  windowSize: number = 5
): VirtualizedLyricsResult {
  if (!lyrics || lyrics.length === 0) {
    return { visibleLyrics: [], localActiveIndex: -1, globalStartIndex: 0, totalCount: 0 };
  }

  const safeActive = Math.max(0, Math.min(lyrics.length - 1, activeLineIndex));
  const start = Math.max(0, safeActive - windowSize);
  const end = Math.min(lyrics.length, safeActive + windowSize + 1);
  const visibleLyrics = lyrics.slice(start, end);
  const localActiveIndex = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? safeActive - start : -1;

  return {
    visibleLyrics,
    localActiveIndex,
    globalStartIndex: start,
    totalCount: lyrics.length,
  };
}

/**
 * Returns a windowed slice of lyrics centered on the active line.
 * Only ±windowSize lines around the active index are included.
 * This reduces DOM nodes from 200+ to ~11 (window=5).
 *
 * @param lyrics Full lyrics array
 * @param windowSize Number of lines before and after active to include (default: 5)
 */
export function useVirtualizedLyrics(
  lyrics: LyricLine[],
  windowSize: number = 5
): VirtualizedLyricsResult {
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);

  return useMemo(() => {
    return computeVirtualizedLyrics(lyrics, activeLineIndex, windowSize);
  }, [lyrics, activeLineIndex, windowSize]);
}
