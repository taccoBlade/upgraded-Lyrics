import fs from 'node:fs';
import path from 'node:path';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  FLOW_DJ_FX_WORKLET_CODE,
  FLOW_DJ_FX_WORKLET_NAME,
  applyDjFxFallbackGain,
  computeRhythmicFxFallbackGain,
  createFlowDjFxWorkletNodeSync,
  evaluateTranceGateGain,
  isFlowDjFxWorkletRegistered,
  normalizeBeatSec,
  normalizeStutterSubdivision,
  preloadFlowDjFxWorklet,
  resetDjFxWorkletParams,
  setDjFxWorkletParams,
} from '../../src/engine/flow/dsp/FlowDjFxWorklet.ts';
import { SoundCore } from '../../src/engine/sound/SoundCore.ts';
import {
  analyzeDecodedPcmCues,
  computeBeatmatchRate,
  computeSmartDjTransition,
  createLiveMixPlanner,
  evaluateLiveMixFrame,
  evaluateStrategyDspFrame,
  evaluateVisualEnvelope,
  getStrategyImpactProgress,
  liveMixTelemetry,
  updateLiveMix,
} from '../../src/engine/flow/index.ts';
import {
  analyzeOutgoingLyricStructure,
  findMeaningfulWordBridge,
} from '../../src/engine/flow/planning/LyricStructure.ts';
import { chooseAutoMix } from '../../src/engine/flow/strategies/AutoMix.ts';
import { usePlayerStore } from '../../src/stores/usePlayerStore.ts';
import { createM8MockWebAudioEnvironment, createMockMediaElement } from '../helpers/sound-mocks.mjs';

const makeTrack = (id, genre, bpm, energy, musicalKey, extra = {}) => ({
  id,
  title: extra.title ?? id,
  artist: extra.artist ?? 'Test Artist',
  provider: 'demo',
  durationMs: extra.durationMs ?? 180_000,
  flowAnalysis: {
    ...(genre !== undefined ? { genre } : {}),
    ...(bpm !== undefined ? { bpm } : {}),
    ...(energy !== undefined ? { energy } : {}),
    ...(musicalKey !== undefined ? { musicalKey } : {}),
  },
  ...extra,
});

function createProDjAudioContext(env, withWorklet = false) {
  const makeParam = (initial = 0) => ({
    value: initial,
    timeline: [],
    cancelScheduledValues(time) {
      this.timeline.push({ type: 'cancelScheduledValues', time });
    },
    setValueAtTime(val, time) {
      this.value = val;
      this.timeline.push({ type: 'setValueAtTime', value: val, time });
    },
    setTargetAtTime(target, time, timeConstant) {
      this.value = target;
      this.timeline.push({ type: 'setTargetAtTime', target, time, timeConstant });
    },
    linearRampToValueAtTime(val, time) {
      this.value = val;
      this.timeline.push({ type: 'linearRampToValueAtTime', value: val, time });
    },
  });

  class ProDjMockContext extends env.MockAudioContext {
    constructor(opts = {}) {
      super(opts);
      if (withWorklet) {
        this.audioWorklet = {
          loadedUrls: [],
          async addModule(url) {
            this.loadedUrls.push(url);
          },
        };
      }
    }
    createGain() {
      const g = super.createGain();
      g.gain = makeParam(1.0);
      return g;
    }
    createBiquadFilter() {
      const f = super.createBiquadFilter();
      f.frequency = makeParam(1000);
      f.Q = makeParam(0.707);
      f.gain = makeParam(0);
      return f;
    }
    createStereoPanner() {
      const p = super.createStereoPanner();
      p.pan = makeParam(0);
      return p;
    }
    createDelay(maxDelayTime = 1.5) {
      const d = new env.MockAudioNode('delay', this);
      d.maxDelayTime = maxDelayTime;
      d.delayTime = makeParam(0.375);
      this._createdNodes.push(d);
      return d;
    }
    createChannelSplitter(channels = 2) {
      const s = new env.MockAudioNode('channel-splitter', this);
      s.numberOfInputs = 1;
      s.numberOfOutputs = channels;
      this._createdNodes.push(s);
      return s;
    }
    createChannelMerger(channels = 2) {
      const m = new env.MockAudioNode('channel-merger', this);
      m.numberOfInputs = channels;
      m.numberOfOutputs = 1;
      this._createdNodes.push(m);
      return m;
    }
    createBuffer(channels, length, sampleRate) {
      const channelData = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData(ch) {
          return channelData[ch];
        },
      };
    }
    createConvolver() {
      const c = new env.MockAudioNode('convolver', this);
      c.normalize = true;
      c.buffer = null;
      this._createdNodes.push(c);
      return c;
    }
  }

  return ProDjMockContext;
}

suite('Tier 1 (F114): Pro-DJ mixing engine, AudioWorklet FX & multi-stage choreography', () => {
  test('FlowDjFxWorklet normalizes bounds, shapes trance-gate/stutter fallback, and registers worklets cleanly', async () => {
    expect(FLOW_DJ_FX_WORKLET_NAME).toBe('gatekeep-flow-dj-fx');
    expect(FLOW_DJ_FX_WORKLET_CODE).toContain("registerProcessor('gatekeep-flow-dj-fx', GatekeepFlowDjFxProcessor)");
    expect(FLOW_DJ_FX_WORKLET_CODE).toContain('stutterSubdivision');
    expect(FLOW_DJ_FX_WORKLET_CODE).toContain('tranceGateDepth');

    expect(normalizeStutterSubdivision(undefined)).toBe(0);
    expect(normalizeStutterSubdivision(-1)).toBe(0);
    expect(normalizeStutterSubdivision(0.01)).toBe(0.0625);
    expect(normalizeStutterSubdivision(8)).toBe(4);
    expect(normalizeBeatSec(undefined)).toBe(0.5);
    expect(normalizeBeatSec(0.05)).toBe(0.2);
    expect(normalizeBeatSec(3.5)).toBe(2.0);

    // 16th-note trance gate: beatSec=0.5 -> stepSec=0.125, open for ~0.0675s, closed after ~0.08s
    expect(evaluateTranceGateGain(0.03, 0.5, 0)).toBe(1);
    expect(evaluateTranceGateGain(0.03, 0.5, 0.8)).toBe(1);
    expect(evaluateTranceGateGain(0.10, 0.5, 0.8)).toBeCloseTo(0.2, 0.01);

    // Combined stutter + trance-gate fallback gain stays unity when dry and dips inside closed steps
    expect(computeRhythmicFxFallbackGain(0.1, {})).toBe(1);
    expect(computeRhythmicFxFallbackGain(0.2, { stutterSubdivision: 0.5, stutterWet: 0.8, stutterBeatSec: 0.5, tranceGateDepth: 0.5 }))
      .toBeLessThan(0.5);

    const env = createM8MockWebAudioEnvironment();
    const ProCtx = createProDjAudioContext(env, true);
    const ctx = new ProCtx();
    ctx.currentTime = 1.0;

    // Fallback lookahead scheduling & clean deactivation
    const gateParam = ctx.createGain().gain;
    const scheduleState = { untilSec: 0, signature: 'off' };
    applyDjFxFallbackGain(gateParam, ctx, {
      stutterSubdivision: 0.25,
      stutterWet: 0.85,
      stutterBeatSec: 0.5,
      tranceGateDepth: 0.6,
    }, scheduleState);
    expect(scheduleState.signature).not.toBe('off');
    expect(scheduleState.untilSec).toBeGreaterThan(1.1);
    expect(gateParam.timeline.some((e) => e.type === 'linearRampToValueAtTime')).toBe(true);

    applyDjFxFallbackGain(gateParam, ctx, {}, scheduleState);
    expect(scheduleState.signature).toBe('off');
    expect(gateParam.value).toBe(1);

    // Direct setTargetAtTime-only AudioParam mock must also work without throwing
    const targetOnlyParam = {
      value: 1,
      setTargetAtTime(v) {
        this.value = v;
      },
    };
    const directState = { untilSec: 0, signature: 'off' };
    expect(() =>
      applyDjFxFallbackGain(targetOnlyParam, ctx, { tranceGateDepth: 0.7, stutterBeatSec: 0.5 }, directState)
    ).not.toThrow();
    expect(directState.signature).toBe('direct');

    expect(await preloadFlowDjFxWorklet(null)).toBe(false);

    // Mock AudioWorkletNode + Blob + URL for worklet registration & param plumbing
    const prevWorkletNode = globalThis.AudioWorkletNode;
    const prevCreateObj = globalThis.URL?.createObjectURL;
    const prevRevokeObj = globalThis.URL?.revokeObjectURL;
    const revoked = [];
    class MockAudioWorkletNode {
      constructor(_ctx, name, opts) {
        this.name = name;
        this.opts = opts;
        this.parameters = new Map([
          ['stutterSubdivision', ctx.createGain().gain],
          ['stutterWet', ctx.createGain().gain],
          ['stutterBeatSec', ctx.createGain().gain],
          ['tranceGateDepth', ctx.createGain().gain],
        ]);
        this.parameters.get('stutterSubdivision').value = 0;
        this.parameters.get('stutterWet').value = 0;
        this.parameters.get('stutterBeatSec').value = 0.5;
        this.parameters.get('tranceGateDepth').value = 0;
      }
      connect(t) { return t; }
      disconnect() {}
    }
    globalThis.AudioWorkletNode = MockAudioWorkletNode;
    if (globalThis.URL) {
      globalThis.URL.createObjectURL = () => 'blob:gatekeep-dj-fx-test';
      globalThis.URL.revokeObjectURL = (u) => { revoked.push(u); };
    }
    try {
      const ok = await preloadFlowDjFxWorklet(ctx);
      expect(ok).toBe(true);
      expect(isFlowDjFxWorkletRegistered(ctx)).toBe(true);
      expect(ctx.audioWorklet.loadedUrls).toContain('blob:gatekeep-dj-fx-test');
      expect(revoked).toContain('blob:gatekeep-dj-fx-test');

      const node = createFlowDjFxWorkletNodeSync(ctx);
      expect(Boolean(node)).toBe(true);
      setDjFxWorkletParams(node, ctx, {
        stutterSubdivision: 0.125,
        stutterWet: 0.9,
        stutterBeatSec: 0.45,
        tranceGateDepth: 0.65,
        rampSec: 0.005,
      });
      expect(node.parameters.get('stutterSubdivision').value).toBe(0.125);
      expect(node.parameters.get('stutterWet').value).toBe(0.9);
      expect(node.parameters.get('stutterBeatSec').value).toBe(0.45);
      expect(node.parameters.get('tranceGateDepth').value).toBe(0.65);

      resetDjFxWorkletParams(node, ctx);
      expect(node.parameters.get('stutterSubdivision').value).toBe(0);
      expect(node.parameters.get('stutterWet').value).toBe(0);
      expect(node.parameters.get('stutterBeatSec').value).toBe(0.5);
      expect(node.parameters.get('tranceGateDepth').value).toBe(0);
    } finally {
      globalThis.AudioWorkletNode = prevWorkletNode;
      if (globalThis.URL) {
        globalThis.URL.createObjectURL = prevCreateObj;
        globalThis.URL.revokeObjectURL = prevRevokeObj;
      }
    }
  });

  test('SoundCore applies optional Pro-FX fields safely on minimal & full mock AudioContexts and resets cleanly', async () => {
    const env = createM8MockWebAudioEnvironment();
    const prevWindow = globalThis.window;

    // 1) Minimal mock AudioContext (no DelayNode, ConvolverNode, Buffer, or AudioWorklet)
    const minCtx = new env.MockAudioContext();
    minCtx.currentTime = 0.2;
    globalThis.window = { AudioContext: env.MockAudioContext, location: { origin: 'https://cdn.example' } };
    const scMinimal = new SoundCore();
    try {
      const deckA = createMockMediaElement({ src: 'https://cdn.example/a.mp3' });
      const deckB = createMockMediaElement({ src: 'https://cdn.example/b.mp3' });
      const nativeEl = createMockMediaElement({ src: '' });
      await scMinimal.initialize(deckA, nativeEl, minCtx, deckB);

      expect(() =>
        scMinimal.setDeckDjState('A', {
          gain: 0.85,
          bassGainDb: -6,
          midGainDb: 0,
          highGainDb: -2,
          highpassHz: 120,
          lowpassHz: 12_000,
          reverbSend: 0.45,
          reverbReturnGain: 0.85,
          echoSend: 0.4,
          echoDelaySec: 0.375,
          echoFeedback: 0.9,
          echoReturnGain: 0.75,
          echoFilterHz: 1100,
          freezeEcho: true,
          vocalIsolate: 0.85,
          midCarve: 0.3,
          stutterSubdivision: 0.25,
          stutterWet: 0.8,
          stutterBeatSec: 0.5,
          tranceGateDepth: 0.6,
          drive: 0.8,
          paramRampSec: 0.004,
        })
      ).not.toThrow();

      const minBiquads = minCtx._createdNodes.filter((n) => n.nodeKind === 'biquad-filter');
      const deckHpf = minBiquads.find((n) => n.type === 'highpass' && n.frequency.value > 200);
      const deckLpf = minBiquads.find((n) => n.type === 'lowpass' && n.frequency.value < 7000);
      const deckMid = minBiquads.find((n) => n.type === 'peaking' && n.frequency.value > 1700 && n.frequency.value < 1850);
      expect(Boolean(deckHpf)).toBe(true);
      expect(Boolean(deckLpf)).toBe(true);
      expect(Boolean(deckMid)).toBe(true);
      expect(deckHpf.Q.value).toBeGreaterThan(2.2);
      expect(deckMid.gain.value).toBeCloseTo(0.75, 0.05);

      scMinimal.resetDeckDjFilters();
      expect(deckHpf.frequency.value).toBe(20);
      expect(deckHpf.Q.value).toBeCloseTo(0.707, 0.005);
      expect(deckLpf.frequency.value).toBe(22_000);
      expect(deckLpf.Q.value).toBeCloseTo(0.707, 0.005);
      expect(deckMid.frequency.value).toBe(1650);
      expect(deckMid.gain.value).toBe(0);
    } finally {
      scMinimal.dispose();
    }

    // 2) Full Pro-DJ mock AudioContext (reverb ConvolverNode, ping-pong stereo echo, freezeEcho, fallback fxGate)
    const ProCtx = createProDjAudioContext(env, false);
    const fullCtx = new ProCtx();
    fullCtx.currentTime = 0.2;
    globalThis.window = { AudioContext: ProCtx, location: { origin: 'https://cdn.example' } };
    const scFull = new SoundCore();
    try {
      const deckA = createMockMediaElement({ src: 'https://cdn.example/a2.mp3' });
      const deckB = createMockMediaElement({ src: 'https://cdn.example/b2.mp3' });
      const nativeEl = createMockMediaElement({ src: '' });
      await scFull.initialize(deckA, nativeEl, fullCtx, deckB);

      scFull.setDeckDjState('A', {
        gain: 0.9,
        bassGainDb: 0,
        midGainDb: 0,
        highpassHz: 180,
        lowpassHz: 14_000,
        echoSend: 0.45,
        echoDelaySec: 0.375,
        echoFeedback: 0.9,
        echoReturnGain: 0.78,
        echoFilterHz: 950,
        freezeEcho: true,
        reverbSend: 0.42,
        reverbReturnGain: 0.88,
        stutterSubdivision: 0.5,
        stutterWet: 0.82,
        stutterBeatSec: 0.5,
        tranceGateDepth: 0.6,
        drive: 0.7,
        paramRampSec: 0.004,
      });

      const diag = scFull.getFlowDspDiagnostics();
      expect(diag.hasReverbBus).toBe(true);
      expect(diag.hasPingPongEcho).toBe(true);

      const convolver = fullCtx._createdNodes.find((n) => n.nodeKind === 'convolver');
      const reverbHp = fullCtx._createdNodes.find((n) => n.nodeKind === 'biquad-filter' && n.type === 'highpass' && n.frequency.value === 240);
      const echoLp = fullCtx._createdNodes.find((n) => n.nodeKind === 'biquad-filter' && n.type === 'lowpass' && n.frequency.value === 950);
      const echoFeedbackNode = echoLp?.connectedTo.find((n) => n.nodeKind === 'gain' && n.gain.value >= 0.86);
      const reverbWet = convolver?.connectedTo[0];
      expect(Boolean(convolver?.buffer)).toBe(true);
      expect(convolver.buffer.numberOfChannels).toBe(2);
      expect(Boolean(reverbHp)).toBe(true);
      expect(Boolean(echoFeedbackNode)).toBe(true);
      expect(echoFeedbackNode.gain.value).toBeLessThanOrEqual(0.91);
      expect(reverbWet?.gain.value).toBeCloseTo(0.88, 0.01);

      // Normal echo without freezeEcho clamps feedback strictly <= 0.50
      scFull.setDeckDjState('A', {
        gain: 0.8,
        bassGainDb: 0,
        midGainDb: 0,
        highpassHz: 20,
        lowpassHz: 22_000,
        echoSend: 0.4,
        echoFeedback: 0.95,
        freezeEcho: false,
      });
      expect(echoFeedbackNode.gain.value).toBeCloseTo(0.5, 0.01);

      // Reset clears all Pro-FX wet buses, sends, filters, and echo LP frequency cleanly
      scFull.resetDeckDjFilters();
      expect(reverbWet?.gain.value).toBe(0);
      expect(echoFeedbackNode.gain.value).toBe(0);
      expect(echoLp.frequency.value).toBe(1850);
      const echoReturn = echoLp?.connectedTo.find((n) => n !== echoFeedbackNode && n.nodeKind === 'gain');
      expect(echoReturn?.gain.value).toBe(0);
    } finally {
      scFull.dispose();
      globalThis.window = prevWindow;
    }
  });

  test('djMixEngine & AutoMix decouple vocal safety for buildups, match half/double-time BPM, and drive expressive unmeasured mixes', () => {
    // 1) Vocal safety decoupling: firstLyricMs <= 2000 on buildup strategies keeps >= 4 beats & incomingHoldMs > 0
    const drillOut = makeTrack('drill-a', 'drill', 140, 0.78, '5A', { lastLyricMs: 162_000 });
    const trapIn = makeTrack('trap-b', 'trap', 141, 0.85, '5A', { firstLyricMs: 800 });
    const stutterPlan = computeSmartDjTransition(drillOut, trapIn);
    expect(stutterPlan.strategy).toBe('stutter_drop');
    expect(stutterPlan.durationMs).toBeGreaterThan(2500);
    expect(stutterPlan.durationMs).toBeGreaterThanOrEqual(4 * (60_000 / 140) - 5);
    expect(stutterPlan.setupDurationMs).toBeGreaterThan(2000);
    expect(stutterPlan.incomingHoldMs).toBeGreaterThan(0);
    expect(stutterPlan.vocalProtected).toBe(true);
    expect(stutterPlan.choreographyStyle).toBe('loop_roll_drop');
    expect(stutterPlan.fxHints?.loopRoll).toBe(true);
    expect(stutterPlan.phraseBars).toBe(8);

    const lowHouse = makeTrack('house-low', 'house', 124, 0.45, '8A', { lastLyricMs: 155_000 });
    const dropHouse = makeTrack('house-drop', 'house', 124, 0.82, '8A', { firstLyricMs: 900 });
    const liftPlan = computeSmartDjTransition(lowHouse, dropHouse);
    expect(liftPlan.strategy).toBe('breakdown_lift');
    expect(liftPlan.durationMs).toBeGreaterThanOrEqual(4 * (60_000 / 124) - 5);
    expect(liftPlan.incomingHoldMs).toBeGreaterThan(0);
    expect(liftPlan.vocalProtected).toBe(true);
    expect(liftPlan.choreographyStyle).toBe('fakeout_drop');
    expect(liftPlan.fxHints?.reverbWash).toBe(true);
    expect(liftPlan.phraseBars).toBe(16);

    // Tight vocal clash still protects with vocal_relay <= 2500ms & stem_vocal_relay choreography
    const popOut = makeTrack('pop-a', 'pop', 120, 0.65, '8A');
    const popEarlyVocal = makeTrack('pop-b', 'pop', 120, 0.65, '8A', { firstLyricMs: 800 });
    const tightRelay = computeSmartDjTransition(popOut, popEarlyVocal);
    expect(tightRelay.strategy).toBe('vocal_relay');
    expect(tightRelay.durationMs).toBeLessThanOrEqual(2500);
    expect(tightRelay.vocalProtected).toBe(true);
    expect(tightRelay.choreographyStyle).toBe('stem_vocal_relay');
    expect(tightRelay.fxHints?.vocalIsolate).toBe(true);
    expect(tightRelay.fxHints?.midCarve).toBe(true);

    // 2) Half/double-time BPM ratio detection (~70 vs ~140)
    const halfToDouble = computeBeatmatchRate(70, 140);
    expect(halfToDouble.tempoLocked).toBe(true);
    expect(halfToDouble.rateIncoming).toBe(1);
    expect(halfToDouble.isHalfDouble).toBe(true);
    expect(halfToDouble.tempoRatioMode).toBe('1:2');

    const doubleToHalf = computeBeatmatchRate(142, 70);
    expect(doubleToHalf.tempoLocked).toBe(true);
    expect(doubleToHalf.isHalfDouble).toBe(true);
    expect(doubleToHalf.tempoRatioMode).toBe('2:1');
    expect(doubleToHalf.rateIncoming).toBeGreaterThan(1);
    expect(doubleToHalf.rateIncoming).toBeLessThanOrEqual(1.04);

    const nearHalfDouble = computeBeatmatchRate(70, 136);
    expect(nearHalfDouble.tempoLocked).toBe(true);
    expect(nearHalfDouble.isHalfDouble).toBe(true);
    expect(nearHalfDouble.tempoRatioMode).toBe('1:2');

    const oneToOne = computeBeatmatchRate(120, 122);
    expect(oneToOne.isHalfDouble).toBe(false);
    expect(oneToOne.tempoRatioMode).toBe('1:1');

    const halfBridge = computeSmartDjTransition(
      makeTrack('half-a', 'pop', 72, 0.52),
      makeTrack('half-b', 'pop', 144, 0.62)
    );
    expect(halfBridge.strategy).toBe('half_double_time');
    expect(halfBridge.tempoRatioMode).toBe('1:2');
    expect(halfBridge.choreographyStyle).toBe('half_time_bridge');

    // 3) Unmeasured expressive selection when volumeOnly === false vs continuity when volumeOnly === true
    const unmeasuredPartyA = makeTrack('party-a', 'pop', undefined, undefined, undefined, { vibeTag: 'party' });
    const unmeasuredPartyB = makeTrack('party-b', 'pop', undefined, undefined, undefined, { vibeTag: 'party' });
    const unmeasuredDubA = makeTrack('dub-a', 'reggae', undefined, 0.55);
    const unmeasuredDubB = makeTrack('dub-b', 'dub', undefined, 0.6);
    const unmeasuredLiftA = makeTrack('lift-a', 'pop', undefined, 0.35);
    const unmeasuredLiftB = makeTrack('lift-b', 'pop', undefined, 0.85);

    const partyExpressive = computeSmartDjTransition(unmeasuredPartyA, unmeasuredPartyB);
    expect(partyExpressive.strategy).toBe('filter_echo_wash');
    expect(partyExpressive.choreographyStyle).toBe('echo_reverb_freeze');
    expect(partyExpressive.fxHints?.reverbWash).toBe(true);
    expect(partyExpressive.fxHints?.echoFreeze).toBe(true);

    const dubExpressive = computeSmartDjTransition(unmeasuredDubA, unmeasuredDubB);
    expect(dubExpressive.strategy).toBe('dub_bridge');
    expect(dubExpressive.choreographyStyle).toBe('echo_reverb_freeze');

    const liftExpressive = computeSmartDjTransition(unmeasuredLiftA, unmeasuredLiftB);
    expect(liftExpressive.strategy).toBe('breakdown_lift');
    expect(liftExpressive.choreographyStyle).toBe('fakeout_drop');

    // volumeOnly === true strictly yields continuity without FX choreography
    for (const [a, b] of [
      [unmeasuredPartyA, unmeasuredPartyB],
      [unmeasuredDubA, unmeasuredDubB],
      [unmeasuredLiftA, unmeasuredLiftB],
    ]) {
      const volOnly = computeSmartDjTransition(a, b, { evidence: { volumeOnly: true } });
      expect(volOnly.strategy).toBe('continuity');
      expect(volOnly.choreographyStyle).toBe(undefined);
      expect(volOnly.fxHints).toBe(undefined);
    }

    // Direct AutoMix check: completely opaque zero-cue unmeasured pair stays on continuity
    const opaque = chooseAutoMix({
      family: 'pop_melodic',
      tags: '',
      matched: false,
      measured: false,
      halfTime: false,
      harmony: 0.68,
      crossGenre: false,
      volumeOnly: false,
    });
    expect(opaque.strategy).toBe('continuity');

    // Manual cut_in_fade_out / percussive_handoff maps to vinyl_brake choreography & hint
    const cutPlan = computeSmartDjTransition(
      makeTrack('cut-a', 'house', 124, 0.78),
      makeTrack('cut-b', 'house', 124, 0.75),
      { preset: 'cut_in_fade_out' }
    );
    expect(cutPlan.strategy).toBe('percussive_handoff');
    expect(cutPlan.choreographyStyle).toBe('vinyl_brake');
    expect(cutPlan.fxHints?.vinylBrake).toBe(true);

    // liveMix planner preserves expressive unmeasured selection when volumeOnly === false
    const plan = createLiveMixPlanner();
    const planned = plan(unmeasuredPartyA, unmeasuredPartyB, 180_000, { queueRevision: 1, lyrics: [] }, false);
    expect(planned.strategy).toBe('filter_echo_wash');
    expect(plan(unmeasuredPartyA, unmeasuredPartyB, 180_000, { queueRevision: 1, lyrics: [] }, true).strategy).toBe('continuity');
  });

  test('StrategyDspEvaluator, liveMix & FlowVisualDirector execute multi-stage Pro-DJ choreography while dry strategies keep echoReturnGain === 0', () => {
    const timing = { durationMs: 8000, outgoingBpm: 120, beatOffsetMs: 0 };
    const atBeat = (strategy, beat, extra = {}) => {
      const opts = { ...timing, ...extra };
      const beats = opts.durationMs / (60_000 / opts.outgoingBpm);
      const impact = getStrategyImpactProgress(strategy, opts);
      return evaluateStrategyDspFrame(strategy, impact + beat / beats, opts);
    };

    // 1) Stutter drop: loop_roll subdivides beats (2 -> 0.5 -> 0.125), fakeout dips gain, impact slams bass, tail freezes echo/reverb
    const rollEarly = atBeat('stutter_drop', -3.6);
    const rollMid = atBeat('stutter_drop', -2.2);
    const rollFast = atBeat('stutter_drop', -0.6);
    const fakeoutDip = atBeat('stutter_drop', -0.2);
    const impactHit = atBeat('stutter_drop', 0.1);
    const tailWash = atBeat('stutter_drop', 1.0);

    expect(rollEarly.stageName).toBe('loop_roll');
    expect(rollEarly.outgoing.stutterSubdivision).toBe(2);
    expect(rollMid.outgoing.stutterSubdivision).toBe(0.5);
    expect(rollFast.stageName).toBe('loop_roll');
    expect(rollFast.outgoing.stutterSubdivision).toBe(0.125);
    expect(rollFast.outgoing.stutterWet).toBeGreaterThan(0.4);
    expect(rollFast.outgoing.drive).toBeGreaterThan(0.4);

    expect(fakeoutDip.stageName).toBe('fakeout');
    expect(fakeoutDip.outgoing.gain).toBeLessThan(rollEarly.outgoing.gain);

    expect(impactHit.stageName).toBe('impact');
    expect(impactHit.incoming.bassGainDb).toBe(0);
    expect(impactHit.incoming.paramRampSec).toBe(0.004);
    expect(impactHit.incoming.gain).toBeGreaterThan(0.8);

    expect(tailWash.stageName).toBe('tail');
    expect(tailWash.outgoing.freezeEcho).toBe(true);
    expect(tailWash.outgoing.echoFeedback).toBeGreaterThanOrEqual(0.86);
    expect(tailWash.outgoing.reverbSend).toBeGreaterThan(0);
    expect(tailWash.outgoing.reverbReturnGain).toBeGreaterThan(0);
    expect(tailWash.outgoing.echoReturnGain).toBeGreaterThan(0);

    // 2) Vinyl brake modulates outgoingTapeRate inside the brake window and restores to 1 after release
    const brakeOpts = { choreographyStyle: 'vinyl_brake', fxHints: { vinylBrake: true } };
    expect(atBeat('drop_handover', -2, brakeOpts).outgoingTapeRate).toBe(1);
    const braking = atBeat('drop_handover', -0.4, brakeOpts);
    expect(braking.stageName).toBe('fakeout');
    expect(braking.outgoingTapeRate).toBeLessThan(0.98);
    expect(atBeat('drop_handover', 0, brakeOpts).outgoingTapeRate).toBe(0.28);
    expect(atBeat('drop_handover', 1, brakeOpts).outgoingTapeRate).toBe(1);

    // 3) Vocal relay applies reciprocal vocalIsolate + midCarve across vocal_layer before flipping
    const relayPre = atBeat('vocal_relay', -1, { durationMs: 4000 });
    const relayPost = atBeat('vocal_relay', 0.5, { durationMs: 4000 });
    expect(relayPre.stageName).toBe('vocal_layer');
    expect(relayPre.outgoing.vocalIsolate).toBeGreaterThan(0.7);
    expect(relayPre.incoming.midCarve).toBeGreaterThan(0.7);
    expect(relayPost.outgoing.midCarve).toBeGreaterThan(relayPost.incoming.midCarve);

    // 4) Echo/reverb freeze wash sweeps echoFilterHz down and never leaks shared bus returns onto incoming
    const washEarly = evaluateStrategyDspFrame('filter_echo_wash', 0.25, timing);
    const washLate = evaluateStrategyDspFrame('filter_echo_wash', 0.72, timing);
    expect(washEarly.outgoing.echoFilterHz).toBeGreaterThan(washLate.outgoing.echoFilterHz);
    expect(washLate.stageName).toBe('tail');
    expect(washLate.outgoing.freezeEcho).toBe(true);
    expect(washLate.outgoing.reverbSend).toBeGreaterThan(0);
    expect(washLate.outgoing.reverbReturnGain).toBeGreaterThan(0);
    expect(washLate.incoming.echoReturnGain).toBe(undefined);
    expect(washLate.incoming.reverbReturnGain).toBe(undefined);

    // 5) Dry bass/cutoff strategies strictly keep echoReturnGain === 0 across the entire overlap
    const dryStrategies = [
      'velvet_blend',
      'breakdown_lift',
      'sidechain_pulse',
      'bass_exchange',
      'rhythm_lock',
      'half_double_time',
      'harmonic_bridge',
      'vocal_relay',
      'continuity',
      'energy_reset',
    ];
    for (const strategy of dryStrategies) {
      for (const p of [0, 0.25, 0.5, 0.75, 1]) {
        expect(evaluateStrategyDspFrame(strategy, p, timing).outgoing.echoReturnGain).toBe(0);
      }
    }
    const liftBuild = atBeat('breakdown_lift', -1);
    expect(liftBuild.outgoing.reverbSend).toBeGreaterThan(0);
    expect(liftBuild.outgoing.reverbReturnGain).toBeGreaterThan(0);
    expect(liftBuild.outgoing.echoReturnGain).toBe(0);

    // 6) liveMix forwards Pro-DJ metadata, proportionally rescales late overlaps, and enriches liveMixTelemetry
    const summary = computeSmartDjTransition(
      makeTrack('br-a', 'house', 120, 0.78, '8A', { lastLyricMs: 162_000 }),
      makeTrack('br-b', 'house', 120, 0.75, '8A', { firstLyricMs: 900 }),
      { preset: 'cut_in_fade_out' }
    );
    const liveSummary = { ...summary, incomingHoldMs: 4000, setupDurationMs: 6000, vocalProtected: true, durationMs: 8000 };
    const mix = {
      plan: { strategy: 'drop_handover', headroomDb: -1.5, durationMs: 8000, cueOutMs: 172_000, cueInMs: 0, rateIncoming: 1 },
      summary: liveSummary,
      startTimeMs: 172_000,
      durationMs: 8000,
      cueInMs: 0,
      cueOutMs: 172_000,
      rateIncoming: 1,
    };
    updateLiveMix(mix, liveSummary, 4000);
    expect(mix.summary.incomingHoldMs).toBe(2000);
    expect(mix.summary.setupDurationMs).toBe(3000);

    const earlyLive = evaluateLiveMixFrame(mix, 0.25);
    expect(earlyLive.incoming.gain).toBeLessThan(0.05);
    const brakeLive = evaluateLiveMixFrame(mix, getStrategyImpactProgress(mix.plan.strategy, { durationMs: 4000, outgoingBpm: 120 }));
    expect(brakeLive.outgoingTapeRate).toBeLessThan(0.98);

    const stutterMix = {
      ...mix,
      plan: { ...mix.plan, strategy: 'stutter_drop', durationMs: 8000 },
      summary: { ...summary, strategy: 'stutter_drop', choreographyStyle: 'loop_roll_drop', durationMs: 8000, incomingHoldMs: 0 },
      durationMs: 8000,
    };
    const stutterLive = evaluateLiveMixFrame(stutterMix, 0.65);
    const tel = liveMixTelemetry(stutterMix, stutterLive, 176_000, 3200);
    expect(tel.frame.stageName).toBe(stutterLive.stageName);
    expect(tel.frame.outgoingTapeRate).toBe(stutterLive.outgoingTapeRate);
    expect(tel.frame.reverbSend).toBe(stutterLive.outgoing.reverbSend);
    expect(tel.frame.stutterWet).toBe(stutterLive.outgoing.stutterWet);

    // 7) FlowVisualDirector responds to Pro-DJ stageName/FX cues while preserving monotonic blend and reduced-motion safety
    const vis = (progress, dspFrame, reduced = false) =>
      evaluateVisualEnvelope({
        phase: 'blending',
        depart: 1,
        blend: progress,
        arrive: 0,
        intensityScalar: 1,
        prefersReducedMotion: reduced,
        plan: { strategy: 'stutter_drop', ...timing },
        frame: {
          outgoingGain: dspFrame.outgoing.gain,
          incomingGain: dspFrame.incoming.gain,
          impactProgress: dspFrame.impactProgress,
          echoSend: dspFrame.outgoing.echoSend ?? 0,
          outgoingPositionMs: progress * 8000,
          incomingPositionMs: progress * 8000,
          stageName: dspFrame.stageName,
          outgoingTapeRate: dspFrame.outgoingTapeRate,
          reverbSend: dspFrame.outgoing.reverbSend ?? 0,
          stutterWet: dspFrame.outgoing.stutterWet ?? 0,
        },
      });

    const visFakeout = vis(fakeoutDip.progress, fakeoutDip);
    const visImpact = vis(impactHit.progress, impactHit);
    expect(visFakeout.accent).toBeLessThan(visImpact.accent);
    expect(vis(impactHit.progress, impactHit, true).accent).toBe(0);

    let prevBlend = 0;
    for (let i = 0; i <= 40; i++) {
      const p = i / 40;
      const dsp = evaluateStrategyDspFrame('stutter_drop', p, timing);
      const envFrame = vis(p, dsp);
      expect(envFrame.blend).toBeGreaterThanOrEqual(prevBlend);
      expect(envFrame.blend).toBeLessThanOrEqual(1);
      expect(envFrame.accent).toBeGreaterThanOrEqual(0);
      expect(envFrame.accent).toBeLessThanOrEqual(1);
      prevBlend = envFrame.blend;
    }
    expect(prevBlend).toBe(1);
  });

  test('AudioController & YouTubeMusicPlayer reset preservesPitch/playbackRate on handover/cancel/stop and run lookahead cue probing', () => {
    const audioControllerSrc = fs.readFileSync(path.resolve('src/components/player/AudioController.tsx'), 'utf8').replace(/\r\n/g, '\n');
    const ytPlayerSrc = fs.readFileSync(path.resolve('src/components/player/YouTubeMusicPlayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

    // AudioController contracts: preservesPitch = true & playbackRate = 1 reset on stop/cancel/handover
    expect(audioControllerSrc).toContain('if (\'preservesPitch\' in media) media.preservesPitch = preserve');
    expect(audioControllerSrc).toContain('if (audio.playbackRate !== 1) audio.playbackRate = 1');
    expect(audioControllerSrc).toContain('const stopAndClearDeck = useCallback((el: HTMLAudioElement | null | undefined) => {\n    if (!el) return;\n    resetDeckPlaybackRate(el);');
    expect(audioControllerSrc).toContain('const cancelActiveCrossfade = useCallback(() => {');
    expect(audioControllerSrc).toMatch(/cancelActiveCrossfade[\s\S]*resetDeckPlaybackRate\(soundCore\.getDeckElement\('A'\)\);[\s\S]*resetDeckPlaybackRate\(soundCore\.getDeckElement\('B'\)\);/);
    expect(audioControllerSrc).toMatch(/commitCrossfadeHandover[\s\S]*resetDeckPlaybackRate\(standbyEl\);[\s\S]*resetDeckPlaybackRate\(outgoingEl\);/);
    expect(audioControllerSrc).toContain('setMediaPreservesPitch(outgoingEl, false)');
    expect(audioControllerSrc).toContain('brakeElapsedOffsetMs');
    expect(audioControllerSrc).toContain('holdMs > 0 || activeCf.summary.vocalProtected');
    // Lookahead cue probing including compressed JioSaavn fallback resolution for tracks.monochrome.st
    expect(audioControllerSrc).toContain("const shouldResolveNext = nextSrc.startsWith('https://tracks.monochrome.st') && Boolean(next.title);");
    expect(audioControllerSrc).toContain('findExactJioSaavnFallback(');
    expect(audioControllerSrc).toContain('scheduleSessionLookahead(');

    // YouTubeMusicPlayer contracts: preservesPitch = true & playbackRate = 1 reset on stop/cancel/handover, no tape-rate on yt-embed
    expect(ytPlayerSrc).toContain("if ('preservesPitch' in media) media.preservesPitch = preserve");
    expect(ytPlayerSrc).toContain('if (audio.playbackRate !== 1) audio.playbackRate = 1');
    expect(ytPlayerSrc).toMatch(/stopAndClearDeck[\s\S]*resetDeckPlaybackRate\(audio\);/);
    expect(ytPlayerSrc).toMatch(/cancelActiveCrossfade[\s\S]*resetDeckPlaybackRate\(getDeckAudio\('A'\)\);[\s\S]*resetDeckPlaybackRate\(getDeckAudio\('B'\)\);/);
    expect(ytPlayerSrc).toMatch(/commitCrossfadeHandoverRef\.current[\s\S]*resetDeckPlaybackRate\(getDeckAudio\(incomingSlot\)\);[\s\S]*resetDeckPlaybackRate\(getDeckAudio\(outgoingSlot\)\);/);
    expect(ytPlayerSrc).toContain("const outgoingEl = outDeck.transport !== 'yt-embed' ? getDeckAudio(cf.outgoingSlot) : null;");
    expect(ytPlayerSrc).toContain('setPreservesPitch(outgoingEl, false)');
    expect(ytPlayerSrc).toContain('holdMs > 0 || cf.summary.vocalProtected');
    // Non-blocking HLS & progressive lookahead cue probing
    expect(ytPlayerSrc).toContain('async function probeHlsCuesForTrack(');
    expect(ytPlayerSrc).toContain('triggerDeckCueLookahead');
    expect(ytPlayerSrc).toContain('scheduleSessionLookahead(');
    // Mid-track execution is not blocked to final 40s in YouTubeMusicPlayer
    expect(ytPlayerSrc).not.toContain('remainingMs <= 40_000 &&');
  });

  test('Continuous DJ set window mixes 6-minute tracks mid-song with full 8-bar transitions and lyric phrase-break snapping', () => {
    // 1) 6-minute (360s) Hindi/Pop 96 BPM tracks mix seamlessly in ~1:45-2:45 with full 8-bar (20s) transitions
    const sixMinA = makeTrack('six-a', 'bollywood', 96, 0.72, '8A', {
      durationMs: 360_000,
      lastLyricMs: 355_000,
    });
    const sixMinB = makeTrack('six-b', 'bollywood', 97, 0.75, '8A', {
      durationMs: 240_000,
    });
    const longPlan = computeSmartDjTransition(sixMinA, sixMinB);
    expect(longPlan.cueOutMs).toBeGreaterThanOrEqual(78_000);
    expect(longPlan.cueOutMs).toBeLessThanOrEqual(120_000);
    expect(longPlan.durationMs).toBeGreaterThanOrEqual(15_000);
    expect(longPlan.effectiveBars).toBe(8);

    // 2) Live mixer snaps cueOutMs onto clean instrumental gaps inside active intensity window
    const planner = createLiveMixPlanner();
    const threeMinHouseA = makeTrack('gap-a', 'house', 120, 0.75, '8A', { durationMs: 200_000 });
    const threeMinHouseB = makeTrack('gap-b', 'house', 120, 0.78, '8A', { durationMs: 200_000 });
    const withPhraseGap = planner(threeMinHouseA, threeMinHouseB, 200_000, {
      queueRevision: 9,
      currentTimeMs: 12_000,
      djMixIntensity: 'heavy',
      lyrics: [
        { text: 'Chorus ending now', timeMs: 96_000 },
        { text: 'Second verse starts after instrumental', timeMs: 106_000 },
        { text: 'Second verse bar two', timeMs: 110_000 },
        { text: 'Second verse bar three', timeMs: 114_000 },
        { text: 'Second verse bar four', timeMs: 118_000 },
        { text: 'Bridge continues', timeMs: 122_000 },
        { text: 'Outro line near end', timeMs: 196_000 },
      ],
    });
    expect(withPhraseGap.cueOutMs).toBeGreaterThanOrEqual(96_000);
    expect(withPhraseGap.cueOutMs).toBeLessThanOrEqual(106_000);
    expect(withPhraseGap.durationMs).toBeGreaterThanOrEqual(10_000);
  });

  test('Protects repeated hooks/choruses, skips slow beatless intros to the drop, rescues slow starts via bass-swap, and executes meaningful word-match cuts', async () => {
    // 1) Chorus / Hook protection: pre-hook pause at 89s must NOT chop incoming hook (94s-112s); exit picks post-hook pause at ~112s
    const chorusLyrics = [
      { text: 'First verse opening', timeMs: 20_000 },
      { text: 'Shine bright under the city lights', timeMs: 48_000 },
      { text: 'Dance all night till we touch the sky', timeMs: 53_000 },
      { text: 'Hold this moment in our hands', timeMs: 58_000 },
      { text: 'Second verse slows down', timeMs: 74_000 },
      { text: 'Waiting for the pre-hook breather', timeMs: 85_000 },
      // 6s breather right before Chorus 2 -> must NOT cut right before the hook drops
      { text: 'Shine bright under the city lights', timeMs: 94_000 },
      { text: 'Dance all night till we touch the sky', timeMs: 99_000 },
      { text: 'Hold this moment in our hands', timeMs: 109_000 },
      // Clean post-hook pause after Chorus 2 finishes (~112s -> 119s)
      { text: 'Final bridge winding down', timeMs: 120_000 },
      { text: 'Final bridge last words', timeMs: 124_000 },
      { text: 'Outro fade', timeMs: 190_000 },
    ];
    const hookStruct = analyzeOutgoingLyricStructure(chorusLyrics, 200_000);
    expect(hookStruct.hookWindows.length).toBeGreaterThanOrEqual(2);
    expect(hookStruct.protectedZones.some((z) => z.startMs <= 89_000 && z.endMs >= 108_000)).toBe(true);
    expect(hookStruct.postHookBreaksMs.some((ms) => ms >= 111_000 && ms <= 118_000)).toBe(true);

    const planner = createLiveMixPlanner();
    const songA = makeTrack('hook-a', 'pop', 120, 0.78, '8A', { durationMs: 200_000 });
    const songB = makeTrack('hook-b', 'pop', 120, 0.76, '8A', { durationMs: 200_000 });
    const hookSafePlan = planner(songA, songB, 200_000, {
      queueRevision: 10,
      currentTimeMs: 30_000,
      lyrics: chorusLyrics,
    });
    expect(hookSafePlan.cueOutMs).toBeGreaterThanOrEqual(110_500);
    expect(hookSafePlan.cueOutMs).toBeLessThanOrEqual(120_000);

    // 2) Slow beatless opening ("moment" detector): 18s of soft high chord without bass, then full 80Hz bass drop
    const sr = 8000;
    const totalSec = 32;
    const slowIntroPcm = new Float32Array(sr * totalSec);
    for (let i = 0; i < slowIntroPcm.length; i++) {
      const sec = i / sr;
      if (sec < 18) {
        // Audible soft chord at 880Hz (~0.18 amp, zero bass)
        slowIntroPcm[i] = 0.18 * Math.sin((2 * Math.PI * 880 * i) / sr);
      } else {
        // Real beat/bass drop enters at 18s (~0.45 amp with strong 75Hz kick/sub)
        slowIntroPcm[i] =
          0.32 * Math.sin((2 * Math.PI * 75 * i) / sr) +
          0.25 * Math.sin((2 * Math.PI * 440 * i) / sr);
      }
    }
    const introMoment = analyzeDecodedPcmCues('slow-moment', slowIntroPcm, sr, totalSec, 'intro');
    expect(introMoment.cueOffsetMs).toBeGreaterThanOrEqual(15_000);
    expect(introMoment.cueOffsetMs).toBeLessThanOrEqual(21_000);

    // 3) Slow-intro rescue when incoming still enters soft at 0ms: hold outgoing groove via bass_exchange / wash
    const highOut = makeTrack('high-out', 'pop', 122, 0.80, '8A', { durationMs: 200_000 });
    const softIn = makeTrack('soft-in', 'pop', 122, 0.36, '8A', { durationMs: 200_000 });
    const matchedRescue = computeSmartDjTransition(highOut, softIn, {
      incomingCues: { source: 'decoded', introCueMs: 0, introEnergy: 0.35, introBassEnergy: 0.22, midWave: [], bassWave: [] },
    });
    expect(matchedRescue.strategy).toBe('bass_exchange');

    const unmatchedSoftIn = makeTrack('soft-unmatched', 'pop', 102, 0.36, '4A', { durationMs: 200_000 });
    const washRescue = computeSmartDjTransition(highOut, unmatchedSoftIn, {
      incomingCues: { source: 'decoded', introCueMs: 0, introEnergy: 0.35, introBassEnergy: 0.22, midWave: [], bassWave: [] },
    });
    expect(washRescue.strategy).toBe('filter_echo_wash');

    // 4) Meaningful word-match bridge vs stopword rejection
    const outWordLyrics = [
      { text: 'Walking through the empty street', timeMs: 88_000 },
      { text: 'Wait until the midnight thunder', timeMs: 102_000 },
      { text: 'Nothing left to say anymore', timeMs: 112_000 },
    ];
    const inWordLyrics = [
      { text: 'Softly breathing in the dark', timeMs: 5_000 },
      { text: 'Chasing every midnight thunder', timeMs: 18_000 },
    ];
    const meaningfulMatch = findMeaningfulWordBridge({
      outgoingLyrics: outWordLyrics,
      incomingLyrics: inWordLyrics,
      minOutMs: 78_000,
      maxOutMs: 120_000,
      maxInMs: 38_000,
      protectedZones: [],
      preferredOutMs: 104_000,
    });
    expect(Boolean(meaningfulMatch)).toBe(true);
    if (!meaningfulMatch) throw new Error('Expected meaningful word bridge');
    expect(['midnight', 'thunder']).toContain(meaningfulMatch.word);
    expect(meaningfulMatch.cueOutMs).toBeGreaterThanOrEqual(102_000);
    expect(meaningfulMatch.cueOutMs).toBeLessThanOrEqual(106_000);
    expect(meaningfulMatch.cueInMs).toBeGreaterThanOrEqual(17_000);
    expect(meaningfulMatch.cueInMs).toBeLessThanOrEqual(18_000);

    // Stopword-only overlap ("with", "your", "just") must NOT force a fake word cut
    const junkMatch = findMeaningfulWordBridge({
      outgoingLyrics: [{ text: 'Just with your own time right now', timeMs: 102_000 }],
      incomingLyrics: [{ text: 'Right now with your time just go', timeMs: 12_000 }],
      minOutMs: 78_000,
      maxOutMs: 120_000,
      maxInMs: 38_000,
      protectedZones: [],
    });
    expect(junkMatch).toBe(null);

    // Verify async createLiveMixPlanner resolves incoming lyrics & wires word bridge into summary
    const lyricPlanner = createLiveMixPlanner(async () => ({
      source: 'lrclib-synced',
      synced: inWordLyrics,
      introOffsetMs: 0,
    }));
    lyricPlanner(songA, songB, 200_000, { queueRevision: 15, currentTimeMs: 40_000, lyrics: outWordLyrics });
    await new Promise((r) => setTimeout(r, 10));
    const bridged = lyricPlanner(songA, songB, 200_000, { queueRevision: 15, currentTimeMs: 41_000, lyrics: outWordLyrics });
    expect(bridged.cueOutMs).toBeGreaterThanOrEqual(101_500);
    expect(bridged.cueOutMs).toBeLessThanOrEqual(106_000);
    expect(bridged.cueInMs).toBeGreaterThanOrEqual(17_000);
    expect(bridged.strategyReason.toLowerCase()).toContain('word');
  });

  test('DJ Mix defaults off (not always on), toggles cleanly via store, and enforces Crossfade / Light / Heavy durations', () => {
    const store = usePlayerStore.getState();
    store.setDjMixEnabled(false);
    expect(usePlayerStore.getState().djMixEnabled).toBe(false);
    store.toggleDjMixEnabled();
    expect(usePlayerStore.getState().djMixEnabled).toBe(true);
    store.setDjMixIntensity('crossfade');
    expect(usePlayerStore.getState().djMixIntensity).toBe('crossfade');
    store.setDjMixIntensity('light');
    expect(usePlayerStore.getState().djMixIntensity).toBe('light');
    store.setDjMixIntensity('heavy');
    expect(usePlayerStore.getState().djMixIntensity).toBe('heavy');
    store.setDjMixEnabled(false);

    const longTrackA = makeTrack('int-a', 'pop', 108, 0.72, '8A', { durationMs: 360_000 });
    const longTrackB = makeTrack('int-b', 'pop', 109, 0.74, '8A', { durationMs: 240_000 });

    // Crossfade: 9-12s on both sides at the end of the track
    const cfPlan = computeSmartDjTransition(longTrackA, longTrackB, { intensity: 'crossfade' });
    expect(cfPlan.mixIntensity).toBe('crossfade');
    expect(cfPlan.durationMs).toBeGreaterThanOrEqual(9_000);
    expect(cfPlan.durationMs).toBeLessThanOrEqual(12_000);
    expect(cfPlan.cueOutMs).toBe(360_000 - cfPlan.durationMs);
    expect(cfPlan.cueInMs).toBe(0);

    // Light Mix: exits cleanly inside the last ~1 min
    const lightPlan = computeSmartDjTransition(longTrackA, longTrackB, { intensity: 'light' });
    expect(lightPlan.mixIntensity).toBe('light');
    expect(lightPlan.cueOutMs).toBeGreaterThanOrEqual(295_000);
    expect(lightPlan.cueOutMs).toBeLessThanOrEqual(350_000);
    expect(lightPlan.durationMs).toBeGreaterThanOrEqual(8_000);
    expect(lightPlan.durationMs).toBeLessThanOrEqual(18_000);

    // Heavy Mix: mixes anywhere optimal up to 2 min (120s) max
    const heavyPlan = computeSmartDjTransition(longTrackA, longTrackB, { intensity: 'heavy' });
    expect(heavyPlan.mixIntensity).toBe('heavy');
    expect(heavyPlan.cueOutMs).toBeGreaterThanOrEqual(75_000);
    expect(heavyPlan.cueOutMs).toBeLessThanOrEqual(120_000);
    expect(heavyPlan.durationMs).toBeGreaterThanOrEqual(15_000);

    const storeSrc = fs.readFileSync(path.resolve('src/stores/usePlayerStore.ts'), 'utf8');
    expect(storeSrc).toContain('djMixEnabled: false');
    expect(storeSrc).toContain('setDjMixIntensity');

    const audioControllerSrc = fs.readFileSync(path.resolve('src/components/player/AudioController.tsx'), 'utf8');
    const ytPlayerSrc = fs.readFileSync(path.resolve('src/components/player/YouTubeMusicPlayer.tsx'), 'utf8');
    expect(audioControllerSrc).toContain('!playerState.djMixEnabled');
    expect(audioControllerSrc).toContain('playerState.djMixEnabled &&');
    expect(audioControllerSrc).toContain('standbyEl.readyState >= 2 && !standbyEl.seeking');
    expect(audioControllerSrc).toContain('pastCueFallback && standbyEl.readyState >= 1');
    expect(ytPlayerSrc).toContain('!store.djMixEnabled');
    expect(ytPlayerSrc).toContain('store.djMixEnabled &&');
    expect(ytPlayerSrc).toContain('inAudio.readyState >= 2 && !inAudio.seeking');
    expect(ytPlayerSrc).toContain('pastCueFallback && inAudio.readyState >= 1');
    expect(ytPlayerSrc).toContain('startPosition: opts.startSec > 0.2 ? opts.startSec : -1');
  });
});
