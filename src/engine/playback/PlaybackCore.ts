/**
 * GATEKEEPENGINE V2 - Layer 2: Playback Subsystem
 * Concrete implementation of IPlaybackCore: Deterministic FSM transport,
 * dual-element audio management, seek debouncing, and track-end cooldown heuristics.
 * Depends on Layer 0 (types) and Layer 1 (sound, catalog).
 */

import {
  PlaybackState,
  type PlaybackAction,
  type PlaybackStateSnapshot,
  type IPlaybackCore,
  type PlaybackEventListener,
} from '../types/playback';
import type { GatekeepTrack, StreamDescriptor } from '../types/track';
import type { ISoundCore } from '../types/sound';
import {
  canTransition,
  playbackStateReducer,
  PLAYBACK_TIMING_CONFIG,
  shouldTriggerTrackEnd,
  createInitialPlaybackSnapshot,
} from './fsm';

export class PlaybackCore implements IPlaybackCore {
  private _snapshot: PlaybackStateSnapshot;
  private readonly listeners = new Set<PlaybackEventListener>();

  private readonly soundCore: ISoundCore;
  private readonly dspAudio: HTMLAudioElement;
  private readonly nativeAudio: HTMLAudioElement;
  private activeElement: HTMLAudioElement;

  private lastTrackChangeEpochMs = 0;
  private seekDebounceTimer: any = null;

  constructor(
    soundCore: ISoundCore,
    dspAudio: HTMLAudioElement,
    nativeAudio: HTMLAudioElement
  ) {
    this.soundCore = soundCore;
    this.dspAudio = dspAudio;
    this.nativeAudio = nativeAudio;
    this.activeElement = dspAudio;
    this._snapshot = createInitialPlaybackSnapshot(null);

    this.wireElementEvents(this.dspAudio);
    this.wireElementEvents(this.nativeAudio);
  }

  public get snapshot(): PlaybackStateSnapshot {
    return this._snapshot;
  }

  public subscribe(listener: PlaybackEventListener): () => void {
    this.listeners.add(listener);
    listener(this._snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private dispatch(action: PlaybackAction): void {
    const nextState = playbackStateReducer(this._snapshot.state, action);
    if (!canTransition(this._snapshot.state, nextState)) {
      console.warn(`[PlaybackCore] Invalid FSM transition: ${this._snapshot.state} -> ${nextState}`);
      return;
    }

    this._snapshot = {
      ...this._snapshot,
      state: nextState,
      timestamp: Date.now(),
    };
    this.notifyListeners();
  }

  private updateSnapshot(partial: Partial<PlaybackStateSnapshot>): void {
    this._snapshot = {
      ...this._snapshot,
      ...partial,
      timestamp: Date.now(),
    };
    this.notifyListeners();
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      try {
        listener(this._snapshot);
      } catch (err) {
        console.error('[PlaybackCore] Listener error:', err);
      }
    }
  }

  private wireElementEvents(element: HTMLAudioElement): void {
    element.addEventListener('canplay', () => {
      if (element === this.activeElement && this._snapshot.state === PlaybackState.LOADING) {
        this.dispatch({ type: 'CAN_PLAY' });
      }
    });

    element.addEventListener('playing', () => {
      if (element === this.activeElement) {
        this.dispatch({ type: 'PLAY' });
      }
    });

    element.addEventListener('pause', () => {
      if (element === this.activeElement && !this._snapshot.isSeeking) {
        this.dispatch({ type: 'PAUSE' });
      }
    });

    element.addEventListener('waiting', () => {
      if (element === this.activeElement) {
        this.dispatch({ type: 'WAITING' });
      }
    });

    element.addEventListener('seeked', () => {
      if (element === this.activeElement) {
        this.updateSnapshot({ isSeeking: false });
        this.dispatch({ type: 'SEEK_COMPLETE', positionMs: element.currentTime * 1000 });
      }
    });

    element.addEventListener('ended', () => {
      if (element === this.activeElement) {
        const canEnd = shouldTriggerTrackEnd(
          element.currentTime,
          element.duration || 0,
          this.lastTrackChangeEpochMs
        );
        if (canEnd) {
          this.dispatch({ type: 'TRACK_ENDED' });
        }
      }
    });

    element.addEventListener('timeupdate', () => {
      if (element === this.activeElement && !this._snapshot.isSeeking) {
        this.updateSnapshot({
          currentTimeMs: Math.round(element.currentTime * 1000),
          durationMs: element.duration ? Math.round(element.duration * 1000) : this._snapshot.durationMs,
        });
      }
    });

    element.addEventListener('error', () => {
      if (element === this.activeElement) {
        this.dispatch({
          type: 'ERROR',
          error: new Error(`Playback media element error: ${element.error?.message || 'unknown'}`),
          recoverable: true,
        });
      }
    });
  }

  public async loadTrack(track: GatekeepTrack, stream?: StreamDescriptor): Promise<void> {
    this.dispatch({ type: 'LOAD_TRACK', track, stream });
    this.lastTrackChangeEpochMs = Date.now();

    const resolvedStream = stream ?? track.stream;
    const streamUrl = resolvedStream?.streamUrl ?? track.audioSrc ?? '';
    const requiresCORS = resolvedStream?.requiresCORS ?? true;

    // Route stream through SoundCore dual-element pipeline
    await this.soundCore.routeStream(streamUrl, requiresCORS);

    // Identify active element from soundCore state
    this.activeElement = this.soundCore.state.analysisAvailable ? this.dspAudio : this.nativeAudio;

    this.updateSnapshot({
      currentTrack: track,
      durationMs: track.durationMs,
      currentTimeMs: 0,
      bufferedTimeMs: 0,
      lastError: null,
    });

    if (this.activeElement && typeof this.activeElement.load === 'function') {
      this.activeElement.load();
    }
  }

  public async play(): Promise<void> {
    await this.soundCore.resumeContext();

    if (!this.activeElement || !this.activeElement.src) {
      return;
    }

    try {
      await this.activeElement.play();
      this.dispatch({ type: 'PLAY' });
      this.updateSnapshot({ isAutoplayBlocked: false });
    } catch (err: any) {
      if (err?.name === 'NotAllowedError' || (err?.message && err.message.includes("didn't interact"))) {
        this.dispatch({ type: 'AUTOPLAY_BLOCKED' });
        this.updateSnapshot({ isAutoplayBlocked: true });
      } else {
        this.dispatch({ type: 'ERROR', error: err, recoverable: true });
      }
    }
  }

  public pause(): void {
    if (this.activeElement && !this.activeElement.paused) {
      this.activeElement.pause();
    }
    this.dispatch({ type: 'PAUSE' });
  }

  public async togglePlay(): Promise<void> {
    if (this._snapshot.state === PlaybackState.PLAYING) {
      this.pause();
    } else {
      await this.play();
    }
  }

  public async seekTo(targetMs: number): Promise<void> {
    const safeTargetMs = Number.isFinite(targetMs) ? targetMs : 0;
    const clamped = Math.max(0, Math.min(this._snapshot.durationMs || safeTargetMs, safeTargetMs));
    this.dispatch({ type: 'SEEK_START', targetMs: clamped });
    this.updateSnapshot({ isSeeking: true, currentTimeMs: clamped });

    if (this.seekDebounceTimer) {
      clearTimeout(this.seekDebounceTimer);
    }

    this.seekDebounceTimer = setTimeout(() => {
      if (this.activeElement) {
        this.activeElement.currentTime = clamped / 1000;
      }
    }, PLAYBACK_TIMING_CONFIG.seekDebounceMs);
  }

  public setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.soundCore.setMasterVolume(clamped);
    this.updateSnapshot({ volume: clamped, isMuted: clamped === 0 });
  }

  public toggleMute(): void {
    const newMuted = !this._snapshot.isMuted;
    if (newMuted) {
      this.soundCore.setMasterVolume(0);
    } else {
      this.soundCore.setMasterVolume(this._snapshot.volume || 0.8);
    }
    this.updateSnapshot({ isMuted: newMuted });
  }

  public stop(): void {
    if (this.activeElement) {
      this.activeElement.pause();
      this.activeElement.currentTime = 0;
    }
    this.dispatch({ type: 'STOP' });
  }

  public dispose(): void {
    this.stop();
    this.listeners.clear();
    if (this.seekDebounceTimer) {
      clearTimeout(this.seekDebounceTimer);
    }
    this.soundCore.dispose();
  }
}
