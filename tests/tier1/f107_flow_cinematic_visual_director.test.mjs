import fs from 'node:fs';
import path from 'node:path';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  THEME_FLOW_DIRECTORS,
  evaluateVisualEnvelope,
  getThemeFlowDirector,
  resolveFlowIntensity,
  resolveFlowLyricArbitration,
  selectNextThemeVariant,
} from '../../src/engine/flow/index.ts';

const ROOT = process.cwd();
const ALL_ACTIVE_THEMES = [
  'constellation',
  'js-terminal',
  'thermal-flir',
  'swiss-editorial',
  'void',
  'spotify-card-3d',
  'xerox-89',
  'overworld',
  'type-garden',
  'depth-flow',
  'unsent',
  'vandal',
  'atlas',
];

suite('Tier 1 (F107): FLOW Cinematic Visual Transition Director (All 13 Themes, Lyrics, Artwork & Timeline)', () => {
  test('T1.F107.1 Every active GATEKEEP theme has a distinct authored transition director and non-repeating variants', () => {
    const artworkStyles = new Set();
    const envStyles = new Set();
    const lyricStyles = new Set();

    for (const id of ALL_ACTIVE_THEMES) {
      const spec = getThemeFlowDirector(id);
      expect(spec.themeId).toBe(id);
      expect(spec.variants.length).toBeGreaterThan(1);
      artworkStyles.add(spec.artworkStyle);
      envStyles.add(spec.environmentStyle);
      lyricStyles.add(spec.lyricStyle);

      // Variant selector must avoid repeating consecutive transitions when alternatives exist
      const first = selectNextThemeVariant(id, null, 0);
      const second = selectNextThemeVariant(id, first.index, first.index);
      expect(second.index).not.toBe(first.index);
    }

    expect(Object.keys(THEME_FLOW_DIRECTORS).length).toBe(ALL_ACTIVE_THEMES.length);
    expect(artworkStyles.size).toBe(ALL_ACTIVE_THEMES.length);
    expect(envStyles.size).toBe(ALL_ACTIVE_THEMES.length);
    expect(lyricStyles.size).toBe(ALL_ACTIVE_THEMES.length);
  });

  test('T1.F107.2 Authoritative envelope & musical intensity respect ACT I-III and conservative fallback on sparse metadata', () => {
    const sparse = resolveFlowIntensity({ confidence: 0.2 });
    expect(sparse.intensity).toBe('subtle');

    const climactic = resolveFlowIntensity({
      durationMs: 6_400,
      energyOut: 0.52,
      energyIn: 0.78,
      harmonicScore: 0.9,
      confidence: 0.85,
      tempoLocked: true,
    });
    expect(climactic.intensity).toBe('climactic');

    const dep = evaluateVisualEnvelope({
      phase: 'departing',
      depart: 0.6,
      blend: 0,
      arrive: 0,
      intensityScalar: 0.9,
      prefersReducedMotion: false,
    });
    expect(dep.outgoingGain).toBe(1);
    expect(dep.incomingGain).toBe(0);

    const mid = evaluateVisualEnvelope({
      phase: 'blending',
      depart: 1,
      blend: 0.5,
      arrive: 0,
      intensityScalar: 0.9,
      prefersReducedMotion: false,
    });
    expect(mid.outgoingGain).toBeCloseTo(Math.SQRT1_2, 0.02);
    expect(mid.incomingGain).toBeCloseTo(Math.SQRT1_2, 0.02);

    const cancelled = evaluateVisualEnvelope({
      phase: 'cancelled',
      depart: 0.8,
      blend: 0.4,
      arrive: 0,
      intensityScalar: 0.9,
      prefersReducedMotion: false,
    });
    expect(cancelled.progress).toBe(0);
    expect(cancelled.outgoingGain).toBe(1);
  });

  test('T1.F107.3 Dual-track lyric arbitration avoids premature reveals during intros and elects single primary layer on vocal overlap', () => {
    const outgoingLyrics = [
      { timeMs: 120_000, text: 'Hold the last note' },
    ];
    const incomingLyrics = [
      { timeMs: 8_000, text: 'First incoming vocal' },
    ];

    // Incoming at 2.5s (still inside 8s instrumental intro) must NOT appear prematurely
    const introWait = resolveFlowLyricArbitration({
      phase: 'blending',
      blendProgress: 0.55,
      outgoingGain: 0.65,
      incomingGain: 0.75,
      outgoingPositionMs: 121_000,
      incomingPositionMs: 2_500,
      outgoingLyrics,
      incomingLyrics,
    });
    expect(introWait.primarySource).toBe('outgoing');
    expect(introWait.primaryLine?.text).toBe('Hold the last note');

    // Dual overlap at handoff promotes clearer incoming lead + restrained outgoing whisper
    const overlap = resolveFlowLyricArbitration({
      phase: 'blending',
      blendProgress: 0.65,
      outgoingGain: 0.45,
      incomingGain: 0.85,
      outgoingPositionMs: 121_500,
      incomingPositionMs: 9_000,
      outgoingLyrics,
      incomingLyrics,
    });
    expect(overlap.mode).toBe('dual_overlap');
    expect(overlap.primarySource).toBe('incoming');
    expect(overlap.primaryLine?.text).toBe('First incoming vocal');
    expect(overlap.secondarySource).toBe('outgoing');
    expect(overlap.secondaryOpacity).toBeLessThan(overlap.primaryOpacity);

    // Missing lyrics stay silent without fabricating words
    const silent = resolveFlowLyricArbitration({
      phase: 'blending',
      blendProgress: 0.5,
      outgoingGain: 0.7,
      incomingGain: 0.7,
      outgoingPositionMs: 120_000,
      incomingPositionMs: 5_000,
      outgoingLyrics: [],
      incomingLyrics: [],
    });
    expect(silent.mode).toBe('instrumental_silence');
    expect(silent.primaryLine).toBe(null);
  });

  test('T1.F107.4 All 11 worlds use continuous dual-slot transitions, centered lyric dissolve (no bottom preview), pure 2D Flora & STELLAR particles', () => {
    const orchestratorSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/visualizer/ThemeTransitionOrchestrator.tsx'),
      'utf8'
    );
    expect(orchestratorSrc).toContain('subscribeFlowVisualFrame');
    expect(orchestratorSrc).toContain('--flow-blend');
    expect(orchestratorSrc).toContain('outgoingLastLyric');

    const morphSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/visualizer/flow/FlowArtworkMorph.tsx'),
      'utf8'
    );
    // Zero ugly circular or oval cutouts anywhere in artwork transitions
    expect(morphSrc.includes('circle(')).toBe(false);
    expect(morphSrc.includes('ellipse(')).toBe(false);
    expect(morphSrc).toContain('slotUrls.out');
    expect(morphSrc).toContain('slotUrls.in');

    const lyricBridgeSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/visualizer/flow/FlowLyricBridge.tsx'),
      'utf8'
    );
    // Never renders an artificial bottom incoming-song preview pill
    expect(lyricBridgeSrc).toContain('outgoingLastLyric');
    expect(lyricBridgeSrc.includes('incomingTitle')).toBe(false);

    const arrEnv = evaluateVisualEnvelope({
      phase: 'arriving',
      depart: 0,
      blend: 1,
      arrive: 0.2,
      intensityScalar: 0.9,
      prefersReducedMotion: false,
    });
    expect(arrEnv.blend).toBe(1);

    const dockSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/player/PersistentPlaybackDock.tsx'),
      'utf8'
    );
    expect(dockSrc).toContain('FlowTimelineLayer');
    expect(dockSrc).toContain('data-testid="interactive-seek-scrubber"');
    expect(dockSrc).toContain('handlePointerDown');

    const stellarSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/visualizer/themes/Constellation/ConstellationCanvas.tsx'),
      'utf8'
    );
    const floraSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/visualizer/themes/TypeGardenTheme.tsx'),
      'utf8'
    );
    const voidSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/visualizer/themes/VoidTheme.tsx'),
      'utf8'
    );
    const unsentSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/visualizer/themes/UnsentTheme.tsx'),
      'utf8'
    );
    const terminalSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/visualizer/themes/JsTerminalLyrics.tsx'),
      'utf8'
    );
    const swissSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/visualizer/themes/SwissEditorial.tsx'),
      'utf8'
    );

    expect(stellarSrc).toContain('starMotes');
    expect(stellarSrc).toContain('spawnStarMote');
    expect(floraSrc).toContain('mode="type-garden"');
    expect(floraSrc).toContain('Pure 2D flat editorial botanical rose');
    expect(floraSrc).toContain('charIntervalMs');
    expect(voidSrc).toContain('mode="void"');
    expect(unsentSrc).toContain('mode="unsent"');
    expect(unsentSrc).toContain('effectiveTypingSide');
    expect(terminalSrc).toContain('mode="js-terminal"');
    expect(swissSrc).toContain('mode="swiss-editorial"');
  });
});
