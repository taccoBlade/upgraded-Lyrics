/**
 * Tier 1: Feature Coverage (Master Visualizer Themes Expansion)
 * Verification of:
 * - Clean removal of liquid-chrome, newspaper, vhs-memory, cyberpunk, bouncing-ball, glitchcore, heartbreak, mirror-world
 * - Verification of remaining active themes:
 *   1. CONSTELLATION
 *   2. SWISS EDITORIAL
 *   3. THERMAL FLIR
 *   4. RIOT ZONE
 *   5. XEROX 89
 *   6. VIDEO EDIT / VELOCITY 3D
 *   7. APPLE SPATIAL
 *   8. LIQUID TYPE
 *   9. VOID
 *   10. EMOTIONAL DAMAGE
 *   11. JS TERMINAL
 *   12. 3D SPOTIFY CARD
 * - ThemeRegistry & VisualizerThemeSelector modal integration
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

const { usePlayerStore, THEME_MODES } = await import('../../src/stores/usePlayerStore.ts');
const { VISUALIZER_THEMES, getThemeMeta } = await import('../../src/components/visualizer/themes/ThemeRegistry.ts');

const { SwissEditorial } = await import('../../src/components/visualizer/themes/SwissEditorial.tsx');
const { LiquidType } = await import('../../src/components/visualizer/themes/LiquidType.tsx');
const { VoidTheme } = await import('../../src/components/visualizer/themes/VoidTheme.tsx');
const { RiotZone } = await import('../../src/components/visualizer/themes/RiotZone.tsx');
const { EmotionalDamage } = await import('../../src/components/visualizer/themes/EmotionalDamage.tsx');
const { JsTerminalLyrics } = await import('../../src/components/visualizer/themes/JsTerminalLyrics.tsx');
const { SpotifyCard3d } = await import('../../src/components/visualizer/themes/SpotifyCard3d.tsx');
const { AppleSpatial } = await import('../../src/components/visualizer/themes/AppleSpatial.tsx');
const { VisualizerThemeSelector } = await import('../../src/components/visualizer/VisualizerThemeSelector.tsx');
const {
  createLyricEntranceVariants,
  createActiveWordVariants,
  normalizeLyricTiming,
} = await import('../../src/lib/motionSystem.ts');

const swissSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/SwissEditorial.tsx'), 'utf-8');
const liquidSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/LiquidType.tsx'), 'utf-8');
const voidSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/VoidTheme.tsx'), 'utf-8');
const riotSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/RiotZone.tsx'), 'utf-8');
const damageSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/EmotionalDamage.tsx'), 'utf-8');
const jsTerminalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/JsTerminalLyrics.tsx'), 'utf-8');
const spotifyCardSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/SpotifyCard3d.tsx'), 'utf-8');
const constellationCanvasSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/Constellation/ConstellationCanvas.tsx'), 'utf-8');
const pageSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/page.tsx'), 'utf-8');

// =========================================================================
// Suite 1: Clean Removal of Decommissioned Themes & Active Store Registry
// =========================================================================
suite('Master Expansion: Decommissioned Themes Removed & ThemeRegistry Active', () => {
  test('T1.M01.1: LiquidChrome, Newspaper, VhsMemory, CRT Cathode, BouncingBall, Glitchcore, Heartbreak, MirrorWorld are cleanly removed', () => {
    const removedThemes = [
      'acid-chrome',
      'radar-atc',
      'liquid-chrome',
      'newspaper',
      'vhs-memory',
      'cyberpunk',
      'bouncing-ball',
      'glitchcore',
      'heartbreak',
      'mirror-world',
    ];
    for (const id of removedThemes) {
      expect(THEME_MODES).not.toContain(id);
      expect(VISUALIZER_THEMES.some((t) => t.id === id)).toBe(false);
      expect(getThemeMeta(id)).toBe(undefined);
    }
  });

  test('T1.M01.2: All active themes are present in THEME_MODES and VISUALIZER_THEMES', () => {
    const requiredThemes = [
      'constellation',
      'swiss-editorial',
      'thermal-flir',
      'riot-zone',
      'xerox-89',
      'video-edit',
      'apple-spatial',
      'liquid-type',
      'void',
      'emotional-damage',
      'js-terminal',
      'spotify-card-3d',
    ];
    for (const id of requiredThemes) {
      expect(THEME_MODES).toContain(id);
      expect(VISUALIZER_THEMES.some((t) => t.id === id)).toBe(true);
    }
  });

  test('T1.M01.3: cycleTheme traverses every registered theme and wraps after 12 states', () => {
    const store = usePlayerStore.getState();
    store.setVisualizerMode(THEME_MODES[0]);
    const visited = new Set();
    for (let index = 0; index < THEME_MODES.length; index += 1) {
      visited.add(usePlayerStore.getState().visualizerMode);
      store.cycleTheme();
    }
    expect(THEME_MODES).toHaveLength(12);
    expect(visited.size).toBe(12);
    expect(usePlayerStore.getState().visualizerMode).toBe(THEME_MODES[0]);
  });

  test('T1.M01.4: VisualizerThemeSelector exports and renders cleanly', () => {
    expect(typeof VisualizerThemeSelector).toBe('function');
    expect(pageSrc).toContain('VisualizerThemeSelector');
    expect(pageSrc).toContain('isThemeSelectorOpen');
  });
});

// =========================================================================
// Suite 2: Theme (SWISS EDITORIAL)
// =========================================================================
suite('Theme: Swiss Editorial', () => {
  test('T1.M02.2: Swiss Editorial enforces asymmetric grid rules and vermillion accent', () => {
    expect(swissSrc).toContain('SWISS GRAPHIC TYPOGRAPHY');
    expect(swissSrc).toContain('#FF3B30');
    expect(swissSrc).toContain('border-white/20');
    expect(typeof SwissEditorial).toBe('function');
  });
});

// =========================================================================
// Suite 3: Theme (LIQUID TYPE)
// =========================================================================
suite('Theme: Liquid Type', () => {
  test('T1.M03.2: Liquid Type implements SVG caustic displacement and viscous stretching', () => {
    expect(liquidSrc).toContain('feTurbulence');
    expect(liquidSrc).toContain('feDisplacementMap');
    expect(liquidSrc).toContain('isViscousStretch');
    expect(typeof LiquidType).toBe('function');
  });
});

// =========================================================================
// Suite 4: Theme (VOID) & Theme (RIOT ZONE)
// =========================================================================
suite('Themes: Void & Riot Zone', () => {
  test('T1.M04.1: Void theme enforces vast negative space and weightless celestial drift', () => {
    expect(voidSrc).toContain('tracking-[0.35em]');
    expect(voidSrc).toContain('bg-[#000000]');
    expect(typeof VoidTheme).toBe('function');
  });

  test('T1.M04.2: Riot Zone implements cut-and-paste punk zine collage with masking tape', () => {
    expect(riotSrc).toContain('RIOT ZONE // ZINE');
    expect(riotSrc).toContain('rotate(');
    expect(riotSrc).toContain('shadow-[4px_4px_0px_#000]');
    expect(typeof RiotZone).toBe('function');
  });
});

// =========================================================================
// Suite 5: Theme (EMOTIONAL DAMAGE)
// =========================================================================
suite('Theme: Emotional Damage', () => {
  test('T1.M06.2: Emotional Damage implements psychological dissociation and fragmented typography', () => {
    expect(damageSrc).toContain('isFractured');
    expect(damageSrc).toContain('FRACTURED MEMORY');
    expect(damageSrc).toContain('rgba(136,19,55');
    expect(typeof EmotionalDamage).toBe('function');
  });
});

// =========================================================================
// Suite 6: JavaScript Terminal, 3D Spotify Card & Constellation Trails
// =========================================================================
suite('Modern Expansion: JavaScript Console, 3D Spotify Card & Constellation', () => {
  test('T1.M07.1: JsTerminalLyrics renders developer console with V8 runtime and syntax highlighting', () => {
    expect(jsTerminalSrc).toContain('v8-vocal-runtime.ts');
    expect(jsTerminalSrc).toContain('#00FF66');
    expect(jsTerminalSrc).toContain('Terminal Stdout');
    expect(typeof JsTerminalLyrics).toBe('function');
  });

  test('T1.M07.2: SpotifyCard3d implements 3D perspective tilt and audio-reactive equalizers', () => {
    expect(spotifyCardSrc).toContain("perspective: '1200px'");
    expect(spotifyCardSrc).toContain("transformStyle: 'preserve-3d'");
    expect(spotifyCardSrc).toContain('#1DB954');
    expect(typeof SpotifyCard3d).toBe('function');
  });

  test('T1.M07.4: ConstellationCanvas persists real-life star trails across words and dissolves after verse', () => {
    expect(constellationCanvasSrc).toContain('Real-Life Constellation Accumulation & Dissolution Engine');
    expect(constellationCanvasSrc).toContain('dissolveAlpha');
    expect(constellationCanvasSrc).toContain('maxCompletedIdx');
  });

  test('T1.M07.5: AppleSpatial renders VisionOS Parallax Layers and is registered in ThemeRegistry', () => {
    expect(typeof AppleSpatial).toBe('function');
    const meta = getThemeMeta('apple-spatial');
    expect(meta?.name).toBe('Spatial Lines');
    expect(meta?.category).toBe('Minimal');
  });
});

// =========================================================================
// Suite 7: Vocal Word Synchronization, Verse Star Accumulation & Theme Scream
// =========================================================================
suite('Word Sync Engine, Verse Constellation Accumulation & Theme Scream', async () => {
  const { computeLineWordTimings, resolveWordSyncState } = await import('../../src/lib/wordSyncEngine.ts');
  const { getVerseForLineIndex } = await import('../../src/components/visualizer/themes/Constellation/wordTimingEngine.ts');
  const { ThemeScreamOverlay } = await import('../../src/components/visualizer/ThemeScreamOverlay.tsx');

  test('T1.M08.1: Word sync engine delays initial word to prevent early pop-in before vocal attack', () => {
    const line = { timeMs: 10000, text: 'I see a constellation in the sky' };
    const words = computeLineWordTimings(line, 14000, 180000);
    expect(words.length).toBe(7);
    // Vocal onset margin must be at least 260ms after line timestamp
    expect(words[0].startMs).toBeGreaterThanOrEqual(10260);
    // Function words like "a" and "in" are weighted shorter than "constellation"
    const wordA = words.find((w) => w.text === 'a');
    const wordConstellation = words.find((w) => w.text === 'constellation');
    expect(wordConstellation.endMs - wordConstellation.startMs).toBeGreaterThan(wordA.endMs - wordA.startMs);
  });

  test('T1.M08.2: Word sync state indicates waiting for vocal before singer articulates', () => {
    const line = { timeMs: 5000, text: 'Waiting for vocal' };
    const words = computeLineWordTimings(line, 9000, 180000);
    const beforeVocal = resolveWordSyncState(words, 5100);
    expect(beforeVocal.isWaitingForVocal).toBe(true);
    expect(beforeVocal.activeWordIndex).toBe(-1);

    const duringVocal = resolveWordSyncState(words, words[0].startMs + 50);
    expect(duringVocal.isWaitingForVocal).toBe(false);
    expect(duringVocal.activeWordIndex).toBe(0);
    expect(duringVocal.activeWord?.text).toBe('Waiting');
  });

  test('T1.M08.3: Constellation verse engine groups consecutive lines so stars persist across verse', () => {
    const lyrics = [
      { timeMs: 2000, text: 'First line of verse' },
      { timeMs: 5000, text: 'Second line of verse' },
      { timeMs: 8000, text: 'Third line of verse' },
      { timeMs: 16000, text: 'Chorus begins after gap' },
    ];
    const verse1 = getVerseForLineIndex(lyrics, 0, 180000);
    expect(verse1).toBeTruthy();
    expect(verse1.lines.length).toBe(3); // lines 0, 1, 2 grouped into verse 1
    expect(verse1.words.length).toBe(12);

    // Mid-verse line 1 shares the identical verse words
    const verseLine1 = getVerseForLineIndex(lyrics, 1, 180000);
    expect(verseLine1.verseId).toBe(verse1.verseId);
    expect(verseLine1.words.length).toBe(verse1.words.length);

    // Chorus line 3 after large gap starts a new section
    const verseChorus = getVerseForLineIndex(lyrics, 3, 180000);
    expect(verseChorus.startLineIndex).toBe(3);
    expect(verseChorus.verseId).not.toBe(verse1.verseId);
  });

  test('T1.M08.4: ThemeScreamOverlay and bespoke theme coverage are verified in page shell', () => {
    expect(typeof ThemeScreamOverlay).toBe('function');
    expect(pageSrc).toContain('ThemeScreamOverlay');
    expect(pageSrc).toContain('isBespokeTheme');
  });

  test('T1.M08.5: Shared motion system provides normalized lyric timing and reusable motion primitives', () => {
    const entrance = createLyricEntranceVariants({ intensity: 'medium' });
    expect(entrance.initial).toBeTruthy();
    expect(entrance.animate).toBeTruthy();

    const activeWord = createActiveWordVariants();
    expect(activeWord.active).toBeTruthy();

    const timing = normalizeLyricTiming(1000, 0, 0, []);
    expect(timing.effectiveTimeMs).toBe(1000);
    expect(timing.hasRealWordTimings).toBe(false);
  });
});
