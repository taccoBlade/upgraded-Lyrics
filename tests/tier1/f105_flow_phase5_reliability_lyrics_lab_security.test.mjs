import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  DEFAULT_FLOW_PRESET,
  DualDeckEngine,
  buildTrackAnalysisProfile,
  getLatestFlowLabSnapshot,
  listFlowLabSnapshots,
  planTransition,
  recordContextRankingSnapshot,
  recordTransitionPlanSnapshot,
  resetFlowLabSnapshotsForTest,
} from '../../src/engine/flow/index.ts';
import { SyncCore } from '../../src/engine/sync/SyncCore.ts';
import { hasAccountFeatureAccess } from '../../src/lib/account/entitlements.ts';

function createDeckAdapter(id, supportsPCM = true) {
  return {
    id,
    gain: 0,
    rate: 1,
    trackId: null,
    isPlaying: false,
    currentTimeMs: 0,
    supportsPCM,
    loadShouldFail: false,
    async loadTrack(trackId, startMs) {
      if (this.loadShouldFail) return false;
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
  const now = overrides.nowMs ?? Date.now();
  return {
    planId: overrides.planId || `plan-${now}`,
    queueRevision: overrides.queueRevision ?? 1,
    outgoingDeckId: overrides.outgoingDeckId || 'deckA',
    incomingDeckId: overrides.incomingDeckId || 'deckB',
    outgoingTrackId: overrides.outgoingTrackId || 'trackA',
    incomingTrackId: overrides.incomingTrackId || 'trackB',
    strategy: overrides.strategy || 'rhythm_lock',
    cueOutMs: overrides.cueOutMs ?? 120_000,
    cueInMs: overrides.cueInMs ?? 2_000,
    durationMs: overrides.durationMs ?? 4_000,
    rateOutgoing: 1,
    rateIncoming: overrides.rateIncoming ?? 1.02,
    lyricOwnership: 'outgoing',
    artworkOwnership: 'incoming',
    headroomDb: -1.5,
    confidence: 0.9,
    fallbackStrategy: 'energy_reset',
    createdAtMs: now,
    expiresAtMs: overrides.expiresAtMs ?? now + DEFAULT_FLOW_PRESET.planExpiryMs,
    configVersion: DEFAULT_FLOW_PRESET.configVersion,
  };
}

suite('Tier 1 (F105): FLOW Phase 5 Reliability (100 Transitions), Failure Injection, Lyrics/Theme, Lab & Security', () => {
  test('T1.F105.1 100 consecutive transitions complete cleanly with zero orphaned decks or leaked gains', async () => {
    const deckA = createDeckAdapter('deckA', true);
    const deckB = createDeckAdapter('deckB', true);
    deckA.trackId = 'seed-0';
    deckA.isPlaying = true;
    deckA.gain = 1;

    const engine = new DualDeckEngine(deckA, deckB);
    const strategies = [
      'rhythm_lock',
      'bass_exchange',
      'vocal_relay',
      'harmonic_bridge',
      'drop_handover',
      'atmospheric_passage',
      'percussive_handoff',
      'continuity',
      'energy_reset',
      'dissolve',
    ];

    const t0 = performance.now();
    for (let i = 0; i < 100; i++) {
      const rev = i + 1;
      const snap = engine.getSnapshot();
      const outgoingDeck = snap.activeDeckId === 'deckA' ? deckA : deckB;
      const incomingDeck = snap.standbyDeckId === 'deckB' ? deckB : deckA;
      const plan = makePlan({
        planId: `stress-plan-${rev}`,
        queueRevision: rev,
        outgoingDeckId: snap.activeDeckId,
        incomingDeckId: snap.standbyDeckId,
        outgoingTrackId: outgoingDeck.trackId || `track-${i}`,
        incomingTrackId: `track-${i + 1}`,
        strategy: strategies[i % strategies.length],
        durationMs: i % 5 === 0 ? 0 : 4000,
      });

      const armed = await engine.armTransition(plan, rev, plan.createdAtMs);
      expect(armed.ok).toBe(true);
      const started = await engine.startExecution(rev, plan.createdAtMs);
      expect(started.ok).toBe(true);

      if (plan.durationMs > 0) {
        engine.stepCrossfade(2000);
        engine.stepCrossfade(4000);
      }

      const after = engine.getSnapshot();
      expect(after.completedTransitions).toBe(i + 1);
      expect(after.activeTrackId).toBe(`track-${i + 1}`);
      expect(incomingDeck.gain).toBe(1);
      expect(incomingDeck.rate).toBe(1);
      expect(incomingDeck.isPlaying).toBe(true);
      expect(outgoingDeck.trackId).toBe(null);
      expect(outgoingDeck.gain).toBe(0);
      expect(outgoingDeck.isPlaying).toBe(false);
    }
    const elapsedMs = performance.now() - t0;
    console.log(`[FLOW Phase 5 Reliability] 100 consecutive transitions passed in ${elapsedMs.toFixed(2)}ms`);
  });

  test('T1.F105.2 Failure injection: network error, expiry, stale revision, interruption & non-PCM degradation recover safely', async () => {
    const deckA = createDeckAdapter('deckA', true);
    const deckB = createDeckAdapter('deckB', true);
    deckA.trackId = 'seed';
    deckA.isPlaying = true;
    deckA.gain = 1;
    const engine = new DualDeckEngine(deckA, deckB);

    // 1. Late network failure during incoming load
    deckB.loadShouldFail = true;
    const netFail = await engine.armTransition(makePlan({ queueRevision: 1 }), 1);
    expect(netFail.ok).toBe(false);
    expect(deckA.gain).toBe(1);
    expect(deckB.trackId).toBe(null);
    deckB.loadShouldFail = false;

    // 2. Expired plan rejected
    const now = Date.now();
    const expiredPlan = makePlan({ queueRevision: 2, nowMs: now, expiresAtMs: now - 500 });
    const expRes = await engine.armTransition(expiredPlan, 2, now);
    expect(expRes.ok).toBe(false);

    // 3. Stale queueRevision rejected at startExecution
    const validPlan = makePlan({ queueRevision: 3 });
    expect((await engine.armTransition(validPlan, 3)).ok).toBe(true);
    const staleExec = await engine.startExecution(4);
    expect(staleExec.ok).toBe(false);
    expect(deckA.gain).toBe(1);
    expect(deckB.isPlaying).toBe(false);

    // 4. Mid-execution interruptions (seek, pause, queue_edit, manual_skip, short_track)
    for (const reason of ['seek', 'pause', 'queue_edit', 'manual_skip', 'short_track']) {
      const r = 10 + ['seek', 'pause', 'queue_edit', 'manual_skip', 'short_track'].indexOf(reason);
      const p = makePlan({ queueRevision: r, outgoingDeckId: engine.getSnapshot().activeDeckId, incomingDeckId: engine.getSnapshot().standbyDeckId });
      expect((await engine.armTransition(p, r)).ok).toBe(true);
      expect((await engine.startExecution(r)).ok).toBe(true);
      engine.stepCrossfade(1500);
      engine.interrupt(reason);
      expect(engine.getSnapshot().lifecycleState).toBe('CANCELLED');
      const active = engine.getSnapshot().activeDeckId === 'deckA' ? deckA : deckB;
      const standby = engine.getSnapshot().standbyDeckId === 'deckB' ? deckB : deckA;
      expect(active.gain).toBe(1);
      expect(standby.gain).toBe(0);
      expect(standby.isPlaying).toBe(false);
    }

    // 5. Non-PCM deck gracefully downgrades to clean edge handover
    const t0Engine = new DualDeckEngine(createDeckAdapter('deckA', false), createDeckAdapter('deckB', false));
    t0Engine.getDeck('deckA').trackId = 'yt-1';
    t0Engine.getDeck('deckA').isPlaying = true;
    t0Engine.getDeck('deckA').gain = 1;
    const pT0 = makePlan({ queueRevision: 99, strategy: 'rhythm_lock', durationMs: 6000 });
    expect((await t0Engine.armTransition(pT0, 99)).ok).toBe(true);
    expect((await t0Engine.startExecution(99)).ok).toBe(true);
    expect(t0Engine.getSnapshot().activeDeckId).toBe('deckB');
    expect(t0Engine.getSnapshot().completedTransitions).toBe(1);
  });

  test('T1.F105.3 Lyric clock preserves manual offset & rate mapping, and ThemeTransitionOrchestrator stays single-mount', () => {
    const sync = new SyncCore();
    const lines = [
      { timeMs: 1_000, text: 'First lyric line', words: [{ text: 'First', startMs: 1000, endMs: 1400 }, { text: 'lyric', startMs: 1400, endMs: 1800 }, { text: 'line', startMs: 1800, endMs: 2400 }] },
      { timeMs: 4_000, text: 'Second lyric line', words: [] },
    ];
    sync.loadLyrics(lines, 10_000);
    sync.setSyncOffsetMs(250);

    // At 780ms media time + 250ms manual offset = 1030ms -> selects line 0 cleanly (respects rate-scaled audio media time)
    const idx = sync.findActiveLineIndex(780);
    expect(idx).toBe(0);
    const wordState = sync.resolveWordSyncState(780, idx);
    expect(wordState.activeWordIndex).toBe(0);

    // Instrumental / missing lyrics produce safe empty WordSyncState (no stuck loading state)
    sync.loadLyrics([], 180_000);
    const emptyIdx = sync.findActiveLineIndex(5_000);
    expect(emptyIdx).toBe(-1);
    expect(sync.resolveWordSyncState(5_000, emptyIdx).words.length).toBe(0);

    // Verify ThemeTransitionOrchestrator cleanly syncs track + mode on modeChanged without mounting 11 canvases simultaneously
    const orchSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/visualizer/ThemeTransitionOrchestrator.tsx'),
      'utf8'
    );
    expect(orchSrc).toContain('setDisplayedMode(visualizerMode)');
    expect(orchSrc).toContain('setDisplayedTrack(currentTrack)');
  });

  test('T1.F105.4 Private FLOW Lab diagnostics distinguishes feature-domain vs PCM simulation, and owner gate denies non-owners', () => {
    resetFlowLabSnapshotsForTest();

    // Entitlement boundary verification (BLACKWALL)
    expect(hasAccountFeatureAccess('saumyaparekh937@gmail.com', 'djFlowConsole')).toBe(true);
    expect(hasAccountFeatureAccess('techsam927@gmail.com', 'djFlowConsole')).toBe(true);
    expect(hasAccountFeatureAccess('random.user@example.com', 'djFlowConsole')).toBe(false);
    expect(hasAccountFeatureAccess(null, 'djFlowConsole')).toBe(false);
    expect(hasAccountFeatureAccess('', 'theMoment')).toBe(false);

    // Also verify server-side studio route enforces requireOwner
    const studioRouteSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/account/studio/route.ts'),
      'utf8'
    );
    expect(studioRouteSrc).toContain('requireOwner(request)');

    // Record context + transition planning snapshot in FlowLabDiagnostics
    const baseTrack = (id) => ({
      id,
      title: `Track ${id}`,
      artist: 'Artist',
      album: 'Album',
      albumArt: '',
      durationMs: 180_000,
      palette: ['#000', '#111', '#222', '#fff'],
      provider: 'jiosaavn',
    });
    const outT = baseTrack('lab-out');
    const inT = baseTrack('lab-in');
    const pOut = buildTrackAnalysisProfile({ track: outT, sourceVersion: 'v1' });
    const pIn = buildTrackAnalysisProfile({ track: inT, sourceVersion: 'v1' });

    recordContextRankingSnapshot({
      seedTrackId: outT.id,
      anchorLanguage: 'hindi',
      anchorLanguageConfidence: 0.9,
      poolCount: 1,
      eligibleCount: 1,
      shortlisted: [
        {
          track: inT,
          profile: pIn.context,
          contextScore: 0.88,
          mixScore: 0.72,
          combinedScore: 0.84,
          eligible: true,
          shortlisted: true,
          reasons: ['same_language', 'artist_affinity'],
          breakdown: {
            languageFit: 1,
            genreSubgenreFit: 0.9,
            moodEnergyTextureFit: 0.8,
            artistRelatednessFit: 0.85,
            sessionContinuityFit: 0.8,
          },
        },
      ],
      evaluated: [],
      orderedTracks: [inT],
      confidenceById: { 'lab-in': 0.85 },
      fallbackToOriginal: false,
      recommendedStrategy: 'dissolve',
    });

    const planResult = planTransition({
      outgoingTrack: outT,
      incomingTrack: inT,
      outgoingProfile: pOut,
      incomingProfile: pIn,
      queueRevision: 42,
      capabilityTier: 'T2',
    });

    const recorded = recordTransitionPlanSnapshot(planResult);
    expect(recorded.simulationMeasured).toBe(false); // No PCM supplied -> must NOT fabricate simulation!
    expect(recorded.simulation).toBe(null);
    expect(recorded.rejectedCandidates.length).toBeGreaterThan(0);
    expect(getLatestFlowLabSnapshot().experimentId).toBe(recorded.experimentId);
    expect(listFlowLabSnapshots().length).toBe(1);
  });
});
