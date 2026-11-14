/**
 * GATEKEEP Shared Motion System V2
 * Centralized motion primitives and normalized lyric timing state across all visualizer themes.
 * Each theme can override motion characteristics while consuming identical timing clocks.
 */

import { Variants, Transition } from 'framer-motion';

export interface NormalizedLyricTiming {
  currentTimeMs: number;
  syncOffsetMs: number;
  effectiveTimeMs: number;
  activeLineIndex: number;
  hasRealWordTimings: boolean;
  activeWordIndex: number;
  lineProgress: number; // 0.0 to 1.0
  wordProgress: number; // 0.0 to 1.0
  isWaitingForVocal: boolean;
}

export interface MotionPrimitiveConfig {
  prefersReducedMotion?: boolean;
  intensity?: 'low' | 'medium' | 'high';
  stiffness?: number;
  damping?: number;
}

// 1. Reusable Transition Curves
export const SHARED_TRANSITIONS = {
  snappySpring: { type: 'spring', stiffness: 320, damping: 24, mass: 0.8 } as Transition,
  gentleSpring: { type: 'spring', stiffness: 180, damping: 25, mass: 1.0 } as Transition,
  brutalEase: { duration: 0.16, ease: [0.16, 1, 0.3, 1] } as Transition,
  cinematicDolly: { duration: 0.52, ease: [0.22, 1, 0.36, 1] } as Transition,
  dissolveFade: { duration: 0.38, ease: 'easeInOut' } as Transition,
};

// 2. Lyric Entrance Primitives
export const createLyricEntranceVariants = (config?: MotionPrimitiveConfig): Variants => {
  if (config?.prefersReducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.12 } },
      exit: { opacity: 0, transition: { duration: 0.1 } },
    };
  }

  const factor = config?.intensity === 'high' ? 1.4 : config?.intensity === 'low' ? 0.7 : 1.0;
  return {
    initial: {
      opacity: 0,
      y: 18 * factor,
      scale: 0.94,
      filter: 'blur(8px)',
    },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      filter: 'blur(0px)',
      transition: {
        duration: 0.28,
        ease: [0.16, 1, 0.3, 1],
      },
    },
    exit: {
      opacity: 0,
      y: -14 * factor,
      scale: 1.04,
      filter: 'blur(10px)',
      transition: {
        duration: 0.2,
        ease: 'easeIn',
      },
    },
  };
};

// 3. Lyric Exit Primitives
export const createLyricExitVariants = (config?: MotionPrimitiveConfig): Variants => ({
  initial: { opacity: 1, scale: 1 },
  exit: {
    opacity: 0,
    scale: config?.prefersReducedMotion ? 1 : 1.08,
    filter: config?.prefersReducedMotion ? 'none' : 'blur(12px)',
    transition: { duration: 0.22, ease: 'easeIn' },
  },
});

// 4. Active Word Transition Primitives
export const createActiveWordVariants = (config?: MotionPrimitiveConfig): Variants => ({
  inactive: {
    scale: 1,
    opacity: 0.45,
    filter: 'blur(0px)',
  },
  active: {
    scale: config?.prefersReducedMotion ? 1.0 : 1.08,
    opacity: 1.0,
    filter: 'blur(0px)',
    transition: SHARED_TRANSITIONS.snappySpring,
  },
  past: {
    scale: 1.0,
    opacity: 0.85,
    transition: { duration: 0.18 },
  },
});

// 5. Previous Lyric Fade Primitives
export const createPreviousLyricVariants = (config?: MotionPrimitiveConfig): Variants => ({
  initial: { opacity: 0.7, y: 0 },
  animate: {
    opacity: 0.35,
    y: config?.prefersReducedMotion ? 0 : -6,
    transition: { duration: 0.45, ease: 'easeOut' },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.2 },
  },
});

// 6. Track Transition Primitives
export const TRACK_TRANSITION_VARIANTS: Variants = {
  initial: { opacity: 0, scale: 0.96 },
  animate: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
  },
  exit: {
    opacity: 0,
    scale: 1.03,
    transition: { duration: 0.3 },
  },
};

// 7. Theme Transition Primitives
export const THEME_TRANSITION_VARIANTS: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.35, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.25, ease: 'easeIn' } },
};

// 8. Album Artwork Transition Primitives
export const createAlbumArtworkVariants = (config?: MotionPrimitiveConfig): Variants => ({
  initial: { opacity: 0, scale: 1.05 },
  animate: {
    opacity: 0.32,
    scale: 1.15,
    transition: { duration: 0.8, ease: [0.22, 1, 0.36, 1] },
  },
  pulse: {
    scale: config?.prefersReducedMotion ? 1.15 : [1.15, 1.18, 1.15],
    transition: { duration: 2.4, repeat: Infinity, ease: 'easeInOut' },
  },
});

// 9. Background Response Primitives
export const createBackgroundResponseVariants = (bassEnergy = 0.5): Variants => ({
  idle: { scale: 1, opacity: 0.4 },
  reactive: {
    scale: 1 + bassEnergy * 0.05,
    opacity: 0.4 + bassEnergy * 0.2,
    transition: { duration: 0.1 },
  },
});

// Helper: Normalize timing state from store & words
export function normalizeLyricTiming(
  currentTimeMs: number,
  syncOffsetMs: number,
  activeLineIndex: number,
  lineWords: Array<{ startMs: number; endMs: number; isEstimated?: boolean }>,
  lineDurationMs = 4000
): NormalizedLyricTiming {
  const effectiveTimeMs = currentTimeMs + syncOffsetMs;
  const hasRealWordTimings = lineWords.some((w) => w.isEstimated === false);

  if (lineWords.length === 0) {
    return {
      currentTimeMs,
      syncOffsetMs,
      effectiveTimeMs,
      activeLineIndex,
      hasRealWordTimings: false,
      activeWordIndex: -1,
      lineProgress: 0,
      wordProgress: 0,
      isWaitingForVocal: true,
    };
  }

  const firstWord = lineWords[0];
  const lastWord = lineWords[lineWords.length - 1];
  const isWaitingForVocal = effectiveTimeMs < firstWord.startMs;

  const totalSpan = Math.max(100, lastWord.endMs - firstWord.startMs);
  const lineProgress = Math.max(0, Math.min(1, (effectiveTimeMs - firstWord.startMs) / totalSpan));

  // If no genuine word timings exist, do not fabricate word index steps
  if (!hasRealWordTimings) {
    return {
      currentTimeMs,
      syncOffsetMs,
      effectiveTimeMs,
      activeLineIndex,
      hasRealWordTimings: false,
      activeWordIndex: isWaitingForVocal ? -1 : 0,
      lineProgress,
      wordProgress: lineProgress,
      isWaitingForVocal,
    };
  }

  // Find active word when genuine word timestamps exist
  let activeWordIndex = -1;
  for (let i = 0; i < lineWords.length; i++) {
    const w = lineWords[i];
    if (effectiveTimeMs >= w.startMs && effectiveTimeMs < w.endMs) {
      activeWordIndex = i;
      break;
    }
  }

  const activeW = activeWordIndex >= 0 ? lineWords[activeWordIndex] : null;
  const wordSpan = activeW ? Math.max(50, activeW.endMs - activeW.startMs) : 100;
  const wordProgress = activeW ? Math.max(0, Math.min(1, (effectiveTimeMs - activeW.startMs) / wordSpan)) : 0;

  return {
    currentTimeMs,
    syncOffsetMs,
    effectiveTimeMs,
    activeLineIndex,
    hasRealWordTimings: true,
    activeWordIndex,
    lineProgress,
    wordProgress,
    isWaitingForVocal,
  };
}
