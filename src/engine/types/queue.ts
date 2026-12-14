/**
 * GATEKEEPENGINE V2 - Domain Types: Queue Subsystem
 * Layer 0: Core Types
 */

import type { GatekeepTrack } from './track';

/**
 * Repeat modes for queue navigation.
 */
export type RepeatMode = 'off' | 'track' | 'queue';

/**
 * Provenance classification determining FLOW reranking authority.
 */
export type QueueOrigin =
  | 'explicit_next'
  | 'user_queue'
  | 'saved_playlist'
  | 'album'
  | 'autoplay_tail';

/**
 * Per-entry lookahead analysis status.
 */
export type QueueEntryAnalysisStatus =
  | 'pending'
  | 'analyzing'
  | 'ready'
  | 'failed'
  | 'blocked';

/**
 * Per-entry ownership and scheduling metadata aligned 1:1 with `QueueState.queue`.
 */
export interface QueueEntryMeta {
  readonly trackId: string;
  readonly origin: QueueOrigin;
  readonly userLocked: boolean;
  readonly commitLocked: boolean;
  readonly recommendationConfidence: number;
  readonly analysisStatus: QueueEntryAnalysisStatus;
}

/**
 * Observable snapshot of the player queue state.
 */
export interface QueueState {
  /** Currently active track */
  readonly currentTrack: GatekeepTrack | null;
  /** Current index in the active queue (-1 if empty) */
  readonly currentIndex: number;
  /** Linear list of tracks in the queue */
  readonly queue: readonly GatekeepTrack[];
  /** Ownership metadata aligned 1:1 with `queue` */
  readonly entries: readonly QueueEntryMeta[];
  /** Monotonic revision incremented on every structural queue mutation */
  readonly queueRevision: number;
  /** Historical list of recently played tracks (bounded to max history length) */
  readonly history: readonly GatekeepTrack[];
  /** Active repeat mode */
  readonly repeatMode: RepeatMode;
  /** Whether shuffle playback order is active */
  readonly isShuffled: boolean;
  /** Original track order when shuffle is active */
  readonly originalOrder: readonly GatekeepTrack[];
}

export type QueueEventListener = (state: QueueState) => void;

export interface SetQueueOptions {
  readonly origin?: QueueOrigin;
  readonly confidenceById?: Readonly<Record<string, number>>;
}

export interface AutoplayRerankResult {
  readonly applied: boolean;
  readonly reason?: 'stale_revision' | 'no_eligible_suffix' | 'unchanged';
  readonly queueRevision: number;
  readonly protectedPrefixCount: number;
  readonly rerankedSuffixCount: number;
}

/**
 * Contract for the Queue Management Subsystem.
 */
export interface IQueueManager {
  /** Current queue state snapshot */
  readonly state: QueueState;

  /** Subscribe to queue state mutations */
  subscribe(listener: QueueEventListener): () => void;

  /** Set a new queue and optionally jump to a starting index */
  setQueue(tracks: readonly GatekeepTrack[], startIndex?: number, options?: SetQueueOptions): void;

  /** Add a single track to the end of the queue, or immediately following the current track */
  enqueue(track: GatekeepTrack, playNext?: boolean, origin?: QueueOrigin): void;

  /** Append autoplay recommendation tail tracks cleanly at the queue end */
  enqueueAutoplayTail(
    tracks: readonly GatekeepTrack[],
    expectedRevision?: number,
    options?: { confidenceById?: Readonly<Record<string, number>> }
  ): { added: number; queueRevision: number };

  /** Rerank ONLY the uncommitted autoplay tail suffix when expectedRevision matches */
  rerankAutoplayTail(
    orderedSuffixIds: readonly string[],
    expectedRevision: number,
    options?: { confidenceById?: Readonly<Record<string, number>> }
  ): AutoplayRerankResult;

  /** Freeze the immediate next track (`currentIndex + 1`) near transition handover */
  commitNextTrack(expectedRevision?: number): boolean;

  /** Release next-track handover freeze (only on user action or failure) */
  unlockNextTrack(): boolean;

  /** Update analysis status for a track without mutating queue order */
  setEntryAnalysisStatus(trackId: string, status: QueueEntryAnalysisStatus): void;

  /** Remove a track at a specific queue index */
  dequeue(index: number): boolean;

  /** Reorder a track from one index to another */
  reorder(fromIndex: number, toIndex: number): boolean;

  /** Clear all tracks from queue */
  clearQueue(): void;

  /** Advance to next track according to repeat and shuffle rules */
  next(): GatekeepTrack | null;

  /** Return to previous track in history or queue */
  prev(): GatekeepTrack | null;

  /** Jump directly to a track at specified index */
  jumpTo(index: number): GatekeepTrack | null;

  /** Set repeat mode ('off', 'track', 'queue') */
  setRepeatMode(mode: RepeatMode): void;

  /** Cycle repeat mode: off -> queue -> track -> off */
  cycleRepeatMode(): RepeatMode;

  /** Toggle shuffle order */
  toggleShuffle(): boolean;

  /** Clear all listeners and state */
  dispose(): void;
}
