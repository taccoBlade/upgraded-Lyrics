import type { LyricLine } from '@/lib/lrclib';
import type { CurrentTrack } from '@/stores/usePlayerStore';
import type { computeLineWordTimings } from '@/lib/wordSyncEngine';

export interface AtlasWorldRuntimeProps {
  track: CurrentTrack;
  lyrics: LyricLine[];
  activeLineIndex: number;
  activeLine: LyricLine | null;
  prevLine: LyricLine | null;
  nextLine: LyricLine | null;
  activeWordsTimed: ReturnType<typeof computeLineWordTimings>;
  displayWords: string[];
  heroIndex: number;
  heroWord: string;
  durationMs: number;
  trackSeed: string;
  fontSizeClamp: string;
  calm: boolean;
  lite: boolean;
}

/** Graceful helper so generated raster plates enhance worlds without breaking if absent. */
export function hideBrokenPlate(e: React.SyntheticEvent<HTMLImageElement>): void {
  e.currentTarget.style.display = 'none';
}

/** Shared safe Canvas2D helper to render DPR-scaled canvas cleanly. */
export function resizeCanvasToViewport(canvas: HTMLCanvasElement, lite: boolean): { w: number; h: number } {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h };
}
