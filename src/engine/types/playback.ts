/**
 * GATEKEEPENGINE V2 - Domain Types: Playback Subsystem
 * Layer 0: Core Types
 */

import type { GatekeepTrack, StreamDescriptor } from './track';

/**
 * Deterministic Playback Finite State Machine states.
 */
export enum PlaybackState {
  /** Engine initialized, no track loaded or playback stopped */
  IDLE = 'IDLE',
  /** Resolving stream descriptor or downloading initial audio buffers */
  LOADING = 'LOADING',
  /** Media buffers ready, element can play immediately without stalling */
  READY = 'READY',
  /** Audio actively playing, time advancing */
  PLAYING = 'PLAYING',
  /** Playback intentionally paused by user or policy */
  PAUSED = 'PAUSED',
  /** Scrubber relocated; waiting for media element seeked event */
  SEEKING = 'SEEKING',
  /** Playback stalled due to network starvation or pipeline re-sync */
  BUFFERING = 'BUFFERING',
  /** Fatal error encountered in transport or stream resolution */
  ERROR = 'ERROR',
}

/**
 * Events and actions driving state machine transitions.
 */
export type PlaybackAction =
  | { type: 'LOAD_TRACK'; track: GatekeepTrack; stream?: StreamDescriptor }
  | { type: 'STREAM_RESOLVED'; stream: StreamDescriptor }
  | { type: 'CAN_PLAY' }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'SEEK_START'; targetMs: number }
  | { type: 'SEEK_COMPLETE'; positionMs: number }
  | { type: 'WAITING' }
  | { type: 'RESUME_PLAYING' }
  | { type: 'TRACK_ENDED' }
  | { type: 'STOP' }
  | { type: 'ERROR'; error: Error; recoverable: boolean }
  | { type: 'AUTOPLAY_BLOCKED' };

/**
 * High-precision snapshot of playback transport state.
 */
export interface PlaybackStateSnapshot {
  readonly state: PlaybackState;
  readonly currentTrack: GatekeepTrack | null;
  readonly currentTimeMs: number;
  readonly durationMs: number;
  readonly volume: number;
  readonly isMuted: boolean;
  readonly isAutoplayBlocked: boolean;
  readonly bufferedTimeMs: number;
  readonly isSeeking: boolean;
  readonly lastError: Error | null;
  readonly timestamp: number;
}

export type PlaybackEventListener = (snapshot: PlaybackStateSnapshot) => void;

/**
 * Contract for the Playback Core transport engine.
 */
export interface IPlaybackCore {
  /** Current state snapshot */
  readonly snapshot: PlaybackStateSnapshot;

  /** Subscribe to playback state transitions */
  subscribe(listener: PlaybackEventListener): () => void;

  /** Load and prepare a track for playback */
  loadTrack(track: GatekeepTrack, stream?: StreamDescriptor): Promise<void>;

  /** Start or resume playback */
  play(): Promise<void>;

  /** Pause active playback */
  pause(): void;

  /** Toggle between play and pause */
  togglePlay(): Promise<void>;

  /** Seek to target millisecond position with debouncing */
  seekTo(targetMs: number): Promise<void>;

  /** Set playback volume (0.0 to 1.0) */
  setVolume(volume: number): void;

  /** Toggle hardware audio mute */
  toggleMute(): void;

  /** Stop playback and release transport resources */
  stop(): void;

  /** Dispose transport element and detached listeners */
  dispose(): void;
}
