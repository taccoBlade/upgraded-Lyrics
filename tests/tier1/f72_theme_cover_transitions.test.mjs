/**
 * Tier 1: Feature Coverage (Per-Theme Song Cover Transitions Engine)
 * Verifies:
 * - Complete coverage for all 8 bespoke non-constellation themes:
 *   1. JS Terminal (terminal-scan, pixel-scan, ASCII matrix decode)
 *   2. 3D Spotify Card (perspective-card, card-flip, holographic gloss sheen)
 *   3. Swiss Editorial (vermillion-slash, letterpress-stamp, architectural figure)
 *   4. Thermal FLIR (thermal-bloom, flir-cool, WebGL sensor heat-burst)
 *   5. Riot Zone (riot-tear, torn-smash, DIY punk masking-tape poster)
 *   6. Xerox 89 (xerox-sweep, dither-resolve, 1-bit Floyd-Steinberg scan)
 *   7. Liquid Type (viscous-melt, viscous-drip, submerged fluid bubble-up)
 *   8. Void (singularity-collapse, star-birth, celestial shockwave ring)
 * - ThemeCoverTransitions config integrity and timing constraints
 * - Integration of ThemeTransitionOrchestrator context and dock thumbnail component
 */

import { suite, test, expect } from '../helpers/test-harness.mjs';
import { register } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered
}

const { THEME_COVER_TRANSITIONS, REDUCED_MOTION_FADE } = await import(
  '../../src/lib/themeTransitions.ts'
);
const { THEME_MODES } = await import('../../src/stores/usePlayerStore.ts');
const { ThemeTransitionOrchestrator, useThemeTransition } = await import(
  '../../src/components/visualizer/ThemeTransitionOrchestrator.tsx'
);
const { DockThumbnailCover } = await import(
  '../../src/components/player/DockThumbnailCover.tsx'
);
const { ThemeBackgroundCover } = await import(
  '../../src/components/visualizer/ThemeBackgroundCover.tsx'
);

const spotify3dSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/themes/SpotifyCard3d.tsx'),
  'utf-8'
);
const terminalSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/themes/JsTerminalLyrics.tsx'),
  'utf-8'
);
const swissSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/themes/SwissEditorial.tsx'),
  'utf-8'
);
const flirSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/ThermalFlirLyrics.tsx'),
  'utf-8'
);
const riotSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/themes/RiotZone.tsx'),
  'utf-8'
);
const xeroxSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/Xerox89Lyrics.tsx'),
  'utf-8'
);
const liquidSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/themes/LiquidType.tsx'),
  'utf-8'
);
const voidSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/themes/VoidTheme.tsx'),
  'utf-8'
);

suite('Tier 1: Per-Theme Song Cover Transitions Engine', () => {
  const bespokeThemes = [
    'js-terminal',
    'spotify-card-3d',
    'swiss-editorial',
    'thermal-flir',
    'riot-zone',
    'xerox-89',
    'liquid-type',
    'void',
  ];

  test('THEME_COVER_TRANSITIONS defines all 8 bespoke non-constellation themes', () => {
    for (const theme of bespokeThemes) {
      expect(THEME_COVER_TRANSITIONS[theme] !== undefined).toBe(true);
      const conf = THEME_COVER_TRANSITIONS[theme];
      expect(conf.exitDurationMs > 0).toBe(true);
      expect(conf.enterDurationMs > 0).toBe(true);
      expect(typeof conf.accentColor).toBe('string');
      expect(conf.accentColor.startsWith('#')).toBe(true);
    }
  });

  test('Each theme has a distinct bespoke background behavior and dock variant', () => {
    expect(THEME_COVER_TRANSITIONS['js-terminal'].bgBehavior).toBe('terminal-scan');
    expect(THEME_COVER_TRANSITIONS['js-terminal'].dockVariant).toBe('pixel-scan');

    expect(THEME_COVER_TRANSITIONS['spotify-card-3d'].bgBehavior).toBe('perspective-card');
    expect(THEME_COVER_TRANSITIONS['spotify-card-3d'].dockVariant).toBe('card-flip');

    expect(THEME_COVER_TRANSITIONS['swiss-editorial'].bgBehavior).toBe('vermillion-slash');
    expect(THEME_COVER_TRANSITIONS['swiss-editorial'].dockVariant).toBe('letterpress-stamp');

    expect(THEME_COVER_TRANSITIONS['thermal-flir'].bgBehavior).toBe('thermal-bloom');
    expect(THEME_COVER_TRANSITIONS['thermal-flir'].dockVariant).toBe('flir-cool');

    expect(THEME_COVER_TRANSITIONS['riot-zone'].bgBehavior).toBe('riot-tear');
    expect(THEME_COVER_TRANSITIONS['riot-zone'].dockVariant).toBe('torn-smash');

    expect(THEME_COVER_TRANSITIONS['xerox-89'].bgBehavior).toBe('xerox-sweep');
    expect(THEME_COVER_TRANSITIONS['xerox-89'].dockVariant).toBe('dither-resolve');

    expect(THEME_COVER_TRANSITIONS['liquid-type'].bgBehavior).toBe('viscous-melt');
    expect(THEME_COVER_TRANSITIONS['liquid-type'].dockVariant).toBe('viscous-drip');

    expect(THEME_COVER_TRANSITIONS['void'].bgBehavior).toBe('singularity-collapse');
    expect(THEME_COVER_TRANSITIONS['void'].dockVariant).toBe('star-birth');
  });

  test('SpotifyCard3d implements 3D perspective flip and holographic gloss sheen', () => {
    expect(spotify3dSrc.includes('useThemeTransition')).toBe(true);
    expect(spotify3dSrc.includes('AnimatePresence')).toBe(true);
    expect(spotify3dSrc.includes('rotateY: -75')).toBe(true);
    expect(spotify3dSrc.includes('rotateY: 75')).toBe(true);
    expect(spotify3dSrc.includes('mix-blend-screen')).toBe(true);
  });

  test('JsTerminalLyrics implements ASCII matrix decode and CRT scanline sweep', () => {
    expect(terminalSrc.includes('useThemeTransition')).toBe(true);
    expect(terminalSrc.includes('clipPath')).toBe(true);
    expect(terminalSrc.includes('inset(0 100% 0 0)')).toBe(true);
    expect(terminalSrc.includes('shadow-[0_0_8px_#00FF66]')).toBe(true);
  });

  test('SwissEditorial implements vermillion stamp impact on letterpress photo column', () => {
    expect(swissSrc.includes('useThemeTransition')).toBe(true);
    expect(swissSrc.includes('#FF3B30')).toBe(true);
    expect(swissSrc.includes('mix-blend-color')).toBe(true);
    expect(swissSrc.includes('AnimatePresence')).toBe(true);
  });

  test('ThermalFlirLyrics integrates dynamic sensor heat bloom and cooldown', () => {
    expect(flirSrc.includes('useThemeTransition')).toBe(true);
    expect(flirSrc.includes('heatIntensityRef.current = 2.4')).toBe(true);
    expect(flirSrc.includes('requestAnimationFrame(ramp)')).toBe(true);
    expect(flirSrc.includes('AnimatePresence')).toBe(true);
  });

  test('RiotZone implements violent camera shake and torn paper collage slam-in', () => {
    expect(riotSrc.includes('useThemeTransition')).toBe(true);
    expect(riotSrc.includes('clipPath')).toBe(true);
    expect(riotSrc.includes('polygon(0 0, 100% 0, 100% 45%, 0 100%)')).toBe(true);
    expect(riotSrc.includes('scale: 1.45, rotate: -12')).toBe(true);
  });

  test('Xerox89Lyrics implements photocopier exposure lamp sweep on transition', () => {
    expect(xeroxSrc.includes('useThemeTransition')).toBe(true);
    expect(xeroxSrc.includes('filter invert contrast-300')).toBe(true);
    expect(xeroxSrc.includes('shadow-[0_0_30px_#FFFFFF]')).toBe(true);
  });

  test('LiquidType implements viscous fluid drip and submerged bubble-up overshoot', () => {
    expect(liquidSrc.includes('useThemeTransition')).toBe(true);
    expect(liquidSrc.includes('scaleY: 2.2')).toBe(true);
    expect(liquidSrc.includes('y: 80')).toBe(true);
    expect(liquidSrc.includes('AnimatePresence')).toBe(true);
  });

  test('VoidTheme implements gravitational singularity collapse and star birth shockwave', () => {
    expect(voidSrc.includes('useThemeTransition')).toBe(true);
    expect(voidSrc.includes('scale: 0.02')).toBe(true);
    expect(voidSrc.includes('scale: [0, 4.5]')).toBe(true);
    expect(voidSrc.includes('border border-white/60 shadow-[0_0_80px_rgba(255,255,255,0.7)]')).toBe(true);
  });

  test('ThemeTransitionOrchestrator and DockThumbnailCover are valid React components', () => {
    expect(typeof ThemeTransitionOrchestrator).toBe('function');
    expect(typeof useThemeTransition).toBe('function');
    expect(typeof DockThumbnailCover).toBe('function');
    expect(typeof ThemeBackgroundCover).toBe('function');
  });
});
