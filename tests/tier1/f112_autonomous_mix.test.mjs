import fs from 'node:fs';
import path from 'node:path';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  analyzeDecodedPcmCues, buildTrackAnalysisProfile, computeSmartDjTransition, createLiveMixPlanner,
  evaluateLiveMixFrame, evaluateStrategyDspFrame, liveMixTelemetry, resetSharedAnalysisProfileCacheForTest,
  resolveTrackSourceVersion, updateLiveMix,
} from '../../src/engine/flow/index.ts';
import { SoundCore } from '../../src/engine/sound/SoundCore.ts';
import { createM8MockWebAudioEnvironment, createMockMediaElement } from '../helpers/sound-mocks.mjs';

const track = (id, genre, bpm, energy, musicalKey) => ({
  id, title: id, artist: 'Test', provider: 'demo', durationMs: 180000,
  flowAnalysis: { genre, bpm, energy, musicalKey },
});
const context = { queueRevision: 5, lyrics: [] };
const rap = track('verse', 'rap', 96, 0.7);
const dance = track('club', 'house', 120, 0.8, '8A');

suite('Tier 1 (F112): Automatic track-pair mixing', () => {
  test('Playlist grooves get a full native-speed sweep without a grid and a centered bass release with a grid', () => {
    const a = { ...track('a'), vibeTag: 'party' }, b = { ...track('b'), vibeTag: 'party' };
    const mix = createLiveMixPlanner();
    const sweep = mix(a, b, 180000, context);
    expect(sweep.strategy).toBe('filter_echo_wash');
    expect(sweep.durationMs).toBe(14000);
    expect(sweep.rateIncoming).toBe(1);
    const plain = mix(a, b, 180000, context, true);
    expect(plain.strategy).toBe('continuity');
    expect(plain.durationMs).toBe(10000);
    const transition = (id, beat) => evaluateStrategyDspFrame(id, 0.5 + beat / 16, { durationMs: 8000, outgoingBpm: 120 });
    expect(transition('filter_echo_wash', -2.35).outgoing.echoSend).toBeGreaterThan(0.25);
    expect(transition('rhythm_lock', -1).incoming.pan).toBeLessThan(-0.05);
    expect(transition('rhythm_lock', 1).incoming.pan).toBeCloseTo(0, 0.001);
    expect(transition('rhythm_lock', 1).incoming.lowpassHz).toBe(22000);
    expect(transition('rhythm_lock', -1).incoming.lowpassHz).toBeLessThan(9500);
  });
  test('Searches continuous DJ exit windows and opening 30s, protecting immediate hooks while phasing beats', () => {
    const steady = Array(48).fill(0.7);
    const edge = { level: steady, bass: steady, durationMs: 40000, phrasesMs: [2000, 10000, 18000] };
    const options = {
      outgoingCues: { source: 'decoded', outroTrimMs: 0, outroEdge: edge },
      incomingCues: { source: 'decoded', introCueMs: 0, introEdge: { ...edge, phrasesMs: [8000, 16000, 24000] } },
    };
    const next = { ...dance, id: 'next', firstLyricMs: 39000 };
    const mix = computeSmartDjTransition({ ...dance, lastLyricMs: 146000 }, next, options);
    expect(mix.cueOutMs).toBeGreaterThanOrEqual(80000);
    expect(mix.cueOutMs).toBeLessThanOrEqual(142000);
    expect(mix.cueInMs).toBe(24000);
    expect(mix.cueInMs + mix.durationMs * 0.8).toBeLessThan(next.firstLyricMs);
    const limit = computeSmartDjTransition({ ...dance, lastLyricMs: 110000 },
      { ...next, firstLyricMs: 62000, introOffsetMs: 48000 });
    expect(limit.cueOutMs).toBeGreaterThanOrEqual(80000);
    expect(limit.cueOutMs).toBeLessThanOrEqual(142000);
    expect(limit.cueInMs).toBe(30000);
    const climax = computeSmartDjTransition(dance, { ...next, firstLyricMs: 900 }, options);
    expect(climax.cueInMs).toBe(0);
    expect(climax.cueOutMs).toBeGreaterThanOrEqual(80000);
    expect(climax.cueOutMs + climax.durationMs).toBeLessThanOrEqual(180000);
    expect(climax.durationMs).toBeLessThanOrEqual(2500);
    const verses = computeSmartDjTransition({ ...rap, lastLyricMs: 149000 },
      { ...rap, id: 'reply', firstLyricMs: 33000 });
    expect(verses.strategy).toBe('rhythm_lock');
    expect(verses.durationMs).toBe(10000);
    expect(verses.cueInMs).toBeGreaterThan(23000);
  });

  test('Finds an earlier measured fade without lyrics on tail tracks and never reads intro as tail', () => {
    const sr = 8000;
    const pcm = Float32Array.from({ length: 40 * sr }, (_, i) =>
      (i < 10 * sr ? 0.6 : 0.12) * Math.sin(i * Math.PI / 20));
    const { edge } = analyzeDecodedPcmCues('fade', pcm, sr, 40, 'outro');
    const shortDance = { ...dance, durationMs: 74_000 };
    const cues = { source: 'decoded', outroTrimMs: 0, introEdge: edge };
    const mix = outgoingCues => computeSmartDjTransition(shortDance, { ...shortDance, id: 'b' }, { outgoingCues });
    expect(mix(cues).skipOutSec).toBe(0);
    expect(mix({ ...cues, outroEdge: edge }).skipOutSec).toBeGreaterThan(12);
  });

  test('Replans for real lyric timings on volume-only decks and rejects stale replies and estimates', async () => {
    const requests = [];
    const plan = createLiveMixPlanner(() => new Promise(resolve => requests.push(resolve)));
    const state = { ...context, currentTimeMs: 105000, lyrics: [
      { text: 'Last note', timeMs: 140000, words: [{ endMs: 150000 }] },
      { text: 'Credits: someone', timeMs: 176000 },
    ] };
    const mix = id => plan(dance, { ...dance, id }, 180000, state, true);
    mix('old');
    const before = mix('new');
    expect(before.cueOutMs).toBeGreaterThanOrEqual(80000);
    expect(before.cueOutMs).toBeLessThanOrEqual(142000);
    expect(before.rateIncoming).toBe(1);
    requests[0]({ synced: [{ text: 'Stale', timeMs: 35000 }] });
    await Promise.resolve();
    expect(mix('new')).toBe(before);
    requests[1]({ synced: [
      { text: 'Music by A', timeMs: 0 }, { text: 'Estimated', timeMs: 5000, isEstimated: true },
      { text: 'Real first line', timeMs: 34000 },
    ] });
    await Promise.resolve();
    expect(mix('new').cueInMs).toBeGreaterThan(24000);
    expect(requests.length).toBe(2);
    const baseline = plan(dance, rap, 180000, context, true);
    const estimated = plan(dance, rap, 180000, { ...context, lyrics: [{ text: 'Approx', timeMs: 132000, isEstimated: true }] }, true);
    expect(estimated.cueOutMs).toBe(baseline.cueOutMs);
  });

  test('Changes strategy with the incoming song, independent of theme and saved Studio preferences', () => {
    const plan = createLiveMixPlanner();
    const owner = { ...context, flowPreset: 'fade', flowBars: 8, flowSmartSkip: false, visualizerMode: 'type-garden' };
    const guest = { ...context, visualizerMode: 'void' };
    const answer = track('answer', 'rap', 97, 0.65);
    const first = plan(rap, answer, 180000, owner);
    expect(first.strategy).toBe('drop_handover');
    expect(first.requestedPreset).toBe('auto');
    expect(plan(rap, answer, 180000, guest)).toBe(first);
    expect(plan(rap, dance, 180000, guest).strategy).toBe('echo_out');
    expect(plan(rap, answer, 180000, guest, true).strategy).toBe('continuity');
    expect(plan(rap, answer, 180000, guest, true).rateIncoming).toBe(1);
  });

  test('Finds distinct musical moves for soft pairs, dub, builds, half time, chords and bass', () => {
    const plan = createLiveMixPlanner();
    const pairs = [
      [track('a', 'acoustic', 80, 0.3), track('b', 'ballad', 82, 0.35), 'velvet_blend'],
      [track('a', 'reggae', 95, 0.54), track('b', 'dub', 96, 0.6), 'dub_bridge'],
      [track('a', 'house', 119, 0.5), dance, 'breakdown_lift'],
      [track('a', 'house', 121, 0.7, '9A'), dance, 'harmonic_bridge'],
      [track('a', 'house', 121, 0.7), dance, 'bass_exchange'],
      [track('a', 'pop', 72, 0.5), track('b', 'pop', 144, 0.6), 'half_double_time'],
    ];
    for (const [from, to, strategy] of pairs) {
      const mix = plan(from, to, 180000, context);
      expect(mix.strategy).toBe(strategy);
      expect(mix.strategyReason.length).toBeGreaterThan(10);
      expect(mix.cueOutMs + mix.durationMs).toBeLessThanOrEqual(180000);
      expect(mix.rateIncoming).toBeGreaterThanOrEqual(0.96);
      expect(mix.rateIncoming).toBeLessThanOrEqual(1.04);
    }
  });

  test('Reacts to late metadata without changing the queue and never forces an unsafe tempo match', () => {
    const plan = createLiveMixPlanner();
    const unknown = plan(track('a'), track('b'), 180000, context);
    expect(unknown.strategy).toBe('continuity');
    expect(unknown.cueInMs).toBe(0);
    expect(unknown.cueOutMs + unknown.durationMs).toBeLessThanOrEqual(180000);
    expect(unknown.cueOutMs).toBeGreaterThanOrEqual(80000);
    const fullPlay = computeSmartDjTransition(track('a'), track('b'), { smartSkip: false });
    expect(fullPlay.cueOutMs + fullPlay.durationMs).toBe(180000);
    const clash = plan(track('a', 'pop', 100), track('b', 'pop', 95), 180000, context);
    expect(clash.tempoLocked).toBe(false);
    expect(clash.rateIncoming).toBe(1);
    const matched = plan(track('a', 'pop', 100), track('b', 'pop', 99), 180000, context);
    expect(matched.strategy).toBe('rhythm_lock');
    expect(matched.tempoLocked).toBe(true);
  });

  test('Uses cached outro and opening evidence on repeat listens without treating an intro as an outro', async () => {
    const cache = resetSharedAnalysisProfileCacheForTest({ useIndexedDb: false });
    const plan = createLiveMixPlanner();
    const next = track('next', 'rap', 97, 0.7);
    const profile = t => buildTrackAnalysisProfile({ track: t, sourceVersion: resolveTrackSourceVersion(t) });
    const cues = { source: 'decoded', introCueMs: 5000, outroTrimMs: 1000, bassWave: [], midWave: [] };
    try {
      await cache.set({ ...profile(rap), mixCues: { ...cues, trackId: rap.id, outroLevelDb: -18, outroBpm: 96 } });
      expect(plan(rap, next, 180000, context).strategy).toBe('drop_handover');
      await cache.set({ ...profile(next), vocalSegmentsMs: [{ startMs: 300, endMs: 3800 }],
        mixCues: { ...cues, trackId: next.id, introLevelDb: -10, detectedBpm: 97 } });
      const vocal = plan(rap, next, 180000, context);
      expect(vocal.strategy).toBe('vocal_relay');
      expect(vocal.cueInMs).toBe(0);
      expect(vocal.levelDeltaDb).toBe(8);
      expect(vocal.durationMs).toBeLessThanOrEqual(2600);
    } finally {
      resetSharedAnalysisProfileCacheForTest();
    }
  });

  test('Measures active audio and trims only the louder deck while both decks play', () => {
    const sample = amp => Float32Array.from({ length: 8000 * 8 }, (_, i) => amp * Math.sin(i * Math.PI / 40));
    const measure = (amp, mode) => analyzeDecodedPcmCues('level', sample(amp), 8000, 8, mode);
    const intro = measure(0.6, 'intro'), outro = measure(0.15, 'outro');
    expect(outro.cueOffsetMs).toBe(0);
    expect(measure(0, 'intro').levelDb).toBe(undefined);
    const summary = computeSmartDjTransition(rap, dance, {
      outgoingCues: { ...outro, source: 'decoded', outroTrimMs: 0, outroLevelDb: outro.levelDb },
      incomingCues: { ...intro, source: 'decoded', introCueMs: 0, introLevelDb: intro.levelDb },
    });
    expect(summary.levelDeltaDb).toBeCloseTo(12.04, 0.05);
    const mix = { plan: { headroomDb: -1 }, startTimeMs: 176000 };
    updateLiveMix(mix, summary, 4000);
    const mid = evaluateLiveMixFrame(mix, 0.5);
    const flat = evaluateLiveMixFrame({ ...mix, summary: { ...summary, levelDeltaDb: 0 } }, 0.5);
    expect(mid.outgoing.gain).toBe(flat.outgoing.gain);
    expect(mid.incoming.gain).toBeCloseTo(flat.incoming.gain * 10 ** (-4 / 20), 0.001);
    expect(evaluateLiveMixFrame(mix, 0).outgoing.gain).toBe(1);
    expect(evaluateLiveMixFrame(mix, 1).incoming.gain).toBe(1);
    const { frame, plan } = liveMixTelemetry(mix, mid, 178000, 2010);
    expect(frame.incomingGain).toBe(mid.incoming.gain);
    expect(frame.incomingPositionMs).toBe(2010);
    expect(frame.impactProgress).toBe(mid.impactProgress);
    expect(plan.durationMs).toBe(4000);
  });

  test('Picks filter_echo_wash, stutter_drop and sidechain_pulse accurately and phase-locks loud endings', () => {
    const plan = createLiveMixPlanner();
    const synthA = track('synthA', 'synthpop', 110, 0.78, '8A');
    const synthB = track('synthB', 'synthpop', 128, 0.80, '3B');
    expect(plan(synthA, synthB, 180000, context).strategy).toBe('filter_echo_wash');

    const discoA = track('discoA', 'disco', 122, 0.72, '8A');
    const discoB = track('discoB', 'nu-disco', 122, 0.74, '9A');
    expect(plan(discoA, discoB, 180000, context).strategy).toBe('sidechain_pulse');

    const drillA = track('drillA', 'drill', 140, 0.78, '5A');
    const drillB = track('drillB', 'trap', 141, 0.85, '5A');
    expect(plan(drillA, drillB, 180000, context).strategy).toBe('stutter_drop');

    // Loud endings (outroTrimMs = 0) still phase-align incoming kick to outgoing tail beat within 1 beat
    const beatAligned = computeSmartDjTransition(
      track('loudA', 'house', 120, 0.75, '8A'),
      track('loudB', 'house', 120, 0.78, '8A'),
      {
        outgoingCues: { outroBpm: 120, outroBeatFromEndMs: 120, outroTrimMs: 0, outroEnergy: 0.75, source: 'decoded' },
        incomingCues: { detectedBpm: 120, introBeatMs: 360, introCueMs: 0, introEnergy: 0.78, source: 'decoded' },
      }
    );
    expect(beatAligned.cueOutMs + beatAligned.durationMs).toBeLessThanOrEqual(180000);
    expect(((beatAligned.beatOffsetMs - 360) % 500 + 500) % 500).toBeLessThan(2);
  });

  test('Extracts decoded edge energy/bass and trailing silence, propagating via live mixCues without track flowAnalysis', async () => {
    const sr = 8000;
    const lowTone = Float32Array.from({ length: sr * 8 }, (_, i) => 0.28 * Math.sin((2 * Math.PI * 70 * i) / sr));
    const highTone = Float32Array.from({ length: sr * 8 }, (_, i) => 0.28 * Math.sin((2 * Math.PI * 1600 * i) / sr));
    const trailingFade = Float32Array.from({ length: sr * 10 }, (_, i) =>
      i < sr * 4 ? 0.32 * Math.sin((2 * Math.PI * 440 * i) / sr) : 0
    );

    const bassAnalyzed = analyzeDecodedPcmCues('bass', lowTone, sr, 8, 'intro');
    const airAnalyzed = analyzeDecodedPcmCues('air', highTone, sr, 8, 'intro');
    const fadeAnalyzed = analyzeDecodedPcmCues('fade', trailingFade, sr, 10, 'outro');

    expect(bassAnalyzed.energy).toBeGreaterThan(0.35);
    expect(bassAnalyzed.bassEnergy).toBeGreaterThan(0.6);
    expect(airAnalyzed.bassEnergy).toBeLessThan(0.35);
    expect(fadeAnalyzed.cueOffsetMs).toBeGreaterThan(4500);

    const cache = resetSharedAnalysisProfileCacheForTest({ useIndexedDb: false });
    const bareA = track('bareA', 'synthpop', undefined, undefined, '8A');
    const bareB = track('bareB', 'synthpop', undefined, undefined, '3B');
    const profile = (t) => buildTrackAnalysisProfile({ track: t, sourceVersion: resolveTrackSourceVersion(t) });
    const baseCues = { source: 'decoded', introCueMs: 0, outroTrimMs: 0, bassWave: [], midWave: [] };
    try {
      await cache.set({
        ...profile(bareA),
        windowEndMs: 180000,
        mixCues: {
          ...baseCues, trackId: bareA.id, outroBpm: 110, outroLevelDb: -12,
          outroEnergy: 0.78, outroBassEnergy: 0.55,
        },
      });
      await cache.set({
        ...profile(bareB),
        windowEndMs: 180000,
        mixCues: {
          ...baseCues, trackId: bareB.id, detectedBpm: 128, introLevelDb: -12,
          introEnergy: 0.80, introBassEnergy: 0.62,
        },
      });
      const plan = createLiveMixPlanner();
      const planned = plan(bareA, bareB, 180000, context);
      expect(planned.outgoingBpm).toBe(110);
      expect(planned.incomingBpm).toBe(128);
      expect(planned.strategy).toBe('filter_echo_wash');
    } finally {
      resetSharedAnalysisProfileCacheForTest();
    }
  });

  test('SoundCore wires 300Hz echo HPF, deck stereo pan clamping, and mono zeroing; AudioController honors early lookahead & readiness', async () => {
    const env = createM8MockWebAudioEnvironment();
    const makeParam = (initial = 0) => ({
      value: initial,
      setValueAtTime(v) { this.value = v; },
      setTargetAtTime(v) { this.value = v; },
      linearRampToValueAtTime(v) { this.value = v; },
    });
    class MockFlowContext extends env.MockAudioContext {
      createStereoPanner() {
        const panner = {
          nodeKind: 'stereo-panner',
          pan: makeParam(0),
          connectedTo: [],
          connect(target) { this.connectedTo.push(target); return target; },
          disconnect() { this.connectedTo = []; },
        };
        this._createdNodes.push(panner);
        return panner;
      }
      createDelay() {
        const delay = {
          nodeKind: 'delay',
          delayTime: makeParam(0.375),
          connectedTo: [],
          connect(target) { this.connectedTo.push(target); return target; },
          disconnect() { this.connectedTo = []; },
        };
        this._createdNodes.push(delay);
        return delay;
      }
    }

    const prevWindow = globalThis.window;
    globalThis.window = { AudioContext: MockFlowContext, location: { origin: 'https://cdn.example' } };
    const sc = new SoundCore();
    try {
      const deckA = createMockMediaElement({ src: 'https://cdn.example/a.mp3' });
      const deckB = createMockMediaElement({ src: 'https://cdn.example/b.mp3' });
      const nativeEl = createMockMediaElement({ src: '' });
      const ctx = new MockFlowContext();
      await sc.initialize(deckA, nativeEl, ctx, deckB);

      sc.setDeckDjState('A', {
        gain: 0.9,
        highGainDb: -5,
        echoSend: 0.4,
        echoDelaySec: 0.3,
        echoReturnGain: 0.65,
        pan: 0.9, // intentionally beyond +-0.25 limit
      });

      const biquads = ctx._createdNodes.filter((n) => n.nodeKind === 'biquad-filter');
      const echoHp = biquads.find((f) => f.type === 'highpass' && Math.round(f.frequency.value) === 300);
      const echoLp = biquads.find((f) => f.type === 'lowpass' && Math.round(f.frequency.value) === 1850);
      const echoReturn = echoLp?.connectedTo[1];
      const delay = ctx._createdNodes.find((n) => n.nodeKind === 'delay');
      expect(Boolean(echoHp)).toBe(true);
      expect(echoHp.connectedTo.includes(delay)).toBe(true);
      expect(delay.connectedTo.includes(echoLp)).toBe(true);
      expect(echoReturn?.gain.value).toBeCloseTo(0.65, 3);

      const deckPanner = ctx._createdNodes.find((n) => n.nodeKind === 'stereo-panner' && Math.abs(n.pan.value - 0.25) < 0.001);
      expect(Boolean(deckPanner)).toBe(true);

      sc.setMono(true);
      expect(deckPanner.pan.value).toBe(0);
      sc.setDeckDjState('A', { pan: 0.2 });
      expect(deckPanner.pan.value).toBe(0);

      // Resetting DJ filters mutes wet echo return, dry strategies keep it muted while settling delay time,
      // routeStream resets filters, and active Deck B (deck2Audio) retains live headroom metering.
      sc.resetDeckDjFilters();
      expect(echoReturn?.gain.value).toBe(0);
      const dryFrame = evaluateStrategyDspFrame('velvet_blend', 0.5, { durationMs: 4000, outgoingBpm: 120, beatOffsetMs: 0 });
      sc.setDeckDjState('A', { ...dryFrame.outgoing, echoDelaySec: 0.25 });
      expect(echoReturn?.gain.value).toBe(0);
      expect(delay?.delayTime.value).toBeCloseTo(0.25, 3);

      sc.setDeckDjState('A', { gain: 0.85, highpassHz: 600, echoSend: 0.3, echoReturnGain: 0.8 });
      const activeHpf = biquads.find((f) => f.type === 'highpass' && Math.round(f.frequency.value) === 600);
      expect(Boolean(activeHpf)).toBe(true);
      await sc.routeStream('/demo/a.mp3', true);
      expect(activeHpf.frequency.value).toBe(20);
      expect(echoReturn?.gain.value).toBe(0);

      sc.getAnalyserNode()?.setSimulatedTimeDomainData(Float32Array.from({ length: 2048 }, () => 0.5));
      sc.setActiveDspSlot('B');
      expect(sc.getActiveElement()).toBe(deckB);
      expect(sc.getHeadroomTelemetry().livePeakDbfs).toBeGreaterThan(-10);
    } finally {
      sc.dispose();
      globalThis.window = prevWindow;
    }

    const controllerSrc = fs.readFileSync(
      path.resolve('src/components/player/AudioController.tsx'),
      'utf8'
    );
    expect(controllerSrc).toContain('timeMs >= 1500 && hasProgressedRef.current && lookaheadKeyRef.current !== lookaheadKey');
    expect(controllerSrc).toContain('!soundCore.state.analysisAvailable');
    expect(controllerSrc).toContain('!standbyEl.seeking');
    expect(controllerSrc).toContain('standbyEl.readyState >= 3');
    expect(controllerSrc).not.toContain('activeAudio !== nativeAudioRef.current &&\n      soundCore.state.analysisAvailable');

    const ytSrc = fs.readFileSync(
      path.resolve('src/components/player/YouTubeMusicPlayer.tsx'),
      'utf8'
    );
    expect(ytSrc).toContain('inAudio.readyState >= 3');
    expect(ytSrc).toContain('planningClock.current = new DjPlanningClock()');

    // Deep 8-bar seamless blend + post-vocal silence trim + incoming vocal drop alignment
    const deepMix = computeSmartDjTransition(
      { ...track('houseA', 'house', 124, 0.75, '8A'), durationMs: 210_000, lastLyricMs: 184_000 },
      { ...track('houseB', 'house', 124, 0.78, '8B'), durationMs: 210_000, firstLyricMs: 22_000 },
      { preset: 'auto', bars: 'auto', smartSkip: true }
    );
    expect(deepMix.durationMs).toBeGreaterThanOrEqual(12_000);
    expect(deepMix.skipOutSec).toBeGreaterThanOrEqual(15);
    expect(deepMix.cueInMs).toBeGreaterThanOrEqual(8_000);
  });

  test('Preserves 44.1kHz PCM bass discrimination and EDM harmonic/bass strategy when intro profiles are cached', async () => {
    const sr = 44100;
    const sub44 = Float32Array.from({ length: sr * 20 }, (_, i) => 0.35 * Math.sin((2 * Math.PI * 70 * i) / sr));
    const hi44 = Float32Array.from({ length: sr * 20 }, (_, i) => 0.35 * Math.sin((2 * Math.PI * 1600 * i) / sr));
    expect(analyzeDecodedPcmCues('sub44', sub44, sr, 20, 'outro').bassEnergy).toBeGreaterThan(0.7);
    expect(analyzeDecodedPcmCues('hi44', hi44, sr, 20, 'outro').bassEnergy).toBeLessThan(0.25);

    const cache = resetSharedAnalysisProfileCacheForTest({ useIndexedDb: false });
    const profile = (t) => buildTrackAnalysisProfile({ track: t, sourceVersion: resolveTrackSourceVersion(t) });
    const edmA = track('edm-a', 'house', 128, 0.78, '8A');
    const edmB = track('edm-b', 'house', 128, 0.8, '8B');
    const heavyA = track('heavy-a', 'house', 124, 0.75, '8A');
    const heavyB = track('heavy-b', 'house', 125, 0.77, '3B');
    const baseCues = { source: 'decoded', introCueMs: 0, outroTrimMs: 0, bassWave: [], midWave: [] };

    try {
      await cache.set({
        ...profile(edmA),
        windowEndMs: 20000,
        phraseBoundariesMs: [155000, 168000],
        mixCues: { ...baseCues, trackId: edmA.id, outroBpm: 128, outroLevelDb: -12, outroEnergy: 0.78, outroBassEnergy: 0.48 },
      });
      await cache.set({
        ...profile(edmB),
        windowEndMs: 20000,
        mixCues: { ...baseCues, trackId: edmB.id, detectedBpm: 128, introLevelDb: -12, introEnergy: 0.8, introBassEnergy: 0.5 },
      });
      await cache.set({
        ...profile(heavyA),
        windowEndMs: 20000,
        phraseBoundariesMs: [155000, 168000],
        mixCues: { ...baseCues, trackId: heavyA.id, outroBpm: 124, outroLevelDb: -12, outroEnergy: 0.75, outroBassEnergy: 0.88 },
      });
      await cache.set({
        ...profile(heavyB),
        windowEndMs: 20000,
        mixCues: { ...baseCues, trackId: heavyB.id, detectedBpm: 125, introLevelDb: -12, introEnergy: 0.77, introBassEnergy: 0.85 },
      });

      const plan = createLiveMixPlanner();
      expect(plan(edmA, edmB, 180000, context).strategy).toBe('harmonic_bridge');
      expect(plan(heavyA, heavyB, 180000, context).strategy).toBe('bass_exchange');

      // Stale cached subgenre tags must not override explicit live track genre metadata (including pop_melodic genres)
      const softA = track('soft-a', 'acoustic', 120, 0.34, '8A');
      const softB = track('soft-b', 'acoustic', 120, 0.34, '8A');
      const rapProfile = buildTrackAnalysisProfile({ track: track('soft-a', 'rap', 120, 0.8, '8A'), sourceVersion: resolveTrackSourceVersion(softA) });
      const softProfile = { ...rapProfile, mixCues: { ...baseCues, trackId: softA.id, outroLevelDb: -12 } };
      await cache.set(softProfile);
      await cache.set({ ...rapProfile, trackId: softB.id, mixCues: { ...baseCues, trackId: softB.id, introLevelDb: -12 } });
      expect(plan(softA, softB, 180000, context).strategy).toBe('velvet_blend');

      const regA = track('reg-a', 'reggae', 120, 0.82, '8A');
      const regB = track('reg-b', 'reggae', 120, 0.82, '8A');
      await cache.set({ ...rapProfile, trackId: regA.id, mixCues: { ...baseCues, trackId: regA.id, outroLevelDb: -12 } });
      await cache.set({ ...rapProfile, trackId: regB.id, mixCues: { ...baseCues, trackId: regB.id, introLevelDb: -12 } });
      expect(plan(regA, regB, 180000, context).strategy).toBe('dub_bridge');
    } finally {
      resetSharedAnalysisProfileCacheForTest();
    }
  });
});
