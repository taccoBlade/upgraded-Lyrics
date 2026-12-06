import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  analyzeDecodedPcmCues,
  computeBeatmatchRate,
  computeCamelotCompatibility,
  computeSmartDjTransition,
  evaluateDjAutomation,
  musicalKeyToCamelot,
} from '../../src/engine/flow/index.ts';
import { SoundCore } from '../../src/engine/sound/SoundCore.ts';
import { createM8MockWebAudioEnvironment, createMockMediaElement } from '../helpers/sound-mocks.mjs';
import { hasAccountFeatureAccess } from '../../src/lib/account/entitlements.ts';
import { usePlayerStore } from '../../src/stores/usePlayerStore.ts';

suite('Tier 1 (F95): DJ FLOW Engine (Camelot, Beatmatch, Bass Cut EQ, HPF & Smart Cue Skip)', () => {
  test('musicalKeyToCamelot and computeCamelotCompatibility score harmonic pairs accurately', () => {
    expect(musicalKeyToCamelot('Bb Major')).toBe('6B');
    expect(musicalKeyToCamelot('D Major')).toBe('10B');
    expect(musicalKeyToCamelot('A Minor')).toBe('8A');
    expect(musicalKeyToCamelot('6b')).toBe('6B');

    expect(computeCamelotCompatibility('8A', '8A')).toBe(1);
    expect(computeCamelotCompatibility('8A', '9A')).toBe(0.92);
    expect(computeCamelotCompatibility('8A', '8B')).toBe(0.92);
    expect(computeCamelotCompatibility('6B', '10B')).toBeLessThan(0.5);
  });

  test('computeBeatmatchRate handles direct & half/double-time tempo locking safely', () => {
    const closeMatch = computeBeatmatchRate(100, 95);
    expect(closeMatch.tempoLocked).toBe(true);
    expect(closeMatch.bpmDeltaPct).toBe(5);
    expect(Math.abs(closeMatch.rateIncoming - 100 / 95)).toBeLessThan(0.01);

    const halfTime = computeBeatmatchRate(140, 72);
    expect(halfTime.tempoLocked).toBe(true);
    expect(Math.abs(halfTime.rateIncoming - 140 / 144)).toBeLessThan(0.01);

    const hugeJump = computeBeatmatchRate(72, 118);
    expect(hugeJump.tempoLocked).toBe(false);
    expect(hugeJump.rateIncoming).toBe(1);
  });

  test('evaluateDjAutomation executes cut_in_fade_out long bass cut + HPF sweep cleanly', () => {
    const start = evaluateDjAutomation('cut_in_fade_out', 0.05);
    const early = evaluateDjAutomation('cut_in_fade_out', 0.25);
    const midAfterDrop = evaluateDjAutomation('cut_in_fade_out', 0.72);
    const end = evaluateDjAutomation('cut_in_fade_out', 1);

    expect(start.outgoing.gain).toBe(1);
    expect(early.incoming.gain).toBeGreaterThan(0.8);
    // Long bass cut keeps incoming bass at -24 dB during first half so kicks never clash
    expect(early.incoming.bassGainDb).toBe(-24);
    expect(early.outgoing.bassGainDb).toBe(0);
    // After beat swap midpoint, incoming bass returns to 0 dB while outgoing cuts bass & sweeps HPF
    expect(midAfterDrop.incoming.bassGainDb).toBeGreaterThan(-1);
    expect(midAfterDrop.outgoing.bassGainDb).toBeLessThan(-10);
    expect(midAfterDrop.outgoing.highpassHz).toBeGreaterThan(200);
    expect(end.outgoing.gain).toBeLessThan(0.01);
    expect(end.incoming.gain).toBe(1);
  });

  test('analyzeDecodedPcmCues locates intro beat drop skip & computeSmartDjTransition trims long intros/outros', () => {
    // 24s window: first 12s near-silent ambient (0.04 amp), last 12s punchy bass kick + mid body
    const sampleRate = 8000;
    const durSec = 24;
    const pcm = new Float32Array(sampleRate * durSec);
    for (let i = 0; i < pcm.length; i++) {
      const sec = i / sampleRate;
      const amp = sec < 12 ? 0.04 : 0.75;
      pcm[i] = amp * Math.sin(2 * Math.PI * 95 * sec);
    }

    const introCues = analyzeDecodedPcmCues('new-artist-1', pcm, sampleRate, durSec, 'intro');
    expect(introCues.cueOffsetMs).toBeGreaterThanOrEqual(10_000);
    expect(introCues.cueOffsetMs).toBeLessThanOrEqual(15_000);
    expect(introCues.midWave.length).toBe(48);
    expect(introCues.bassWave.length).toBe(48);

    const summary = computeSmartDjTransition(
      {
        id: 't-out',
        title: 'Enna Sona',
        artist: 'A.R. Rahman',
        durationMs: 213_000,
        flowAnalysis: { bpm: 100, musicalKey: '6B', energy: 0.45 },
      },
      {
        id: 't-in',
        title: 'Ishq',
        artist: 'Faheem Abdullah',
        durationMs: 224_000,
        flowAnalysis: { bpm: 95, musicalKey: '10B', energy: 0.5 },
      },
      {
        preset: 'cut_in_fade_out',
        bars: 4,
        smartSkip: true,
        incomingCues: {
          trackId: 't-in',
          introCueMs: introCues.cueOffsetMs,
          outroTrimMs: 14_000,
          midWave: introCues.midWave,
          bassWave: introCues.bassWave,
          source: 'decoded',
        },
      }
    );

    expect(summary.effectivePreset).toBe('cut_in_fade_out');
    expect(summary.effectiveBars).toBe(4);
    expect(summary.skipInSec).toBeGreaterThanOrEqual(10);
    expect(summary.skipOutSec).toBeGreaterThanOrEqual(10);
    expect(summary.cueOutMs).toBeLessThan(213_000 - 15_000);
    expect(summary.tempoLocked).toBe(true);
    expect(summary.durationMs).toBeGreaterThanOrEqual(8_000);
    expect(summary.durationMs).toBeLessThanOrEqual(12_000);
  });

  test('SoundCore setDeckDjState and resetDeckDjFilters drive per-deck bass shelf & HPF nodes', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const audioCtx = new MockAudioContext();
    const dsp = createMockMediaElement({ src: 'http://127.0.0.1/a.mp4' });
    dsp.playbackRate = 1;
    const nat = createMockMediaElement({ src: 'http://127.0.0.1/n.mp4' });
    const deckB = createMockMediaElement({ src: 'http://127.0.0.1/b.mp4' });
    deckB.playbackRate = 1.05;

    const core = new SoundCore();
    await core.initialize(dsp, nat, audioCtx, deckB);
    core.setDeckDjState('B', { gain: 0.88, bassGainDb: -24, highpassHz: 420 });
    core.setDeckDjState('A', { gain: 0.45, bassGainDb: -18, highpassHz: 1400 });

    const createdBiquads = audioCtx.getCreatedNodes().filter((n) => n.nodeKind === 'biquad-filter');
    expect(createdBiquads.some((f) => f.type === 'lowshelf' && Math.round(f.gain.value) === -24)).toBe(true);
    expect(createdBiquads.some((f) => f.type === 'highpass' && Math.round(f.frequency.value) === 1400)).toBe(true);

    core.resetDeckDjFilters();
    expect(dsp.playbackRate).toBe(1);
    expect(deckB.playbackRate).toBe(1);
    core.dispose();
  });

  test('Obscure song stress-test: shorthand keys, missing metadata, noise floor, wide tempo gap & short skits', () => {
    // Shorthand + unicode key notations vs missing keys
    expect(musicalKeyToCamelot('Am')).toBe('8A');
    expect(musicalKeyToCamelot('F#m')).toBe('11A');
    expect(musicalKeyToCamelot('B♭ major')).toBe('6B');
    expect(musicalKeyToCamelot('C♯ minor')).toBe('12A');
    expect(musicalKeyToCamelot('unknown')).toBe('—');
    expect(computeCamelotCompatibility('—', '8A')).toBe(0.68);

    // Wide un-lockable tempo gap (62 BPM ghazal -> 95 BPM phonk => 95*0.5=47.5, neither 95 nor 47.5 within 12%)
    const extremeClash = computeSmartDjTransition(
      {
        id: 'obscure-1',
        title: 'चुपके चुपके रात दिन (Slowed + Reverb)',
        artist: 'Ghulam Ali',
        durationMs: 312_000,
        flowAnalysis: { bpm: 62, musicalKey: 'D min', energy: 0.25 },
      },
      {
        id: 'obscure-2',
        title: 'PHONK UNDERGROUND 2026',
        artist: 'Unknown Producer',
        durationMs: 148_000,
        flowAnalysis: { bpm: 95, musicalKey: 'unknown', energy: 0.92 },
      },
      { preset: 'auto', bars: 'auto', smartSkip: true }
    );
    expect(extremeClash.tempoLocked).toBe(false);
    expect(extremeClash.effectivePreset).toBe('filter_sweep');
    expect(extremeClash.cueOutMs + extremeClash.durationMs).toBeLessThanOrEqual(312_000);

    // Very short obscure skit/interlude (16s track) stays inside track duration bounds & disables 10-30s skip
    const shortSkit = computeSmartDjTransition(
      { id: 'skit-a', title: 'Hidden Tape Skit', durationMs: 16_000 },
      { id: 'skit-b', title: 'Untitled Acoustic Demo', durationMs: 42_000 },
      { preset: 'auto', bars: 'auto', smartSkip: true }
    );
    expect(shortSkit.skipOutSec).toBe(0);
    expect(shortSkit.skipInSec).toBe(0);
    expect(shortSkit.cueOutMs).toBeGreaterThan(0);
    expect(shortSkit.cueOutMs + shortSkit.durationMs).toBeLessThanOrEqual(16_000);

    // Vinyl hiss noise floor (< 0.025 amp) for 10s followed by punchy entrance is skipped cleanly
    const sr = 8000;
    const durSec = 20;
    const noisyPcm = new Float32Array(sr * durSec);
    for (let i = 0; i < noisyPcm.length; i++) {
      const sec = i / sr;
      const amp = sec < 10 ? 0.015 : 0.45;
      noisyPcm[i] = amp * Math.sin(2 * Math.PI * 110 * sec);
    }
    const noisyCue = analyzeDecodedPcmCues('vinyl-noise', noisyPcm, sr, durSec, 'intro');
    expect(noisyCue.cueOffsetMs).toBeGreaterThanOrEqual(8_000);
  });

  test('djFlowConsole entitlement is restricted to saumyaparekh937@gmail.com and isMiniOpen tracks PiP state', () => {
    expect(hasAccountFeatureAccess('saumyaparekh937@gmail.com', 'djFlowConsole')).toBe(true);
    expect(hasAccountFeatureAccess('otheruser@gmail.com', 'djFlowConsole')).toBe(false);
    expect(hasAccountFeatureAccess(null, 'djFlowConsole')).toBe(false);

    usePlayerStore.getState().setIsMiniOpen(true);
    expect(usePlayerStore.getState().isMiniOpen).toBe(true);
    usePlayerStore.getState().setIsMiniOpen(false);
    expect(usePlayerStore.getState().isMiniOpen).toBe(false);
  });
});
