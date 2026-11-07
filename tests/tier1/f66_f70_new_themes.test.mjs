/**
 * Tier 1: Feature Coverage (Features 66 - 70: New Visual Engine Themes)
 * Verification of:
 * - XEROX_89 (1-bit Floyd-Steinberg dither, ransom-note typography, 120ms scanner sweep)
 * - THERMAL_FLIR (Ironbow thermal shader, heat cooling, bass shockwave)
 * - ACID_CHROME (Liquid chrome specular, 3D wireframe grid, oil-slick flare)
 * - RADAR_ATC (Vector radar HUD, telemetry tapes, target-lock brackets)
 * - Theme Switcher & Store Integration (THEME_MODES, cycleTheme)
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
const { Xerox89Lyrics } = await import('../../src/components/visualizer/Xerox89Lyrics.tsx');
const { ThermalFlirLyrics } = await import('../../src/components/visualizer/ThermalFlirLyrics.tsx');
const { AcidChromeLyrics } = await import('../../src/components/visualizer/AcidChromeLyrics.tsx');
const { RadarAtcLyrics } = await import('../../src/components/visualizer/RadarAtcLyrics.tsx');

const xeroxSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/Xerox89Lyrics.tsx'), 'utf-8');
const thermalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/ThermalFlirLyrics.tsx'), 'utf-8');
const acidSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/AcidChromeLyrics.tsx'), 'utf-8');
const radarSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/visualizer/RadarAtcLyrics.tsx'), 'utf-8');
const floatingBarSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/player/FloatingPlayerBar.tsx'), 'utf-8');
const pageSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/page.tsx'), 'utf-8');

// =========================================================================
// Feature 66: Theme Switcher & Store Integration
// =========================================================================
suite('Feature 66: Theme Switcher & Store Integration', () => {
  test('T1.F66.1: THEME_MODES contains all 6 production themes', () => {
    expect(THEME_MODES).toHaveLength(6);
    expect(THEME_MODES).toContain('video-edit');
    expect(THEME_MODES).toContain('cyberpunk');
    expect(THEME_MODES).toContain('xerox-89');
    expect(THEME_MODES).toContain('thermal-flir');
    expect(THEME_MODES).toContain('acid-chrome');
    expect(THEME_MODES).toContain('radar-atc');
  });

  test('T1.F66.2: cycleTheme cycles through all 6 themes sequentially', () => {
    const store = usePlayerStore.getState();
    store.setVisualizerMode('video-edit');
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');

    store.cycleTheme();
    expect(usePlayerStore.getState().visualizerMode).toBe('cyberpunk');

    store.cycleTheme();
    expect(usePlayerStore.getState().visualizerMode).toBe('xerox-89');

    store.cycleTheme();
    expect(usePlayerStore.getState().visualizerMode).toBe('thermal-flir');

    store.cycleTheme();
    expect(usePlayerStore.getState().visualizerMode).toBe('acid-chrome');

    store.cycleTheme();
    expect(usePlayerStore.getState().visualizerMode).toBe('radar-atc');

    store.cycleTheme();
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');
  });

  test('T1.F66.3: FloatingPlayerBar implements full theme switcher menu with all 6 engines', () => {
    expect(floatingBarSrc).toContain('Visual Engine Switcher');
    expect(floatingBarSrc).toContain('VELOCITY');
    expect(floatingBarSrc).toContain('CRT');
    expect(floatingBarSrc).toContain('XEROX_89');
    expect(floatingBarSrc).toContain('THERMAL_FLIR');
    expect(floatingBarSrc).toContain('ACID_CHROME');
    expect(floatingBarSrc).toContain('RADAR_ATC');
  });

  test('T1.F66.4: page.tsx top bar contains dedicated buttons for new themes', () => {
    expect(pageSrc).toContain("setVisualizerMode('xerox-89')");
    expect(pageSrc).toContain("setVisualizerMode('thermal-flir')");
    expect(pageSrc).toContain("setVisualizerMode('acid-chrome')");
    expect(pageSrc).toContain("setVisualizerMode('radar-atc')");
  });
});

// =========================================================================
// Feature 67: Theme XEROX_89 (1-Bit Dither & Ransom Note)
// =========================================================================
suite('Feature 67: Theme XEROX_89 Engine', () => {
  test('T1.F67.1: Implements 1-bit Floyd-Steinberg error diffusion algorithm', () => {
    expect(xeroxSrc).toContain('applyFloydSteinbergDither');
    expect(xeroxSrc).toContain('err * (7 / 16)');
    expect(xeroxSrc).toContain('err * (3 / 16)');
    expect(xeroxSrc).toContain('err * (5 / 16)');
    expect(xeroxSrc).toContain('err * (1 / 16)');
  });

  test('T1.F67.2: Ransom-note generator outputs varied brutalist treatments', () => {
    expect(xeroxSrc).toContain('getRansomStyle');
    expect(xeroxSrc).toContain('font-mono font-black uppercase tracking-widest'); // Inverted tape block
    expect(xeroxSrc).toContain('font-serif font-black uppercase tracking-normal'); // Gothic cutout
    expect(xeroxSrc).toContain('font-sans font-black uppercase tracking-tighter');  // Signal red distress
  });

  test('T1.F67.3: Lyric transition executes 120ms vertical scanner sweep', () => {
    expect(xeroxSrc).toContain('duration: 0.12');
    expect(xeroxSrc).toContain('setIsScanning(false)');
    expect(xeroxSrc).toContain('skew-x-[-7deg]');
  });
});

// =========================================================================
// Feature 68: Theme THERMAL_FLIR (Ironbow Thermal & Shockwave)
// =========================================================================
suite('Feature 68: Theme THERMAL_FLIR Engine', () => {
  test('T1.F68.1: GLSL Fragment shader implements Ironbow thermal color mapping', () => {
    expect(thermalSrc).toContain('vec3 ironbow(float t)');
    expect(thermalSrc).toContain('vec3 c0 = vec3(0.01, 0.01, 0.12);'); // deep navy
    expect(thermalSrc).toContain('vec3 c1 = vec3(0.24, 0.0, 0.38);');  // bruised violet
    expect(thermalSrc).toContain('vec3 c2 = vec3(0.82, 0.05, 0.12);'); // crimson
    expect(thermalSrc).toContain('vec3 c3 = vec3(1.0, 0.52, 0.0);');   // orange
    expect(thermalSrc).toContain('vec3 c4 = vec3(1.0, 1.0, 1.0);');    // hot white
  });

  test('T1.F68.2: Active lyrics glow hot white/orange while previous lines cool down', () => {
    expect(thermalSrc).toContain('drop-shadow-[0_0_20px_#FFFFFF]');
    expect(thermalSrc).toContain('shadow-[0_0_45px_#FF7800]');
    expect(thermalSrc).toContain('text-[#A020F0]'); // Inactive bruised cooling
  });

  test('T1.F68.3: Bass hit shockwave expands radial dissipation ring', () => {
    expect(thermalSrc).toContain('u_shockwave');
    expect(thermalSrc).toContain('shockwave.progress');
    expect(thermalSrc).toContain('border-orange-500/80');
  });
});

// =========================================================================
// Feature 69: Theme ACID_CHROME (Specular Mercury & Wireframe Grid)
// =========================================================================
suite('Feature 69: Theme ACID_CHROME Engine', () => {
  test('T1.F69.1: WebGL floor grid calculates undulating perspective mesh', () => {
    expect(acidSrc).toContain('GRID_VS');
    expect(acidSrc).toContain('GRID_FS');
    expect(acidSrc).toContain('createPerspectiveMVP');
    expect(acidSrc).toContain('COLS = 24');
    expect(acidSrc).toContain('ROWS = 24');
  });

  test('T1.F69.2: Liquid chrome typography uses multi-stop specular gradient', () => {
    expect(acidSrc).toContain('linear-gradient(135deg, #1A1A24 0%, #FFFFFF 22%');
    expect(acidSrc).toContain('WebkitBackgroundClip: \'text\'');
    expect(acidSrc).toContain('WebkitTextFillColor: \'transparent\'');
  });

  test('T1.F69.3: Punch words trigger oil-slick chromatic dispersion flare', () => {
    expect(acidSrc).toContain('conic-gradient(from 0deg, #FF007F, #00F0FF, #39FF14, #FFE600');
    expect(acidSrc).toContain('hasImpactFlare');
  });
});

// =========================================================================
// Feature 70: Theme RADAR_ATC (Vector Radar HUD & Target-Lock)
// =========================================================================
suite('Feature 70: Theme RADAR_ATC Engine', () => {
  test('T1.F70.1: Circular vector radar HUD implements continuous 360-deg sweep', () => {
    expect(radarSrc).toContain('sweepAngle');
    expect(radarSrc).toContain('conic-gradient(from 0deg, rgba(255,176,0,0.35)');
    expect(radarSrc).toContain('000° N');
    expect(radarSrc).toContain('180° S');
  });

  test('T1.F70.2: Cockpit amber telemetry displays altitude and airspeed tapes', () => {
    expect(radarSrc).toContain('#FFB000');
    expect(radarSrc).toContain('IAS');
    expect(radarSrc).toContain('ALT');
    expect(radarSrc).toContain('SQUAWK: 7700');
  });

  test('T1.F70.3: Wireframe-stroke typography with target-lock corner brackets', () => {
    expect(radarSrc).toContain('WebkitTextStroke');
    expect(radarSrc).toContain('border-t-2 border-l-2 border-[#FFB000]');
    expect(radarSrc).toContain('⌖ TGT LOCK');
  });
});
