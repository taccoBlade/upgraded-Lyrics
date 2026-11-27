import type { VisualizerMode } from '@/stores/usePlayerStore';
import { VISUALIZER_THEMES, type ThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';

/** Intentional hover dwell window (350-450 ms) before animated tile previews start. */
export const GALLERY_PREVIEW_DELAY_MS = 380;

export const GALLERY_TIMINGS_MS = {
  open: 240,
  close: 190,
  cardHover: 150,
  featuredFade: 230,
  previewDwell: GALLERY_PREVIEW_DELAY_MS,
} as const;

/**
 * Selects a random visualizer different from the active one so "Surprise Me" always reveals a new world.
 */
export function pickRandomTheme(
  currentMode: VisualizerMode,
  themes: readonly ThemeMeta[] = VISUALIZER_THEMES,
  rng: () => number = Math.random
): ThemeMeta {
  const candidates = themes.filter((t) => t.id !== currentMode);
  const pool = candidates.length > 0 ? candidates : themes;
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return pool[idx];
}

export type GalleryNavKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

/**
 * Pure grid navigation helper supporting 4-col desktop and 2-col mobile layouts across all 12 slots.
 */
export function resolveGalleryGridMove(
  currentIndex: number,
  key: GalleryNavKey,
  totalCount: number,
  columns: number
): number {
  if (totalCount <= 0) return 0;
  const cols = Math.max(1, columns);
  const safeIndex = Math.min(totalCount - 1, Math.max(0, currentIndex));

  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return totalCount - 1;
    case 'ArrowRight':
      return (safeIndex + 1) % totalCount;
    case 'ArrowLeft':
      return (safeIndex - 1 + totalCount) % totalCount;
    case 'ArrowDown': {
      const next = safeIndex + cols;
      return next < totalCount ? next : safeIndex;
    }
    case 'ArrowUp': {
      const prev = safeIndex - cols;
      return prev >= 0 ? prev : safeIndex;
    }
  }
}
