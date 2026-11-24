/**
 * GATEKEEPENGINE V2 - Layer 2: Playback Subsystem Contracts & FSM
 * Deterministic finite state machine, state transition validation maps,
 * seek debounce guards, and end-of-track cooldown heuristics.
 * Strictly depends on Layer 0 (types).
 */

import {
  PlaybackState,
  type PlaybackAction,
  type PlaybackStateSnapshot,
  type IPlaybackCore,
  type PlaybackEventListener,
} from '../types/playback';
import type { GatekeepTrack } from '../types/track';

export { PlaybackState };
export type {
  PlaybackAction,
  PlaybackStateSnapshot,
  IPlaybackCore,
  PlaybackEventListener,
};

/**
 * Valid state transitions for the deterministic Playback FSM.
 * Disallows arbitrary or impossible transitions to guarantee system stability.
 */
export const VALID_PLAYBACK_TRANSITIONS: Readonly<Record<PlaybackState, ReadonlySet<PlaybackState>>> = {
  [PlaybackState.IDLE]: new Set([
    PlaybackState.LOADING,
    PlaybackState.ERROR,
  ]),
  [PlaybackState.LOADING]: new Set([
    PlaybackState.READY,
    PlaybackState.PLAYING,
    PlaybackState.PAUSED,
    PlaybackState.ERROR,
    PlaybackState.IDLE,
  ]),
  [PlaybackState.READY]: new Set([
    PlaybackState.PLAYING,
    PlaybackState.PAUSED,
    PlaybackState.SEEKING,
    PlaybackState.LOADING,
    PlaybackState.IDLE,
    PlaybackState.ERROR,
  ]),
  [PlaybackState.PLAYING]: new Set([
    PlaybackState.PAUSED,
    PlaybackState.SEEKING,
    PlaybackState.BUFFERING,
    PlaybackState.READY,
    PlaybackState.IDLE,
    PlaybackState.ERROR,
  ]),
  [PlaybackState.PAUSED]: new Set([
    PlaybackState.PLAYING,
    PlaybackState.SEEKING,
    PlaybackState.LOADING,
    PlaybackState.IDLE,
    PlaybackState.ERROR,
  ]),
  [PlaybackState.SEEKING]: new Set([
    PlaybackState.PLAYING,
    PlaybackState.PAUSED,
    PlaybackState.BUFFERING,
    PlaybackState.READY,
    PlaybackState.ERROR,
    PlaybackState.IDLE,
  ]),
  [PlaybackState.BUFFERING]: new Set([
    PlaybackState.PLAYING,
    PlaybackState.PAUSED,
    PlaybackState.SEEKING,
    PlaybackState.ERROR,
    PlaybackState.IDLE,
  ]),
  [PlaybackState.ERROR]: new Set([
    PlaybackState.LOADING,
    PlaybackState.IDLE,
  ]),
};

/**
 * Validates whether a requested transition between two playback states is permitted.
 */
export function canTransition(from: PlaybackState, to: PlaybackState): boolean {
  if (from === to) return true;
  const permitted = VALID_PLAYBACK_TRANSITIONS[from];
  return permitted ? permitted.has(to) : false;
}

/**
 * Pure state reducer determining the next PlaybackState from an incoming action.
 */
export function playbackStateReducer(
  currentState: PlaybackState,
  action: PlaybackAction
): PlaybackState {
  switch (action.type) {
    case 'LOAD_TRACK':
      return PlaybackState.LOADING;

    case 'STREAM_RESOLVED':
    case 'CAN_PLAY':
      return currentState === PlaybackState.LOADING ? PlaybackState.READY : currentState;

    case 'PLAY':
      return PlaybackState.PLAYING;

    case 'PAUSE':
    case 'AUTOPLAY_BLOCKED':
      return PlaybackState.PAUSED;

    case 'SEEK_START':
      return PlaybackState.SEEKING;

    case 'SEEK_COMPLETE':
      return PlaybackState.PLAYING;

    case 'WAITING':
      return currentState === PlaybackState.PLAYING ? PlaybackState.BUFFERING : currentState;

    case 'RESUME_PLAYING':
      return PlaybackState.PLAYING;

    case 'TRACK_ENDED':
    case 'STOP':
      return PlaybackState.IDLE;

    case 'ERROR':
      return PlaybackState.ERROR;

    default:
      return currentState;
  }
}

/**
 * Default transport timing constants.
 */
export const PLAYBACK_TIMING_CONFIG = Object.freeze({
  /** Debounce window in ms for consecutive seek operations */
  seekDebounceMs: 30,
  /** Minimum elapsed time in ms between track change and valid 'ended' event to prevent skip storms */
  trackEndCooldownMs: 2500,
  /** Minimum position in seconds from start of track before 'ended' is trusted */
  trackEndMinElapsedSeconds: 2.0,
  /** Headroom margin in seconds near track duration end */
  trackEndBufferMarginSeconds: 1.5,
});

/**
 * Guard preventing premature or spurious browser audio 'ended' events
 * from triggering cascade skip storms.
 */
export function shouldTriggerTrackEnd(
  currentTimeSeconds: number,
  durationSeconds: number,
  lastTrackChangeEpochMs: number,
  nowEpochMs = Date.now()
): boolean {
  // Guard 1: Ignore ended if track loaded less than 2.5 seconds ago
  if (nowEpochMs - lastTrackChangeEpochMs < PLAYBACK_TIMING_CONFIG.trackEndCooldownMs) {
    return false;
  }
  // Guard 2: Ignore if current time is less than 2 seconds into playback
  if (currentTimeSeconds < PLAYBACK_TIMING_CONFIG.trackEndMinElapsedSeconds) {
    return false;
  }
  // Guard 3: If duration is known, require playback to be within 1.5s of the end
  if (durationSeconds > 0 && currentTimeSeconds < durationSeconds - PLAYBACK_TIMING_CONFIG.trackEndBufferMarginSeconds) {
    return false;
  }
  return true;
}

/**
 * Creates an initial default playback snapshot.
 */
export function createInitialPlaybackSnapshot(
  track: GatekeepTrack | null = null
): PlaybackStateSnapshot {
  return {
    state: PlaybackState.IDLE,
    currentTrack: track,
    currentTimeMs: 0,
    durationMs: track?.durationMs ?? 0,
    volume: 1.0,
    isMuted: false,
    isAutoplayBlocked: false,
    bufferedTimeMs: 0,
    isSeeking: false,
    lastError: null,
    timestamp: Date.now(),
  };
}

export { PlaybackCore } from './PlaybackCore';

