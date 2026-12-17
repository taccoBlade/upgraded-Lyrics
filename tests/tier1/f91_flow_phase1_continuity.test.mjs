import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  DEFAULT_FLOW_PRESET,
  DjPlanningClock,
  DualDeckEngine,
  computeEqualPowerGainPair,
  generateEqualPowerCurves,
  validateTransitionPlan,
} from '../../src/engine/flow/index.ts';
import { SoundCore } from '../../src/engine/sound/SoundCore.ts';
import { usePlayerStore } from '../../src/stores/usePlayerStore.ts';
import { resolveLiveCrossfadeDurationMs } from '../../src/components/player/AudioController.tsx';
import { createM8MockWebAudioEnvironment, createMockMediaElement } from '../helpers/sound-mocks.mjs';

function createMockDeck(id, supportsPCM = true) {
  let loadShouldFail = false;
  return {
    id,
    gain: 0,
    rate: 1,
    trackId: null,
    isPlaying: false,
    currentTimeMs: 0,
    supportsPCM,
    setLoadFail(v) {
      loadShouldFail = v;
    },
    async loadTrack(trackId, startMs) {
      if (loadShouldFail) return false;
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
  };
}

function makePlan(overrides = {}) {
  const now = Date.now();
  return {
    planId: `plan-${Math.random().toString(36).slice(2, 8)}`,
    queueRevision: 1,
    outgoingDeckId: 'deckA',
    incomingDeckId: 'deckB',
    outgoingTrackId: 'track-1',
    incomingTrackId: 'track-2',
    strategy: 'dissolve',
    cueOutMs: 174_000,
    cueInMs: 0,
    durationMs: 6_000,
    rateOutgoing: 1,
    rateIncoming: 1,
    lyricOwnership: 'outgoing',
    artworkOwnership: 'outgoing',
    headroomDb: -1,
    confidence: 0.9,
    fallbackStrategy: 'energy_reset',
    createdAtMs: now,
    expiresAtMs: now + 30_000,
    configVersion: DEFAULT_FLOW_PRESET.configVersion,
    ...overrides,
  };
}

suite('Tier 1 (F91): FLOW Phase 1 Shared Dual-Deck Continuity & State Machine', () => {
  test('Transition checks are independent of refresh rate and react to backward seeks, track and queue changes', () => {
    for (const fps of [60, 120]) {
      const clock = new DjPlanningClock();
      let planned = 0;
      for (let i = 0; i < fps * 5; i++) {
        if (clock.shouldPlan('a', 4, i * 1000 / fps)) planned++;
      }
      expect(planned).toBe(10);
      expect(clock.shouldPlan('a', 4, 4490)).toBe(true);
      expect(clock.shouldPlan('a', 5, 4491)).toBe(true);
      expect(clock.shouldPlan('b', 5, 4492)).toBe(true);
    }
  });

  test('Equal-power curves preserve constant power (gA^2 + gB^2 = 1) across 0..1', () => {
    const { outgoing, incoming } = generateEqualPowerCurves(64);
    expect(outgoing.length).toBe(64);
    expect(incoming.length).toBe(64);
    expect(Math.abs(outgoing[0] - 1)).toBeLessThan(1e-6);
    expect(Math.abs(incoming[0])).toBeLessThan(1e-6);
    expect(Math.abs(outgoing[63])).toBeLessThan(1e-6);
    expect(Math.abs(incoming[63] - 1)).toBeLessThan(1e-6);

    for (let i = 0; i < 64; i++) {
      const power = outgoing[i] * outgoing[i] + incoming[i] * incoming[i];
      expect(Math.abs(power - 1)).toBeLessThan(1e-5);
    }

    const mid = computeEqualPowerGainPair(0.5);
    expect(Math.abs(mid.outgoingGain - Math.SQRT1_2)).toBeLessThan(1e-6);
    expect(Math.abs(mid.incomingGain - Math.SQRT1_2)).toBeLessThan(1e-6);
  });

  test('TransitionPlan validation rejects out-of-bounds duration, stale revision, and expired plans', () => {
    const now = 1_000_000;
    expect(validateTransitionPlan(makePlan({ createdAtMs: now, expiresAtMs: now + 5000 }), 1, now).valid).toBe(true);
    expect(validateTransitionPlan(makePlan({ durationMs: DEFAULT_FLOW_PRESET.maxCrossfadeMs + 1, createdAtMs: now, expiresAtMs: now + 5000 }), 1, now).valid).toBe(false);
    expect(validateTransitionPlan(makePlan({ durationMs: -1, createdAtMs: now, expiresAtMs: now + 5000 }), 1, now).valid).toBe(false);
    expect(validateTransitionPlan(makePlan({ createdAtMs: now, expiresAtMs: now + 5000 }), 2, now).valid).toBe(false);
    expect(validateTransitionPlan(makePlan({ createdAtMs: now - 10_000, expiresAtMs: now - 1 }), 1, now).valid).toBe(false);
    expect(validateTransitionPlan(makePlan({ outgoingDeckId: 'deckA', incomingDeckId: 'deckA', createdAtMs: now, expiresAtMs: now + 5000 }), 1, now).valid).toBe(false);
  });

  test('100 consecutive dual-deck transitions complete with zero duplicate/orphaned decks', async () => {
    const deckA = createMockDeck('deckA', true);
    const deckB = createMockDeck('deckB', true);
    await deckA.loadTrack('track-0', 0);
    deckA.gain = 1;
    await deckA.play();

    const engine = new DualDeckEngine(deckA, deckB);
    let queueRev = 1;

    for (let i = 0; i < 100; i++) {
      const outgoing = engine.getActiveDeck();
      const incoming = engine.getStandbyDeck();
      const plan = makePlan({
        planId: `p-${i}`,
        queueRevision: queueRev,
        outgoingDeckId: outgoing.id,
        incomingDeckId: incoming.id,
        outgoingTrackId: `track-${i}`,
        incomingTrackId: `track-${i + 1}`,
        durationMs: i % 5 === 0 ? 0 : 4_000,
      });

      const armed = await engine.armTransition(plan, queueRev);
      expect(armed.ok).toBe(true);
      expect(engine.fsm.state).toBe('ARMED');

      const started = await engine.startExecution(queueRev);
      expect(started.ok).toBe(true);

      if (plan.durationMs > 0) {
        engine.stepCrossfade(2_000);
        // Simulate incoming deck advancing smoothly during overlap
        incoming.currentTimeMs = 2_000;
        engine.stepCrossfade(4_000);
      }

      const snap = engine.getSnapshot();
      expect(snap.lifecycleState).toBe('COMPLETED');
      expect(snap.activeDeckId).toBe(incoming.id);
      expect(snap.activeTrackId).toBe(`track-${i + 1}`);
      expect(snap.outgoingGain).toBe(1);
      expect(snap.incomingGain).toBe(0);
      expect(incoming.isPlaying).toBe(true);
      expect(outgoing.isPlaying).toBe(false);
      expect(outgoing.trackId).toBe(null);
      // Incoming deck continues from its actual playing position after promotion (no restart)
      if (plan.durationMs > 0) {
        expect(incoming.currentTimeMs).toBe(2_000);
      }
    }

    expect(engine.getSnapshot().completedTransitions).toBe(100);
    expect(engine.getSnapshot().fallbackCount).toBe(0);
  });

  test('Non-CORS source downgrades crossfade to clean cut without silencing playback', async () => {
    const deckA = createMockDeck('deckA', true);
    const deckB = createMockDeck('deckB', false); // Non-CORS source
    await deckA.loadTrack('t1', 0);
    deckA.gain = 1;
    await deckA.play();

    const engine = new DualDeckEngine(deckA, deckB);
    const plan = makePlan({ durationMs: 6_000, outgoingDeckId: 'deckA', incomingDeckId: 'deckB' });

    const armed = await engine.armTransition(plan, 1);
    expect(armed.ok).toBe(true);

    const started = await engine.startExecution(1);
    expect(started.ok).toBe(true);
    expect(engine.fsm.state).toBe('COMPLETED');
    expect(engine.getActiveDeck().id).toBe('deckB');
    expect(deckB.gain).toBe(1);
    expect(deckB.isPlaying).toBe(true);
    expect(deckA.isPlaying).toBe(false);
  });

  test('Interruption mid-overlap cancels cleanly and restores active deck gain & rate', async () => {
    const deckA = createMockDeck('deckA', true);
    const deckB = createMockDeck('deckB', true);
    await deckA.loadTrack('t1', 0);
    deckA.gain = 1;
    await deckA.play();

    const engine = new DualDeckEngine(deckA, deckB);
    const plan = makePlan({ durationMs: 8_000, rateIncoming: 1.03 });
    await engine.armTransition(plan, 1);
    await engine.startExecution(1);
    engine.stepCrossfade(3_000);

    engine.interrupt('seek');
    expect(engine.fsm.state).toBe('CANCELLED');
    expect(engine.fsm.lastInterruption).toBe('seek');
    expect(deckA.gain).toBe(1);
    expect(deckA.rate).toBe(1);
    expect(deckA.isPlaying).toBe(true);
    expect(deckB.gain).toBe(0);
    expect(deckB.isPlaying).toBe(false);
    expect(deckB.trackId).toBe(null);
  });

  test('Incoming load failure triggers FALLBACK and preserves outgoing playback', async () => {
    const deckA = createMockDeck('deckA', true);
    const deckB = createMockDeck('deckB', true);
    deckB.setLoadFail(true);
    await deckA.loadTrack('t1', 0);
    deckA.gain = 1;
    await deckA.play();

    const engine = new DualDeckEngine(deckA, deckB);
    const res = await engine.armTransition(makePlan(), 1);
    expect(res.ok).toBe(false);
    expect(engine.fsm.state).toBe('FALLBACK');
    expect(engine.getSnapshot().fallbackCount).toBe(1);
    expect(deckA.isPlaying).toBe(true);
    expect(deckA.gain).toBe(1);
  });

  test('SoundCore initializes dual-deck GainNodes and swaps active DSP slot cleanly', async () => {
    const core = new SoundCore();
    const deckA = createMockMediaElement();
    const deckB = createMockMediaElement();
    const nativeEl = createMockMediaElement();
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();

    await core.initialize(deckA, nativeEl, ctx, deckB);
    expect(core.state.isInitialized).toBe(true);
    expect(core.getDeckElement('A')).toBe(deckA);
    expect(core.getDeckElement('B')).toBe(deckB);

    await core.routeStream('/demo/a.mp3', true);
    expect(core.getActiveDspSlot()).toBe('A');
    expect(core.getActiveElement()).toBe(deckA);

    core.setDeckGains(0.6, 0.8);
    core.setActiveDspSlot('B');
    expect(core.getActiveDspSlot()).toBe('B');
    expect(core.getActiveElement()).toBe(deckB);
  });

  test('Seamless crossfade handover preserves incomingTimeMs without rewinding seekTarget to 0', () => {
    const prev = usePlayerStore.getState();
    const t1 = {
      id: 'demo:flow-a',
      title: 'Flow Track A',
      artist: 'Artist A',
      album: 'Test',
      albumArt: '',
      durationMs: 24_000,
      palette: ['#000', '#111', '#222', '#fff'],
      vibeTag: 'Test',
      provider: 'demo',
      audioSrc: '/demo/a.mp3',
    };
    const t2 = {
      ...t1,
      id: 'demo:flow-b',
      title: 'Flow Track B',
      audioSrc: '/demo/b.mp3',
    };

    try {
      const store = usePlayerStore.getState();
      store.clearQueue();
      store.playGatekeepTrack(t1);
      while (usePlayerStore.getState().repeatMode !== 'off') store.cycleRepeatMode();
      store.prevTrack();
      expect(usePlayerStore.getState().currentTrack.id).toBe(t1.id);
      expect(usePlayerStore.getState().queue.length).toBe(1);
      store.nextTrack();
      expect(usePlayerStore.getState().currentTrack.id).toBe(t1.id);
      expect(usePlayerStore.getState().isPlaying).toBe(false);
      expect(usePlayerStore.getState().queue.length).toBe(1);
      store.playGatekeepTrack(t1);
      store.addToQueue(t2);
      usePlayerStore.setState({
        currentTimeMs: 22_000,
        durationMs: 24_000,
      });

      usePlayerStore.getState().nextTrack({ seamlessHandover: true, incomingTimeMs: 4_350 });
      const afterHandover = usePlayerStore.getState();
      expect(afterHandover.currentTrack?.id).toBe('demo:flow-b');
      expect(afterHandover.currentTimeMs).toBe(4_350);
      expect(afterHandover.seekTarget).toBe(null);
      expect(afterHandover.isBuffering).toBe(false);

      usePlayerStore.getState().jumpToQueueIndex(0);
      usePlayerStore.getState().nextTrack();
      const afterSkip = usePlayerStore.getState();
      expect(afterSkip.currentTrack?.id).toBe('demo:flow-b');
      expect(afterSkip.currentTimeMs).toBe(0);
      expect(afterSkip.seekTarget).toBe(0);

      expect('toggleFlow' in afterSkip).toBe(false);
      expect('setIsFlowEnabled' in afterSkip).toBe(false);
    } finally {
      const store = usePlayerStore.getState();
      store.clearQueue();
      while (usePlayerStore.getState().repeatMode !== prev.repeatMode) store.cycleRepeatMode();
      for (const item of prev.queue) {
        store.addToQueue(item);
      }
      if (prev.queueIndex >= 0 && prev.queueIndex < prev.queue.length) {
        store.jumpToQueueIndex(prev.queueIndex);
      }
      usePlayerStore.setState({
        queue: prev.queue,
        queueIndex: prev.queueIndex,
        currentTrack: prev.currentTrack,
        currentTimeMs: prev.currentTimeMs,
        durationMs: prev.durationMs,
        seekTarget: prev.seekTarget,
        isBuffering: prev.isBuffering,
      });
    }
  });

  test('resolveLiveCrossfadeDurationMs scales proportionally for demo-length tracks and keeps full 6s above 30s', () => {
    expect(resolveLiveCrossfadeDurationMs(180_000, 6_000)).toBe(6_000);
    expect(resolveLiveCrossfadeDurationMs(22_000, 6_000)).toBe(4_500);
    expect(resolveLiveCrossfadeDurationMs(15_000, 6_000)).toBe(3_300);
    expect(resolveLiveCrossfadeDurationMs(4_000, 6_000)).toBe(0);
  });
});
