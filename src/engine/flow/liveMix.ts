import { DEFAULT_FLOW_PRESET } from './config/defaults';
import { type fetchLyrics, type LyricLine } from '../../lib/lrclib';
import type { GatekeepTrack } from '../types/track';
import type { TrackAnalysisProfile } from './analysis/TrackAnalysisProfile';
import { getSharedAnalysisProfileCache, resolveTrackSourceVersion } from './cache/AnalysisProfileCache';
import { computeSmartDjTransition, getCachedTrackAudioCues, type DjMixIntensity, type DjTransitionSummary } from './djMixEngine';
import { analyzeOutgoingLyricStructure, findMeaningfulWordBridge, isSungLyricLine } from './planning/LyricStructure';
import { recordTransitionPlanSnapshot } from './diagnostics/FlowLabDiagnostics';
import { dbToLinear } from './dsp/CrossfadeCurves';
import { evaluateStrategyDspFrame, type StrategyDspEvaluation } from './dsp/StrategyDspEvaluator';
import type { TransitionPlan } from './execution/TransitionStateMachine';
import { planTransition } from './planning/TransitionPlanner';

export function resolveLiveCrossfadeDurationMs(trackDurationMs: number, plannedCrossfadeMs: number): number {
  if (!Number.isFinite(trackDurationMs) || trackDurationMs < 12_000) return 0;
  if (trackDurationMs >= DEFAULT_FLOW_PRESET.minTrackDurationForCrossfadeMs) {
    return Math.min(
      DEFAULT_FLOW_PRESET.maxCrossfadeMs,
      Math.max(1800, plannedCrossfadeMs || DEFAULT_FLOW_PRESET.defaultCrossfadeMs)
    );
  }
  return Math.min(4500, Math.max(2000, Math.round(trackDurationMs * 0.22)));
}

export interface DjLiveFrame {
  outgoingGain: number;
  incomingGain: number;
  impactProgress: number;
  echoSend: number;
  incomingPositionMs: number;
  outgoingPositionMs: number;
  stageName?: string;
  outgoingTapeRate?: number;
  reverbSend?: number;
  stutterWet?: number;
}

interface PairContext {
  queueRevision: number;
  currentTimeMs?: number;
  djMixIntensity?: DjMixIntensity;
  lyrics: readonly LyricLine[];
}

function enrich(track: GatekeepTrack, profile: TrackAnalysisProfile | null, edge: 'outro' | 'intro') {
  const cues = profile?.mixCues;
  if (!profile && !cues) return track;
  const info = track.flowAnalysis;
  const edgeBpm = edge === 'outro' ? cues?.outroBpm ?? cues?.detectedBpm : cues?.detectedBpm;
  const edgeEnergy = edge === 'outro' ? cues?.outroEnergy ?? cues?.introEnergy : cues?.introEnergy;
  return {
    ...track,
    flowAnalysis: {
      ...info,
      bpm: info?.bpm ?? edgeBpm ?? (profile && profile.globalBpm.confidence >= 0.5 ? profile.globalBpm.value ?? undefined : undefined),
      musicalKey: info?.musicalKey ?? (profile && profile.camelotKey.confidence >= 0.5 ? profile.camelotKey.value ?? undefined : undefined),
      energy: info?.energy ?? edgeEnergy ?? profile?.energy.value ?? undefined,
    },
  };
}

interface PendingLyricFetch {
  key: string;
  controller: AbortController;
  first?: number;
  synced?: readonly LyricLine[];
}

/** Each player keeps one memoized pair. No profile lookup in the render or DSP loop. */
export function createLiveMixPlanner(loadLyrics?: typeof fetchLyrics) {
  let last: DjTransitionSummary | undefined;
  let previous: readonly unknown[] = [];
  let pending: PendingLyricFetch | undefined;
  return (from: GatekeepTrack, to: GatekeepTrack, durationMs: number, state: PairContext, volumeOnly = false) => {
    // Fetch the next opening & lyric structure before arming. Never replace the playing track's lyrics.
    const key = resolveTrackSourceVersion(to);
    if (pending && pending.key !== key) {
      pending.controller.abort();
      pending = undefined;
    }
    const remaining = durationMs - (state.currentTimeMs ?? 0);
    if (loadLyrics && !pending && (state.currentTimeMs ?? 0) >= 6000 && remaining > 6000) {
      const request: PendingLyricFetch = { key, controller: new AbortController() };
      pending = request;
      void loadLyrics(to.title, to.artist, to.durationMs ? to.durationMs / 1000 : undefined, request.controller.signal)
        .then(result => {
          if (pending !== request || !result || result.source === 'lrclib-plain-estimated') return;
          request.synced = result.synced;
          const first = result.synced.find(isSungLyricLine);
          if (first) request.first = Math.max(0, first.timeMs - (result.introOffsetMs ?? 0));
        }).catch(() => undefined);
    }
    const cache = getSharedAnalysisProfileCache();
    const outProfile = cache.getSync(from.id, resolveTrackSourceVersion(from));
    const inProfile = cache.getSync(to.id, key);
    const outCues = outProfile?.mixCues ?? getCachedTrackAudioCues(from.id);
    const inCues = inProfile?.mixCues ?? getCachedTrackAudioCues(to.id);
    const inputs = [from.id, to.id, from.flowAnalysis, to.flowAnalysis, from.albumArt, to.albumArt,
      Math.round(durationMs), to.durationMs, state.queueRevision, state.djMixIntensity, state.lyrics, volumeOnly,
      outProfile, inProfile, outCues, inCues, pending?.first, pending?.synced];
    if (last && inputs.every((value, i) => previous[i] === value)) return last;
    previous = inputs;

    const outgoing = enrich(from, outProfile, 'outro');
    const incoming = enrich(to, inProfile, 'intro');
    const intensity: DjMixIntensity = state.djMixIntensity ?? 'heavy';
    const lyricStruct = analyzeOutgoingLyricStructure(state.lyrics, durationMs);
    const sungLines = state.lyrics.filter(isSungLyricLine);
    const lyric = sungLines.at(-1);
    const word = lyric?.words?.at(-1);
    const lastLyricMs = lyric && lyric.timeMs > 0
      ? word && !word.isEstimated && word.endMs > lyric.timeMs ? word.endMs : lyric.timeMs + 3500
      : undefined;
    const minOutBound = intensity === 'light'
      ? Math.max(Math.round(durationMs * 0.52), durationMs - 65_000)
      : Math.max(55_000, Math.min(78_000, Math.round(durationMs * 0.42)));
    const maxOutBound = intensity === 'light'
      ? Math.max(minOutBound, durationMs - 14_000)
      : Math.min(durationMs - 14_000, Math.max(75_000, Math.min(120_000, Math.round(durationMs * 0.78))));
    const wordBridge = !volumeOnly && intensity !== 'crossfade' && durationMs >= 75_000 && pending?.synced?.length
      ? findMeaningfulWordBridge({
          outgoingLyrics: state.lyrics,
          incomingLyrics: pending.synced,
          minOutMs: minOutBound,
          maxOutMs: maxOutBound,
          maxInMs: intensity === 'light' ? 24_000 : 38_000,
          protectedZones: lyricStruct.protectedZones,
          preferredOutMs: intensity === 'light'
            ? Math.min(maxOutBound, Math.max(minOutBound, durationMs - 45_000))
            : Math.min(maxOutBound, Math.max(minOutBound, Math.min(104_000, Math.round(durationMs * 0.62)))),
        })
      : null;
    // An intro-only probe cannot tell us where the last sung note ends.
    const coversTail = Boolean(outProfile && outProfile.windowEndMs >= durationMs - 1000);
    const hasTailCues = Boolean(outCues?.source === 'decoded' && outCues.outroLevelDb !== undefined);
    const lastVocal = coversTail ? outProfile!.vocalSegmentsMs.at(-1)?.endMs : undefined;
    const endOfVoice = lastLyricMs ?? lastVocal ?? 0;
    const opening = pending?.first ?? (inProfile?.windowStartMs === 0 ? inProfile.vocalSegmentsMs[0]?.startMs : undefined);
    const openingVocal = opening !== undefined && opening <= 2000;
    const vocalOverlap = endOfVoice > durationMs - 6000 && opening !== undefined && opening < 6000;
    // Use feature scoring where it has coverage. Keep the live outro grid and
    // vocal-safe cue bounds even if a cached candidate proposed an earlier cut.
    const outroTailProfile: TrackAnalysisProfile | null = !outProfile ? null : coversTail ? outProfile : hasTailCues ? {
      ...outProfile,
      localBpmTail: outCues?.outroBpm !== undefined
        ? { ...outProfile.localBpmTail, value: outCues.outroBpm, confidence: 0.78 }
        : outProfile.localBpmTail,
      energy: outCues?.outroEnergy !== undefined
        ? { ...outProfile.energy, value: outCues.outroEnergy }
        : outProfile.energy,
      bassEnergy: outCues?.outroBassEnergy !== undefined
        ? { ...outProfile.bassEnergy, value: outCues.outroBassEnergy }
        : outProfile.bassEnergy,
      vocalSegmentsMs: lastLyricMs ? [{ startMs: Math.max(0, lastLyricMs - 2500), endMs: lastLyricMs }] : [],
      downbeatTimestampsMs: outCues?.outroBeatFromEndMs !== undefined
        ? [Math.max(0, durationMs - outCues.outroBeatFromEndMs)]
        : [],
      phraseBoundariesMs: outCues?.outroBeatFromEndMs !== undefined
        ? [Math.max(0, durationMs - outCues.outroBeatFromEndMs)]
        : [],
      midWave: outCues?.outroEdge?.level ?? [],
      bassWave: outCues?.outroEdge?.bass ?? [],
    } : null;
    const ranked = !volumeOnly && outroTailProfile && inProfile && inProfile.windowStartMs === 0
      ? planTransition({ outgoingTrack: outgoing, incomingTrack: incoming, outgoingProfile: outroTailProfile,
          incomingProfile: inProfile, queueRevision: state.queueRevision, capabilityTier: 'T2' })
      : undefined;
    if (ranked) recordTransitionPlanSnapshot(ranked);
    const bassOut = outCues?.outroBassEnergy ?? outProfile?.bassEnergy.value ?? 0;
    const bassIn = inCues?.introBassEnergy ?? inProfile?.bassEnergy.value ?? 0;
    const percOut = outProfile?.percussionDensity.value ?? 0;
    const percIn = inProfile?.percussionDensity.value ?? 0;
    last = computeSmartDjTransition(
      { ...outgoing, durationMs, lastLyricMs: endOfVoice || undefined },
      { ...incoming, firstLyricMs: opening },
      {
        outgoingCues: outCues, incomingCues: inCues,
        outgoingProfile: outroTailProfile ?? outProfile,
        incomingProfile: inProfile,
        outgoingAlbumArt: from.albumArt, incomingAlbumArt: to.albumArt,
        intensity,
        outgoingPhraseBreaksMs: lyricStruct.phraseBreaksMs.length > 0 ? lyricStruct.phraseBreaksMs : undefined,
        outgoingPostHookBreaksMs: lyricStruct.postHookBreaksMs.length > 0 ? lyricStruct.postHookBreaksMs : undefined,
        outgoingProtectedZones: lyricStruct.protectedZones.length > 0 ? lyricStruct.protectedZones : undefined,
        wordBridge,
        evidence: {
          volumeOnly, openingVocal, vocalOverlap,
          heavyBass: Math.min(bassOut, bassIn) >= 0.62,
          percussionDensity: percOut > 0 && percIn > 0 ? Math.min(percOut, percIn) : undefined,
          candidate: ranked?.selectedPlan.strategy,
        },
      }
    );
    const effectiveMs = resolveLiveCrossfadeDurationMs(durationMs, last.durationMs);
    if (last.durationMs !== effectiveMs) {
      const shiftMs = last.durationMs - effectiveMs;
      last = { ...last, durationMs: effectiveMs, cueOutMs: Math.max(0, last.cueOutMs + shiftMs),
        beatOffsetMs: last.beatOffsetMs === undefined ? undefined : last.beatOffsetMs - shiftMs };
    }
    return last;
  };
}

export interface LiveMix {
  plan: TransitionPlan;
  summary: DjTransitionSummary;
  startTimeMs: number;
  durationMs: number;
  cueInMs: number;
  cueOutMs: number;
  rateIncoming: number;
  nextReviewMs?: number;
  /** First media position at which the loaded plan actually needed its standby deck. */
  standbyRequestedMs?: number;
}

/** Keep the outgoing marker fixed near the cut, but let newly fetched vocals
 * move the opening needle while the standby is still muted. */
export function reviewArmedMix(mix: LiveMix, candidate: DjTransitionSummary, timeMs: number) {
  if (timeMs < mix.cueOutMs - 4_500) return candidate;
  if (candidate.cueInMs === mix.cueInMs) return mix.summary;
  return { ...candidate, cueOutMs: mix.cueOutMs, durationMs: mix.durationMs };
}

/** Never change strategy during execution. Use the real overlap when a stream starts late. */
export function updateLiveMix(mix: LiveMix, summary: DjTransitionSummary, durationMs: number) {
  mix.cueOutMs = summary.cueOutMs;
  mix.cueInMs = summary.cueInMs;
  mix.rateIncoming = summary.rateIncoming;
  mix.durationMs = durationMs;
  const scale = summary.durationMs > 0 && durationMs !== summary.durationMs
    ? durationMs / summary.durationMs
    : 1;
  mix.summary = durationMs === summary.durationMs ? summary : {
    ...summary,
    durationMs,
    incomingHoldMs: summary.incomingHoldMs ? Math.round(summary.incomingHoldMs * scale) : summary.incomingHoldMs,
    setupDurationMs: summary.setupDurationMs ? Math.round(summary.setupDurationMs * scale) : summary.setupDurationMs,
  };
  mix.plan = {
    ...mix.plan, strategy: summary.strategy ?? 'continuity', durationMs,
    cueOutMs: summary.cueOutMs, cueInMs: summary.cueInMs, rateIncoming: summary.rateIncoming,
  };
}

export function evaluateLiveMixFrame(mix: LiveMix, progress: number): StrategyDspEvaluation {
  const { summary, plan } = mix;
  const frame = evaluateStrategyDspFrame(plan.strategy, progress, {
    initialRateIncoming: mix.rateIncoming, headroomDb: plan.headroomDb,
    durationMs: mix.durationMs, outgoingBpm: summary.outgoingBpm,
    beatOffsetMs: summary.beatOffsetMs === undefined ? undefined :
      summary.beatOffsetMs + mix.cueOutMs - mix.startTimeMs,
    choreographyStyle: summary.choreographyStyle,
    fxHints: summary.fxHints,
    incomingHoldMs: summary.incomingHoldMs,
    setupDurationMs: summary.setupDurationMs,
    vocalProtected: summary.vocalProtected,
  });
  // Ease the louder recording down only inside the overlap. Never amplify
  // quiet masters, touch the listener's volume or leave a trim after handoff.
  const delta = summary.levelDeltaDb;
  if (!delta || !Number.isFinite(delta) || Math.abs(delta) < 1) return frame;
  const side = delta > 0 ? 'incoming' : 'outgoing';
  const trimDb = Math.min(4, Math.abs(delta) * 0.5) * Math.sin(Math.PI * frame.progress) ** 2;
  return { ...frame, [side]: { ...frame[side], gain: frame[side].gain * dbToLinear(-trimDb) } };
}

export function liveMixTelemetry(mix: LiveMix, frame: StrategyDspEvaluation, outgoingPositionMs: number, incomingPositionMs: number) {
  return {
    status: 'EXECUTING' as const, progress: frame.progress, plan: mix.summary,
    frame: {
      outgoingGain: frame.outgoing.gain, incomingGain: frame.incoming.gain,
      impactProgress: frame.impactProgress, echoSend: frame.outgoing.echoSend ?? 0,
      outgoingPositionMs, incomingPositionMs,
      stageName: frame.stageName,
      outgoingTapeRate: frame.outgoingTapeRate,
      reverbSend: frame.outgoing.reverbSend ?? 0,
      stutterWet: frame.outgoing.stutterWet ?? 0,
    },
  };
}
