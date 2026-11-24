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
 * Observable snapshot of the player queue state.
 */
export interface QueueState {
  /** Currently active track */
  readonly currentTrack: GatekeepTrack | null;
  /** Current index in the active queue (-1 if empty) */
  readonly currentIndex: number;
  /** Linear list of tracks in the queue */
  readonly queue: readonly GatekeepTrack[];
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

/**
 * Contract for the Queue Management Subsystem.
 */
export interface IQueueManager {
  /** Current queue state snapshot */
  readonly state: QueueState;

  /** Subscribe to queue state mutations */
  subscribe(listener: QueueEventListener): () => void;

  /** Set a new queue and optionally jump to a starting index */
  setQueue(tracks: readonly GatekeepTrack[], startIndex?: number): void;

  /** Add a single track to the end of the queue, or immediately following the current track */
  enqueue(track: GatekeepTrack, playNext?: boolean): void;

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
