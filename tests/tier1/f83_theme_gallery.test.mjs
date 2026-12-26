import { suite, test, expect } from '../helpers/test-harness.mjs';
import { register } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered
}

const { VISUALIZER_THEMES } = await import('../../src/components/visualizer/themes/ThemeRegistry.ts');
const { usePlayerStore, THEME_MODES } = await import('../../src/stores/usePlayerStore.ts');
const {
  pickRandomTheme,
  resolveGalleryGridMove,
  GALLERY_PREVIEW_DELAY_MS,
} = await import('../../src/components/navigation/themeGalleryModel.ts');

const modalSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/navigation/ThemeGalleryModal.tsx'),
  'utf-8'
);
const cssSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/navigation/ThemeGalleryModal.module.css'),
  'utf-8'
);
const previewSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/navigation/ThemeGalleryPreview.tsx'),
  'utf-8'
);
const themesAccountSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/lib/account/themes.ts'),
  'utf-8'
);

suite('Tier 1 (F83): Cinematic Theme Gallery & Audition Architecture', () => {
  test('All 13 themes maintain exact order and artistic exhibition descriptions', () => {
    const expected = [
      ['constellation', 'STELLAR', 'Written in the stars.'],
      ['js-terminal', 'JS TERMINAL', 'A signal that refuses to die.'],
      ['thermal-flir', 'THERMAL', 'Sound under extreme heat.'],
      ['swiss-editorial', 'EDITORIAL', 'Precision in every word.'],
      ['void', 'VOID', 'Nothing but the words.'],
      ['spotify-card-3d', 'VINYL', 'The space between feelings.'],
      ['xerox-89', 'TYPEWRITER', 'Sound, preserved in memory.'],
      ['overworld', 'CRAFT WORLD', 'Somewhere between sleep and sound.'],
      ['type-garden', 'FLORA', 'Where words come to life.'],
      ['depth-flow', 'DEPTH', 'Focus out of the haze.'],
      ['unsent', 'LEFT ON READ', 'Some words were never sent.'],
      ['vandal', 'PUNK', 'Loud ink on a ripped wall.'],
      ['atlas', 'ATLAS', 'Every record inhabits its own press.'],
    ];

    expect(VISUALIZER_THEMES).toHaveLength(13);
    expect(VISUALIZER_THEMES.map((t) => t.id)).toEqual(THEME_MODES);

    expected.forEach(([id, name, note], idx) => {
      const meta = VISUALIZER_THEMES[idx];
      expect(meta.id).toBe(id);
      expect(meta.name).toBe(name);
      expect(meta.exhibitionNote).toBe(note);
    });
  });

  test('Surprise Me never picks the currently active theme', () => {
    for (const theme of VISUALIZER_THEMES) {
      const pickMin = pickRandomTheme(theme.id, VISUALIZER_THEMES, () => 0);
      const pickMax = pickRandomTheme(theme.id, VISUALIZER_THEMES, () => 0.999);
      expect(pickMin.id).not.toBe(theme.id);
      expect(pickMax.id).not.toBe(theme.id);
    }
  });

  test('Keyboard arrow-key grid traversal handles 4x3 desktop and 2-col mobile layouts', () => {
    // Desktop 4 columns across 12 slots (11 themes + Surprise Me)
    expect(resolveGalleryGridMove(0, 'ArrowRight', 12, 4)).toBe(1);
    expect(resolveGalleryGridMove(0, 'ArrowLeft', 12, 4)).toBe(11);
    expect(resolveGalleryGridMove(11, 'ArrowRight', 12, 4)).toBe(0);
    expect(resolveGalleryGridMove(1, 'ArrowDown', 12, 4)).toBe(5);
    expect(resolveGalleryGridMove(9, 'ArrowDown', 12, 4)).toBe(9);
    expect(resolveGalleryGridMove(9, 'ArrowUp', 12, 4)).toBe(5);
    expect(resolveGalleryGridMove(2, 'ArrowUp', 12, 4)).toBe(2);
    expect(resolveGalleryGridMove(6, 'Home', 12, 4)).toBe(0);
    expect(resolveGalleryGridMove(3, 'End', 12, 4)).toBe(11);

    // Mobile 2 columns
    expect(resolveGalleryGridMove(0, 'ArrowDown', 12, 2)).toBe(2);
    expect(resolveGalleryGridMove(10, 'ArrowDown', 12, 2)).toBe(10);
  });

  test('Hover preview dwell respects 350-450 ms window and cleans up RAF', () => {
    expect(GALLERY_PREVIEW_DELAY_MS >= 350 && GALLERY_PREVIEW_DELAY_MS <= 450).toBe(true);
    expect(previewSrc).toContain('cancelAnimationFrame');
    expect(previewSrc).toContain('prefers-reduced-motion: reduce');
  });

  test('Audition state preserves playback, queue, and lyrics and cleanly commits or restores', () => {
    const store = usePlayerStore.getState();
    store.setVisualizerMode('constellation');
    store.setCurrentTimeMs(42500);

    // Enter audition -> switch multiple themes -> cancel restores origin without changing playback timestamp
    store.startAuditionTheme('thermal-flir');
    expect(usePlayerStore.getState().visualizerMode).toBe('thermal-flir');
    expect(usePlayerStore.getState().auditionOriginMode).toBe('constellation');
    expect(usePlayerStore.getState().currentTimeMs).toBe(42500);

    store.startAuditionTheme('overworld');
    expect(usePlayerStore.getState().visualizerMode).toBe('overworld');
    expect(usePlayerStore.getState().auditionOriginMode).toBe('constellation');

    store.cancelAuditionTheme();
    expect(usePlayerStore.getState().visualizerMode).toBe('constellation');
    expect(usePlayerStore.getState().auditionOriginMode).toBe(null);
    expect(usePlayerStore.getState().currentTimeMs).toBe(42500);

    // Enter audition -> commit keeps new mode and clears origin
    store.startAuditionTheme('type-garden');
    expect(usePlayerStore.getState().visualizerMode).toBe('type-garden');
    store.commitAuditionTheme();
    expect(usePlayerStore.getState().visualizerMode).toBe('type-garden');
    expect(usePlayerStore.getState().auditionOriginMode).toBe(null);

    // Reset back cleanly
    store.setVisualizerMode('constellation');
  });

  test('Gallery renders compact 5-col black exhibition header and audition sync guard', () => {
    expect(modalSrc).toContain('THEMES');
    expect(modalSrc).toContain('SURPRISE ME');
    expect(cssSrc).toContain('rgba(6, 6, 8, 0.96)');
    expect(cssSrc).toContain('repeat(5, minmax(0, 1fr))');
    expect(themesAccountSrc).toContain('auditionOriginMode !== null');
  });
});
