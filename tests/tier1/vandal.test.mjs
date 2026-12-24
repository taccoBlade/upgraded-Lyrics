import { suite, test, expect } from '../helpers/test-harness.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {
  VANDAL_INK,
  buildBarcodeBars,
  buildCutoutWordStyle,
  createVandalInkState,
  formatPunkTime,
  hasNonLatinScript,
  pickHeroWordIndex,
  spawnDryBrushSlash,
  spawnInkBlot,
  spawnSprayStrokeNode,
  spawnTearShards,
  stepVandalInkState,
  triggerNegSlice,
} from '../../src/components/visualizer/themes/vandalModel.ts';
import { getThemeMeta } from '../../src/components/visualizer/themes/ThemeRegistry.ts';
import { getThemeFlowDirector } from '../../src/engine/flow/index.ts';

suite('Tier 1: VANDAL Monochrome Xerox & Hot-Pink Zine Theme', () => {
  test('Hero keyword selector skips filler words and favors punchy keywords', () => {
    expect(pickHeroWordIndex(['i', 'might', 'scream', 'the', 'way'])).toBe(2);
    expect(pickHeroWordIndex(['NOISE'])).toBe(0);
    expect(pickHeroWordIndex([])).toBe(-1);
  });

  test('Cutout styling is deterministic, respects strict 3-ink palette and handles non-Latin', () => {
    const allowed = new Set([VANDAL_INK.black, VANDAL_INK.bone, VANDAL_INK.pink, 'transparent']);
    const hero = buildCutoutWordStyle('seed-1', 2, 1, 4, 'SCREAM', 1);
    const heroRepeat = buildCutoutWordStyle('seed-1', 2, 1, 4, 'SCREAM', 1);
    expect(hero).toEqual(heroRepeat);
    expect(hero.isHero).toBe(true);
    expect(hero.kind).toBe('hero');
    expect(allowed.has(hero.bg)).toBe(true);
    expect(allowed.has(hero.activeBg)).toBe(true);

    expect(hasNonLatinScript('नमस्ते')).toBe(true);
    expect(hasNonLatinScript('VANDAL')).toBe(false);
    const nonLatin = buildCutoutWordStyle('seed-1', 0, 0, 3, 'नमस्ते', 0);
    expect(nonLatin.textTransform).toBe('none');
    expect(nonLatin.fontStyle).toBe('normal');
  });

  test('Barcode generator and time formatter return stable output', () => {
    const a = buildBarcodeBars('track-42');
    const b = buildBarcodeBars('track-42');
    expect(a).toHaveLength(30);
    expect(a).toEqual(b);
    expect(formatPunkTime(195000)).toBe('03:15');
    expect(formatPunkTime(-200)).toBe('00:00');
  });

  test('Hard-edged ink blots, freehand spray nodes, slashes, drips & negative slice cap and step', () => {
    const state = createVandalInkState();
    for (let i = 0; i < 35; i++) {
      spawnInkBlot(state, i * 12, i * 8, VANDAL_INK.pink, {
        maxBlots: 12,
        maxDrips: 14,
        includeStamp: true,
      });
      spawnSprayStrokeNode(state, i * 8, 120, VANDAL_INK.pink, 18, true, 16, 14);
    }
    expect(state.blots.length).toBeLessThanOrEqual(12);
    expect(state.drips.length).toBeLessThanOrEqual(14);
    expect(state.sprayNodes.length).toBeLessThanOrEqual(16);

    spawnDryBrushSlash(state, 10, 20, 220, 60, VANDAL_INK.pink, 14, 5);
    expect(state.slashes.length).toBe(1);

    spawnTearShards(state, 200, 200, 0.9, 18);
    expect(state.shards.length).toBeLessThanOrEqual(18);

    triggerNegSlice(state);
    expect(state.negSliceLife).toBeGreaterThan(0);

    const beforeDrip = state.drips[0].length;
    stepVandalInkState(state, 0.04, true);
    expect(state.drips[0].length).toBeGreaterThan(beforeDrip);
    expect(state.negSliceLife).toBeLessThan(0.095);
  });

  test('Theme assets, registry metadata and FLOW director are wired cleanly', () => {
    const meta = getThemeMeta('vandal');
    expect(meta?.name).toBe('VANDAL');
    expect(meta?.accentColor).toBe('#FF1E8A');
    expect(fs.existsSync(path.join(process.cwd(), 'public/themes/vandal/vandal-wall.jpg'))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), 'public/themes/previews/vandal.svg'))).toBe(true);
    const director = getThemeFlowDirector('vandal');
    expect(director.themeId).toBe('vandal');
    expect(director.variants.length).toBe(3);
  });
});
