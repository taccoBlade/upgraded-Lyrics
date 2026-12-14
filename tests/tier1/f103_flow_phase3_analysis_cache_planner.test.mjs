import { performance } from 'node:perf_hooks';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  ANALYSIS_EXTRACTOR_VERSION,
  AnalysisProfileCache,
  DEFAULT_FLOW_PRESET,
  FLOW_CONFIG_VERSION,
  MAX_ANALYSIS_CACHE_BYTES,
  MAX_CANDIDATE_PLANS,
  SIMULATION_SHORTLIST_COUNT,
  buildTrackAnalysisProfile,
  extractBeatGridFromPcm,
  extractChromaAndKeyFromPcm,
  planTransition,
  resolveTrackSourceVersion,
  simulateTransitionOverlap,
  validateTransitionPlan,
} from '../../src/engine/flow/index.ts';

function makeTrack(id, overrides = {}) {
  return {
    id,
    title: overrides.title || `Track ${id}`,
    artist: overrides.artist || `Artist ${id}`,
    album: overrides.album || 'Album',
    albumArt: 'https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg',
    durationMs: overrides.durationMs ?? 210_000,
    palette: ['#000000', '#111111', '#222222', '#ffffff'],
    provider: overrides.provider || 'jiosaavn',
    vibeTag: overrides.vibeTag,
    flowAnalysis: overrides.flowAnalysis,
    stream: overrides.stream ?? {
      provider: 'jiosaavn',
      streamUrl: `https://aac.saavncdn.com/test/${id}.mp4`,
      requiresCORS: true,
    },
  };
}

function synthClickTrack({
  bpm,
  durationSec = 24,
  sampleRate = 22_050,
  phaseOffsetMs = 0,
  meter = 4,
  bassHz = 58,
  amplitude = 0.55,
}) {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const out = new Float32Array(totalSamples);
  const periodSec = 60 / bpm;
  const startSec = phaseOffsetMs / 1000;
  const groundTruthBeatsMs = [];

  for (let beatIdx = 0; ; beatIdx++) {
    const tSec = startSec + beatIdx * periodSec;
    if (tSec >= durationSec - 0.05) break;
    groundTruthBeatsMs.push(Math.round(tSec * 1000));
    const centerSample = Math.round(tSec * sampleRate);
    const isDownbeat = beatIdx % meter === 0;
    const hitAmp = (isDownbeat ? 1.0 : 0.72) * amplitude;
    const decaySamples = Math.floor(0.065 * sampleRate);

    for (let j = 0; j < decaySamples; j++) {
      const idx = centerSample + j;
      if (idx < 0 || idx >= totalSamples) continue;
      const dt = j / sampleRate;
      const env = Math.exp(-dt * 42);
      const kick = Math.sin(2 * Math.PI * (isDownbeat ? bassHz : bassHz * 1.4) * dt);
      const transient = Math.sin(2 * Math.PI * (isDownbeat ? 1400 : 1850) * dt) * Math.exp(-dt * 120);
      out[idx] += (kick * 0.65 + transient * 0.45) * env * hitAmp;
    }
  }

  return { samples: out, sampleRate, groundTruthBeatsMs };
}

function synthHarmonicPad({ freqsHz, durationSec = 10, sampleRate = 22_050, amplitude = 0.35 }) {
  const n = Math.floor(durationSec * sampleRate);
  const out = new Float32Array(n);
  const perNoteAmp = amplitude / Math.max(1, freqsHz.length);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    let sum = 0;
    for (const f of freqsHz) {
      sum += Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t);
    }
    out[i] = sum * perNoteAmp;
  }
  return out;
}

function percentile(values, q) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

suite('Tier 1 (F103): FLOW Phase 3 Analysis Profile, 20MB LRU Cache & 12-Candidate Planner', () => {
  test('T1.F103.1 TrackAnalysisProfile preserves honest missingness (confidence=0) without audio or timeline', () => {
    const track = makeTrack('no_audio', {
      title: 'Opaque Track',
      artist: 'Unknown Artist',
      durationMs: 195_000,
    });
    const profile = buildTrackAnalysisProfile({
      track,
      sourceVersion: resolveTrackSourceVersion(track),
    });

    expect(profile.extractorVersion).toBe(ANALYSIS_EXTRACTOR_VERSION);
    expect(profile.policyVersion).toBe(FLOW_CONFIG_VERSION);
    expect(profile.globalBpm.value).toBe(null);
    expect(profile.globalBpm.confidence).toBe(0);
    expect(profile.globalBpm.method).toBe('unavailable');
    expect(profile.musicalKey.value).toBe(null);
    expect(profile.musicalKey.confidence).toBe(0);
    expect(profile.integratedLufs.value).toBe(null);
    expect(profile.beatTimestampsMs.length).toBe(0);
    expect(profile.reusedMomentTimeline).toBe(false);
  });

  test('T1.F103.2 Beat-grid extraction achieves median <= 20ms and p95 <= 40ms across 10 pulse tracks', () => {
    const testCases = [
      { bpm: 84, phaseOffsetMs: 40, meter: 4 },
      { bpm: 92, phaseOffsetMs: 110, meter: 4 },
      { bpm: 98, phaseOffsetMs: 18, meter: 4 },
      { bpm: 105, phaseOffsetMs: 75, meter: 4 },
      { bpm: 114, phaseOffsetMs: 130, meter: 4 },
      { bpm: 120, phaseOffsetMs: 0, meter: 4 },
      { bpm: 124, phaseOffsetMs: 65, meter: 4 },
      { bpm: 128, phaseOffsetMs: 95, meter: 4 },
      { bpm: 136, phaseOffsetMs: 25, meter: 4 },
      { bpm: 144, phaseOffsetMs: 55, meter: 3 },
    ];

    const allResidualsMs = [];
    for (const tc of testCases) {
      const { samples, sampleRate, groundTruthBeatsMs } = synthClickTrack(tc);
      const grid = extractBeatGridFromPcm(samples, sampleRate, 0);

      expect(grid.bpm).toBeTruthy();
      const detectedBpm = grid.bpm ?? 0;
      const directErr = Math.abs(detectedBpm - tc.bpm);
      const doubleErr = Math.abs(detectedBpm - tc.bpm * 2);
      const halfErr = Math.abs(detectedBpm - tc.bpm * 0.5);
      const octaveSafeErr = Math.min(directErr, doubleErr, halfErr);
      expect(octaveSafeErr).toBeLessThan(2.5);
      expect(grid.beatsMs.length).toBeGreaterThan(15);

      for (const gtMs of groundTruthBeatsMs) {
        if (gtMs < 500 || gtMs > 22_500) continue;
        let best = Infinity;
        for (const det of grid.beatsMs) {
          const d = Math.abs(det - gtMs);
          if (d < best) best = d;
        }
        allResidualsMs.push(best);
      }
    }

    const medianMs = percentile(allResidualsMs, 0.5);
    const p95Ms = percentile(allResidualsMs, 0.95);
    console.log(
      `[FLOW Phase 3 MIR Benchmark] Beat-grid residuals across ${allResidualsMs.length} beats: median=${medianMs.toFixed(2)}ms, p95=${p95Ms.toFixed(2)}ms`
    );

    expect(medianMs).toBeLessThan(20.001);
    expect(p95Ms).toBeLessThan(40.001);
  });

  test('T1.F103.3 Chroma/key estimation identifies C major (8B) and A minor (8A), and reuses MomentTimeline + lyrics', () => {
    // C major triad (C4=261.63, E4=329.63, G4=392.00)
    const cMajorSamples = synthHarmonicPad({ freqsHz: [261.63, 329.63, 392.0] });
    const cKey = extractChromaAndKeyFromPcm(cMajorSamples, 22_050);
    expect(cKey.musicalKey).toBe('C Major');
    expect(cKey.camelotKey).toBe('8B');
    expect(cKey.confidence).toBeGreaterThan(0.45);

    // A minor triad (A3=220.0, C4=261.63, E4=329.63)
    const aMinorSamples = synthHarmonicPad({ freqsHz: [220.0, 261.63, 329.63] });
    const aKey = extractChromaAndKeyFromPcm(aMinorSamples, 22_050);
    expect(aKey.musicalKey).toBe('A Minor');
    expect(aKey.camelotKey).toBe('8A');

    // Moment timeline reuse + lyric vocal window fusion
    const track = makeTrack('moment_fuse', { title: 'Fused Track', durationMs: 60_000 });
    const timeline = {
      sampleRate: 22_050,
      durationMs: 60_000,
      hopMs: 250,
      normEnergy: new Float32Array(240).fill(0.58),
      energyDelta: new Float32Array(240).fill(0.12),
      tonalActivity: new Float32Array(240).fill(0.65),
      dropTimesMs: [28_000],
    };
    const lyrics = [
      { timeMs: 4_000, text: 'Verse line one', words: [] },
      { timeMs: 10_000, text: 'Verse line two', words: [] },
    ];
    const fused = buildTrackAnalysisProfile({
      track,
      sourceVersion: 'v1',
      momentTimeline: timeline,
      lyrics,
    });

    expect(fused.reusedMomentTimeline).toBe(true);
    expect(fused.energy.method).toBe('moment_timeline_reuse');
    expect(fused.vocalSegmentsMs.length).toBeGreaterThan(0);
    expect(fused.vocalSegmentsMs[0].startMs).toBe(4_000);
  });

  test('T1.F103.4 Bounded LRU AnalysisProfileCache enforces byte budget, composite keys, version invalidation & TTL', async () => {
    expect(MAX_ANALYSIS_CACHE_BYTES).toBe(20 * 1024 * 1024);

    let nowMs = 1_700_000_000_000;
    const sampleTrack = makeTrack('cache_t1');
    const p1 = buildTrackAnalysisProfile({ track: sampleTrack, sourceVersion: 'src_v1' });
    const approxBytes = new TextEncoder().encode(JSON.stringify(p1)).byteLength;

    // Set budget just under 3 entries so inserting a 3rd evicts the LRU entry
    const cache = new AnalysisProfileCache({
      maxBytes: Math.round(approxBytes * 2.4),
      ttlMs: 60_000,
      useIndexedDb: false,
      now: () => nowMs,
    });

    const pA = buildTrackAnalysisProfile({ track: makeTrack('tA'), sourceVersion: 'v1' });
    const pB = buildTrackAnalysisProfile({ track: makeTrack('tB'), sourceVersion: 'v1' });
    const pC = buildTrackAnalysisProfile({ track: makeTrack('tC'), sourceVersion: 'v1' });

    const rA = await cache.set(pA);
    const rB = await cache.set(pB);
    expect(rA.stored).toBe(true);
    expect(rB.stored).toBe(true);

    // Touch tA so tB becomes Least Recently Used
    nowMs += 50;
    expect(await cache.get('tA', 'v1')).toBeTruthy();

    nowMs += 50;
    const rC = await cache.set(pC);
    expect(rC.stored).toBe(true);
    expect(rC.evictedKeys).toEqual(['tB::v1']);
    expect(cache.getStats().totalBytes).toBeLessThan(Math.round(approxBytes * 2.4) + 1);
    expect(await cache.get('tB', 'v1')).toBe(null);
    expect(await cache.get('tA', 'v1')).toBeTruthy();

    // Composite sourceVersion separation
    const pA2 = buildTrackAnalysisProfile({ track: makeTrack('tA'), sourceVersion: 'v2' });
    expect(pA2.sourceVersion).toBe('v2');
    expect(cache.hasValidSync('tA', 'v2')).toBe(false);

    // Version invalidation when extractorVersion mismatches
    const staleCache = new AnalysisProfileCache({
      maxBytes: MAX_ANALYSIS_CACHE_BYTES,
      extractorVersion: '9.9.9-next',
      useIndexedDb: false,
      now: () => nowMs,
    });
    await staleCache.set(pA);
    expect(await staleCache.get('tA', 'v1')).toBe(null);
    expect(staleCache.getStats().invalidations).toBeGreaterThan(0);

    // TTL expiration
    nowMs += 120_000;
    expect(await cache.get('tA', 'v1')).toBe(null);
  });

  test('T1.F103.5 TransitionPlanner caps candidates <= 12, vetoes vocal clashes, honors T0/T1/T2 & simulates PCM overlap', () => {
    const outClick = synthClickTrack({ bpm: 120, durationSec: 40, phaseOffsetMs: 20, bassHz: 55, amplitude: 0.45 });
    const inClickSame = synthClickTrack({ bpm: 122, durationSec: 40, phaseOffsetMs: 20, bassHz: 55, amplitude: 0.45 });

    const outTrack = makeTrack('mix_out', { title: 'Groove Out', durationMs: 40_000 });
    const inTrack = makeTrack('mix_in', { title: 'Groove In', durationMs: 40_000 });

    const outProfileBase = buildTrackAnalysisProfile({
      track: outTrack,
      sourceVersion: 'v1',
      samples: outClick.samples,
      sampleRate: outClick.sampleRate,
    });
    const inProfileBase = buildTrackAnalysisProfile({
      track: inTrack,
      sourceVersion: 'v1',
      samples: inClickSame.samples,
      sampleRate: inClickSame.sampleRate,
    });

    // Inject known harmonic compatibility + clean outro/intro vocal spacing
    const outProfile = {
      ...outProfileBase,
      musicalKey: { ...outProfileBase.musicalKey, value: 'C major', confidence: 0.9 },
      camelotKey: { ...outProfileBase.camelotKey, value: '8B', confidence: 0.9 },
      vocalSegmentsMs: [{ startMs: 4_000, endMs: 22_000 }],
    };
    const inProfile = {
      ...inProfileBase,
      musicalKey: { ...inProfileBase.musicalKey, value: 'A minor', confidence: 0.9 },
      camelotKey: { ...inProfileBase.camelotKey, value: '8A', confidence: 0.9 },
      vocalSegmentsMs: [{ startMs: 12_000, endMs: 36_000 }],
    };

    const t0Start = performance.now();
    const res = planTransition({
      outgoingTrack: outTrack,
      incomingTrack: inTrack,
      outgoingProfile: outProfile,
      incomingProfile: inProfile,
      queueRevision: 7,
      capabilityTier: 'T2',
      outgoingPcm: { samples: outClick.samples, sampleRate: outClick.sampleRate },
      incomingPcm: { samples: inClickSame.samples, sampleRate: inClickSame.sampleRate },
    });
    const elapsedMs = performance.now() - t0Start;

    expect(res.candidatesEvaluatedCount).toBeLessThan(MAX_CANDIDATE_PLANS + 1);
    expect(res.simulatedCount).toBeLessThan(SIMULATION_SHORTLIST_COUNT + 1);
    expect(res.simulatedCount).toBeGreaterThan(0);
    expect(Math.abs(res.selectedPlan.rateIncoming - 1)).toBeLessThan(0.041);
    expect(res.selectedPlan.durationMs).toBeLessThan(DEFAULT_FLOW_PRESET.maxCrossfadeMs + 1);
    expect(validateTransitionPlan(res.selectedPlan, 7, res.selectedPlan.createdAtMs).valid).toBe(true);
    expect(res.selectedCandidate.simulation).toBeTruthy();
    expect(res.selectedCandidate.simulation.loudnessJumpLu).toBeLessThan(3.0);

    // Compare bass buildup: bass_exchange vs naive continuity on continuous heavy bass
    const bassWave = synthHarmonicPad({ freqsHz: [55, 110], durationSec: 20, sampleRate: 22_050, amplitude: 0.4 });
    const simBassExchange = simulateTransitionOverlap({
      outgoingPcm: { samples: bassWave, sampleRate: 22_050 },
      incomingPcm: { samples: bassWave, sampleRate: 22_050 },
      outgoingProfile: outProfile,
      incomingProfile: inProfile,
      strategy: 'bass_exchange',
      cueOutMs: 4_000,
      cueInMs: 2_000,
      durationMs: 4_000,
      rateIncoming: 1,
    });
    const simNaive = simulateTransitionOverlap({
      outgoingPcm: { samples: bassWave, sampleRate: 22_050 },
      incomingPcm: { samples: bassWave, sampleRate: 22_050 },
      outgoingProfile: outProfile,
      incomingProfile: inProfile,
      strategy: 'continuity',
      cueOutMs: 4_000,
      cueInMs: 2_000,
      durationMs: 4_000,
      rateIncoming: 1,
    });
    expect(simBassExchange.bassBuildupDb).toBeLessThan(simNaive.bassBuildupDb);

    // T0 deck enforces energy_reset
    const t0Res = planTransition({
      outgoingTrack: outTrack,
      incomingTrack: inTrack,
      outgoingProfile: outProfile,
      incomingProfile: inProfile,
      queueRevision: 8,
      capabilityTier: 'T0',
    });
    expect(t0Res.selectedPlan.strategy).toBe('energy_reset');

    // Heavy overlapping vocals veto rhythm_lock / harmonic_bridge and prefer energy_reset or vocal_relay
    const fullVocalOut = { ...outProfile, vocalSegmentsMs: [{ startMs: 0, endMs: 40_000 }] };
    const fullVocalIn = { ...inProfile, vocalSegmentsMs: [{ startMs: 0, endMs: 40_000 }] };
    const vocalRes = planTransition({
      outgoingTrack: outTrack,
      incomingTrack: inTrack,
      outgoingProfile: fullVocalOut,
      incomingProfile: fullVocalIn,
      queueRevision: 9,
      capabilityTier: 'T2',
    });
    expect(['vocal_relay', 'energy_reset']).toContain(vocalRes.selectedPlan.strategy);

    // Half/double time lock verification (72 BPM -> 144 BPM)
    const halfTrack = {
      ...outProfile,
      globalBpm: { ...outProfile.globalBpm, value: 72, confidence: 0.9 },
      localBpmTail: { ...outProfile.localBpmTail, value: 72, confidence: 0.9 },
    };
    const doubleTrack = {
      ...inProfile,
      globalBpm: { ...inProfile.globalBpm, value: 144, confidence: 0.9 },
      localBpmHead: { ...inProfile.localBpmHead, value: 144, confidence: 0.9 },
    };
    const hdRes = planTransition({
      outgoingTrack: outTrack,
      incomingTrack: inTrack,
      outgoingProfile: halfTrack,
      incomingProfile: doubleTrack,
      queueRevision: 10,
      capabilityTier: 'T2',
    });
    const hdCand = hdRes.allCandidates.find((c) => c.strategy === 'half_double_time');
    expect(hdCand).toBeTruthy();
    expect(hdCand.eligible).toBe(true);
    expect(Math.abs(hdCand.rateIncoming - 1)).toBeLessThan(0.01);

    // Planning latency benchmark (50 feature-domain plans)
    const pTimes = [];
    for (let i = 0; i < 50; i++) {
      const s = performance.now();
      planTransition({
        outgoingTrack: outTrack,
        incomingTrack: inTrack,
        outgoingProfile: outProfile,
        incomingProfile: inProfile,
        queueRevision: 20 + i,
        capabilityTier: 'T2',
      });
      pTimes.push(performance.now() - s);
    }
    const meanPlanMs = pTimes.reduce((a, b) => a + b, 0) / pTimes.length;
    console.log(
      `[FLOW Phase 3 Planner Benchmark] Single PCM-simulated plan=${elapsedMs.toFixed(2)}ms; feature-domain mean(n=50)=${meanPlanMs.toFixed(3)}ms`
    );
    expect(meanPlanMs).toBeLessThan(10);
  });
});
