import type { GatekeepTrack, QueueEntryMeta } from '../../types';
import { extractTrackContextProfile } from '../context/ContextRanker';
import { computeBeatmatchRate, computeCamelotCompatibility, musicalKeyToCamelot, resolveTrackBpm } from '../djMixEngine';
import { classifyGenreMixFamily } from '../strategies/GenreTransitionPolicy';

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
    bpm: resolveTrackBpm(track),
    camelot: musicalKeyToCamelot(track.flowAnalysis?.musicalKey),
    energy: track.flowAnalysis?.energy ?? 0.55,
  }));

  let anchorTrack = queue[suffixStart - 1];
  let anchorGenre = classifyGenreMixFamily(anchorTrack);
  let anchorContext = extractTrackContextProfile(anchorTrack);
  let anchorBpm = resolveTrackBpm(anchorTrack);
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

      const { bpmDeltaPct, tempoLocked } = computeBeatmatchRate(anchorBpm, cand.bpm);
      const tempoScore = tempoLocked
        ? bpmDeltaPct <= 5
          ? 1.0
          : 0.82
        : Math.max(0.15, 1 - Math.min(30, bpmDeltaPct) / 30);

      const harmonyScore = computeCamelotCompatibility(anchorCamelot, cand.camelot);
      const energyScore = 1 - Math.min(1, Math.abs(anchorEnergy - cand.energy));

      const pairScore =
        0.32 * genreScore +
        0.22 * langScore +
        0.22 * tempoScore +
        0.14 * harmonyScore +
        0.10 * energyScore;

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
