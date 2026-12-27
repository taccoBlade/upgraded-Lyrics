import { suite, test, expect } from '../helpers/test-harness.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {
  ATLAS_WORLDS,
  ATLAS_WORLD_ORDER,
  buildAtlasWordStyle,
  buildBarcodeBars,
  createAtlasCanvasState,
  formatAtlasTime,
  formatCatalogCode,
  pickAtlasHeroWordIndex,
  resolveAtlasWorld,
  seedAtlasAmbient,
  spawnAtlasInteractiveMark,
  stepAtlasCanvasState,
  triggerAtlasFlash,
} from '../../src/owner/worlds/atlasModel.ts';
import { getThemeMeta } from '../../src/components/visualizer/themes/ThemeRegistry.ts';

suite('Tier 1: WORLDS Owner-Only 6-World Theme', () => {
  test('All 6 worlds have distinct identities, strict 3-ink definitions and light/dark contrast', () => {
    expect(ATLAS_WORLD_ORDER).toHaveLength(6);
    const grounds = new Set();
    const accents = new Set();
    for (const id of ATLAS_WORLD_ORDER) {
      const w = ATLAS_WORLDS[id];
      expect(w.id).toBe(id);
      expect(w.stampWords.length).toBeGreaterThan(2);
      grounds.add(w.ground);
      accents.add(w.accent);
    }
    expect(grounds.size).toBe(6);
    expect(accents.size).toBe(6);
    expect(ATLAS_WORLDS.riso.isLight).toBe(true);
    expect(ATLAS_WORLDS.noir.isLight).toBe(false);
  });

  test('Auto world resolver routes tracks cleanly across genres, BPMs and artwork hues', () => {
    expect(resolveAtlasWorld({ title: 'Midnight Rain', vibeTag: 'dark trap noir' })).toBe('noir');
    expect(resolveAtlasWorld({ title: 'Warehouse Techno', bpm: 142 })).toBe('acid');
    expect(resolveAtlasWorld({ title: 'Ocean Synth', palette: ['#051525', '#0B2E52', '#2890FF', '#8CD8FF'] })).toBe('blue');
    expect(resolveAtlasWorld({ title: 'Golden Acoustic Love', bpm: 74 })).toBe('dusk');
    expect(resolveAtlasWorld({ title: 'Main Theme Orchestra', album: 'Original Movie Score' })).toBe('kino');
    expect(resolveAtlasWorld({ title: 'Bright Indie Pop Funk', vibeTag: 'disco sun' })).toBe('riso');
  });

  test('Hero selection, deterministic cutouts and non-Latin fallback stay stable across worlds', () => {
    expect(pickAtlasHeroWordIndex(['i', 'am', 'floating', 'the', 'air'])).toBe(2);
    for (const id of ATLAS_WORLD_ORDER) {
      const a = buildAtlasWordStyle(id, 'song-1', 1, 2, 5, 'FLOATING', 2);
      const b = buildAtlasWordStyle(id, 'song-1', 1, 2, 5, 'FLOATING', 2);
      expect(a).toEqual(b);
      expect(a.isHero).toBe(true);
    }
    const indic = buildAtlasWordStyle('riso', 'song-2', 0, 0, 3, 'नमस्ते', 0);
    expect(indic.textTransform).toBe('none');
    expect(indic.fontStyle).toBe('normal');
  });

  test('Canvas state seeds ambient particles, caps interactive marks and advances flash/rings', () => {
    const state = createAtlasCanvasState('blue');
    seedAtlasAmbient(state, 'blue', 1280, 720, false);
    expect(state.ambient.length).toBeGreaterThan(10);

    for (let i = 0; i < 40; i++) {
      spawnAtlasInteractiveMark(state, i * 10, i * 6, i % 2 === 0 ? 'stamp' : 'ring', { maxMarks: 14 });
    }
    expect(state.marks.length).toBeLessThanOrEqual(14);
    triggerAtlasFlash(state);
    expect(state.flashLife).toBe(0.11);

    stepAtlasCanvasState(state, 0.04, 1280, 720, true);
    expect(state.flashLife).toBeLessThan(0.11);
    expect(buildBarcodeBars('atlas-1')).toHaveLength(28);
    expect(formatCatalogCode('atlas-1', 'ED.')).toMatch(/^ED\.\d{4}$/);
    expect(formatAtlasTime(125000)).toBe('02:05');
  });

  test('WORLDS is owner-only with private source, plates, thumbnail and zero public exposure', () => {
    expect(getThemeMeta('atlas')).toBe(undefined);
    expect(getThemeMeta('worlds')).toBe(undefined);
    expect(fs.existsSync(path.join(process.cwd(), 'public/themes/previews/atlas.svg'))).toBe(false);
    expect(fs.existsSync(path.join(process.cwd(), 'public/themes/atlas'))).toBe(false);
    expect(fs.existsSync(path.join(process.cwd(), 'src/owner/worlds/thumbnail.svg'))).toBe(true);
    for (const file of ['RisoWorld.tsx', 'NoirWorld.tsx', 'BlueWorld.tsx', 'AcidWorld.tsx', 'DuskWorld.tsx', 'KinoWorld.tsx']) {
      expect(fs.existsSync(path.join(process.cwd(), 'src/owner/worlds/worlds', file))).toBe(true);
    }
    expect(fs.existsSync(path.join(process.cwd(), 'src/owner/worlds/plates/noir-glass.jpg'))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), 'src/owner/worlds/plates/blue-draft.jpg'))).toBe(true);
  });
});
