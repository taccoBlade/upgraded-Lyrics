/**
 * GATEKEEPENGINE V2 - Layer 2: Playback Subsystem Contracts & FSM
 * Deterministic finite state machine, state transition validation maps,
 * seek debounce guards, and end-of-track cooldown heuristics.
 * Strictly depends on Layer 0 (types) and Layer 2 internal leaves.
 */

import {
  PlaybackState,
  type PlaybackAction,
  type PlaybackStateSnapshot,
  type IPlaybackCore,
  type PlaybackEventListener,
} from '../types/playback';

export { PlaybackState };
export type {
  PlaybackAction,
  PlaybackStateSnapshot,
  IPlaybackCore,
  PlaybackEventListener,
};

export {
  VALID_PLAYBACK_TRANSITIONS,
  canTransition,
  playbackStateReducer,
  PLAYBACK_TIMING_CONFIG,
  shouldTriggerTrackEnd,
  createInitialPlaybackSnapshot,
} from './fsm';

export { PlaybackCore } from './PlaybackCore';
export {
  MediaSessionManager,
  type MediaSessionTrackInfo,
  type MediaSessionActionHandlers,
  type PositionStatePayload,
} from './MediaSessionManager';


