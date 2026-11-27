/**
 * Duration-Aware Track Ending & Chapter-Enter Envelope Engine.
 * Drives smooth cinematic outros without delaying actual audio playback.
 */

import type { OutroPhase } from './types';

const MAX_OUTRO_WINDOW_MS = 4500;
const CHAPTER_ENTER_MS = 950;

export function evaluateTrackOutro(
  timeMs: number,
  durationMs: number,
  isPlaying: boolean
): { outroProgress: number; outroPhase: OutroPhase } {
  if (!Number.isFinite(durationMs) || durationMs < 6000 || !Number.isFinite(timeMs)) {
    return { outroProgress: 0, outroPhase: 'active' };
  }

  const clampedTime = Math.max(0, Math.min(durationMs, timeMs));

  if (isPlaying && clampedTime < CHAPTER_ENTER_MS) {
    return { outroProgress: 0, outroPhase: 'chapter-enter' };
  }

  const outroSpan = Math.min(MAX_OUTRO_WINDOW_MS, durationMs * 0.18);
  const remaining = durationMs - clampedTime;

  if (remaining <= outroSpan && isPlaying) {
    const progress = Math.max(0, Math.min(1, 1 - remaining / outroSpan));
    return { outroProgress: progress, outroPhase: 'outro' };
  }

  return { outroProgress: 0, outroPhase: 'active' };
}
