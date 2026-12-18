import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  QueueManager,
} from '../../src/engine/queue/index.ts';
import {
  analyzeDecodedPcmCues,
  buildTrackAnalysisProfile,
  classifyGenreMixFamily,
  computeSmartDjTransition,
  evaluateStrategyDspFrame,
  planTransition,
  sequencePlaylistForDjFlow,
} from '../../src/engine/flow/index.ts';
import { SoundCore } from '../../src/engine/sound/SoundCore.ts';
import { createM8MockWebAudioEnvironment, createMockMediaElement } from '../helpers/sound-mocks.mjs';
import { usePlayerStore } from '../../src/stores/usePlayerStore.ts';

function makeTrack(id, overrides = {}) {
  return {
    id,
    title: overrides.title || `Track ${id}`,
    artist: overrides.artist || `Artist ${id}`,
    album: overrides.album || 'Playlist',
    albumArt: '',
    durationMs: overrides.durationMs ?? 190_000,
    palette: ['#000000', '#111111', '#222222', '#ffffff'],
    provider: 'jiosaavn',
    vibeTag: overrides.vibeTag,
    flowAnalysis: overrides.flowAnalysis,
  };
}

suite('Tier 1 (F106): Genre-Aware DJ Policies, Climax Preservation, Echo-Out Bus & Playlist Sequencing', () => {
  test('Detects the beat independently of display bins and aligns the mix without cutting the opening hook', () => {
    const sr = 8000;
    const pcm = new Float32Array(sr * 13);
    for (let start = 800; start < pcm.length - 400; start += sr / 2) {
      for (let j = 0; j < 400; j++) pcm[start + j] = Math.sin(2 * Math.PI * 100 * j / sr) * (1 - j / 400);
    }
    const grid = analyzeDecodedPcmCues('kicks', pcm, sr, 13, 'intro');
    expect(grid.detectedBpm).toBeCloseTo(120, 0.1);
    expect(Math.abs(grid.beatMs % 500 - 100)).toBeLessThan(15);
    const plan = computeSmartDjTransition(makeTrack('A'), { ...makeTrack('B'), firstLyricMs: 20 }, {
      outgoingCues: { outroBpm: 120, outroBeatFromEndMs: 150, outroTrimMs: 4000, source: 'decoded' },
      incomingCues: { detectedBpm: 120, introBeatMs: 100, introCueMs: 3000, source: 'decoded' },
    });
    expect(plan.cueInMs).toBe(0);
    expect(plan.beatOffsetMs).toBe(100);
    expect(plan.durationMs % 2000).toBe(0);
    expect(plan.cueOutMs + plan.durationMs).toBeLessThanOrEqual(190000);
  });

  test('The fill doubles its pulse before impact, swaps bass, and leaves a clean incoming deck', () => {
    const opts = { durationMs: 4000, outgoingBpm: 120, beatOffsetMs: 100 };
    // The closest kick to 70% of 4000 ms is 100 + 5 × 500 ms.
    const atBeat = b => evaluateStrategyDspFrame('drop_handover', (2600 + b * 500) / 4000, opts);
    expect(atBeat(-0.125).outgoing.gain).toBeLessThan(atBeat(-0.25).outgoing.gain * 0.8);
    expect(atBeat(-0.25).outgoing.echoSend).toBeGreaterThan(0.3);
    expect(atBeat(-0.25).incoming.bassGainDb).toBeLessThan(-12);
    expect(atBeat(0.25).incoming.bassGainDb).toBe(0);
    expect(atBeat(0.25).incoming.gain).toBeGreaterThan(0.8);
    for (const strategy of ['drop_handover', 'bass_exchange', 'harmonic_bridge', 'rhythm_lock', 'percussive_handoff']) {
      const end = evaluateStrategyDspFrame(strategy, 1, opts);
      expect(end.outgoing.gain).toBe(0);
      expect(end.outgoing.echoSend).toBe(0);
      expect(end.incoming.gain).toBe(1);
      expect(end.incoming.highpassHz).toBe(20);
      expect(end.incoming.lowpassHz).toBe(22000);
    }
  });

  test('Manual mix choices reach the corresponding DSP and title estimates cannot change speed', () => {
    for (const [preset, strategy] of Object.entries({
      bass_swap: 'bass_exchange', filter_sweep: 'dissolve', cut_in_fade_out: 'percussive_handoff', fade: 'continuity',
    })) {
      const plan = computeSmartDjTransition(makeTrack('a'), makeTrack('b'), { preset });
      expect(plan.strategy).toBe(strategy);
      expect(plan.rateIncoming).toBe(1);
      expect(plan.tempoLocked).toBe(false);
    }
  });

  test('T1.F106.1 Preserves best starting hooks and ending climaxes while trimming dead ambient tails', () => {
    const sr = 8000;
    const durSec = 24;

    // 1. Track with strong opening body right from 0s -> must NOT skip start!
    const strongIntro = new Float32Array(sr * durSec);
    for (let i = 0; i < strongIntro.length; i++) {
      strongIntro[i] = 0.7 * Math.sin((2 * Math.PI * 110 * i) / sr);
    }
    const introRes = analyzeDecodedPcmCues('hook-start', strongIntro, sr, durSec, 'intro');
    expect(introRes.cueOffsetMs).toBe(0);

    // 2. Track with strong ending climax (0.76 amp in final 10s) -> must NOT cut off end!
    const climaxEnd = new Float32Array(sr * durSec);
    for (let i = 0; i < climaxEnd.length; i++) {
      const sec = i / sr;
      const amp = sec < 12 ? 0.55 : 0.78;
      climaxEnd[i] = amp * Math.sin((2 * Math.PI * 100 * i) / sr);
    }
    const climaxRes = analyzeDecodedPcmCues('climax-end', climaxEnd, sr, durSec, 'outro');
    expect(climaxRes.cueOffsetMs).toBeLessThanOrEqual(2500);

    // 3. Track with trailing dead ambient fade in final 12s -> trims dead air!
    const deadOutro = new Float32Array(sr * durSec);
    for (let i = 0; i < deadOutro.length; i++) {
      const sec = i / sr;
      const amp = sec < 10 ? 0.72 : 0.03;
      deadOutro[i] = amp * Math.sin((2 * Math.PI * 95 * i) / sr);
    }
    const deadRes = analyzeDecodedPcmCues('dead-outro', deadOutro, sr, durSec, 'outro');
    expect(deadRes.cueOffsetMs).toBeGreaterThanOrEqual(8_000);

    // 4. Lyric cues preserve opening hook (firstLyricMs <= 8.5s) while engaging continuous mid-track mix
    const smart = computeSmartDjTransition(
      {
        id: 't-climax',
        title: 'Finale Track',
        durationMs: 180_000,
        lastLyricMs: 175_500,
        flowAnalysis: { bpm: 98, energy: 0.75, genre: 'rap' },
      },
      {
        id: 't-hook',
        title: 'Opening Hook',
        durationMs: 180_000,
        firstLyricMs: 3_200,
        flowAnalysis: { bpm: 96, energy: 0.76, genre: 'rap' },
      },
      { preset: 'auto', bars: 'auto', smartSkip: true }
    );
    expect(smart.cueInMs).toBe(0);
    expect(smart.cueOutMs).toBeGreaterThanOrEqual(80_000);
    expect(smart.cueOutMs).toBeLessThanOrEqual(142_000);
    expect(smart.durationMs).toBeGreaterThanOrEqual(4_000);
  });

  test('T1.F106.2 Dispatches genre-appropriate DJ merge policies (Rap tight cut vs EDM blend vs Slow R&B relay)', () => {
    const rapA = makeTrack('rap-a', {
      title: 'Khatta Flow',
      flowAnalysis: { bpm: 94, musicalKey: '8A', energy: 0.82, genre: 'Desi Hip Hop Rap' },
    });
    const rapB = makeTrack('rap-b', {
      title: '11K',
      flowAnalysis: { bpm: 126, musicalKey: '2A', energy: 0.85, genre: 'Trap Rap' },
    });
    expect(classifyGenreMixFamily(rapA)).toBe('rap_hiphop');
    const rapSummary = computeSmartDjTransition(rapA, rapB, { preset: 'auto', bars: 'auto', smartSkip: true });
    expect(rapSummary.genreFamily).toBe('rap_hiphop');
    expect(rapSummary.effectiveBars).toBe(2);
    expect(['drop_handover', 'echo_out', 'percussive_handoff']).toContain(rapSummary.strategy);

    const edmA = makeTrack('edm-a', {
      title: 'Strobe Club Mix',
      flowAnalysis: { bpm: 126, musicalKey: '8A', energy: 0.78, genre: 'Progressive House EDM' },
    });
    const edmB = makeTrack('edm-b', {
      title: 'Midnight Horizon',
      flowAnalysis: { bpm: 127, musicalKey: '8B', energy: 0.8, genre: 'Melodic Techno House' },
    });
    expect(classifyGenreMixFamily(edmA)).toBe('electronic_dance');
    const edmSummary = computeSmartDjTransition(edmA, edmB, { preset: 'auto', bars: 'auto', smartSkip: true });
    expect(edmSummary.genreFamily).toBe('electronic_dance');
    expect(edmSummary.effectiveBars).toBe(8);
    expect(['harmonic_bridge', 'bass_exchange']).toContain(edmSummary.strategy);

    const balladA = makeTrack('slow-a', {
      title: 'Night Rain Ballad',
      flowAnalysis: { bpm: 74, musicalKey: '6B', energy: 0.34, genre: 'Slow R&B Indie Acoustic' },
    });
    const balladB = makeTrack('slow-b', {
      title: 'Velvet Echoes',
      flowAnalysis: { bpm: 76, musicalKey: '7B', energy: 0.36, genre: 'Soul R&B' },
    });
    expect(classifyGenreMixFamily(balladA)).toBe('slow_rnb_ballad');
    const profA = buildTrackAnalysisProfile({ track: balladA, sourceVersion: 'v1' });
    const profB = buildTrackAnalysisProfile({ track: balladB, sourceVersion: 'v1' });
    const planRes = planTransition({
      outgoingTrack: balladA,
      incomingTrack: balladB,
      outgoingProfile: profA,
      incomingProfile: profB,
      queueRevision: 1,
      capabilityTier: 'T2',
    });
    expect(['vocal_relay', 'echo_out', 'atmospheric_passage', 'dissolve', 'energy_reset']).toContain(
      planRes.selectedPlan.strategy
    );
  });

  test('T1.F106.3 Echo-Out DSP drives tempo-synced delay bus safely with feedback <= 0.50 and clean reset', async () => {
    const mid = evaluateStrategyDspFrame('echo_out', 0.45, { outgoingBpm: 100 });
    const end = evaluateStrategyDspFrame('echo_out', 0.95, { outgoingBpm: 100 });
    // 3/4 beat at 100 BPM = (60/100)*0.75 = 0.45s
    expect(mid.outgoing.echoDelaySec).toBeCloseTo(0.45, 0.005);
    expect(mid.outgoing.echoSend).toBeGreaterThan(0.4);
    expect(mid.outgoing.echoFeedback).toBeLessThanOrEqual(0.5);
    expect(end.outgoing.echoSend).toBe(0);

    const env = createM8MockWebAudioEnvironment();
    class MockWithDelay extends env.MockAudioContext {
      createDelay(maxDelayTime) {
        const d = {
          nodeKind: 'delay',
          maxDelayTime,
          delayTime: new env.MockAudioParam(0),
          connectedTo: [],
          connect(target) {
            this.connectedTo.push(target);
            return target;
          },
          disconnect() {
            this.connectedTo = [];
          },
        };
        this._createdNodes.push(d);
        return d;
      }
    }

    const core = new SoundCore();
    const ctx = new MockWithDelay();
    const deckA = createMockMediaElement({ src: 'http://127.0.0.1/a.mp3' });
    const deckB = createMockMediaElement({ src: 'http://127.0.0.1/b.mp3' });
    const nat = createMockMediaElement({ src: '' });
    await core.initialize(deckA, nat, ctx, deckB);

    core.setDeckDjState('A', {
      gain: 0.7,
      bassGainDb: -12,
      highpassHz: 180,
      echoSend: 0.52,
      echoDelaySec: 0.45,
      echoFeedback: 0.85, // intentionally excessive -> must be clamped <= 0.50
    });

    const delays = ctx._createdNodes.filter((n) => n.nodeKind === 'delay');
    expect(delays.length).toBe(1);
    expect(delays[0].delayTime.value).toBeCloseTo(0.45, 0.01);

    const gains = ctx._createdNodes.filter((n) => n.nodeKind === 'gain');
    expect(gains.some((g) => Math.abs(g.gain.value - 0.52) < 0.01)).toBe(true);
    // Feedback gain node (echoLpFilter -> echoFeedbackGain -> DelayNode) is strictly capped <= 0.50
    const echoLpFilters = ctx._createdNodes.filter(
      (n) => n.nodeKind === 'biquad-filter' && Math.round(n.frequency.value) === 1850
    );
    expect(echoLpFilters.length).toBe(1);
    const feedbackGains = gains.filter(
      (g) => echoLpFilters[0].connectedTo.includes(g) && g.connectedTo.includes(delays[0])
    );
    expect(feedbackGains.length).toBe(1);
    expect(feedbackGains[0].gain.value).toBeLessThanOrEqual(0.5);

    const wet = gains.find(g => echoLpFilters[0].connectedTo.includes(g) && g !== feedbackGains[0]);
    expect(wet.gain.value).toBe(1);
    core.resetDeckDjFilters();
    expect(wet.gain.value).toBe(0);
    core.dispose();
  });

  test('T1.F106.4 Sequence playlist optimizes remaining tracks for genre, BPM & Camelot without dropping tracks or touching explicit Play Next', () => {
    const seedRap = makeTrack('p-rap1', {
      title: 'Rap Seed',
      flowAnalysis: { bpm: 96, musicalKey: '8A', energy: 0.78, genre: 'hip hop rap', language: 'hindi' },
    });
    const clashEdm = makeTrack('p-edm1', {
      title: 'Random EDM',
      flowAnalysis: { bpm: 132, musicalKey: '2B', energy: 0.9, genre: 'edm techno', language: 'english' },
    });
    const matchRap1 = makeTrack('p-rap2', {
      title: 'Desi Bars',
      flowAnalysis: { bpm: 97, musicalKey: '8B', energy: 0.76, genre: 'desi hip hop rap', language: 'hindi' },
    });
    const matchRap2 = makeTrack('p-rap3', {
      title: 'Late Cypher',
      flowAnalysis: { bpm: 95, musicalKey: '9A', energy: 0.74, genre: 'hip hop trap', language: 'hindi' },
    });
    const slowBallad = makeTrack('p-slow1', {
      title: 'Acoustic Dream',
      flowAnalysis: { bpm: 74, musicalKey: '4A', energy: 0.35, genre: 'slow indie ballad', language: 'hindi' },
    });

    // Put mismatched EDM right after seed; sequencer must reorder Rap tracks first while conserving all 5 tracks
    const qm = new QueueManager([seedRap, clashEdm, slowBallad, matchRap1, matchRap2], 0, {
      origin: 'saved_playlist',
    });
    const res = qm.optimizePlaylistForDjFlow();
    expect(res.applied).toBe(true);
    expect(qm.state.queue.length).toBe(5);
    expect(qm.state.queue[0].id).toBe('p-rap1');
    // Immediately following seedRap must be matching hip-hop/rap rather than 132 BPM EDM!
    expect(['p-rap2', 'p-rap3']).toContain(qm.state.queue[1].id);
    expect(['p-rap2', 'p-rap3']).toContain(qm.state.queue[2].id);

    // Explicit Play Next at index 1 stays 100% locked before any playlist optimization
    const explicit = makeTrack('exp-1', { title: 'User Chosen Next' });
    qm.enqueue(explicit, true, 'explicit_next');
    const revBefore = qm.state.queueRevision;
    const seqDirect = sequencePlaylistForDjFlow(qm.state.queue, qm.state.entries, qm.state.currentIndex);
    expect(seqDirect.nextQueue[1].id).toBe('exp-1');
    expect(seqDirect.suffixStart).toBeGreaterThanOrEqual(2);
    expect(revBefore).toBeGreaterThan(0);

    // Also test store action cleanly inside try/finally
    const store = usePlayerStore.getState();
    const prevMode = store.mode;
    try {
      store.clearQueue();
      store.playGatekeepTrack(seedRap, 'pl-1', 'saved_playlist');
      store.addToQueue(clashEdm, 'saved_playlist');
      store.addToQueue(matchRap1, 'saved_playlist');
      store.optimizePlaylistQueueForFlow();
      const qAfter = usePlayerStore.getState().queue;
      expect(qAfter[0].id).toBe('p-rap1');
      expect(qAfter[1].id).toBe('p-rap2');
    } finally {
      usePlayerStore.getState().clearQueue();
      usePlayerStore.getState().setMode(prevMode);
      usePlayerStore.getState().setIsPlaying(false);
    }
  });

  test('T1.F106.5 Sequence playlist prioritizes closest BPM match over large tempo mismatches', () => {
    const anchor = makeTrack('bpm-anchor', {
      title: 'Steady Anchor',
      flowAnalysis: { bpm: 100, musicalKey: '5A', energy: 0.65, genre: 'pop', language: 'english' },
    });
    const farBpmSameGenre = makeTrack('bpm-far', {
      title: 'Speedy Pop',
      flowAnalysis: { bpm: 138, musicalKey: '5A', energy: 0.65, genre: 'pop', language: 'english' },
    });
    const closeBpmTrack = makeTrack('bpm-close', {
      title: 'Matched Pocket',
      flowAnalysis: { bpm: 101, musicalKey: '6A', energy: 0.6, genre: 'rnb indie', language: 'english' },
    });
    const midBpmTrack = makeTrack('bpm-mid', {
      title: 'Medium Step',
      flowAnalysis: { bpm: 112, musicalKey: '5B', energy: 0.64, genre: 'pop', language: 'english' },
    });

    const qm = new QueueManager([anchor, farBpmSameGenre, midBpmTrack, closeBpmTrack], 0, {
      origin: 'saved_playlist',
    });
    const res = qm.optimizePlaylistForDjFlow();
    expect(res.applied).toBe(true);
    expect(qm.state.queue[1].id).toBe('bpm-close');
  });
});
