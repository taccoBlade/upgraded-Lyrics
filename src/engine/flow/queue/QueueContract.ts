import type {
  GatekeepTrack,
  QueueEntryMeta,
  QueueOrigin,
} from '../../types';

export function isUserProtectedOrigin(origin: QueueOrigin): boolean {
  return origin !== 'autoplay_tail';
}

export function createQueueEntryMeta(
  track: GatekeepTrack,
  origin: QueueOrigin = 'user_queue',
  options?: { confidence?: number; commitLocked?: boolean }
): QueueEntryMeta {
  const userLocked = isUserProtectedOrigin(origin);
  const rawConf = options?.confidence ?? (userLocked ? 1 : 0.75);
  return {
    trackId: track.id,
    origin,
    userLocked,
    commitLocked: Boolean(options?.commitLocked),
    recommendationConfidence: Math.max(0, Math.min(1, Number.isFinite(rawConf) ? rawConf : 0.75)),
    analysisStatus: 'pending',
  };
}

/**
 * Computes the contiguous trailing slice `[suffixStart, entries.length)` eligible for FLOW reranking.
 * All entries at `<= currentIndex`, any entry with `userLocked || commitLocked || origin !== 'autoplay_tail'`,
 * AND every item preceding the last locked entry remain strictly immutable.
 */
export function resolveEligibleAutoplaySuffixStart(
  entries: readonly QueueEntryMeta[],
  currentIndex: number
): number {
  const safeCurrent = Math.max(-1, currentIndex);
  let lastProtectedIndex = safeCurrent;

  for (let i = safeCurrent + 1; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || entry.userLocked || entry.commitLocked || entry.origin !== 'autoplay_tail') {
      lastProtectedIndex = i;
    }
  }

  return Math.min(entries.length, lastProtectedIndex + 1);
}

/**
 * Returns queued items inside the unprotected trailing recommendation suffix
 * paired with their absolute queue indices.
 */
export function extractUncommittedAutoplaySuffix(
  queue: readonly GatekeepTrack[],
  entries: readonly QueueEntryMeta[],
  currentIndex: number
): {
  suffixStart: number;
  items: readonly { index: number; track: GatekeepTrack; meta: QueueEntryMeta }[];
} {
  const suffixStart = resolveEligibleAutoplaySuffixStart(entries, currentIndex);
  const items: { index: number; track: GatekeepTrack; meta: QueueEntryMeta }[] = [];
  for (let i = suffixStart; i < queue.length && i < entries.length; i++) {
    items.push({ index: i, track: queue[i], meta: entries[i] });
  }
  return { suffixStart, items };
}

/**
 * Pure suffix reorder preserving prefix `[0 .. suffixStart - 1]` bit-for-bit and conserving all suffix items.
 */
export function applySuffixRerankOrder(
  queue: readonly GatekeepTrack[],
  entries: readonly QueueEntryMeta[],
  currentIndex: number,
  orderedSuffixIds: readonly string[],
  confidenceById?: Readonly<Record<string, number>>
): {
  changed: boolean;
  suffixStart: number;
  nextQueue: GatekeepTrack[];
  nextEntries: QueueEntryMeta[];
} {
  const suffixStart = resolveEligibleAutoplaySuffixStart(entries, currentIndex);
  const suffixTracks = queue.slice(suffixStart);
  const suffixEntries = entries.slice(suffixStart);

  if (suffixTracks.length <= 1 || orderedSuffixIds.length === 0) {
    return {
      changed: false,
      suffixStart,
      nextQueue: [...queue],
      nextEntries: [...entries],
    };
  }

  const usedIndices = new Set<number>();
  const reorderedTracks: GatekeepTrack[] = [];
  const reorderedEntries: QueueEntryMeta[] = [];

  for (const targetId of orderedSuffixIds) {
    const idx = suffixTracks.findIndex((t, i) => !usedIndices.has(i) && t.id === targetId);
    if (idx === -1) continue;
    usedIndices.add(idx);
    const meta = suffixEntries[idx];
    const nextConf = confidenceById?.[targetId];
    reorderedTracks.push(suffixTracks[idx]);
    reorderedEntries.push(
      typeof nextConf === 'number' && Number.isFinite(nextConf)
        ? { ...meta, recommendationConfidence: Math.max(0, Math.min(1, nextConf)) }
        : meta
    );
  }

  // Append any unmentioned suffix tracks cleanly in original order so membership never drops
  for (let i = 0; i < suffixTracks.length; i++) {
    if (usedIndices.has(i)) continue;
    reorderedTracks.push(suffixTracks[i]);
    reorderedEntries.push(suffixEntries[i]);
  }

  const orderChanged = reorderedTracks.some((t, i) => t.id !== suffixTracks[i]?.id);
  const nextQueue = [...queue.slice(0, suffixStart), ...reorderedTracks];
  const nextEntries = [...entries.slice(0, suffixStart), ...reorderedEntries];

  return {
    changed: orderChanged,
    suffixStart,
    nextQueue,
    nextEntries,
  };
}
