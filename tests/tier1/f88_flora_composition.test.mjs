import fs from 'node:fs';
import path from 'node:path';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  buildConnectedArtworkFrame,
  buildHudOvergrowth,
  buildSvgTakeoverScene,
  buildViewportCornerGarden,
  getFloraMotionProfile,
  hashCompositionSeed,
  hasProtectedDiacritics,
  resolveFloraVisualState,
  selectDecoratedWordIndices,
} from '@/components/visualizer/themes/floraComposition';
import {
  FLORA_CLUSTER_LEAF_SPRITE,
  FLORA_LEAF_SPRITES,
  FLORA_ROSE_SPRITES,
  FLORA_THORNY_STEMS,
  floraSpriteBox,
  pickFloraLeafSprite,
  pickFloraRoseSprite,
} from '@/components/visualizer/themes/floraAssets';

suite('Tier 1 (F88): Flora Composition Controller', () => {
  test('hashCompositionSeed is deterministic across repeated calls', () => {
    const a = hashCompositionSeed('track-1', '12000|Hello from the other side', 42);
    const b = hashCompositionSeed('track-1', '12000|Hello from the other side', 42);
    const c = hashCompositionSeed('track-2', '12000|Hello from the other side', 42);
    expect(a).toBe(b);
    expect(a === c).toBe(false);
  });

  test('resolveFloraVisualState switches cleanly between Instrumental, Sparse, and Peak', () => {
    const moments = [
      {
        id: 'm1',
        startMs: 40000,
        endMs: 60000,
        durationMs: 20000,
        archetype: 'The Hook',
        signals: [],
        rankScore: 0.9,
        provenance: 'lyrics-only',
      },
    ];
    expect(
      resolveFloraVisualState({
        hasActiveLyric: false,
        inInstrumentalWorld: false,
        timeMs: 5000,
        moments,
        dropTension: 0,
        dropRelease: 0,
      })
    ).toBe('INSTRUMENTAL_INTRO');

    expect(
      resolveFloraVisualState({
        hasActiveLyric: true,
        inInstrumentalWorld: false,
        timeMs: 15000,
        moments,
        dropTension: 0,
        dropRelease: 0,
      })
    ).toBe('LYRICAL_SPARSE');

    expect(
      resolveFloraVisualState({
        hasActiveLyric: true,
        inInstrumentalWorld: false,
        timeMs: 45000,
        moments,
        dropTension: 0,
        dropRelease: 0,
      })
    ).toBe('CHORUS_PEAK');
  });

  test('selectDecoratedWordIndices enforces 20-30% coverage in sparse mode and higher in peak mode', () => {
    const words = ['Hello', 'from', 'the', 'other', 'side', 'I', 'must', 'have', 'called', 'a'];
    const seed = hashCompositionSeed('adele-hello', '0|line', 7);
    const sparse = selectDecoratedWordIndices(words, 'LYRICAL_SPARSE', seed);
    const peak = selectDecoratedWordIndices(words, 'CHORUS_PEAK', seed);
    expect(sparse.decoratedWords.size).toBe(3); // ~26% of 10 = 3
    expect(peak.decoratedWords.size).toBe(5);   // ~52% of 10 = 5
    expect(sparse.decoratedWords.has(sparse.heroWordIndex)).toBe(true);
  });

  test('hasProtectedDiacritics protects Devanagari and Gurmukhi vowel signs', () => {
    expect(hasProtectedDiacritics('कि')).toBe(true);
    expect(hasProtectedDiacritics('ਸਤਿ')).toBe(true);
    expect(hasProtectedDiacritics('A')).toBe(false);
  });

  test('artwork cover uses Constellation opacity and builds connected + corner frames', () => {
    const intro = getFloraMotionProfile('INSTRUMENTAL_INTRO', {
      dropTension: 0,
      dropRelease: 0,
      isLineTransition: false,
    });
    const lyric = getFloraMotionProfile('LYRICAL_SPARSE', {
      dropTension: 0,
      dropRelease: 0,
      isLineTransition: false,
    });
    expect(intro.coverTargetOpacity).toBe(0.54);
    expect(lyric.coverTargetOpacity).toBe(0.24);

    const frame = buildConnectedArtworkFrame(500, 400, 320, 99);
    expect(frame.length).toBe(3);
    // Branch node originates directly on primary stem point
    expect(frame[0].pts.some((pt) => pt[0] === frame[1].pts[0][0] && pt[1] === frame[1].pts[0][1])).toBe(true);

    const desktopVines = buildSvgTakeoverScene(
      1280,
      720,
      {
        dock: { left: 320, top: 640, right: 960, bottom: 700, width: 640, height: 60 },
        topPill: { left: 560, top: 10, right: 720, bottom: 48, width: 160, height: 38 },
        upNext: { left: 1050, top: 580, right: 1250, bottom: 700, width: 200, height: 120 },
      },
      99
    );
    expect(desktopVines.some((v) => v.layer === 'bg')).toBe(true);
    expect(desktopVines.some((v) => v.layer === 'fg')).toBe(true);
    expect(desktopVines.every((v) => v.taperedD.startsWith('M ') && v.taperedD.endsWith(' Z'))).toBe(true);
    expect(desktopVines.some((v) => v.rose?.variant === 'full')).toBe(true);
    expect(desktopVines.some((v) => v.rose?.variant === 'bud')).toBe(true);
    // Mobile reduces floral density
    const mobileVines = buildSvgTakeoverScene(
      390,
      844,
      { dock: { left: 20, top: 760, right: 370, bottom: 820, width: 350, height: 60 } },
      99
    );
    expect(mobileVines.length).toBeLessThan(desktopVines.length);
  });

  test('HUD vines stay on existing controls and each rose opens at the exact tip after growth', () => {
    expect(buildSvgTakeoverScene(1366, 768, {}, 3).length).toBe(0);
    for (const width of [320, 390, 768, 824, 840, 1366]) {
      const w = Math.min(width - 24, 640);
      const left = (width - w) / 2;
      const dock = { left, right: left + w, top: 600, bottom: 686, width: w, height: 86 };
      const vines = buildSvgTakeoverScene(width, 720, { dock }, 3);
      expect(vines.length).toBeGreaterThan(0);
      for (const v of vines) {
        const [x, y, , , , , endX, endY] = v.d.match(/-?[\d.]+/g).map(Number);
        expect(v.root[0]).toBe(x);
        expect(v.root[1]).toBe(y);
        expect(x >= dock.left && x <= dock.right && y >= dock.top && y <= dock.bottom).toBe(true);
        expect(v.rose.x).toBe(endX);
        expect(v.rose.y).toBe(endY);
        expect(v.rose.delayMs).toBe(v.delayMs + v.durMs);
        expect(endX - v.rose.radius >= 0 && endX + v.rose.radius <= width).toBe(true);
        expect(endY + v.rose.radius < dock.top || endX + v.rose.radius < dock.left || endX - v.rose.radius > dock.right).toBe(true);
      }
    }
  });

  test('vines leave room for the expanded Account button and Up Next card', () => {
    const topPill = { left: 149, top: 12, right: 491, bottom: 54, width: 342, height: 42 };
    expect(buildSvgTakeoverScene(640, 780, { topPill }, 3).length).toBe(0);
    const dock = { left: 192, right: 832, top: 668, bottom: 736, width: 640, height: 68 };
    const sprig = buildSvgTakeoverScene(1024, 760, { dock }, 3).find(v => v.id === 'dock-sprig');
    expect(sprig.rose.x + sprig.rose.radius < dock.right).toBe(true);
  });

  test('engraved buds, flowers and leaves stay attached at every scale', () => {
    for (const sprite of [...Object.values(FLORA_ROSE_SPRITES).flat(), ...FLORA_LEAF_SPRITES]) {
      for (const size of [4, 18, 32, 55]) {
        const box = floraSpriteBox(sprite, size);
        expect(box.x + sprite.anchorX * box.width).toBe(0);
        expect(box.y + sprite.anchorY * box.height).toBe(0);
        expect(Math.abs(Math.max(box.width, box.height) - size) < 0.01).toBe(true);
      }
    }
  });

  test('separated botanical WebP assets and SOURCES.json provenance exist on disk', () => {
    const publicDir = path.join(process.cwd(), 'public');
    const allSprites = [
      ...FLORA_ROSE_SPRITES.full,
      ...FLORA_ROSE_SPRITES.half,
      ...FLORA_ROSE_SPRITES.bud,
      ...FLORA_LEAF_SPRITES,
      FLORA_CLUSTER_LEAF_SPRITE,
      ...FLORA_THORNY_STEMS,
    ];
    for (const s of allSprites) {
      expect(s.src.endsWith('.webp')).toBe(true);
      const diskPath = path.join(publicDir, s.src.replace(/^\//, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(1000);
    }
    const sourcesPath = path.join(publicDir, 'assets/flora/SOURCES.json');
    expect(fs.existsSync(sourcesPath)).toBe(true);
    const meta = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));
    expect(Array.isArray(meta.sources)).toBe(true);
    expect(meta.sources.some((src) => src.license && src.sourceUrl)).toBe(true);
    expect(pickFloraRoseSprite('full', 3).src.endsWith('.webp')).toBe(true);
    expect(pickFloraLeafSprite(2).src.endsWith('.webp')).toBe(true);
  });
});
