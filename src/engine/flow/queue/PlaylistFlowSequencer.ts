import type { GatekeepTrack, QueueEntryMeta } from '../../types';
import { getSharedAnalysisProfileCache, resolveTrackSourceVersion } from '../cache/AnalysisProfileCache';
import { extractTrackContextProfile } from '../context/ContextRanker';
import {
  computeBeatmatchRate,
  computeCamelotCompatibility,
  getCachedTrackAudioCues,
  musicalKeyToCamelot,
  resolveTrackBpm,
} from '../djMixEngine';
import { classifyGenreMixFamily } from '../strategies/GenreTransitionPolicy';

function resolveLiveSequencerBpm(track: GatekeepTrack): number {
  const decodedCues = getCachedTrackAudioCues(track.id);
  if (decodedCues?.detectedBpm && Number.isFinite(decodedCues.detectedBpm) && decodedCues.detectedBpm >= 45) {
    return decodedCues.detectedBpm;
  }
  const cachedProfile = getSharedAnalysisProfileCache().getSync(track.id, resolveTrackSourceVersion(track));
  if (cachedProfile?.globalBpm?.value && Number.isFinite(cachedProfile.globalBpm.value) && cachedProfile.globalBpm.value >= 45) {
    return cachedProfile.globalBpm.value;
  }
  return resolveTrackBpm(track);
}

/**
 * Resolves the trailing contiguous slice `[suffixStart, entries.length)` eligible for
 * in-playlist harmonic/tempo/genre sequencing.
 * Protects `currentIndex`, any `commitLocked`, `explicit_next`, `user_queue`, or `album` entries.
 */
export function resolveEligiblePlaylistMixSuffixStart(
  entries: readonly QueueEntryMeta[],
  currentIndex: number
): number {
  const safeCurrent = Math.max(-1, currentIndex);
  let lastProtectedIndex = safeCurrent;

  for (let i = safeCurrent + 1; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || entry.commitLocked || entry.origin !== 'saved_playlist') {
      lastProtectedIndex = i;
    }
  }

  return Math.min(entries.length, lastProtectedIndex + 1);
}

/**
 * Reorders uncommitted tracks strictly within the same playlist so consecutive songs share
 * compatible genre family, language, tempo pocket (+-6% or half/double), Camelot key, and energy curve.
 * Never adds outside tracks and never overrides explicit Play Next / commitLocked items.
 */
export function sequencePlaylistForDjFlow(
  queue: readonly GatekeepTrack[],
  entries: readonly QueueEntryMeta[],
  currentIndex: number
): {
  changed: boolean;
  suffixStart: number;
  nextQueue: GatekeepTrack[];
  nextEntries: QueueEntryMeta[];
  orderedIds: string[];
} {
  const suffixStart = resolveEligiblePlaylistMixSuffixStart(entries, currentIndex);
  const suffixTracks = queue.slice(suffixStart);
  const suffixEntries = entries.slice(suffixStart);

  if (suffixTracks.length <= 1 || suffixStart <= 0 || suffixStart - 1 >= queue.length) {
    return {
      changed: false,
      suffixStart,
      nextQueue: [...queue],
      nextEntries: [...entries],
      orderedIds: suffixTracks.map((t) => t.id),
    };
  }

  const remaining = suffixTracks.map((track, idx) => ({
    track,
    meta: suffixEntries[idx],
    genre: classifyGenreMixFamily(track),
    context: extractTrackContextProfile(track),
    bpm: resolveLiveSequencerBpm(track),
    camelot: musicalKeyToCamelot(track.flowAnalysis?.musicalKey),
    energy: track.flowAnalysis?.energy ?? 0.55,
  }));

  let anchorTrack = queue[suffixStart - 1];
  let anchorGenre = classifyGenreMixFamily(anchorTrack);
  let anchorContext = extractTrackContextProfile(anchorTrack);
  let anchorBpm = resolveLiveSequencerBpm(anchorTrack);
  let anchorCamelot = musicalKeyToCamelot(anchorTrack.flowAnalysis?.musicalKey);
  let anchorEnergy = anchorTrack.flowAnalysis?.energy ?? 0.55;

  const reorderedTracks: GatekeepTrack[] = [];
  const reorderedEntries: QueueEntryMeta[] = [];

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const genreScore = cand.genre === anchorGenre ? 1.0 : 0.25;
      const langScore =
        cand.context.primaryLanguage === 'unknown' || anchorContext.primaryLanguage === 'unknown'
          ? 0.72
          : cand.context.primaryLanguage === anchorContext.primaryLanguage
            ? 1.0
            : 0.15;

      const { bpmDeltaPct } = computeBeatmatchRate(anchorBpm, cand.bpm);
      const halfOrDoubleDeltaPct = Math.min(
        (Math.abs(cand.bpm * 2 - anchorBpm) / Math.max(1, anchorBpm)) * 100,
        (Math.abs(cand.bpm * 0.5 - anchorBpm) / Math.max(1, anchorBpm)) * 100
      );
      const effectiveDeltaPct = Math.min(bpmDeltaPct, halfOrDoubleDeltaPct + 4);
      const tempoScore =
        effectiveDeltaPct <= 2
          ? 1.0 - effectiveDeltaPct * 0.03
          : effectiveDeltaPct <= 6
            ? 0.94 - (effectiveDeltaPct - 2) * 0.055
            : Math.max(0.04, 0.72 * Math.exp(-(effectiveDeltaPct - 6) / 6.5));

      const harmonyScore = computeCamelotCompatibility(anchorCamelot, cand.camelot);
      const energyScore = 1 - Math.min(1, Math.abs(anchorEnergy - cand.energy));

      const pairScore =
        0.54 * tempoScore +
        0.2 * genreScore +
        0.1 * harmonyScore +
        0.1 * langScore +
        0.06 * energyScore;

      if (pairScore > bestScore) {
        bestScore = pairScore;
        bestIdx = i;
      }
    }

    const [picked] = remaining.splice(bestIdx, 1);
    reorderedTracks.push(picked.track);
    reorderedEntries.push(picked.meta);

    anchorTrack = picked.track;
    anchorGenre = picked.genre;
    anchorContext = picked.context;
    anchorBpm = picked.bpm;
    anchorCamelot = picked.camelot;
    anchorEnergy = picked.energy;
  }

  const changed = reorderedTracks.some((t, i) => t.id !== suffixTracks[i]?.id);
  const nextQueue = [...queue.slice(0, suffixStart), ...reorderedTracks];
  const nextEntries = [...entries.slice(0, suffixStart), ...reorderedEntries];

  return {
    changed,
    suffixStart,
    nextQueue,
    nextEntries,
    orderedIds: reorderedTracks.map((t) => t.id),
  };
}
