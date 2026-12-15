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
const { VoidTheme } = await import('../../src/components/visualizer/themes/VoidTheme.tsx');
const { JsTerminalLyrics, buildTerminalCodeFormation } = await import('../../src/components/visualizer/themes/JsTerminalLyrics.tsx');
const { SpotifyCard3d } = await import('../../src/components/visualizer/themes/SpotifyCard3d.tsx');
const { InteractiveThemeCapsule } = await import('../../src/components/navigation/InteractiveThemeCapsule.tsx');
const {
  createLyricEntranceVariants,
  createActiveWordVariants,
  normalizeLyricTiming,
} = await import('../../src/lib/motionSystem.ts');

const swissSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/SwissEditorial.tsx'), 'utf-8');
const voidSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/VoidTheme.tsx'), 'utf-8');
const jsTerminalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/JsTerminalLyrics.tsx'), 'utf-8');
const spotifyCardSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/SpotifyCard3d.tsx'), 'utf-8');
const constellationCanvasSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/themes/Constellation/ConstellationCanvas.tsx'), 'utf-8');
const pageSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/page.tsx'), 'utf-8');

// =========================================================================
// Suite 1: Clean Removal of Decommissioned Themes & Active Store Registry
// =========================================================================
suite('Master Expansion: Decommissioned Themes Removed & ThemeRegistry Active', () => {
  test('T1.M01.1: Decommissioned themes are cleanly removed from active registry', () => {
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
      'video-edit',
      'apple-spatial',
      'emotional-damage',
      'riot-zone',
      'abyssal-trench',
    ];
    for (const id of removedThemes) {
      expect(THEME_MODES).not.toContain(id);
      expect(VISUALIZER_THEMES.some((t) => t.id === id)).toBe(false);
      expect(getThemeMeta(id)).toBe(undefined);
    }
  });

  test('T1.M01.2: All curated active themes are present in THEME_MODES and VISUALIZER_THEMES', () => {
    const requiredThemes = [
      'overworld',
      'constellation',
      'spotify-card-3d',
      'swiss-editorial',
      'js-terminal',
      'thermal-flir',
      'void',
      'xerox-89',
      'depth-flow',
      'unsent',
    ];
    for (const id of requiredThemes) {
      expect(THEME_MODES).toContain(id);
      expect(VISUALIZER_THEMES.some((t) => t.id === id)).toBe(true);
    }
  });

  test('T1.M01.3: cycleTheme traverses every registered theme and wraps cleanly', () => {
    const store = usePlayerStore.getState();
    store.setVisualizerMode(THEME_MODES[0]);
    const visited = new Set();
    for (let index = 0; index < THEME_MODES.length; index += 1) {
      visited.add(usePlayerStore.getState().visualizerMode);
      store.cycleTheme();
    }
    expect(THEME_MODES).toHaveLength(11);
    expect(visited.size).toBe(11);
    expect(VISUALIZER_THEMES.map((theme) => theme.id)).toEqual(THEME_MODES);
    expect(usePlayerStore.getState().visualizerMode).toBe(THEME_MODES[0]);
  });

  test('T1.M01.4: the control bar hosts the theme picker without a second gallery', () => {
    expect(typeof InteractiveThemeCapsule).toBe('function');
    expect(pageSrc).toContain('<ControlBar />');
    expect(pageSrc.includes('VisualizerThemeSelector')).toBe(false);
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
// Suite 3: Theme (VOID)
// =========================================================================
suite('Theme: Void', () => {
  test('T1.M04.1: Void theme enforces vast negative space and weightless celestial drift', () => {
    expect(voidSrc).toContain('tracking-[0.35em]');
    expect(voidSrc).toContain('bg-[#000000]');
    expect(typeof VoidTheme).toBe('function');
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

    const kinds = new Set(
      [0, 1, 2, 3, 4, 5, 6].map((idx) => buildTerminalCodeFormation(idx, 5, idx === 6 ? 'are you awake?' : 'hello world').kind)
    );
    expect(kinds.size).toBeGreaterThanOrEqual(5);
    expect(buildTerminalCodeFormation(0, 4, 'are you there?').kind).toBe('conditional-yield');
  });

  test('T1.M07.2: SpotifyCard3d implements album-colored vinyl and sleeve lighting', () => {
    expect(spotifyCardSrc).toContain("perspective: '1200px'");
    expect(spotifyCardSrc).toContain("transformStyle: 'preserve-3d'");
    expect(spotifyCardSrc).toContain('useCoverColors(track.albumArt)');
    expect(typeof SpotifyCard3d).toBe('function');
  });

  test('T1.M07.4: ConstellationCanvas persists real-life star trails across words and dissolves after verse', async () => {
    expect(constellationCanvasSrc).toContain('Real-Life Constellation Accumulation & Dissolution Engine');
    expect(constellationCanvasSrc).toContain('dissolveAlpha');
    expect(constellationCanvasSrc).toContain('maxCompletedIdx');

    // Verify spacious layout with collision clearance
    const { generateNodeLayout } = await import('../../src/components/visualizer/themes/Constellation/constellationLayout.ts');
    const words = [
      { id: '1', text: 'strawberries', startMs: 1000, endMs: 2000, charCount: 12, isEstimated: false },
      { id: '2', text: 'and', startMs: 2000, endMs: 2400, charCount: 3, isEstimated: false },
      { id: '3', text: 'cigarettes', startMs: 2400, endMs: 3500, charCount: 10, isEstimated: false },
      { id: '4', text: 'always', startMs: 3500, endMs: 4200, charCount: 6, isEstimated: false },
      { id: '5', text: 'taste', startMs: 4200, endMs: 4800, charCount: 5, isEstimated: false },
      { id: '6', text: 'like', startMs: 4800, endMs: 5200, charCount: 4, isEstimated: false },
      { id: '7', text: 'you', startMs: 5200, endMs: 6000, charCount: 3, isEstimated: false },
    ];
    const nodes = generateNodeLayout(words, 1280, 800, 42);
    expect(nodes.length).toBe(7);
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = Math.abs(nodes[i].x - nodes[j].x);
        const dy = Math.abs(nodes[i].y - nodes[j].y);
        expect(dx >= 80 || dy >= 30).toBe(true);
      }
    }
  });
});

// =========================================================================
// Suite 7: Vocal Word Synchronization, Verse Star Accumulation
// =========================================================================
suite('Word Sync Engine & Verse Constellation Accumulation', async () => {
  const { computeLineWordTimings, resolveWordSyncState } = await import('../../src/lib/wordSyncEngine.ts');
  const { getVerseForLineIndex } = await import('../../src/components/visualizer/themes/Constellation/wordTimingEngine.ts');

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

  test('T1.M08.4: Bespoke theme coverage is verified in page shell', () => {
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

// =========================================================================
// Suite 9: Theme (THE OVERWORLD / MINECRAFT)
// =========================================================================
suite('Theme: The Overworld (Minecraft Visualizer)', () => {
  test('T1.M09.1: The Overworld theme exports, registers 6 biomes, and mounts cleanly', async () => {
    const { OverworldTheme } = await import('../../src/components/visualizer/themes/Overworld/OverworldTheme.tsx');
    const { BIOMES, BIOME_LIST } = await import('../../src/components/visualizer/themes/Overworld/overworldBiomes.ts');

    expect(typeof OverworldTheme).toBe('function');
    expect(BIOME_LIST).toHaveLength(6);
    expect(BIOME_LIST).toContain('plains');
    expect(BIOME_LIST).toContain('forest');
    expect(BIOME_LIST).toContain('cherry_grove');
    expect(BIOME_LIST).toContain('deep_dark');
    expect(BIOME_LIST).toContain('nether');
    expect(BIOME_LIST).toContain('the_end');

    expect(BIOMES.plains.accentColor).toBe('#55ff55');
    expect(BIOMES.cherry_grove.particleType).toBe('cherry_petals');
    expect(BIOMES.nether.dimension).toBe('Nether');
    expect(BIOMES.the_end.dimension).toBe('The End');
  });

  test('T1.M09.2: Local Minecraft font assets and CSS bindings exist', () => {
    expect(fs.existsSync('public/fonts/Minecraft.otf')).toBe(true);
    expect(fs.existsSync('public/fonts/Minecraft-Bold.otf')).toBe(true);
    expect(fs.existsSync('public/fonts/Minecraftia-Regular.ttf')).toBe(true);

    const globalsCss = fs.readFileSync('src/app/globals.css', 'utf8');
    expect(globalsCss).toContain("font-family: 'Minecraft'");
    expect(globalsCss).toContain('.font-minecraft');
    expect(globalsCss).toContain('.minecraft-shadow');
  });

  test('T1.M09.3: Hotbar controls, experience progress, and landscape layers are implemented', () => {
    const hotbarSrc = fs.readFileSync('src/components/visualizer/themes/Overworld/OverworldHotbar.tsx', 'utf8');
    expect(hotbarSrc).toContain('MINECRAFT EXPERIENCE BAR');
    expect(hotbarSrc).toContain('9-SLOT MINECRAFT HOTBAR');
    expect(hotbarSrc).toContain('handleSlotClick');

    const landscapeSrc = fs.readFileSync('src/components/visualizer/themes/Overworld/OverworldLandscape.tsx', 'utf8');
    expect(landscapeSrc).toContain('COZY CAMPFIRE');
    expect(landscapeSrc).toContain('FAITHFUL TAMED WOLF');
    expect(landscapeSrc).toContain('MINECRAFT CRAFTING TABLE');
    expect(landscapeSrc).toContain('LOG CABIN ON THE RIGHT CLIFF');
  });
});

const { authentic, controls, encodeRemix, decodeRemix, parseRemix, isTheme } = await import('../../src/lib/remix.ts');
suite('Theme Remix Studio', () => {
  test('All visualizers support short, URL-safe, non-default-only previews', () => {
    expect(THEME_MODES.every(isTheme)).toBe(true);
    expect(isTheme('__proto__')).toBe(false);
    expect(encodeRemix(authentic)).toBe('e30');
    const sample = { ...authentic, scale: 130, flowers: 0, tint: '#ff00bb', motion: 150 };
    const code = encodeRemix(sample);
    expect(/^[a-zA-Z0-9_-]+$/.test(code)).toBe(true);
    expect(JSON.stringify(decodeRemix(code))).toBe(JSON.stringify(sample));
  });
  test('Invalid colors, fields, payloads and ranges fail closed', () => {
    expect(decodeRemix('invalid&')).toBe(null);
    expect(decodeRemix('x'.repeat(513))).toBe(null);
    expect(parseRemix({ tint: 'url(example)' })).toBe(null);
    expect(parseRemix({ hidden: 1 })).toBe(null);
    for (const [key, [, min, max]] of Object.entries(controls)) {
      expect(parseRemix({ [key]: max + 1 })).toBe(null);
      expect(parseRemix({ [key]: min - 1 })).toBe(null);
      expect(parseRemix({ [key]: max })[key]).toBe(max);
    }
  });
});
