import type { GatekeepTrack } from '../../types/track';
import type { TrackAnalysisProfile } from '../analysis/TrackAnalysisProfile';
import { DEFAULT_FLOW_PRESET, FLOW_CONFIG_VERSION } from '../config/defaults';
import { computeCamelotCompatibility } from '../djMixEngine';
import { dbToLinear } from '../dsp/CrossfadeCurves';
import { evaluateStrategyDspFrame } from '../dsp/StrategyDspEvaluator';
import type { DeckId, FlowStrategyId, TransitionPlan } from '../execution/TransitionStateMachine';
import {
  FLOW_STRATEGY_LIBRARY,
  getStrategyDefinition,
  isTierSufficient,
  type CapabilityTierRequirement,
} from '../strategies/StrategyLibrary';
import { resolvePairGenreMixPolicy } from '../strategies/GenreTransitionPolicy';

export const MAX_CANDIDATE_PLANS = 12;
export const SIMULATION_SHORTLIST_COUNT = 3;
export const SIMPLICITY_TIE_MARGIN = 0.03;
export const MAX_RUNTIME_STRETCH_PCT = 4.0;
export const MAX_SIMULATED_LOUDNESS_JUMP_LU = 2.0;
export const MAX_SIMULATED_PEAK_DB = -0.3;

export interface OverlapSimulationMetrics {
  readonly simulated: boolean;
  readonly peakDb: number;
  readonly loudnessJumpLu: number;
  readonly bassBuildupDb: number;
  readonly beatPhaseResidualMs: number | null;
  readonly passedSafetyEnvelope: boolean;
  readonly sampleCount: number;
}

export interface MixabilityFactorBreakdown {
  readonly rhythmicCompatibility: number; // 0..1 (20%)
  readonly vocalCollisionAvoidance: number; // 0..1 (20%)
  readonly harmonicCompatibility: number; // 0..1 (15%)
  readonly phraseAlignment: number; // 0..1 (15%)
  readonly energyContinuity: number; // 0..1 (10%)
  readonly bassSpectralBalance: number; // 0..1 (10%)
  readonly structuralArtifactSafety: number; // 0..1 (10%)
}

export interface EvaluatedTransitionCandidate {
  readonly candidateId: string;
  readonly strategy: FlowStrategyId;
  readonly complexityTier: number;
  readonly cueOutMs: number;
  readonly cueInMs: number;
  readonly durationMs: number;
  readonly rateIncoming: number;
  readonly tempoMode: 'direct' | 'half_double' | 'free';
  readonly bpmDeltaPct: number;
  readonly factors: MixabilityFactorBreakdown;
  readonly featureScore: number;
  readonly simulatedScore: number;
  readonly simulation: OverlapSimulationMetrics | null;
  readonly vocalOverlapRatio: number;
  readonly vetoReasons: readonly string[];
  readonly eligible: boolean;
}

export interface PcmAudioSlice {
  readonly samples: Float32Array;
  readonly sampleRate: number;
  /** Offset from track start corresponding to sample index 0 (default 0). */
  readonly windowStartMs?: number;
}

export interface PlanTransitionInput {
  readonly outgoingTrack: GatekeepTrack;
  readonly incomingTrack: GatekeepTrack;
  readonly outgoingProfile: TrackAnalysisProfile;
  readonly incomingProfile: TrackAnalysisProfile;
  readonly queueRevision: number;
  readonly outgoingDeckId?: DeckId;
  readonly incomingDeckId?: DeckId;
  readonly capabilityTier?: CapabilityTierRequirement;
  readonly outgoingPcm?: PcmAudioSlice;
  readonly incomingPcm?: PcmAudioSlice;
  readonly preferSimplerWithinMargin?: boolean;
  readonly configVersion?: string;
  readonly nowMs?: number;
}

export interface TransitionPlanningResult {
  readonly selectedPlan: TransitionPlan;
  readonly selectedCandidate: EvaluatedTransitionCandidate;
  readonly candidatesEvaluatedCount: number;
  readonly simulatedCount: number;
  readonly allCandidates: readonly EvaluatedTransitionCandidate[];
  readonly fallbackTriggered: boolean;
  readonly fallbackReason?: string;
  readonly planningDurationMs: number;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function resolveTempoAlignment(
  outBpm: number | null,
  inBpm: number | null,
  allowsHalfDouble: boolean,
  allowsTimeStretch: boolean
): { rateIncoming: number; bpmDeltaPct: number; tempoMode: 'direct' | 'half_double' | 'free' } {
  if (!outBpm || !inBpm || outBpm <= 0 || inBpm <= 0) {
    return { rateIncoming: 1, bpmDeltaPct: 0, tempoMode: 'free' };
  }
  const directDeltaPct = Math.abs((outBpm - inBpm) / inBpm) * 100;
  let targetBpm = inBpm;
  let bestDelta = directDeltaPct;
  let tempoMode: 'direct' | 'half_double' | 'free' = 'direct';

  if (allowsHalfDouble) {
    const doubled = inBpm * 2;
    const halved = inBpm * 0.5;
    const d2 = Math.abs((outBpm - doubled) / doubled) * 100;
    const d05 = Math.abs((outBpm - halved) / halved) * 100;
    if (d2 < bestDelta) {
      bestDelta = d2;
      targetBpm = doubled;
      tempoMode = 'half_double';
    }
    if (d05 < bestDelta) {
      bestDelta = d05;
      targetBpm = halved;
      tempoMode = 'half_double';
    }
  }

  if (!allowsTimeStretch || bestDelta > MAX_RUNTIME_STRETCH_PCT) {
    return { rateIncoming: 1, bpmDeltaPct: Number(bestDelta.toFixed(2)), tempoMode: bestDelta <= 12 ? tempoMode : 'free' };
  }

  const rawRate = outBpm / targetBpm;
  const clampedRate = clamp(rawRate, 1 - MAX_RUNTIME_STRETCH_PCT / 100, 1 + MAX_RUNTIME_STRETCH_PCT / 100);
  return {
    rateIncoming: Number(clampedRate.toFixed(4)),
    bpmDeltaPct: Number(bestDelta.toFixed(2)),
    tempoMode,
  };
}

function computeIntervalOverlapRatio(
  windowStartMs: number,
  windowDurationMs: number,
  segments: readonly { startMs: number; endMs: number }[]
): number {
  if (windowDurationMs <= 0 || segments.length === 0) return 0;
  const windowEndMs = windowStartMs + windowDurationMs;
  let overlapMs = 0;
  for (const seg of segments) {
    const start = Math.max(windowStartMs, seg.startMs);
    const end = Math.min(windowEndMs, seg.endMs);
    if (end > start) overlapMs += end - start;
  }
  return clamp(overlapMs / windowDurationMs, 0, 1);
}

function nearestBoundaryDistanceMs(targetMs: number, boundaries: readonly number[]): number | null {
  if (boundaries.length === 0) return null;
  let best = Infinity;
  for (const b of boundaries) {
    const dist = Math.abs(b - targetMs);
    if (dist < best) best = dist;
  }
  return Number.isFinite(best) ? best : null;
}

function dedupeSortedAnchors(values: number[], minGapMs: number): number[] {
  const sorted = [...values]
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || v - out[out.length - 1] >= minGapMs) {
      out.push(Math.round(v));
    }
  }
  return out;
}

/**
 * Offline PCM overlap simulator for evaluating real signal peak, loudness jump,
 * low-end buildup, and beat-phase residuals across the top 2-3 transition candidates.
 */
export function simulateTransitionOverlap(params: {
  outgoingPcm: PcmAudioSlice;
  incomingPcm: PcmAudioSlice;
  outgoingProfile: TrackAnalysisProfile;
  incomingProfile: TrackAnalysisProfile;
  strategy: FlowStrategyId;
  cueOutMs: number;
  cueInMs: number;
  durationMs: number;
  rateIncoming: number;
}): OverlapSimulationMetrics {
  const {
    outgoingPcm,
    incomingPcm,
    outgoingProfile,
    incomingProfile,
    strategy,
    cueOutMs,
    cueInMs,
    durationMs,
    rateIncoming,
  } = params;

  const sampleRate = outgoingPcm.sampleRate;
  const def = getStrategyDefinition(strategy);
  const effectiveDurationMs = clamp(durationMs, 250, DEFAULT_FLOW_PRESET.maxCrossfadeMs);
  const overlapSamples = Math.max(256, Math.floor((effectiveDurationMs / 1000) * sampleRate));

  const outStartSample = Math.max(
    0,
    Math.round(((cueOutMs - (outgoingPcm.windowStartMs ?? 0)) / 1000) * sampleRate)
  );
  const inStartSample = Math.max(
    0,
    Math.round(((cueInMs - (incomingPcm.windowStartMs ?? 0)) / 1000) * incomingPcm.sampleRate)
  );
  const rateRatio = (incomingPcm.sampleRate / sampleRate) * clamp(rateIncoming, 0.85, 1.15);

  const outBuf = outgoingPcm.samples;
  const inBuf = incomingPcm.samples;
  const mixed = new Float32Array(overlapSamples);
  const lowBandOut = new Float32Array(overlapSamples);
  const lowBandIn = new Float32Array(overlapSamples);

  // Simple 1-pole 160Hz bass + 4kHz air filters driven by the live StrategyDspEvaluator curves
  const lpfAlpha = Math.exp((-2 * Math.PI * 160) / sampleRate);
  const airAlpha = Math.exp((-2 * Math.PI * 4000) / sampleRate);
  const outBpm = outgoingProfile.localBpmTail.value ?? outgoingProfile.globalBpm.value ?? undefined;
  let outLpState = 0;
  let inLpState = 0;
  let outAirLpState = 0;
  let inAirLpState = 0;
  let maxAbsPeak = 0;
  let sumSq = 0;
  let bassMixSq = 0;

  // Evaluate StrategyDspEvaluator ~200 steps across overlap (~5-20ms per step) so simulation stays fast
  const controlStride = Math.max(128, Math.floor(overlapSamples / 200));
  let outGain = 1;
  let inGain = 0;
  let outBassScale = 1;
  let inBassScale = 1;
  let outHighScale = 1;
  let inHighScale = 1;

  for (let i = 0; i < overlapSamples; i++) {
    const progress = overlapSamples > 1 ? i / (overlapSamples - 1) : 1;
    if (i % controlStride === 0 || i === overlapSamples - 1) {
      const dsp = evaluateStrategyDspFrame(strategy, progress, {
        initialRateIncoming: rateIncoming,
        durationMs: effectiveDurationMs,
        outgoingBpm: outBpm,
      });
      outGain = dsp.outgoing.gain;
      inGain = dsp.incoming.gain;
      const outHpfCut = dsp.outgoing.highpassHz > 95 ? Math.max(0.05, 1 - (dsp.outgoing.highpassHz - 95) / 280) : 1;
      const inHpfCut = dsp.incoming.highpassHz > 95 ? Math.max(0.05, 1 - (dsp.incoming.highpassHz - 95) / 280) : 1;
      outBassScale = dbToLinear(dsp.outgoing.bassGainDb) * outHpfCut;
      inBassScale = dbToLinear(dsp.incoming.bassGainDb) * inHpfCut;
      outHighScale = dbToLinear(dsp.outgoing.highGainDb ?? 0) * (dsp.outgoing.lowpassHz < 8000 ? Math.max(0.25, dsp.outgoing.lowpassHz / 8000) : 1);
      inHighScale = dbToLinear(dsp.incoming.highGainDb ?? 0) * (dsp.incoming.lowpassHz < 8000 ? Math.max(0.25, dsp.incoming.lowpassHz / 8000) : 1);
    }

    const outIdx = outStartSample + i;
    const rawOut = outIdx >= 0 && outIdx < outBuf.length ? outBuf[outIdx] : 0;

    const inFloatIdx = inStartSample + i * rateRatio;
    const inIdx0 = Math.floor(inFloatIdx);
    const inIdx1 = inIdx0 + 1;
    const frac = inFloatIdx - inIdx0;
    const s0 = inIdx0 >= 0 && inIdx0 < inBuf.length ? inBuf[inIdx0] : 0;
    const s1 = inIdx1 >= 0 && inIdx1 < inBuf.length ? inBuf[inIdx1] : s0;
    const rawIn = s0 + (s1 - s0) * frac;

    outLpState = outLpState * lpfAlpha + rawOut * (1 - lpfAlpha);
    inLpState = inLpState * lpfAlpha + rawIn * (1 - lpfAlpha);
    outAirLpState = outAirLpState * airAlpha + rawOut * (1 - airAlpha);
    inAirLpState = inAirLpState * airAlpha + rawIn * (1 - airAlpha);

    const outHighBand = rawOut - outAirLpState;
    const inHighBand = rawIn - inAirLpState;
    const outMidBand = outAirLpState - outLpState;
    const inMidBand = inAirLpState - inLpState;

    const processedOut = outLpState * outBassScale + outMidBand + outHighBand * outHighScale;
    const processedIn = inLpState * inBassScale + inMidBand + inHighBand * inHighScale;

    const mix = processedOut * outGain + processedIn * inGain;
    mixed[i] = mix;
    const absM = Math.abs(mix);
    if (absM > maxAbsPeak) maxAbsPeak = absM;
    sumSq += mix * mix;

    const lowOutContrib = outLpState * outBassScale * outGain;
    const lowInContrib = inLpState * inBassScale * inGain;
    lowBandOut[i] = lowOutContrib;
    lowBandIn[i] = lowInContrib;
    const lowMix = lowOutContrib + lowInContrib;
    bassMixSq += lowMix * lowMix;
  }

  // Compare overlap short-window (200ms) peaks against same-scale 200ms peaks over a 2s solo bar of each track
  const winLen = Math.max(64, Math.floor(0.2 * sampleRate));
  const step = Math.max(32, Math.floor(winLen / 2));
  const measureRefPeakWinSq = (buf: Float32Array, fromSample: number, spanSamples: number, fallback: number): number => {
    const start = Math.max(0, fromSample);
    const end = Math.min(buf.length, start + spanSamples);
    if (end <= start) return fallback;
    if (end - start < winLen) {
      let s = 0;
      for (let i = start; i < end; i++) s += buf[i] * buf[i];
      return Math.max(1e-8, s / (end - start));
    }
    let peakWinSq = 1e-8;
    for (let sIdx = start; sIdx + winLen <= end; sIdx += step) {
      let s = 0;
      for (let i = 0; i < winLen; i++) {
        const v = buf[sIdx + i];
        s += v * v;
      }
      const meanSq = s / winLen;
      if (meanSq > peakWinSq) peakWinSq = meanSq;
    }
    return peakWinSq;
  };
  const barSpanOut = Math.round(2 * sampleRate);
  const barSpanIn = Math.round(2 * incomingPcm.sampleRate);
  const refOutSq = measureRefPeakWinSq(outBuf, outStartSample - Math.min(outStartSample, barSpanOut), barSpanOut, 1e-6);
  const refInSq = measureRefPeakWinSq(inBuf, inStartSample + overlapSamples, barSpanIn, refOutSq);

  const refLufs = -0.691 + 10 * Math.log10((refOutSq + refInSq) * 0.5);
  let maxJumpLu = 0;
  for (let start = 0; start + winLen <= overlapSamples; start += step) {
    let wSq = 0;
    for (let i = 0; i < winLen; i++) {
      const v = mixed[start + i];
      wSq += v * v;
    }
    const wLufs = -0.691 + 10 * Math.log10(Math.max(1e-10, wSq / winLen));
    const jump = Math.max(0, wLufs - refLufs);
    if (jump > maxJumpLu) maxJumpLu = jump;
  }

  // Reference bass RMS vs mixed bass RMS
  let bassRefSq = 0;
  let lpTmp = 0;
  const bassWin = Math.min(outBuf.length, Math.max(256, Math.min(overlapSamples, sampleRate)));
  for (let i = 0; i < bassWin; i++) {
    const s = outStartSample + i < outBuf.length ? outBuf[outStartSample + i] : outBuf[Math.max(0, outStartSample - 1 - i)] || 0;
    lpTmp = lpTmp * lpfAlpha + s * (1 - lpfAlpha);
    bassRefSq += lpTmp * lpTmp;
  }
  const refBassMean = Math.max(1e-9, bassRefSq / Math.max(1, bassWin));
  const mixBassMean = Math.max(1e-9, bassMixSq / Math.max(1, overlapSamples));
  const bassBuildupDb = Number((10 * Math.log10(mixBassMean / refBassMean)).toFixed(2));

  // Beat phase residual across beats inside the overlap window
  let beatPhaseResidualMs: number | null = null;
  if (outgoingProfile.beatTimestampsMs.length > 0 && incomingProfile.beatTimestampsMs.length > 0) {
    const outBeats = outgoingProfile.beatTimestampsMs.filter(
      (t) => t >= cueOutMs && t <= cueOutMs + effectiveDurationMs
    );
    const rate = Math.max(0.5, rateIncoming);
    const inBeatsMapped = incomingProfile.beatTimestampsMs
      .filter((t) => t >= cueInMs && t <= cueInMs + effectiveDurationMs * rate)
      .map((t) => cueOutMs + (t - cueInMs) / rate);

    if (outBeats.length > 0 && inBeatsMapped.length > 0) {
      let sumResidual = 0;
      let count = 0;
      for (const ob of outBeats) {
        let best = Infinity;
        for (const ib of inBeatsMapped) {
          const d = Math.abs(ob - ib);
          if (d < best) best = d;
        }
        if (Number.isFinite(best)) {
          sumResidual += best;
          count++;
        }
      }
      if (count > 0) {
        beatPhaseResidualMs = Number((sumResidual / count).toFixed(2));
      }
    }
  }

  const peakDb = Number((20 * Math.log10(Math.max(1e-6, maxAbsPeak))).toFixed(2));
  const loudnessJumpLu = Number(maxJumpLu.toFixed(2));
  const passedSafetyEnvelope =
    peakDb <= MAX_SIMULATED_PEAK_DB &&
    loudnessJumpLu <= MAX_SIMULATED_LOUDNESS_JUMP_LU &&
    bassBuildupDb <= 3.0;

  void sumSq;
  return {
    simulated: true,
    peakDb,
    loudnessJumpLu,
    bassBuildupDb,
    beatPhaseResidualMs,
    passedSafetyEnvelope,
    sampleCount: overlapSamples,
  };
}

/**
 * Bounded 12-candidate musical transition planner following GATEKEEP FLOW Spec Pages 9-12:
 * - Generates <= 12 anchored candidates across strategies eligible for the active capability tier
 * - Evaluates 7-factor weighted mixability score M and hard vocal/tempo vetoes
 * - Simulates top 2-3 PCM overlaps (when PCM slices exist) to catch clipping, bass buildup, or phase drift
 * - Chooses the simplest strategy within SIMPLICITY_TIE_MARGIN (0.03), falling back to energy_reset when unsafe
 */
export function planTransition(input: PlanTransitionInput): TransitionPlanningResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const capabilityTier = input.capabilityTier ?? 'T2';
  const configVersion = input.configVersion ?? FLOW_CONFIG_VERSION;
  const nowMs = input.nowMs ?? Date.now();
  const preferSimpler = input.preferSimplerWithinMargin ?? true;

  const outDurMs = Math.max(0, input.outgoingProfile.durationMs || input.outgoingTrack.durationMs || 180_000);
  const inDurMs = Math.max(0, input.incomingProfile.durationMs || input.incomingTrack.durationMs || 180_000);

  const outBpm = input.outgoingProfile.localBpmTail.value ?? input.outgoingProfile.globalBpm.value;
  const inBpm = input.incomingProfile.localBpmHead.value ?? input.incomingProfile.globalBpm.value;
  const beatConfidence = Math.min(
    input.outgoingProfile.globalBpm.confidence,
    input.incomingProfile.globalBpm.confidence
  );
  const outKey = input.outgoingProfile.camelotKey.value;
  const inKey = input.incomingProfile.camelotKey.value;
  const bothKeysKnown =
    Boolean(outKey) &&
    Boolean(inKey) &&
    input.outgoingProfile.camelotKey.confidence > 0 &&
    input.incomingProfile.camelotKey.confidence > 0;
  const harmonyFactor =
    bothKeysKnown && outKey && inKey ? computeCamelotCompatibility(outKey, inKey) : 0.55;

  const avgBpm = outBpm ?? inBpm ?? 116;
  const barMs = (60_000 / clamp(avgBpm, 60, 180)) * 4;

  const { policy: genrePolicy, crossGenreJump } = resolvePairGenreMixPolicy(
    input.outgoingTrack,
    input.incomingTrack,
    input.outgoingProfile,
    input.incomingProfile
  );

  // Build structural anchor pools while preserving iconic early hooks & ending climaxes snapped to real downbeats
  const rawOutAnchors: number[] = [];
  const lastOutVoc = input.outgoingProfile.vocalSegmentsMs[input.outgoingProfile.vocalSegmentsMs.length - 1];
  const outTailWave = input.outgoingProfile.midWave.slice(-8);
  const outTailAvg =
    outTailWave.length > 0 ? outTailWave.reduce((a, b) => a + b, 0) / outTailWave.length : 0;
  const hasEndingClimax =
    Boolean(lastOutVoc && lastOutVoc.endMs >= outDurMs - 9_500) || outTailAvg >= 0.56;

  for (const pb of input.outgoingProfile.phraseBoundariesMs) {
    const minExitMs = hasEndingClimax ? outDurMs * 0.65 : outDurMs * 0.5;
    if (pb >= minExitMs && pb <= outDurMs - 4000) rawOutAnchors.push(pb);
  }
  if (hasEndingClimax) {
    // Snap climax exit anchor to the latest known downbeat inside the tail when available
    const tailDownbeats = input.outgoingProfile.downbeatTimestampsMs.filter(
      (d) => d >= outDurMs * 0.65 && d <= outDurMs - 3_500
    );
    const snappedEnd = tailDownbeats.length > 0 ? tailDownbeats[tailDownbeats.length - 1] : Math.max(0, outDurMs - 4_500);
    rawOutAnchors.push(snappedEnd);
  } else {
    const outroSeg = input.outgoingProfile.segments.find((s) => s.kind === 'outro' || s.kind === 'breakdown');
    if (outroSeg) rawOutAnchors.push(outroSeg.startMs);
    if (lastOutVoc) {
      rawOutAnchors.push(Math.min(Math.max(outDurMs * 0.5, outDurMs - 6000), lastOutVoc.endMs + 400));
    }
    rawOutAnchors.push(Math.max(0, outDurMs - 8_000));
  }
  const outAnchors = dedupeSortedAnchors(rawOutAnchors, 3_000).slice(-2);

  const firstInVoc = input.incomingProfile.vocalSegmentsMs[0];
  const inHeadWave = input.incomingProfile.midWave.slice(0, 6);
  const inHeadAvg =
    inHeadWave.length > 0 ? inHeadWave.reduce((a, b) => a + b, 0) / inHeadWave.length : 0;
  const hasOpeningHook =
    Boolean(firstInVoc && firstInVoc.startMs <= genrePolicy.preserveHookIntroWindowMs) || inHeadAvg >= 0.52;

  const rawInAnchors: number[] = [0];
  if (!hasOpeningHook) {
    for (const pb of input.incomingProfile.phraseBoundariesMs) {
      if (pb > 500 && pb <= Math.min(28_000, inDurMs * 0.25)) rawInAnchors.push(pb);
    }
    const dropSeg = input.incomingProfile.segments.find((s) => s.kind === 'drop' || s.kind === 'chorus');
    if (dropSeg && dropSeg.startMs <= Math.min(36_000, inDurMs * 0.35)) rawInAnchors.push(dropSeg.startMs);
  }
  const inAnchors = dedupeSortedAnchors(rawInAnchors, 2_500).slice(0, 2);

  const isHalfDoubleBpm = Boolean(
    outBpm &&
    inBpm &&
    (Math.abs(outBpm * 2 - inBpm) / Math.max(1, outBpm * 2, inBpm) <= 0.09 ||
      Math.abs(inBpm * 2 - outBpm) / Math.max(1, inBpm * 2, outBpm) <= 0.09)
  );

  const baseT2Strategies: FlowStrategyId[] = [
    ...(isHalfDoubleBpm ? (['half_double_time'] as FlowStrategyId[]) : []),
    ...genrePolicy.preferredStrategies,
    'harmonic_bridge',
    'bass_exchange',
    'sidechain_pulse',
    'breakdown_lift',
    'rhythm_lock',
    'vocal_relay',
    'echo_out',
    'filter_echo_wash',
    'drop_handover',
    'stutter_drop',
    'half_double_time',
    'percussive_handoff',
    'velvet_blend',
    'dub_bridge',
    'continuity',
    'dissolve',
    'atmospheric_passage',
    'energy_reset',
  ];
  const seenStrat = new Set<FlowStrategyId>();
  const orderedT2 = baseT2Strategies.filter((s) => {
    if (seenStrat.has(s)) return false;
    seenStrat.add(s);
    return true;
  });

  const strategyPriority: FlowStrategyId[] =
    capabilityTier === 'T0'
      ? ['energy_reset']
      : capabilityTier === 'T1'
        ? genrePolicy.family === 'rap_hiphop' || crossGenreJump
          ? ['drop_handover', 'percussive_handoff', 'continuity', 'energy_reset']
          : ['continuity', 'percussive_handoff', 'drop_handover', 'energy_reset']
        : orderedT2;

  const generated: EvaluatedTransitionCandidate[] = [];
  let seq = 0;

  for (const strategy of strategyPriority) {
    if (generated.length >= MAX_CANDIDATE_PLANS) break;
    const def = FLOW_STRATEGY_LIBRARY[strategy];
    if (!isTierSufficient(capabilityTier, def.minTierRequired)) continue;

    // Pair strategies with up to 2 best anchor variants without starving strategy diversity in 12 slots
    for (let a = 0; a < outAnchors.length && generated.length < MAX_CANDIDATE_PLANS; a++) {
      // Reserve tail budget for remaining distinct strategies (single best anchor each)
      if (a > 0 && generated.length >= MAX_CANDIDATE_PLANS - 5) break;

      const cueOutRaw = outAnchors[a];
      const cueInRaw = strategy === 'drop_handover' && inAnchors.length > 1 ? inAnchors[inAnchors.length - 1] : inAnchors[0];

      const rawOverlapMs = clamp(
        Math.round(def.defaultOverlapBars * barMs),
        def.minDurationMs,
        Math.min(def.maxDurationMs, DEFAULT_FLOW_PRESET.maxCrossfadeMs)
      );
      const safeMaxDur = outDurMs < DEFAULT_FLOW_PRESET.minTrackDurationForCrossfadeMs
        ? Math.min(rawOverlapMs, Math.max(0, Math.round(outDurMs * 0.3)))
        : rawOverlapMs;
      const durationMs = clamp(safeMaxDur, 0, DEFAULT_FLOW_PRESET.maxCrossfadeMs);
      const cueOutMs = clamp(cueOutRaw, 0, Math.max(0, outDurMs - durationMs));
      const cueInMs = clamp(cueInRaw, 0, Math.max(0, inDurMs - durationMs));

      const tempo = resolveTempoAlignment(outBpm, inBpm, def.allowsHalfDoubleTime, def.allowsTimeStretch);

      const vetoReasons: string[] = [];
      if (def.requiresBeatGrid && beatConfidence < def.minBeatConfidence) {
        vetoReasons.push(`beat_confidence_low:${beatConfidence.toFixed(2)}<${def.minBeatConfidence}`);
      }
      if (def.requiresHarmonyMatch && (!bothKeysKnown || harmonyFactor < def.minHarmonyCompatibility)) {
        vetoReasons.push(`harmony_insufficient:${harmonyFactor.toFixed(2)}`);
      }
      if (outBpm && inBpm && tempo.bpmDeltaPct > def.maxBpmDeltaPct && strategy !== 'energy_reset') {
        vetoReasons.push(`bpm_delta_exceeds:${tempo.bpmDeltaPct}%>${def.maxBpmDeltaPct}%`);
      }
      if (strategy === 'half_double_time' && tempo.tempoMode !== 'half_double') {
        vetoReasons.push('not_half_double_multiple');
      }

      // Vocal collision check
      const outVocOverlap = computeIntervalOverlapRatio(
        cueOutMs,
        durationMs,
        input.outgoingProfile.vocalSegmentsMs
      );
      const inVocOverlap = computeIntervalOverlapRatio(
        cueInMs,
        durationMs,
        input.incomingProfile.vocalSegmentsMs
      );
      const simultaneousVocalRatio = clamp(Math.min(outVocOverlap, inVocOverlap), 0, 1);
      if (simultaneousVocalRatio > 0.65 && strategy !== 'energy_reset' && strategy !== 'vocal_relay') {
        vetoReasons.push(`vocal_collision:${simultaneousVocalRatio.toFixed(2)}`);
      }
      if (simultaneousVocalRatio > 0.85 && strategy === 'vocal_relay') {
        vetoReasons.push(`heavy_dual_vocals:${simultaneousVocalRatio.toFixed(2)}`);
      }

      // Compute 7-factor mixability score M (Spec Page 10 weights: 20/20/15/15/10/10/10)
      const rhythmicCompatibility =
        strategy === 'energy_reset'
          ? 0.68
          : clamp(
              (1 - Math.min(tempo.bpmDeltaPct, 18) / 18) * (outBpm && inBpm ? 0.6 + beatConfidence * 0.4 : 0.45),
              0,
              1
            );

      const vocalCollisionAvoidance =
        strategy === 'vocal_relay'
          ? clamp(1 - simultaneousVocalRatio * 0.6, 0, 1)
          : clamp(1 - simultaneousVocalRatio * 1.15, 0, 1);

      const outPhraseDist = nearestBoundaryDistanceMs(cueOutMs, input.outgoingProfile.phraseBoundariesMs);
      const inPhraseDist = nearestBoundaryDistanceMs(cueInMs, input.incomingProfile.phraseBoundariesMs);
      const scoreDist = (d: number | null) => (d === null ? 0.5 : d <= 60 ? 1.0 : d <= 400 ? 0.8 : 0.55);
      const phraseAlignment = Number(((scoreDist(outPhraseDist) + scoreDist(inPhraseDist)) * 0.5).toFixed(3));

      const outE = input.outgoingProfile.energy.value ?? 0.55;
      const inE = input.incomingProfile.energy.value ?? 0.55;
      const energyDelta = Math.abs(outE - inE);
      const energyContinuity =
        strategy === 'drop_handover' || strategy === 'breakdown_lift' || strategy === 'stutter_drop'
          ? clamp(0.7 + (inE - outE) * 0.5, 0.35, 1)
          : clamp(1 - energyDelta * 1.2, 0.25, 1);

      const outBass = input.outgoingProfile.bassEnergy.value ?? 0.45;
      const inBass = input.incomingProfile.bassEnergy.value ?? 0.45;
      const bassClash = Math.min(outBass, inBass);
      const bassSpectralBalance = def.usesBassCrossover
        ? clamp(0.88 - Math.max(0, bassClash - 0.75) * 0.4, 0.4, 1)
        : def.usesFilterSweep
          ? 0.82
          : clamp(0.9 - bassClash * 0.45, 0.35, 1);

      const structuralArtifactSafety =
        durationMs <= DEFAULT_FLOW_PRESET.maxCrossfadeMs && durationMs >= 0 && cueOutMs >= 0 && cueInMs >= 0
          ? vetoReasons.length === 0
            ? 0.94
            : 0.4
          : 0;

      const factors: MixabilityFactorBreakdown = {
        rhythmicCompatibility: Number(rhythmicCompatibility.toFixed(3)),
        vocalCollisionAvoidance: Number(vocalCollisionAvoidance.toFixed(3)),
        harmonicCompatibility: Number(harmonyFactor.toFixed(3)),
        phraseAlignment,
        energyContinuity: Number(energyContinuity.toFixed(3)),
        bassSpectralBalance: Number(bassSpectralBalance.toFixed(3)),
        structuralArtifactSafety: Number(structuralArtifactSafety.toFixed(3)),
      };

      const weightedM =
        0.20 * factors.rhythmicCompatibility +
        0.20 * factors.vocalCollisionAvoidance +
        0.15 * factors.harmonicCompatibility +
        0.15 * factors.phraseAlignment +
        0.10 * factors.energyContinuity +
        0.10 * factors.bassSpectralBalance +
        0.10 * factors.structuralArtifactSafety;

      const featureScore = Number(weightedM.toFixed(4));
      seq++;
      generated.push({
        candidateId: `cand-${input.queueRevision}-${seq}-${strategy}`,
        strategy,
        complexityTier: def.complexityTier,
        cueOutMs,
        cueInMs,
        durationMs,
        rateIncoming: tempo.rateIncoming,
        tempoMode: tempo.tempoMode,
        bpmDeltaPct: tempo.bpmDeltaPct,
        factors,
        featureScore,
        simulatedScore: featureScore,
        simulation: null,
        vocalOverlapRatio: Number(simultaneousVocalRatio.toFixed(3)),
        vetoReasons,
        eligible: vetoReasons.length === 0,
      });
    }
  }

  // Sort eligible candidates first by featureScore descending; if PCM is present, also include top lower-complexity candidate within margin
  const eligibleSorted = generated
    .filter((c) => c.eligible)
    .sort((a, b) => b.featureScore - a.featureScore);

  const shortlist: EvaluatedTransitionCandidate[] = eligibleSorted.slice(0, Math.min(2, SIMULATION_SHORTLIST_COUNT));
  const bestFeat = eligibleSorted[0];
  if (bestFeat && shortlist.length < SIMULATION_SHORTLIST_COUNT) {
    const simplestContender = eligibleSorted.find(
      (c) =>
        !shortlist.some((s) => s.candidateId === c.candidateId) &&
        c.complexityTier <= 1 &&
        c.featureScore >= bestFeat.featureScore - SIMPLICITY_TIE_MARGIN * 1.5
    );
    if (simplestContender) shortlist.push(simplestContender);
  }
  for (const c of eligibleSorted) {
    if (shortlist.length >= SIMULATION_SHORTLIST_COUNT) break;
    if (!shortlist.some((s) => s.candidateId === c.candidateId)) shortlist.push(c);
  }
  const shortlistIds = new Set(shortlist.map((c) => c.candidateId));
  let simulatedCount = 0;

  const finalCandidates = generated.map((cand): EvaluatedTransitionCandidate => {
    if (!shortlistIds.has(cand.candidateId) || !input.outgoingPcm || !input.incomingPcm) {
      return cand;
    }
    simulatedCount++;
    const sim = simulateTransitionOverlap({
      outgoingPcm: input.outgoingPcm,
      incomingPcm: input.incomingPcm,
      outgoingProfile: input.outgoingProfile,
      incomingProfile: input.incomingProfile,
      strategy: cand.strategy,
      cueOutMs: cand.cueOutMs,
      cueInMs: cand.cueInMs,
      durationMs: cand.durationMs,
      rateIncoming: cand.rateIncoming,
    });

    let penalty = 0;
    const updatedVetos = [...cand.vetoReasons];
    if (sim.peakDb > MAX_SIMULATED_PEAK_DB) {
      penalty += 0.18;
      if (sim.peakDb > -0.05) updatedVetos.push(`sim_peak_clip:${sim.peakDb}dB`);
    }
    if (sim.loudnessJumpLu > MAX_SIMULATED_LOUDNESS_JUMP_LU) {
      penalty += Math.min(0.25, (sim.loudnessJumpLu - MAX_SIMULATED_LOUDNESS_JUMP_LU) * 0.08);
    }
    if (sim.bassBuildupDb > 2.5) {
      penalty += Math.min(0.2, (sim.bassBuildupDb - 2.5) * 0.06);
    }
    if (sim.beatPhaseResidualMs !== null && sim.beatPhaseResidualMs > 25) {
      penalty += Math.min(0.15, (sim.beatPhaseResidualMs - 25) * 0.003);
    }

    return {
      ...cand,
      simulatedScore: Number(clamp(cand.featureScore - penalty, 0, 1).toFixed(4)),
      simulation: sim,
      vetoReasons: updatedVetos,
      eligible: updatedVetos.length === 0,
    };
  });

  const simulatedEligible = finalCandidates.filter((c) => c.eligible && c.simulation !== null);
  const postSimEligible = (simulatedEligible.length > 0 ? simulatedEligible : finalCandidates.filter((c) => c.eligible))
    .sort((a, b) => b.simulatedScore - a.simulatedScore);

  let selectedCandidate: EvaluatedTransitionCandidate | undefined;
  let fallbackTriggered = false;
  let fallbackReason: string | undefined;

  if (postSimEligible.length > 0) {
    const best = postSimEligible[0];
    if (preferSimpler) {
      // Spec Page 11: "Between two transition candidates within a small quality margin, choose the simpler strategy."
      const withinMargin = postSimEligible.filter(
        (c) => c.simulatedScore >= best.simulatedScore - SIMPLICITY_TIE_MARGIN
      );
      withinMargin.sort((a, b) => a.complexityTier - b.complexityTier || b.simulatedScore - a.simulatedScore);
      selectedCandidate = withinMargin[0];
    } else {
      selectedCandidate = best;
    }
  } else {
    fallbackTriggered = true;
    fallbackReason = 'No candidate passed musical/safety constraints; downgraded to energy_reset.';
    selectedCandidate =
      finalCandidates.find((c) => c.strategy === 'energy_reset') ?? {
        candidateId: `cand-${input.queueRevision}-fallback`,
        strategy: 'energy_reset',
        complexityTier: 0,
        cueOutMs: Math.max(0, outDurMs - 1_500),
        cueInMs: 0,
        durationMs: Math.min(1_500, Math.round(outDurMs * 0.25)),
        rateIncoming: 1,
        tempoMode: 'free',
        bpmDeltaPct: 0,
        factors: {
          rhythmicCompatibility: 0.6,
          vocalCollisionAvoidance: 0.9,
          harmonicCompatibility: 0.55,
          phraseAlignment: 0.5,
          energyContinuity: 0.7,
          bassSpectralBalance: 0.85,
          structuralArtifactSafety: 0.9,
        },
        featureScore: 0.68,
        simulatedScore: 0.68,
        simulation: null,
        vocalOverlapRatio: 0,
        vetoReasons: [],
        eligible: true,
      };
  }

  const headroomDb =
    selectedCandidate.simulation && selectedCandidate.simulation.peakDb > -1.5
      ? Number(Math.max(-6, -1.5 - (selectedCandidate.simulation.peakDb + 1.5)).toFixed(2))
      : -1.5;

  const selectedPlan: TransitionPlan = {
    planId: `plan-${input.queueRevision}-${selectedCandidate.strategy}-${nowMs}`,
    queueRevision: input.queueRevision,
    outgoingDeckId: input.outgoingDeckId ?? 'deckA',
    incomingDeckId: input.incomingDeckId ?? 'deckB',
    outgoingTrackId: input.outgoingTrack.id,
    incomingTrackId: input.incomingTrack.id,
    strategy: selectedCandidate.strategy,
    cueOutMs: selectedCandidate.cueOutMs,
    cueInMs: selectedCandidate.cueInMs,
    durationMs: selectedCandidate.durationMs,
    rateOutgoing: 1,
    rateIncoming: selectedCandidate.rateIncoming,
    lyricOwnership: selectedCandidate.vocalOverlapRatio > 0.35 ? 'outgoing' : 'incoming',
    artworkOwnership: 'incoming',
    headroomDb,
    confidence: selectedCandidate.simulatedScore,
    fallbackStrategy: 'energy_reset',
    createdAtMs: nowMs,
    expiresAtMs: nowMs + DEFAULT_FLOW_PRESET.planExpiryMs,
    configVersion,
  };

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    selectedPlan,
    selectedCandidate,
    candidatesEvaluatedCount: finalCandidates.length,
    simulatedCount,
    allCandidates: finalCandidates,
    fallbackTriggered,
    fallbackReason,
    planningDurationMs: Number((t1 - t0).toFixed(3)),
  };
}
