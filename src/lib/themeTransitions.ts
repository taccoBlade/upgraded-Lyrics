/**
 * Theme Song Cover Cinematic Transitions Engine
 * Centralized specifications, durations, and motion variants for all 8 themes.
 */

import { Variants } from 'framer-motion';
import { VisualizerMode } from '@/stores/usePlayerStore';
import { CINEMATIC_THEME_IDS, CINEMATIC_THEMES, type CinematicThemeId } from '@/data/cinematicThemes';

export type TransitionPhase = 'idle' | 'exit' | 'enter';

export interface ThemeCoverTransitionConfig {
  exitDurationMs: number;
  enterDurationMs: number;
  bgBehavior:
    | 'terminal-scan'
    | 'perspective-card'
    | 'vermillion-slash'
    | 'thermal-bloom'
    | 'riot-tear'
    | 'xerox-sweep'
    | 'viscous-melt'
    | 'singularity-collapse'
    | 'none';
  dockVariant:
    | 'pixel-scan'
    | 'card-flip'
    | 'letterpress-stamp'
    | 'flir-cool'
    | 'torn-smash'
    | 'dither-resolve'
    | 'viscous-drip'
    | 'star-birth'
    | 'default';
  accentColor: string;
}

export const THEME_COVER_TRANSITIONS: Record<VisualizerMode, ThemeCoverTransitionConfig> = {
  ...Object.fromEntries(CINEMATIC_THEME_IDS.map((id) => [id, {
    exitDurationMs: 120,
    enterDurationMs: 240,
    bgBehavior: 'none',
    dockVariant: 'default',
    accentColor: CINEMATIC_THEMES[id].accentColor,
  } satisfies ThemeCoverTransitionConfig])) as Record<CinematicThemeId, ThemeCoverTransitionConfig>,
  'js-terminal': {
    exitDurationMs: 480,
    enterDurationMs: 780,
    bgBehavior: 'terminal-scan',
    dockVariant: 'pixel-scan',
    accentColor: '#00FF66',
  },
  'spotify-card-3d': {
    exitDurationMs: 480,
    enterDurationMs: 750,
    bgBehavior: 'perspective-card',
    dockVariant: 'card-flip',
    accentColor: '#1DB954',
  },
  'swiss-editorial': {
    exitDurationMs: 340,
    enterDurationMs: 460,
    bgBehavior: 'vermillion-slash',
    dockVariant: 'letterpress-stamp',
    accentColor: '#FF3B30',
  },
  'thermal-flir': {
    exitDurationMs: 750,
    enterDurationMs: 1100,
    bgBehavior: 'thermal-bloom',
    dockVariant: 'flir-cool',
    accentColor: '#FF7800',
  },
  'riot-zone': {
    exitDurationMs: 380,
    enterDurationMs: 420,
    bgBehavior: 'riot-tear',
    dockVariant: 'torn-smash',
    accentColor: '#E60000',
  },
  'xerox-89': {
    exitDurationMs: 520,
    enterDurationMs: 880,
    bgBehavior: 'xerox-sweep',
    dockVariant: 'dither-resolve',
    accentColor: '#F4F4F4',
  },
  'void': {
    exitDurationMs: 950,
    enterDurationMs: 1600,
    bgBehavior: 'singularity-collapse',
    dockVariant: 'star-birth',
    accentColor: '#E2E8F0',
  },
  'constellation': {
    exitDurationMs: 300,
    enterDurationMs: 400,
    bgBehavior: 'none',
    dockVariant: 'default',
    accentColor: '#E2B857',
  },
  'overworld': {
    exitDurationMs: 400,
    enterDurationMs: 600,
    bgBehavior: 'none',
    dockVariant: 'default',
    accentColor: '#55FF55',
  },
};

/**
 * Common fallback for reduced motion preferences
 */
export const REDUCED_MOTION_FADE: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.3, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.25, ease: 'easeIn' } },
};
