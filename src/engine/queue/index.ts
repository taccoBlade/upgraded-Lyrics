/**
 * GATEKEEPENGINE V2 - Layer 2: Queue Subsystem Contracts & Logic
 * Linear and shuffled queue traversal, history management, and repeat modes.
 * Strictly depends on Layer 0 (types).
 */

import type {
  GatekeepTrack,
  RepeatMode,
  QueueState,
  IQueueManager,
  QueueEventListener,
} from '../types/index';

export type {
  RepeatMode,
  QueueState,
  IQueueManager,
  QueueEventListener,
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
 * Pure in-memory QueueManager implementation satisfying IQueueManager.
 */
export class QueueManager implements IQueueManager {
  private readonly listeners = new Set<QueueEventListener>();
  private _state: QueueState;

  constructor(initialTracks: readonly GatekeepTrack[] = [], startIndex = 0) {
    const queue = [...initialTracks];
    const validIndex = queue.length > 0 ? Math.max(0, Math.min(startIndex, queue.length - 1)) : -1;
    this._state = {
      currentTrack: validIndex >= 0 ? queue[validIndex] : null,
      currentIndex: validIndex,
      queue,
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

  public setQueue(tracks: readonly GatekeepTrack[], startIndex = 0): void {
    const queue = [...tracks];
    const validIndex = queue.length > 0 ? Math.max(0, Math.min(startIndex, queue.length - 1)) : -1;
    this._state = {
      ...this._state,
      queue,
      originalOrder: queue,
      currentIndex: validIndex,
      currentTrack: validIndex >= 0 ? queue[validIndex] : null,
      isShuffled: false,
    };
    this.emit();
  }

  public enqueue(track: GatekeepTrack, playNext = false): void {
    const queue = [...this._state.queue];
    const originalOrder =
      playNext && this._state.currentIndex < 0
        ? [track, ...this._state.originalOrder]
        : [...this._state.originalOrder, track];

    if (playNext && this._state.currentIndex >= 0) {
      queue.splice(this._state.currentIndex + 1, 0, track);
    } else if (playNext) {
      queue.unshift(track);
    } else {
      queue.push(track);
    }

    const currentIndex = this._state.currentTrack
      ? queue.findIndex((t) => t.id === this._state.currentTrack!.id)
      : -1;

    this._state = {
      ...this._state,
      queue,
      originalOrder,
      currentIndex,
      currentTrack: currentIndex >= 0 ? queue[currentIndex] : null,
    };
    this.emit();
  }

  public dequeue(index: number): boolean {
    if (index < 0 || index >= this._state.queue.length) return false;
    const removedTrack = this._state.queue[index];
    const queue = this._state.queue.filter((_, i) => i !== index);
    const originalOrder = this._state.originalOrder.filter((t) => t.id !== removedTrack.id);

    let currentIndex = this._state.currentIndex;
    if (index < currentIndex) {
      currentIndex--;
    } else if (index === currentIndex) {
      currentIndex = currentIndex < queue.length ? currentIndex : queue.length - 1;
    }

    this._state = {
      ...this._state,
      queue,
      originalOrder,
      currentIndex,
      currentTrack: currentIndex >= 0 ? queue[currentIndex] : null,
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
    const [moved] = queue.splice(fromIndex, 1);
    queue.splice(toIndex, 0, moved);

    const currentIndex = this._state.currentTrack
      ? queue.findIndex((t) => t.id === this._state.currentTrack!.id)
      : -1;

    const originalOrder = !this._state.isShuffled ? [...queue] : this._state.originalOrder;

    this._state = {
      ...this._state,
      queue,
      originalOrder,
      currentIndex,
      currentTrack: currentIndex >= 0 ? queue[currentIndex] : null,
    };
    this.emit();
    return true;
  }

  public clearQueue(): void {
    this._state = {
      ...this._state,
      queue: [],
      originalOrder: [],
      currentIndex: -1,
      currentTrack: null,
    };
    this.emit();
  }

  public next(): GatekeepTrack | null {
    if (this._state.queue.length === 0) return null;

    // Track repeat mode: replay current track
    if (this._state.repeatMode === 'track' && this._state.currentTrack) {
      return this._state.currentTrack;
    }

    const nextIndex = this._state.currentIndex + 1;
    if (nextIndex < this._state.queue.length) {
      return this.jumpTo(nextIndex);
    }

    // Queue repeat mode: loop back to beginning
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

    this._state = {
      ...this._state,
      currentIndex: index,
      currentTrack: newTrack,
      history,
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

    if (nextShuffle) {
      // Retain current playing track at index 0, shuffle the remainder
      const current = this._state.currentTrack;
      const others = this._state.queue.filter((t) => t.id !== current?.id);
      queue = current ? [current, ...shuffleArray(others)] : shuffleArray(this._state.queue);
    } else {
      queue = [...this._state.originalOrder];
    }

    const currentIndex = this._state.currentTrack
      ? queue.findIndex((t) => t.id === this._state.currentTrack!.id)
      : 0;

    this._state = {
      ...this._state,
      isShuffled: nextShuffle,
      queue,
      currentIndex,
    };
    this.emit();
    return nextShuffle;
  }

  public dispose(): void {
    this.listeners.clear();
  }
}
