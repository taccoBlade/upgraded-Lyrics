/**
 * GATEKEEPENGINE V2 - Layer 2: Queue Subsystem Contracts & Logic
 * Linear and shuffled queue traversal, history management, repeat modes,
 * and FLOW Queue Ownership Contract enforcement.
 */

import type {
  AutoplayRerankResult,
  GatekeepTrack,
  IQueueManager,
  QueueEntryAnalysisStatus,
  QueueEntryMeta,
  QueueEventListener,
  QueueOrigin,
  QueueState,
  RepeatMode,
  SetQueueOptions,
} from '../types/index';
import {
  applySuffixRerankOrder,
  createQueueEntryMeta,
  resolveEligibleAutoplaySuffixStart,
} from '../flow/queue/QueueContract';
import { sequencePlaylistForDjFlow } from '../flow/queue/PlaylistFlowSequencer';

export type {
  AutoplayRerankResult,
  IQueueManager,
  QueueEntryAnalysisStatus,
  QueueEntryMeta,
  QueueEventListener,
  QueueOrigin,
  QueueState,
  RepeatMode,
  SetQueueOptions,
};

/**
 * Pure Fisher-Yates array shuffle.
 * Returns a new shuffled array without mutating the source.
 */
export function shuffleArray<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

/**
 * Cycles the repeat mode in order: off -> queue -> track -> off
 */
export function cycleRepeatMode(current: RepeatMode): RepeatMode {
  switch (current) {
    case 'off':
      return 'queue';
    case 'queue':
      return 'track';
    case 'track':
      return 'off';
  }
}

/**
 * Maximum items retained in playback history.
 */
export const MAX_HISTORY_LENGTH = 100;

/**
 * Pure in-memory QueueManager implementation satisfying IQueueManager + FLOW Queue Contract.
 */
export class QueueManager implements IQueueManager {
  private readonly listeners = new Set<QueueEventListener>();
  private _originalEntries: QueueEntryMeta[] = [];
  private _state: QueueState;

  constructor(initialTracks: readonly GatekeepTrack[] = [], startIndex = 0, options?: SetQueueOptions) {
    const queue = [...initialTracks];
    const validIndex = queue.length > 0 ? Math.max(0, Math.min(startIndex, queue.length - 1)) : -1;
    const defaultOrigin: QueueOrigin = options?.origin ?? (queue.length > 1 ? 'saved_playlist' : 'user_queue');
    const entries = queue.map((track, idx) =>
      createQueueEntryMeta(track, defaultOrigin, {
        confidence: options?.confidenceById?.[track.id],
        commitLocked: idx === validIndex,
      })
    );
    this._originalEntries = [...entries];
    this._state = {
      currentTrack: validIndex >= 0 ? queue[validIndex] : null,
      currentIndex: validIndex,
      queue,
      entries,
      queueRevision: 1,
      history: [],
      repeatMode: 'off',
      isShuffled: false,
      originalOrder: queue,
    };
  }

  public get state(): QueueState {
    return this._state;
  }

  public subscribe(listener: QueueEventListener): () => void {
    this.listeners.add(listener);
    listener(this._state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this._state);
    }
  }

  public setQueue(tracks: readonly GatekeepTrack[], startIndex = 0, options?: SetQueueOptions): void {
    const queue = [...tracks];
    const validIndex = queue.length > 0 ? Math.max(0, Math.min(startIndex, queue.length - 1)) : -1;
    const origin: QueueOrigin = options?.origin ?? (queue.length > 1 ? 'saved_playlist' : 'user_queue');
    const entries = queue.map((track, idx) =>
      createQueueEntryMeta(track, origin, {
        confidence: options?.confidenceById?.[track.id],
        commitLocked: idx === validIndex,
      })
    );
    this._originalEntries = [...entries];
    this._state = {
      ...this._state,
      queue,
      entries,
      originalOrder: queue,
      currentIndex: validIndex,
      currentTrack: validIndex >= 0 ? queue[validIndex] : null,
      isShuffled: false,
      queueRevision: this._state.queueRevision + 1,
    };
    this.emit();
  }

  public enqueue(track: GatekeepTrack, playNext = false, origin?: QueueOrigin): void {
    const resolvedOrigin: QueueOrigin = origin ?? (playNext ? 'explicit_next' : 'user_queue');
    const newMeta = createQueueEntryMeta(track, resolvedOrigin);
    const queue = [...this._state.queue];
    const entries = [...this._state.entries];

    const originalOrder =
      playNext && this._state.currentIndex < 0
        ? [track, ...this._state.originalOrder]
        : [...this._state.originalOrder, track];
    this._originalEntries =
      playNext && this._state.currentIndex < 0
        ? [newMeta, ...this._originalEntries]
        : [...this._originalEntries, newMeta];

    if (playNext && this._state.currentIndex >= 0) {
      queue.splice(this._state.currentIndex + 1, 0, track);
      entries.splice(this._state.currentIndex + 1, 0, newMeta);
    } else if (playNext) {
      queue.unshift(track);
      entries.unshift(newMeta);
    } else {
      queue.push(track);
      entries.push(newMeta);
    }

    const currentIndex = this._state.currentTrack
      ? queue.findIndex((t) => t.id === this._state.currentTrack!.id)
      : -1;

    this._state = {
      ...this._state,
      queue,
      entries,
      originalOrder,
      currentIndex,
      currentTrack: currentIndex >= 0 ? queue[currentIndex] : null,
      queueRevision: this._state.queueRevision + 1,
    };
    this.emit();
  }

  public enqueueAutoplayTail(
    tracks: readonly GatekeepTrack[],
    expectedRevision?: number,
    options?: { confidenceById?: Readonly<Record<string, number>> }
  ): { added: number; queueRevision: number } {
    if (expectedRevision !== undefined && expectedRevision !== this._state.queueRevision) {
      return { added: 0, queueRevision: this._state.queueRevision };
    }
    if (!tracks.length) {
      return { added: 0, queueRevision: this._state.queueRevision };
    }

    const seen = new Set(this._state.queue.map((t) => t.id));
    if (this._state.currentTrack?.id) seen.add(this._state.currentTrack.id);

    const queue = [...this._state.queue];
    const entries = [...this._state.entries];
    const originalOrder = [...this._state.originalOrder];
    const originalEntries = [...this._originalEntries];
    let added = 0;

    for (const track of tracks) {
      if (!track || seen.has(track.id)) continue;
      seen.add(track.id);
      const meta = createQueueEntryMeta(track, 'autoplay_tail', {
        confidence: options?.confidenceById?.[track.id],
      });
      queue.push(track);
      entries.push(meta);
      originalOrder.push(track);
      originalEntries.push(meta);
      added++;
    }

    if (added === 0) {
      return { added: 0, queueRevision: this._state.queueRevision };
    }

    this._originalEntries = originalEntries;
    const nextRevision = this._state.queueRevision + 1;
    this._state = {
      ...this._state,
      queue,
      entries,
      originalOrder,
      queueRevision: nextRevision,
    };
    this.emit();
    return { added, queueRevision: nextRevision };
  }

  public rerankAutoplayTail(
    orderedSuffixIds: readonly string[],
    expectedRevision: number,
    options?: { confidenceById?: Readonly<Record<string, number>> }
  ): AutoplayRerankResult {
    if (expectedRevision !== this._state.queueRevision) {
      return {
        applied: false,
        reason: 'stale_revision',
        queueRevision: this._state.queueRevision,
        protectedPrefixCount: this._state.queue.length,
        rerankedSuffixCount: 0,
      };
    }

    const res = applySuffixRerankOrder(
      this._state.queue,
      this._state.entries,
      this._state.currentIndex,
      orderedSuffixIds,
      options?.confidenceById
    );
    const suffixCount = res.nextQueue.length - res.suffixStart;

    if (suffixCount <= 1 || orderedSuffixIds.length === 0) {
      return {
        applied: false,
        reason: 'no_eligible_suffix',
        queueRevision: this._state.queueRevision,
        protectedPrefixCount: res.suffixStart,
        rerankedSuffixCount: 0,
      };
    }

    const updatedOriginalOrder = !this._state.isShuffled ? [...res.nextQueue] : this._state.originalOrder;
    if (!this._state.isShuffled) {
      this._originalEntries = [...res.nextEntries];
    }

    if (!res.changed) {
      // Still allow updating recommendationConfidence metadata even when rank order stays identical
      this._state = {
        ...this._state,
        entries: res.nextEntries,
      };
      this.emit();
      return {
        applied: false,
        reason: 'unchanged',
        queueRevision: this._state.queueRevision,
        protectedPrefixCount: res.suffixStart,
        rerankedSuffixCount: suffixCount,
      };
    }

    const nextRevision = this._state.queueRevision + 1;
    this._state = {
      ...this._state,
      queue: res.nextQueue,
      entries: res.nextEntries,
      originalOrder: updatedOriginalOrder,
      queueRevision: nextRevision,
    };
    this.emit();

    return {
      applied: true,
      queueRevision: nextRevision,
      protectedPrefixCount: res.suffixStart,
      rerankedSuffixCount: suffixCount,
    };
  }

  /**
   * Sequences upcoming uncommitted `saved_playlist` tracks by genre, language, tempo,
   * Camelot key, and energy continuity without adding external tracks or overriding Play Next / commitLocked items.
   */
  public optimizePlaylistForDjFlow(expectedRevision?: number): AutoplayRerankResult {
    if (expectedRevision !== undefined && expectedRevision !== this._state.queueRevision) {
      return {
        applied: false,
        reason: 'stale_revision',
        queueRevision: this._state.queueRevision,
        protectedPrefixCount: this._state.entries.length,
        rerankedSuffixCount: 0,
      };
    }

    const res = sequencePlaylistForDjFlow(
      this._state.queue,
      this._state.entries,
      this._state.currentIndex
    );
    const suffixCount = res.nextQueue.length - res.suffixStart;

    if (suffixCount <= 1) {
      return {
        applied: false,
        reason: 'no_eligible_suffix',
        queueRevision: this._state.queueRevision,
        protectedPrefixCount: res.suffixStart,
        rerankedSuffixCount: 0,
      };
    }

    if (!res.changed) {
      return {
        applied: false,
        reason: 'unchanged',
        queueRevision: this._state.queueRevision,
        protectedPrefixCount: res.suffixStart,
        rerankedSuffixCount: suffixCount,
      };
    }

    const updatedOriginalOrder = !this._state.isShuffled ? [...res.nextQueue] : this._state.originalOrder;
    if (!this._state.isShuffled) {
      this._originalEntries = [...res.nextEntries];
    }

    const nextRevision = this._state.queueRevision + 1;
    this._state = {
      ...this._state,
      queue: res.nextQueue,
      entries: res.nextEntries,
      originalOrder: updatedOriginalOrder,
      queueRevision: nextRevision,
    };
    this.emit();

    return {
      applied: true,
      queueRevision: nextRevision,
      protectedPrefixCount: res.suffixStart,
      rerankedSuffixCount: suffixCount,
    };
  }

  public commitNextTrack(expectedRevision?: number): boolean {
    if (expectedRevision !== undefined && expectedRevision !== this._state.queueRevision) {
      return false;
    }
    const nextIdx = this._state.currentIndex + 1;
    if (this._state.currentIndex < 0 || nextIdx >= this._state.entries.length) {
      return false;
    }
    if (this._state.entries[nextIdx].commitLocked) return true;

    const entries = this._state.entries.map((entry, idx) =>
      idx === nextIdx ? { ...entry, commitLocked: true } : entry
    );
    this._state = { ...this._state, entries };
    this.emit();
    return true;
  }

  public unlockNextTrack(): boolean {
    const nextIdx = this._state.currentIndex + 1;
    if (this._state.currentIndex < 0 || nextIdx >= this._state.entries.length) {
      return false;
    }
    if (!this._state.entries[nextIdx].commitLocked) return false;
    const entries = this._state.entries.map((entry, idx) =>
      idx === nextIdx ? { ...entry, commitLocked: false } : entry
    );
    this._state = { ...this._state, entries };
    this.emit();
    return true;
  }

  public setEntryAnalysisStatus(trackId: string, status: QueueEntryAnalysisStatus): void {
    let updated = false;
    const entries = this._state.entries.map((entry) => {
      if (entry.trackId !== trackId || entry.analysisStatus === status) return entry;
      updated = true;
      return { ...entry, analysisStatus: status };
    });
    if (!updated) return;
    this._state = { ...this._state, entries };
    this.emit();
  }

  /** Merges external/decoded BPM, key, or energy metadata into matching queue tracks without disturbing playback. */
  public patchTrackFlowMetadata(
    patches: Readonly<Record<string, NonNullable<GatekeepTrack['flowAnalysis']> & { durationMs?: number }>>
  ): boolean {
    const mergeTrack = (track: GatekeepTrack): GatekeepTrack => {
      const patch = patches[track.id];
      if (!patch) return track;
      const { durationMs, ...flowFields } = patch;
      const nextDuration = !track.durationMs && durationMs && durationMs > 0 ? durationMs : track.durationMs;
      return {
        ...track,
        durationMs: nextDuration,
        flowAnalysis: {
          ...track.flowAnalysis,
          ...Object.fromEntries(Object.entries(flowFields).filter(([, v]) => v !== undefined)),
        },
      };
    };

    let changed = false;
    const queue = this._state.queue.map((t) => {
      const next = mergeTrack(t);
      if (next !== t) changed = true;
      return next;
    });
    if (!changed) return false;

    const originalOrder = this._state.originalOrder.map(mergeTrack);
    const currentIndex = this._state.currentIndex;
    this._state = {
      ...this._state,
      queue,
      originalOrder,
      currentTrack: currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : this._state.currentTrack,
    };
    this.emit();
    return true;
  }

  public dequeue(index: number): boolean {
    if (index < 0 || index >= this._state.queue.length) return false;
    const removedTrack = this._state.queue[index];
    const queue = this._state.queue.filter((_, i) => i !== index);
    const entries = this._state.entries.filter((_, i) => i !== index);

    const origIdx = this._state.originalOrder.findIndex((t) => t.id === removedTrack.id);
    const originalOrder =
      origIdx >= 0 ? this._state.originalOrder.filter((_, i) => i !== origIdx) : this._state.originalOrder;
    if (origIdx >= 0) {
      this._originalEntries = this._originalEntries.filter((_, i) => i !== origIdx);
    }

    let currentIndex = this._state.currentIndex;
    if (index < currentIndex) {
      currentIndex--;
    } else if (index === currentIndex) {
      currentIndex = currentIndex < queue.length ? currentIndex : queue.length - 1;
    }

    this._state = {
      ...this._state,
      queue,
      entries,
      originalOrder,
      currentIndex,
      currentTrack: currentIndex >= 0 ? queue[currentIndex] : null,
      queueRevision: this._state.queueRevision + 1,
    };
    this.emit();
    return true;
  }

  public reorder(fromIndex: number, toIndex: number): boolean {
    const len = this._state.queue.length;
    if (fromIndex < 0 || fromIndex >= len || toIndex < 0 || toIndex >= len) {
      return false;
    }
    if (fromIndex === toIndex) return true;

    const queue = [...this._state.queue];
    const entries = [...this._state.entries];
    const [movedTrack] = queue.splice(fromIndex, 1);
    const [movedEntry] = entries.splice(fromIndex, 1);
    // Moving a track manually marks its position user-owned and releases stale next commit locks
    const updatedMovedEntry: QueueEntryMeta = {
      ...movedEntry,
      userLocked: true,
      commitLocked: false,
    };
    queue.splice(toIndex, 0, movedTrack);
    entries.splice(toIndex, 0, updatedMovedEntry);

    const currentIndex = this._state.currentTrack
      ? queue.findIndex((t) => t.id === this._state.currentTrack!.id)
      : -1;

    const cleanEntries = entries.map((e, i) =>
      e.commitLocked && i !== currentIndex ? { ...e, commitLocked: false } : e
    );

    const originalOrder = !this._state.isShuffled ? [...queue] : this._state.originalOrder;
    if (!this._state.isShuffled) {
      this._originalEntries = [...cleanEntries];
    }

    this._state = {
      ...this._state,
      queue,
      entries: cleanEntries,
      originalOrder,
      currentIndex,
      currentTrack: currentIndex >= 0 ? queue[currentIndex] : null,
      queueRevision: this._state.queueRevision + 1,
    };
    this.emit();
    return true;
  }

  public clearQueue(): void {
    this._originalEntries = [];
    this._state = {
      ...this._state,
      queue: [],
      entries: [],
      originalOrder: [],
      currentIndex: -1,
      currentTrack: null,
      queueRevision: this._state.queueRevision + 1,
    };
    this.emit();
  }

  public next(): GatekeepTrack | null {
    if (this._state.queue.length === 0) return null;

    if (this._state.repeatMode === 'track' && this._state.currentTrack) {
      return this._state.currentTrack;
    }

    const nextIndex = this._state.currentIndex + 1;
    if (nextIndex < this._state.queue.length) {
      return this.jumpTo(nextIndex);
    }

    if (this._state.repeatMode === 'queue' && this._state.queue.length > 0) {
      return this.jumpTo(0);
    }

    return null;
  }

  public prev(): GatekeepTrack | null {
    if (this._state.queue.length === 0) return null;

    const prevIndex = this._state.currentIndex - 1;
    if (prevIndex >= 0) {
      return this.jumpTo(prevIndex);
    }

    if (this._state.repeatMode === 'queue' && this._state.queue.length > 0) {
      return this.jumpTo(this._state.queue.length - 1);
    }

    return null;
  }

  public jumpTo(index: number): GatekeepTrack | null {
    if (index < 0 || index >= this._state.queue.length) return null;
    const previousTrack = this._state.currentTrack;
    const newTrack = this._state.queue[index];

    let history = this._state.history;
    if (previousTrack && previousTrack.id !== newTrack.id) {
      history = [previousTrack, ...history.slice(0, MAX_HISTORY_LENGTH - 1)];
    }

    const entries = this._state.entries.map((entry, i) => ({
      ...entry,
      commitLocked: i === index,
    }));

    this._state = {
      ...this._state,
      currentIndex: index,
      currentTrack: newTrack,
      entries,
      history,
      queueRevision: this._state.queueRevision + 1,
    };
    this.emit();
    return newTrack;
  }

  public setRepeatMode(mode: RepeatMode): void {
    if (this._state.repeatMode === mode) return;
    this._state = {
      ...this._state,
      repeatMode: mode,
    };
    this.emit();
  }

  public cycleRepeatMode(): RepeatMode {
    const next = cycleRepeatMode(this._state.repeatMode);
    this.setRepeatMode(next);
    return next;
  }

  public toggleShuffle(): boolean {
    const nextShuffle = !this._state.isShuffled;
    let queue: readonly GatekeepTrack[];
    let entries: readonly QueueEntryMeta[];

    if (nextShuffle) {
      const current = this._state.currentTrack;
      const currentEntry = current ? this._state.entries[this._state.currentIndex] : undefined;
      const pairedOthers = this._state.queue
        .map((track, idx) => ({ track, entry: this._state.entries[idx] }))
        .filter((pair) => pair.track.id !== current?.id);
      const shuffledPairs = shuffleArray(pairedOthers);
      queue = current ? [current, ...shuffledPairs.map((p) => p.track)] : shuffledPairs.map((p) => p.track);
      entries =
        current && currentEntry
          ? [{ ...currentEntry, commitLocked: true }, ...shuffledPairs.map((p) => ({ ...p.entry, commitLocked: false }))]
          : shuffledPairs.map((p) => ({ ...p.entry, commitLocked: false }));
    } else {
      queue = [...this._state.originalOrder];
      entries =
        this._originalEntries.length === this._state.originalOrder.length
          ? this._originalEntries.map((e) => ({ ...e, commitLocked: false }))
          : queue.map((t) => createQueueEntryMeta(t, 'saved_playlist'));
    }

    const currentIndex = this._state.currentTrack
      ? queue.findIndex((t) => t.id === this._state.currentTrack!.id)
      : queue.length > 0
        ? 0
        : -1;

    this._state = {
      ...this._state,
      isShuffled: nextShuffle,
      queue,
      entries,
      currentIndex,
      queueRevision: this._state.queueRevision + 1,
    };
    this.emit();
    return nextShuffle;
  }

  public getProtectedPrefixCount(): number {
    return resolveEligibleAutoplaySuffixStart(this._state.entries, this._state.currentIndex);
  }

  public dispose(): void {
    this.listeners.clear();
  }
}
