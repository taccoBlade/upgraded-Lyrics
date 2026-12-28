import { suite, test, expect } from '../helpers/test-harness.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {
  DAASTAAN_ATMOSPHERES,
  DAASTAAN_CAMERAS,
  DAASTAAN_MOMENT_COOLDOWN_MS,
  DAASTAAN_TRANSITION_LIST,
  DAASTAAN_TRANSITIONS,
  MEHFIL_MIN_INSTRUMENTAL_MS,
  MEHFIL_MIN_UNINTERRUPTED_SONGS,
  cloneAtmosphere,
  createMehfilState,
  evaluateDaastaanEnvelope,
  lerpAtmosphere,
  recordMehfilTrackTransition,
  resolveDaastaanAtmosphere,
  resolveDaastaanMomentTrigger,
  resolveDaastaanQualityTier,
  resolveDaastaanScriptMetrics,
  selectDaastaanTransition,
  shouldTriggerMehfilScene,
  splitSafeLyricWords,
} from '../../src/owner/daastaan/daastaanModel.ts';
import { VISUALIZER_THEMES, getThemeMeta } from '../../src/components/visualizer/themes/ThemeRegistry.ts';
import { ALL_THEME_MODES, THEME_MODES, usePlayerStore } from '../../src/stores/usePlayerStore.ts';

suite('Tier 1: DAASTAAN — Flagship Cinematic Indian Palace Theme', () => {
  test('All 7 authored FLOW transitions select from musical signals without consecutive repeats', () => {
    expect(DAASTAAN_TRANSITION_LIST).toHaveLength(7);

    // Low energy -> reflection
    expect(selectDaastaanTransition({ energyOut: 0.25, energyIn: 0.28, strategy: 'velvet_blend' }, [])).toBe('reflection');
    // Rising energy -> embers
    expect(selectDaastaanTransition({ energyOut: 0.35, energyIn: 0.72, strategy: 'breakdown_lift' }, [])).toBe('embers');
    // Long instrumental handover -> jharokha
    expect(selectDaastaanTransition({ durationMs: 8500, incomingIntroMs: 9000 }, [])).toBe('jharokha');
    // Strong rhythmic beat cut -> curtain
    expect(selectDaastaanTransition({ tempoLocked: true, strategy: 'drop_handover' }, [])).toBe('curtain');
    // Poetry-heavy / vocal protected -> manuscript
    expect(selectDaastaanTransition({ vocalProtected: true, lyricLineCount: 44 }, [])).toBe('manuscript');
    // Major atmospheric key shift -> passage
    expect(selectDaastaanTransition({ strategy: 'atmospheric_passage', outgoingCamelot: '1A', incomingCamelot: '8B', harmonicScore: 0.2 }, [])).toBe('passage');
    // Minor key echo wash -> monsoon (even on calm low-energy tracks where reflection also scores high)
    expect(selectDaastaanTransition({ outgoingCamelot: '4A', strategy: 'echo_out', energyOut: 0.42, energyIn: 0.40 }, [])).toBe('monsoon');

    // Never repeats immediately when alternatives exist
    let history = [];
    for (let i = 0; i < 12; i++) {
      const next = selectDaastaanTransition({ durationMs: 8500, outgoingTrackId: `t${i}`, incomingTrackId: `t${i + 1}` }, history);
      if (history.length > 0) {
        expect(next).not.toBe(history[history.length - 1]);
      }
      history = [...history.slice(-3), next];
    }

    // Sparse metadata fallback is deterministic (no Math.random)
    const a = selectDaastaanTransition({ outgoingTrackId: 'a', incomingTrackId: 'b' }, []);
    const b = selectDaastaanTransition({ outgoingTrackId: 'a', incomingTrackId: 'b' }, []);
    expect(a).toBe(b);
  });

  test('5-act FLOW envelope follows exact timing phases and clamps edge inputs safely', () => {
    expect(evaluateDaastaanEnvelope(0.05).act).toBe('anticipation');
    expect(evaluateDaastaanEnvelope(0.28).act).toBe('approach');
    expect(evaluateDaastaanEnvelope(0.52).act).toBe('handover');
    expect(evaluateDaastaanEnvelope(0.74).act).toBe('reveal');
    expect(evaluateDaastaanEnvelope(0.92).act).toBe('settle');

    // Swap starts after 40% and completes by 65%
    expect(evaluateDaastaanEnvelope(0.35).swapProgress).toBe(0);
    expect(evaluateDaastaanEnvelope(0.525).swapProgress).toBeGreaterThan(0.4);
    expect(evaluateDaastaanEnvelope(0.525).swapProgress).toBeLessThan(0.6);
    expect(evaluateDaastaanEnvelope(0.70).swapProgress).toBe(1);

    // Mask peaks around midpoint and clears cleanly at ends
    expect(evaluateDaastaanEnvelope(0).handoverMask).toBe(0);
    expect(evaluateDaastaanEnvelope(0.5).handoverMask).toBeGreaterThan(0.9);
    expect(evaluateDaastaanEnvelope(1).handoverMask).toBe(0);

    // Boundary safety
    expect(evaluateDaastaanEnvelope(-5).progress).toBe(0);
    expect(evaluateDaastaanEnvelope(99).progress).toBe(1);
    expect(evaluateDaastaanEnvelope(Number.NaN).progress).toBe(0);
  });

  test('All 7 atmospheres lerp smoothly without abrupt flashing', () => {
    expect(Object.keys(DAASTAAN_ATMOSPHERES)).toHaveLength(7);
    const cur = cloneAtmosphere(DAASTAAN_ATMOSPHERES.moonlit);
    const startRain = cur.rainIntensity;
    lerpAtmosphere(cur, DAASTAAN_ATMOSPHERES.monsoon, 0.05, 3.2);
    // Single frame step moves gently, never snapping immediately to 0.92
    expect(cur.rainIntensity).toBeGreaterThan(startRain);
    expect(cur.rainIntensity).toBeLessThan(0.05);

    // Over 15s converges close to target
    lerpAtmosphere(cur, DAASTAAN_ATMOSPHERES.monsoon, 15.0, 3.2);
    expect(cur.rainIntensity).toBeGreaterThan(0.88);

    // Key/energy atmosphere selector works deterministically
    expect(resolveDaastaanAtmosphere({ energy: 0.25, musicalKey: 'D minor' })).toBe('monsoon');
    expect(resolveDaastaanAtmosphere({ energy: 0.80, bpm: 128 })).toBe('crimson');
    expect(resolveDaastaanAtmosphere({ energy: 0.45, camelot: '8B', trackProgress: 0.92 })).toBe('dawn');
  });

  test('All 8 camera compositions define separate safe-overscan desktop and portrait poses', () => {
    const camIds = Object.keys(DAASTAAN_CAMERAS);
    expect(camIds).toHaveLength(8);
    for (const id of camIds) {
      const c = DAASTAAN_CAMERAS[id];
      expect(c.desktop.zoom).toBeGreaterThanOrEqual(1.0);
      expect(c.portrait.zoom).toBeGreaterThanOrEqual(1.0);
      // Every camera pan must stay strictly inside coverUv safe zoom overscan (zero edge clamping/smearing)
      const dMax = (1 - 1 / c.desktop.zoom) * 0.5;
      const pMax = (1 - 1 / c.portrait.zoom) * 0.5;
      expect(Math.abs(c.desktop.panX)).toBeLessThanOrEqual(dMax);
      expect(Math.abs(c.desktop.panY)).toBeLessThanOrEqual(dMax);
      expect(Math.abs(c.portrait.panX)).toBeLessThanOrEqual(pMax);
      expect(Math.abs(c.portrait.panY)).toBeLessThanOrEqual(pMax);
    }
    // WebGL UV y=0 is bottom (pool), so water-reflection MUST tilt downward (panY < 0)
    expect(DAASTAAN_CAMERAS['water-reflection'].desktop.panY).toBeLessThan(0);
    expect(DAASTAAN_CAMERAS['water-reflection'].portrait.panY).toBeLessThan(0);
    for (const tid of DAASTAAN_TRANSITION_LIST) {
      expect(DAASTAAN_CAMERAS[DAASTAAN_TRANSITIONS[tid].preferredCamera]).toBeTruthy();
    }
  });

  test('THE MOMENT respects strict 45s cooldown and never conflicts with FLOW transitions', () => {
    const blockedFlow = resolveDaastaanMomentTrigger({
      momentId: 'm1',
      nowMs: 100_000,
      lastTriggeredAtMs: 0,
      lastMomentId: null,
      isFlowTransitionActive: true,
      seedHint: 3,
    });
    expect(blockedFlow.fire).toBe(false);

    const first = resolveDaastaanMomentTrigger({
      momentId: 'm1',
      nowMs: 100_000,
      lastTriggeredAtMs: 0,
      lastMomentId: null,
      isFlowTransitionActive: false,
      seedHint: 3,
    });
    expect(first.fire).toBe(true);
    expect(first.kind).toBeTruthy();

    const tooSoon = resolveDaastaanMomentTrigger({
      momentId: 'm2',
      nowMs: 100_000 + DAASTAAN_MOMENT_COOLDOWN_MS - 1_000,
      lastTriggeredAtMs: 100_000,
      lastMomentId: 'm1',
      isFlowTransitionActive: false,
      seedHint: 4,
    });
    expect(tooSoon.fire).toBe(false);

    const allowedLater = resolveDaastaanMomentTrigger({
      momentId: 'm2',
      nowMs: 100_000 + DAASTAAN_MOMENT_COOLDOWN_MS + 1_000,
      lastTriggeredAtMs: 100_000,
      lastMomentId: 'm1',
      isFlowTransitionActive: false,
      seedHint: 4,
    });
    expect(allowedLater.fire).toBe(true);
  });

  test('MEHFIL unlocks silently only after uninterrupted listens + extended instrumental gap', () => {
    let state = createMehfilState();
    for (let i = 1; i < MEHFIL_MIN_UNINTERRUPTED_SONGS; i++) {
      state = recordMehfilTrackTransition(state, { kind: 'completed', trackId: `s${i}`, nowMs: i * 180_000 });
      expect(shouldTriggerMehfilScene({
        state,
        isInstrumentalGap: true,
        gapDurationMs: MEHFIL_MIN_INSTRUMENTAL_MS + 5_000,
        remainingMs: 12_000,
        isFlowTransitionActive: false,
        isReducedMotion: false,
      })).toBe(false);
    }

    // 3rd uninterrupted song unlocks MEHFIL
    state = recordMehfilTrackTransition(state, { kind: 'flow_mix', trackId: 's3', nowMs: 540_000 });
    expect(shouldTriggerMehfilScene({
      state,
      isInstrumentalGap: true,
      gapDurationMs: MEHFIL_MIN_INSTRUMENTAL_MS + 4_000,
      remainingMs: 10_000,
      isFlowTransitionActive: false,
      isReducedMotion: false,
    })).toBe(true);

    // Blocked on short gap or reduced motion or active FLOW
    expect(shouldTriggerMehfilScene({
      state,
      isInstrumentalGap: true,
      gapDurationMs: 4_000,
      remainingMs: 3_500,
      isFlowTransitionActive: false,
      isReducedMotion: false,
    })).toBe(false);
    expect(shouldTriggerMehfilScene({
      state,
      isInstrumentalGap: true,
      gapDurationMs: 16_000,
      remainingMs: 12_000,
      isFlowTransitionActive: false,
      isReducedMotion: true,
    })).toBe(false);

    // Rapid skip burst resets quietly
    state = recordMehfilTrackTransition(state, { kind: 'manual_skip', trackId: 'x1', nowMs: 600_000 });
    state = recordMehfilTrackTransition(state, { kind: 'manual_skip', trackId: 'x2', nowMs: 602_000 });
    state = recordMehfilTrackTransition(state, { kind: 'manual_skip', trackId: 'x3', nowMs: 604_000 });
    expect(state.uninterruptedSongs).toBe(0);
  });

  test('Multilingual script typography protects Devanagari matras, Gurmukhi, and RTL Urdu', () => {
    const hi = resolveDaastaanScriptMetrics('ख़्वाबों की दास्ताँ');
    expect(hi.isIndic).toBe(true);
    expect(hi.isRTL).toBe(false);
    expect(hi.letterSpacing).toBe('0em');
    expect(parseFloat(hi.lineHeight)).toBeGreaterThanOrEqual(1.45);
    expect(splitSafeLyricWords('ख़्वाबों की दास्ताँ')).toEqual(['ख़्वाबों', 'की', 'दास्ताँ']);

    const ur = resolveDaastaanScriptMetrics('رات کی خاموشی');
    expect(ur.isRTL).toBe(true);
    expect(ur.isNastaliq).toBe(true);
    expect(parseFloat(ur.lineHeight)).toBeGreaterThanOrEqual(1.7);

    const pa = resolveDaastaanScriptMetrics('ਚੰਨ ਦੀ ਰੋਸ਼ਨੀ');
    expect(pa.isIndic).toBe(true);

    const en = resolveDaastaanScriptMetrics('Moonlight over Jaipur');
    expect(en.isIndic).toBe(false);
    expect(en.isRTL).toBe(false);
    expect(en.fontFamily).toContain('Cormorant Garamond');
  });

  test('Performance tiers adapt gracefully to mobile, lite mode, WebGL loss, and reduced motion', () => {
    expect(resolveDaastaanQualityTier({ width: 1440, height: 900, hardwareConcurrency: 8 })).toBe('high');
    expect(resolveDaastaanQualityTier({ width: 768, height: 1024, hardwareConcurrency: 8 })).toBe('medium');
    expect(resolveDaastaanQualityTier({ width: 390, height: 844, hardwareConcurrency: 4 })).toBe('low');
    expect(resolveDaastaanQualityTier({ width: 1440, height: 900, liteMode: true })).toBe('fallback');
    expect(resolveDaastaanQualityTier({ width: 1440, height: 900, webglAvailable: false })).toBe('fallback');
  });

  test('Strictly owner-only gating, private bundle wiring, Blender script and WebP plates', () => {
    // Public registry and player store must never expose or accept DAASTAAN
    expect(getThemeMeta('daastaan')).toBe(undefined);
    expect(VISUALIZER_THEMES).toHaveLength(12);
    expect(VISUALIZER_THEMES.some((t) => t.id === 'daastaan')).toBe(false);
    expect(THEME_MODES.includes('daastaan')).toBe(false);
    expect(ALL_THEME_MODES.includes('daastaan')).toBe(false);
    const { visualizerMode, auditionOriginMode, setVisualizerMode, startAuditionTheme } = usePlayerStore.getState();
    try {
      setVisualizerMode('daastaan');
      expect(usePlayerStore.getState().visualizerMode).toBe(visualizerMode);
      startAuditionTheme('daastaan');
      expect(usePlayerStore.getState().visualizerMode).toBe(visualizerMode);
    } finally {
      usePlayerStore.setState({ visualizerMode, auditionOriginMode });
    }

    // Zero DAASTAAN files may sit in public/
    expect(fs.existsSync(path.join(process.cwd(), 'public/themes/previews/daastaan.webp'))).toBe(false);
    expect(fs.existsSync(path.join(process.cwd(), 'public/themes/daastaan'))).toBe(false);

    // Owner catalog, private bundle builder, server API route and host bridge are wired
    const catalogSrc = fs.readFileSync(path.join(process.cwd(), 'src/owner/reading-room.mjs'), 'utf8');
    expect(catalogSrc).toContain("id: 'daastaan'");
    expect(catalogSrc).toContain("name: 'DAASTAAN'");
    expect(catalogSrc).toContain("asset: 'daastaan'");

    const routeSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/api/owner/creative/route.ts'), 'utf8');
    expect(routeSrc).toContain("asset === 'daastaan' ? 'generated/daastaan.mjs'");

    const buildSrc = fs.readFileSync(path.join(process.cwd(), 'scripts/build-owner-themes.mjs'), 'utf8');
    expect(buildSrc).toContain("src/owner/daastaan/entry.tsx");
    expect(buildSrc).toContain('getState:');

    const stageSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/owner/OwnerThemes.tsx'), 'utf8');
    expect(stageSrc).toContain("collection.selection?.asset === 'daastaan'");
    expect(stageSrc).toContain('<OwnerDaastaanTheme');

    const hostSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/owner/OwnerDaastaanTheme.tsx'), 'utf8');
    const apiInitIdx = hostSrc.indexOf('__gkOwnerDaastaan = api');
    const loadIdx = hostSrc.indexOf("loadOwnerModule<DaastaanModule>(owner, 'daastaan'");
    expect(apiInitIdx > 0 && loadIdx > apiInitIdx).toBe(true);
    // Must render DaastaanStage in the host React tree so live TransitionContext propagates (no detached createRoot)
    expect(hostSrc.includes('createRoot')).toBe(false);
    expect(hostSrc).toContain('mod.DaastaanStage');

    const entrySrc = fs.readFileSync(path.join(process.cwd(), 'src/owner/daastaan/entry.tsx'), 'utf8');
    expect(entrySrc).toContain("export function DaastaanStage()");
    expect(entrySrc).toContain("document.documentElement.dataset.ownerTheme = 'daastaan'");
    expect(entrySrc).toContain("delete document.documentElement.dataset.ownerTheme");
    expect(entrySrc).toContain('styleEl.remove()');
    expect(entrySrc).toContain("html[data-owner-theme='daastaan'] [aria-label='Playback dock'] > div {");
    expect(entrySrc.includes("[aria-label='Playback dock'] > div > div")).toBe(false);

    const daastaanBuildSrc = fs.readFileSync(path.join(process.cwd(), 'scripts/build-owner-themes.mjs'), 'utf8');
    expect(daastaanBuildSrc).toContain('if (!cls) return match;');
    expect(daastaanBuildSrc).toContain('export const useLayoutEffect');

    expect(fs.existsSync(path.join(process.cwd(), 'scripts/blender/build_daastaan_assets.py'))).toBe(true);
    for (const rel of [
      'src/owner/daastaan/plates/courtyard-hero.webp',
      'src/owner/daastaan/plates/courtyard-depth.webp',
      'src/owner/daastaan/plates/courtyard-portrait.webp',
      'src/owner/daastaan/plates/courtyard-portrait-depth.webp',
      'src/owner/daastaan/plates/jaali-mask.webp',
      'src/owner/daastaan/plates/mehfil-lake.webp',
      'src/owner/daastaan/thumbnail.webp',
    ]) {
      expect(fs.existsSync(path.join(process.cwd(), rel))).toBe(true);
    }

    // Regression guards for real bugs caught during audit:
    const artworkCode = fs
      .readFileSync(path.join(process.cwd(), 'src/owner/daastaan/DaastaanArtworkFrame.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(artworkCode.includes('crossOrigin')).toBe(false);

    const lyricsSrc = fs.readFileSync(path.join(process.cwd(), 'src/owner/daastaan/DaastaanLyrics.tsx'), 'utf8');
    expect(lyricsSrc).toContain("dir={outMetrics.isRTL ? 'rtl' : 'ltr'}");

    const themeSrc = fs.readFileSync(path.join(process.cwd(), 'src/owner/daastaan/DaastaanTheme.tsx'), 'utf8');
    expect(themeSrc).toContain('energyOut: outAnalysis?.energy');
    expect(themeSrc).toContain('energyIn: inAnalysis?.energy');
    expect(themeSrc).toContain('playedRatio >= 0.75');
    // Private owner stage must NOT gate FLOW on frame.activeThemeId === 'daastaan'
    expect(themeSrc.includes("frame.activeThemeId === 'daastaan'")).toBe(false);
    expect(themeSrc.includes('/themes/daastaan/')).toBe(false);
    // Keep Song A outgoing identity & art during manual skip / FLOW arriving settle
    expect(themeSrc).toContain('livePlan?.outgoingTrackId || track.id || storeState.currentTrack.id');
    expect(themeSrc).toContain('incomingId === outgoingId');
    expect(themeSrc).toContain('if (!u.transitionActive) u.outgoingArtUrl = track.albumArt');

    const canvasSrc = fs.readFileSync(path.join(process.cwd(), 'src/owner/daastaan/DaastaanCanvas.tsx'), 'utf8');
    expect(canvasSrc).toContain('setContextEpoch');
    expect(canvasSrc).toContain('gl.canvas.style.opacity = \'0\'');
    expect(canvasSrc.includes('/themes/daastaan/')).toBe(false);
    // Round 2 & 3 shader craft upgrades: gradient-normalized polar cusped Mughal arch, calm multi-frequency lake shimmer, fibrous manuscript grain
    expect(canvasSrc).toContain('mughalCuspedArchDist');
    expect(canvasSrc).toContain('mughalCuspedArchRaw');
    expect(canvasSrc).toContain('gLen = max(0.45, length(vec2(gx, gy)) / eps)');
    expect(canvasSrc).toContain('uPassageProgress');
    expect(canvasSrc).toContain('fiberH = fbm(vUv * vec2(22.0, 145.0))');
    expect(canvasSrc).toContain('deckle');
    expect(canvasSrc).toContain('inkBleed');
    expect(canvasSrc.includes('max(q.x * 1.08, q.y * 0.96)')).toBe(false);
    expect(canvasSrc.includes('sin(mUv.y * 115.0 - uTime * 1.35) * 0.0020')).toBe(false);

    // Clean MEHFIL settle snap + functional updater avoiding stale frame closure
    expect(themeSrc).toContain('nextMehfilMix > 0.992');
    expect(themeSrc).toContain('setIsInstrumentalScene((prev) => (prev === nextInstr ? prev : nextInstr))');

    const cssSrc = fs.readFileSync(path.join(process.cwd(), 'src/owner/daastaan/DaastaanTheme.module.css'), 'utf8');
    expect(cssSrc.includes('repeating-linear-gradient(0deg')).toBe(false);
    expect(cssSrc).toContain('(max-width: 960px) and (orientation: portrait)');
    expect(cssSrc).toContain('visibility: hidden;');

    const blenderSrc = fs.readFileSync(path.join(process.cwd(), 'scripts/blender/build_daastaan_assets.py'), 'utf8');
    expect(blenderSrc).toContain('def add_teardrop_flame');
    expect(blenderSrc.includes('nmap.inputs["Scale"].default_value = (1.6, 5.2, 1.0)')).toBe(false);
    expect(blenderSrc.includes('public/themes/daastaan')).toBe(false);
    expect(blenderSrc.includes('public/themes/previews/daastaan')).toBe(false);

    const globalsSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');
    expect(globalsSrc.toLowerCase().includes('daastaan')).toBe(false);
    expect(entrySrc).toContain('overflow: visible;');
  });
});
