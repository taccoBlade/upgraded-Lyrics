import { performance } from 'node:perf_hooks';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  DEFAULT_FLOW_PRESET,
  DualDeckEngine,
  FLOW_LIMITER_WORKLET_CODE,
  FLOW_LIMITER_WORKLET_NAME,
  FLOW_STRATEGY_LIBRARY,
  applySoftLimiterBuffer,
  applySoftLimiterSample,
  clampRateWithinStretchCap,
  computeSlewedTransitionRate,
  dbToLinear,
  evaluateStrategyDspFrame,
  slewPlaybackRateStep,
} from '../../src/engine/flow/index.ts';
import { SoundCore } from '../../src/engine/sound/SoundCore.ts';
import { createM8MockWebAudioEnvironment, createMockMediaElement } from '../helpers/sound-mocks.mjs';

function makePlan(overrides = {}) {
  const now = Date.now();
  return {
    planId: overrides.planId || `plan-${now}`,
    queueRevision: overrides.queueRevision ?? 1,
    outgoingDeckId: overrides.outgoingDeckId || 'deckA',
    incomingDeckId: overrides.incomingDeckId || 'deckB',
    outgoingTrackId: overrides.outgoingTrackId || 'trackA',
    incomingTrackId: overrides.incomingTrackId || 'trackB',
    strategy: overrides.strategy || 'bass_exchange',
    cueOutMs: overrides.cueOutMs ?? 120_000,
    cueInMs: overrides.cueInMs ?? 4_000,
    durationMs: overrides.durationMs ?? 6_000,
    rateOutgoing: 1,
    rateIncoming: overrides.rateIncoming ?? 1.03,
    lyricOwnership: 'outgoing',
    artworkOwnership: 'incoming',
    headroomDb: overrides.headroomDb ?? -1.5,
    confidence: 0.9,
    fallbackStrategy: 'energy_reset',
    createdAtMs: now,
    expiresAtMs: now + 60_000,
    configVersion: DEFAULT_FLOW_PRESET.configVersion,
  };
}

function createDeckAdapter(id) {
  const appliedFrames = [];
  return {
    id,
    gain: 0,
    rate: 1,
    trackId: null,
    isPlaying: false,
    currentTimeMs: 0,
    supportsPCM: true,
    appliedFrames,
    async loadTrack(trackId, startMs) {
      this.trackId = trackId;
      this.currentTimeMs = startMs;
      return true;
    },
    async play() {
      this.isPlaying = true;
    },
    pause() {
      this.isPlaying = false;
    },
    release() {
      this.trackId = null;
      this.currentTimeMs = 0;
      this.isPlaying = false;
      this.gain = 0;
      this.rate = 1;
    },
    applyDspFrame(frame) {
      appliedFrames.push(frame);
    },
  };
}

suite('Tier 1 (F104): FLOW Phase 4 Advanced DSP, Strategy Curves, Limiter & Rate Slew', () => {
  test('T1.F104.1 evaluateStrategyDspFrame drives all 18 strategies with unity edges & smooth midpoint headroom', () => {
    const strategies = Object.keys(FLOW_STRATEGY_LIBRARY);
    expect(strategies.length).toBe(18);

    for (const s of strategies) {
      const start = evaluateStrategyDspFrame(s, 0, { initialRateIncoming: 1.03, headroomDb: -1.8 });
      const mid = evaluateStrategyDspFrame(s, 0.5, { initialRateIncoming: 1.03, headroomDb: -1.8 });
      const end = evaluateStrategyDspFrame(s, 1, { initialRateIncoming: 1.03, headroomDb: -1.8 });

      expect(start.headroomScale).toBeCloseTo(1, 0.002);
      expect(end.headroomScale).toBeCloseTo(1, 0.002);
      expect(mid.headroomScale).toBeLessThan(0.9);
      expect(mid.headroomScale).toBeGreaterThan(0.75);

      expect(start.outgoing.gain).toBeGreaterThan(0.85);
      expect(end.outgoing.gain).toBeLessThan(0.05);
      expect(end.incoming.gain).toBeGreaterThan(0.95);
    }

    // Bass Exchange swaps low end cleanly at the beat midpoint
    const bxEarly = evaluateStrategyDspFrame('bass_exchange', 0.25);
    const bxLate = evaluateStrategyDspFrame('bass_exchange', 0.75);
    expect(bxEarly.incoming.highpassHz).toBeGreaterThan(180);
    expect(bxEarly.incoming.bassGainDb).toBeLessThan(-12);
    expect(bxLate.incoming.highpassHz).toBeLessThan(35);
    expect(bxLate.outgoing.bassGainDb).toBeLessThan(-14);

    // Vocal Relay bows outgoing midrange while protecting incoming presence
    const vrMid = evaluateStrategyDspFrame('vocal_relay', 0.65);
    expect(vrMid.outgoing.midGainDb).toBeLessThan(-4.5);

    // Drop Handover holds tension before 72% then releases full range
    const dhBuild = evaluateStrategyDspFrame('drop_handover', 0.5);
    const dhDrop = evaluateStrategyDspFrame('drop_handover', 0.9);
    expect(dhBuild.incoming.highpassHz).toBeGreaterThan(180);
    expect(dhDrop.incoming.highpassHz).toBeLessThan(40);
    expect(dhDrop.incoming.gain).toBeGreaterThan(0.8);

    // Benchmark 1,000 live frame evaluations
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) {
      evaluateStrategyDspFrame(strategies[i % strategies.length], (i % 100) / 100, {
        initialRateIncoming: 1.03,
        headroomDb: -1.5,
      });
    }
    const elapsedMs = performance.now() - t0;
    console.log(`[FLOW Phase 4 DSP Benchmark] 1,000 strategy DSP evaluations completed in ${elapsedMs.toFixed(2)}ms`);
    expect(elapsedMs).toBeLessThan(30);
  });

  test('T1.F104.2 Tempo stretch is strictly bounded to +-4% and smoothly restored via slew', () => {
    expect(clampRateWithinStretchCap(1.28, 4.0)).toBeCloseTo(1.04, 0.0001);
    expect(clampRateWithinStretchCap(0.65, 4.0)).toBeCloseTo(0.96, 0.0001);
    expect(clampRateWithinStretchCap(1.02, 4.0)).toBeCloseTo(1.02, 0.0001);

    // First half holds locked tempo, second half slews back toward 1.0
    expect(computeSlewedTransitionRate(1.03, 0.25)).toBeCloseTo(1.03, 0.0002);
    expect(computeSlewedTransitionRate(1.03, 0.75)).toBeCloseTo(1.015, 0.0002);
    expect(computeSlewedTransitionRate(1.03, 1.0)).toBe(1);

    // Continuous post-handover step slew takes multiple frames (no pitch snap)
    let rate = 1.04;
    let steps = 0;
    while (Math.abs(rate - 1.0) > 0.0001 && steps < 100) {
      rate = slewPlaybackRateStep(rate, 1.0, 0.0035);
      steps++;
    }
    expect(rate).toBe(1);
    expect(steps).toBeGreaterThan(8);
  });

  test('T1.F104.3 Soft limiter prevents >0 dBFS clipping & keeps sub-threshold signals transparent', () => {
    expect(applySoftLimiterSample(0.5)).toBe(0.5);
    expect(applySoftLimiterSample(-0.42)).toBe(-0.42);

    const n = 2048;
    const hot = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // Simulate summed dual-deck hot peaks exceeding +2.5 dBFS (1.33 amplitude)
      hot[i] = 1.33 * Math.sin((2 * Math.PI * 100 * i) / 44_100);
    }
    const res = applySoftLimiterBuffer(hot, -1.2, -0.35);
    expect(res.maxPeakBefore).toBeGreaterThan(1.2);
    expect(res.clippedSamplesPrevented).toBeGreaterThan(100);
    expect(res.maxPeakAfter).toBeLessThanOrEqual(dbToLinear(-0.35) + 0.0001);
    expect(res.maxPeakAfter).toBeLessThan(0.97);

    // Verify worklet source exports the exact processor registration
    expect(FLOW_LIMITER_WORKLET_CODE).toContain(FLOW_LIMITER_WORKLET_NAME);
    expect(FLOW_LIMITER_WORKLET_CODE).toContain('registerProcessor');
  });

  test('T1.F104.4 SoundCore splices 4-stage deck EQ + DynamicsCompressor safety limiter and DualDeckEngine drives strategy DSP', async () => {
    const env = createM8MockWebAudioEnvironment();
    class MockWithLimiter extends env.MockAudioContext {
      createDynamicsCompressor() {
        const comp = {
          nodeKind: 'dynamics-compressor',
          threshold: { value: 0 },
          knee: { value: 0 },
          ratio: { value: 1 },
          attack: { value: 0 },
          release: { value: 0 },
          connectedTo: [],
          connect(target) {
            this.connectedTo.push(target);
            return target;
          },
          disconnect() {
            this.connectedTo = [];
          },
        };
        this._createdNodes.push(comp);
        return comp;
      }
    }

    const prevWindow = globalThis.window;
    globalThis.window = { AudioContext: MockWithLimiter };
    const sc = new SoundCore();

    try {
      const deckA = createMockMediaElement({ src: 'https://cdn.example/a.mp3' });
      const deckB = createMockMediaElement({ src: 'https://cdn.example/b.mp3' });
      const nativeEl = createMockMediaElement({ src: '' });
      const ctx = new MockWithLimiter();
      await sc.initialize(deckA, nativeEl, ctx, deckB);

      const diag0 = sc.getFlowDspDiagnostics();
      expect(diag0.hasLimiter).toBe(true);
      expect(diag0.deckFiltersInitialized).toBe(false);

      sc.setDeckDjState('A', {
        gain: 0.85,
        bassGainDb: -16,
        midGainDb: -6,
        highGainDb: -4,
        highpassHz: 220,
        highpassQ: 1.2,
        lowpassHz: 4200,
        pan: 0.1,
      });

      const diag1 = sc.getFlowDspDiagnostics();
      expect(diag1.deckFiltersInitialized).toBe(true);
      const createdBiquads = ctx._createdNodes.filter((n) => n.nodeKind === 'biquad-filter');
      expect(createdBiquads.some((f) => f.type === 'highshelf' && Math.round(f.frequency.value) === 5800 && Math.round(f.gain.value) === -4)).toBe(true);

      deckA.playbackRate = 1.03;
      sc.resetDeckDjFilters({ preservePlaybackRate: true });
      expect(deckA.playbackRate).toBe(1.03);
      sc.resetDeckDjFilters();
      expect(deckA.playbackRate).toBe(1);

      // DualDeckEngine drives StrategyDspEvaluator cleanly onto DeckAdapters
      const dA = createDeckAdapter('deckA');
      const dB = createDeckAdapter('deckB');
      dA.trackId = 'trackA';
      dA.isPlaying = true;
      dA.gain = 1;

      const engine = new DualDeckEngine(dA, dB);
      const plan = makePlan({ strategy: 'bass_exchange', durationMs: 4000, rateIncoming: 1.09 }); // intentionally > 4%
      const armed = await engine.armTransition(plan, 1, plan.createdAtMs);
      expect(armed.ok).toBe(true);
      // Enforced +-4% clamp
      expect(dB.rate).toBeCloseTo(1.04, 0.0001);

      const started = await engine.startExecution(1, plan.createdAtMs);
      expect(started.ok).toBe(true);
      engine.stepCrossfade(1000); // t = 0.25 -> incoming highpass held > 180Hz
      expect(dB.appliedFrames.length).toBeGreaterThan(1);
      expect(dB.appliedFrames[dB.appliedFrames.length - 1].highpassHz).toBeGreaterThan(180);

      engine.stepCrossfade(4000); // t = 1.0 -> complete & handover
      expect(engine.getSnapshot().activeDeckId).toBe('deckB');
      expect(dB.rate).toBe(1);
    } finally {
      sc.dispose();
      globalThis.window = prevWindow;
    }
  });
});
