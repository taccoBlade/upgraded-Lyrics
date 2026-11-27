/**
 * Tier 1: THE DROP, Cinematic Track Outros & Daily Everchanging Variations
 */

import { suite, test, expect } from '../helpers/test-harness.mjs';
import { register } from 'node:module';

try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered
}

const {
  analyzeTimelineFromPCM,
  evaluateDropEnvelope,
  evaluateTrackOutro,
  getDailyVariation,
  clearTimelineAnalysisCache,
  clearDailyVariationCache,
} = await import('../../src/engine/director/index.ts');

suite('THE DROP: Cinematic Anticipation Engine', () => {
  test('T1.DR.1: Detects buildup-to-drop transition using Meyda PCM analysis and ramps tension then release', () => {
    clearTimelineAnalysisCache();
    const sampleRate = 22050;
    const totalSec = 8;
    const pcm = new Float32Array(sampleRate * totalSec);

    // 0..4.5s quiet restrained buildup; 4.5..8s massive bass-heavy drop
    for (let i = 0; i < pcm.length; i++) {
      const t = i / sampleRate;
      if (t < 4.5) {
        pcm[i] = 0.03 * Math.sin(2 * Math.PI * 330 * t);
      } else {
        pcm[i] =
          0.45 * Math.sin(2 * Math.PI * 65 * t) +
          0.25 * Math.sin(2 * Math.PI * 190 * t);
      }
    }

    const analysis = analyzeTimelineFromPCM('drop-test-track', pcm, sampleRate);
    expect(analysis.timelineAvailable).toBe(true);
    expect(analysis.drops.length).toBeGreaterThan(0);

    const dropMs = analysis.drops[0].timeMs;
    const neutralPulse = { bass: 0.3, mid: 0.3, treble: 0.3, overall: 0.3, analysisAvailable: true };

    const earlyBuild = evaluateDropEnvelope(analysis, Math.max(0, dropMs - 2800), neutralPulse, true);
    const lateBuild = evaluateDropEnvelope(analysis, Math.max(0, dropMs - 250), neutralPulse, true);
    const atDrop = evaluateDropEnvelope(analysis, dropMs + 40, neutralPulse, true);

    expect(lateBuild.anticipationMode).toBe('predictive');
    expect(lateBuild.dropTension).toBeGreaterThan(earlyBuild.dropTension);
    expect(atDrop.dropRelease).toBeGreaterThan(0.5);
  });

  test('T1.DR.2: Falls back strictly to reactive mode when full audio timeline is unavailable', () => {
    const unavailable = { trackId: 'spotify-drm', timelineAvailable: false, drops: [], durationMs: 0 };
    const quietPulse = { bass: 0.25, mid: 0.25, treble: 0.25, overall: 0.25, analysisAvailable: true };
    const heavyPulse = { bass: 0.9, mid: 0.6, treble: 0.5, overall: 0.8, analysisAvailable: true };

    const quietEnv = evaluateDropEnvelope(unavailable, 15000, quietPulse, true);
    const heavyEnv = evaluateDropEnvelope(unavailable, 15000, heavyPulse, true);

    expect(quietEnv.anticipationMode).toBe('reactive');
    expect(quietEnv.dropTension).toBe(0);
    expect(heavyEnv.anticipationMode).toBe('reactive');
    expect(heavyEnv.dropRelease).toBeGreaterThan(0.4);
  });
});

suite('Track Ending: Duration-Aware Cinematic Outros', () => {
  test('T1.OU.1: Transitions smoothly through chapter-enter, active, and outro phases', () => {
    const durationMs = 60000;
    const enter = evaluateTrackOutro(300, durationMs, true);
    const middle = evaluateTrackOutro(30000, durationMs, true);
    const outroStart = evaluateTrackOutro(56500, durationMs, true);
    const outroEnd = evaluateTrackOutro(59800, durationMs, true);

    expect(enter.outroPhase).toBe('chapter-enter');
    expect(enter.outroProgress).toBe(0);

    expect(middle.outroPhase).toBe('active');
    expect(middle.outroProgress).toBe(0);

    expect(outroStart.outroPhase).toBe('outro');
    expect(outroEnd.outroPhase).toBe('outro');
    expect(outroEnd.outroProgress).toBeGreaterThan(outroStart.outroProgress);
    expect(outroEnd.outroProgress).toBeLessThanOrEqual(1);
  });

  test('T1.OU.2: Safely ignores outro gating on ultra-short (<6s) tracks', () => {
    const res = evaluateTrackOutro(2000, 3500, true);
    expect(res.outroPhase).toBe('active');
    expect(res.outroProgress).toBe(0);
  });
});

suite('EVERCHANGING: Daily Pts.js Geometric Variations', () => {
  test('T1.EV.1: Deterministic for same day and varies cleanly across different days', () => {
    clearDailyVariationCache();
    const day1a = getDailyVariation('constellation', 'track-1', '2026-11-27');
    const day1b = getDailyVariation('constellation', 'track-1', '2026-11-27');
    const day2 = getDailyVariation('constellation', 'track-1', '2026-11-28');

    expect(day1a).toEqual(day1b);
    expect(day1a.seed).not.toBe(day2.seed);
    expect(day1a.geometricEdges.length).toBeGreaterThan(0);
    expect(Math.abs(day1a.cameraAngleDeg)).toBeLessThanOrEqual(1.5);
    expect(day1a.spotlightAngleDeg).toBeGreaterThanOrEqual(147);
    expect(day1a.spotlightAngleDeg).toBeLessThanOrEqual(159);
  });
});
