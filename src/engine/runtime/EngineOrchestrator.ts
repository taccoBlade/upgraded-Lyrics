/**
 * GATEKEEPENGINE V2 - Layer 3: Headless Engine Orchestrator
 * High-performance central coordinator:
 * 1. Drives the authoritative 60 FPS FrameBus loop with clamped delta times.
 * 2. Decouples HUD/dock scrubbers onto the 10 Hz ThrottledReactBridge.
 * 3. Bridges SoundCore, SyncCore, Playback transport, and MediaSession.
 * 4. Retires the legacy AudioController.tsx into a clean headless service.
 * Strictly adheres to GATEKEEP Rule 2 (Smoother, Not Faster) and Rule 3 (Frame-level sync).
 */

import {
  type FrameSnapshot,
  type IThemeLifecycle,
} from '../types/runtime';
import type { AudioEnergy } from '../types/sound';
import type { WordSyncState } from '../types/sync';
import { getSharedSoundCore, SoundCore } from '../sound/index';
import { SyncCore } from '../sync/index';
import {
  getSharedFrameBus,
  FrameBus,
  ThrottledReactBridge,
  RUNTIME_CONSTANTS,
  clampDeltaTime,
} from './FrameBus';
import { MediaSessionManager } from '../playback/MediaSessionManager';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { registerSoundCore } from '@/lib/audioAnalysis';
import {
  ensureTrackTimelineAnalysis,
  evaluateDropEnvelope,
  evaluateTrackOutro,
  getCachedTrackTimeline,
} from '../director';

// Progressive blob cache for zero-buffer instant audio streaming
const engineAudioBlobCache = new Map<string, string>();
const preloadingNextTrackIds = new Set<string>();

export function getCachedEngineBlobUrl(rawSrc: string): string | undefined {
  return engineAudioBlobCache.get(rawSrc);
}

export class EngineOrchestrator {
  private static instance: EngineOrchestrator | null = null;

  public readonly frameBus: FrameBus;
  public readonly reactBridge: ThrottledReactBridge;
  public readonly syncCore: SyncCore;
  public readonly mediaSession: MediaSessionManager;

  private dspAudio: HTMLAudioElement | null = null;
  private nativeAudio: HTMLAudioElement | null = null;
  private rafId: number | null = null;
  private isRunning = false;
  private lastRafTime = 0;
  private frameIndex = 0;
  private animationClockMs = 0;

  private currentTrackId = '';
  private currentRoutedSrc = '';
  private routeRequestId = 0;
  private isRouting = false;
  private lastTrackChangeEpoch = 0;
  private lastMomentLoopSeekAt = 0;
  private preMomentSnapshot: {
    trackId: string;
    timeMs: number;
    wasPlaying: boolean;
  } | null = null;

  // Active theme lifecycle registry for leak-free WebGL context disposal
  private activeThemeLifecycle: IThemeLifecycle | null = null;

  private constructor() {
    this.frameBus = getSharedFrameBus();
    this.reactBridge = new ThrottledReactBridge(RUNTIME_CONSTANTS.REACT_BRIDGE_INTERVAL_MS);
    this.syncCore = new SyncCore();
    this.mediaSession = new MediaSessionManager();
  }

  public static getInstance(): EngineOrchestrator {
    if (!EngineOrchestrator.instance) {
      EngineOrchestrator.instance = new EngineOrchestrator();
    }
    return EngineOrchestrator.instance;
  }

  public static resetInstance(): void {
    if (EngineOrchestrator.instance) {
      EngineOrchestrator.instance.dispose();
      EngineOrchestrator.instance = null;
    }
  }

  /**
   * Mount and bind DOM audio elements for headless playback and Web Audio routing.
   */
  public initializeElements(dsp: HTMLAudioElement, native: HTMLAudioElement): void {
    this.dspAudio = dsp;
    this.nativeAudio = native;
    this.setupAudioListeners(dsp);
    this.setupAudioListeners(native);
    this.startLoop();
  }

  public getActiveAudio(): HTMLAudioElement | null {
    const soundCore = getSharedSoundCore();
    return soundCore.getActiveElement() ?? this.dspAudio;
  }

  /**
   * Preserves pre-preview playback position and play state before entering THE MOMENT preview.
   */
  public beginMomentSession(): void {
    if (this.preMomentSnapshot) return;
    const s = usePlayerStore.getState();
    this.preMomentSnapshot = {
      trackId: s.currentTrack.id,
      timeMs: s.currentTimeMs,
      wasPlaying: s.isPlaying,
    };
  }

  /**
   * Clears any active moment loop and restores pre-preview state cleanly on exit.
   */
  public endMomentSession(): void {
    const s = usePlayerStore.getState();
    s.setActiveMomentLoop(null);
    const snap = this.preMomentSnapshot;
    this.preMomentSnapshot = null;
    if (!snap) return;

    if (s.currentTrack.id === snap.trackId) {
      if (s.mode === 'demo') {
        this.seek(snap.timeMs);
      }
      if (!snap.wasPlaying && s.isPlaying) {
        s.setIsPlaying(false);
        this.pause();
      }
    }
  }

  /**
   * Register active theme lifecycle contract for clean transition and WebGL disposal.
   */
  public registerThemeLifecycle(lifecycle: IThemeLifecycle | null): void {
    if (this.activeThemeLifecycle && this.activeThemeLifecycle !== lifecycle) {
      try {
        this.activeThemeLifecycle.dispose();
      } catch (err) {
        console.warn('[EngineOrchestrator] Previous theme disposal warning:', err);
      }
    }
    this.activeThemeLifecycle = lifecycle;
  }

  /**
   * Start the authoritative 60 FPS animation and FrameBus dispatch loop.
   */
  public startLoop(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastRafTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.frameBus.start();

    const loop = (timestamp: number) => {
      if (!this.isRunning) return;

      const rawDelta = this.lastRafTime > 0 ? timestamp - this.lastRafTime : RUNTIME_CONSTANTS.FRAME_BUDGET_MS;
      this.lastRafTime = timestamp;
      const deltaTimeMs = clampDeltaTime(rawDelta);

      this.tick(deltaTimeMs);

      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
  }

  /**
   * Stop the animation loop.
   */
  public stopLoop(): void {
    this.isRunning = false;
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.frameBus.stop();
  }

  /**
   * Execute a single 60 FPS tick:
   * 1. Interpolates timeMs.
   * 2. Samples 4-band audio energy pulse.
   * 3. Evaluates word-level lyric sync state.
   * 4. Broadcasts FrameSnapshot directly to visualizers at 60 FPS.
   * 5. Emits to React Zustand store at throttled 10 Hz for HUD & dock scrubbers.
   */
  public tick(deltaTimeMs: number): void {
    this.frameIndex++;
    // Rule 2: Advance monotonic animation clock strictly by 16.667ms per frame (smoother, not faster)
    this.animationClockMs += RUNTIME_CONSTANTS.FRAME_BUDGET_MS;

    const playerState = usePlayerStore.getState();
    const soundCore = getSharedSoundCore();

    let currentTimeMs = 0;
    let isPlaying = playerState.isPlaying;

    if (playerState.mode === 'demo') {
      const audio = soundCore.getActiveElement() ?? this.dspAudio;
      if (audio && !audio.paused && !audio.seeking) {
        currentTimeMs = Math.round(audio.currentTime * 1000);
      } else {
        currentTimeMs = playerState.currentTimeMs;
      }
    } else if (playerState.mode === 'spotify') {
      const spotifyState = useSpotifyStore.getState();
      const lastPoll = spotifyState.lastPollTimestamp;
      const baseProgress = spotifyState.spotifyProgressMs;

      if (playerState.isPlaying && spotifyState.hasActiveDevice && lastPoll > 0) {
        const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lastPoll;
        if (elapsed < 3000) {
          currentTimeMs = Math.min(
            playerState.durationMs,
            Math.max(0, Math.round(baseProgress + elapsed))
          );
        } else {
          currentTimeMs = playerState.currentTimeMs;
        }
      } else {
        currentTimeMs = baseProgress >= 0 ? baseProgress : playerState.currentTimeMs;
      }
    }

    // 1. Audio Energy Pulse
    const pulse: AudioEnergy = soundCore.getAudioEnergy();

    // 1b. THE MOMENT accurate loop boundary enforcement (with cooldown to prevent duplicate seek race)
    const momentLoop = playerState.activeMomentLoop;
    if (momentLoop && isPlaying && playerState.isMomentsDrawerOpen) {
      const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const activeAudio = soundCore.getActiveElement() ?? this.dspAudio;
      const isSeeking = Boolean(activeAudio?.seeking);
      if (
        !isSeeking &&
        currentTimeMs >= momentLoop.endMs &&
        nowPerf - this.lastMomentLoopSeekAt > 450
      ) {
        this.lastMomentLoopSeekAt = nowPerf;
        currentTimeMs = momentLoop.startMs;
        if (playerState.mode === 'demo' && activeAudio) {
          activeAudio.currentTime = Math.max(0, momentLoop.startMs) / 1000;
        } else if (playerState.mode === 'spotify') {
          useSpotifyStore.getState().executePlaybackCommand('seek', momentLoop.startMs);
        }
        this.reactBridge.forceUpdate(momentLoop.startMs, (t) => playerState.setCurrentTimeMs(t));
      }
    }

    // 2. Word-Level Sync State
    this.syncCore.setSyncOffsetMs(playerState.syncOffsetMs);
    const sync: WordSyncState = this.syncCore.resolveWordSyncState(
      currentTimeMs,
      playerState.activeLineIndex
    );

    // 2b. Cinematic Director Envelope (The Drop + Duration-Aware Outro)
    const activeTrackId = playerState.currentTrack.id;
    const timeline = activeTrackId ? getCachedTrackTimeline(activeTrackId) : undefined;
    const dropEnv = evaluateDropEnvelope(timeline, currentTimeMs, pulse, isPlaying);
    const trackDurationMs = playerState.durationMs || playerState.currentTrack.durationMs || 0;
    const outroEnv = evaluateTrackOutro(currentTimeMs, trackDurationMs, isPlaying);

    // Gapless next-track pre-buffering during ending outro
    if (
      isPlaying &&
      outroEnv.outroProgress > 0.15 &&
      playerState.mode === 'demo' &&
      playerState.queue.length > 1
    ) {
      const nextIdx =
        playerState.queueIndex + 1 < playerState.queue.length
          ? playerState.queueIndex + 1
          : playerState.repeatMode === 'queue'
          ? 0
          : -1;
      const upcoming = nextIdx >= 0 ? playerState.queue[nextIdx] : undefined;
      const upcomingSrc = upcoming?.stream?.streamUrl || upcoming?.audioSrc;
      if (
        upcoming &&
        upcomingSrc &&
        !engineAudioBlobCache.has(upcomingSrc) &&
        !preloadingNextTrackIds.has(upcoming.id) &&
        typeof fetch !== 'undefined'
      ) {
        preloadingNextTrackIds.add(upcoming.id);
        void (async () => {
          try {
            const res = await fetch(upcomingSrc);
            if (res.ok) {
              const blob = await res.blob();
              engineAudioBlobCache.set(upcomingSrc, URL.createObjectURL(blob));
              void ensureTrackTimelineAnalysis(upcoming.id, engineAudioBlobCache.get(upcomingSrc));
            }
          } catch {
            // Best-effort preload
          } finally {
            preloadingNextTrackIds.delete(upcoming.id);
          }
        })();
      }
    }

    // 3. Assemble and Broadcast 60 FPS FrameSnapshot
    const snapshot: FrameSnapshot = {
      timeMs: currentTimeMs,
      pulse,
      sync,
      deltaTimeMs,
      frameIndex: this.frameIndex,
      clockTimeMs: this.animationClockMs,
      isPlaying,
      director: {
        anticipationMode: dropEnv.anticipationMode,
        dropTension: dropEnv.dropTension,
        dropRelease: dropEnv.dropRelease,
        outroProgress: outroEnv.outroProgress,
        outroPhase: outroEnv.outroPhase,
      },
    };

    this.frameBus.broadcast(snapshot);

    // 4. Milestone 12: Throttled React Bridge (10 Hz = 100ms) for HUD and dock
    this.reactBridge.tick(currentTimeMs, (throttledTime) => {
      if (playerState.currentTimeMs !== throttledTime) {
        playerState.setCurrentTimeMs(throttledTime);
      }
    });

    // Sync audio analysis status changes defensively
    if (
      soundCore.state.isInitialized &&
      (playerState.analysisAvailable !== soundCore.state.analysisAvailable ||
        playerState.degradationReason !== soundCore.state.degradationReason)
    ) {
      playerState.setAudioAnalysisStatus(
        soundCore.state.analysisAvailable,
        soundCore.state.degradationReason
      );
    }
  }

  /**
   * Route and stream audio for a track.
   */
  public async routeTrack(
    trackId: string,
    rawSrc: string,
    requiresCORS: boolean
  ): Promise<void> {
    const trackChanged = this.currentTrackId !== trackId;
    const srcChanged = this.currentRoutedSrc !== rawSrc;
    if (!trackChanged && !srcChanged) return;

    this.currentTrackId = trackId;
    this.currentRoutedSrc = rawSrc;
    this.lastTrackChangeEpoch = Date.now();
    if (trackChanged && usePlayerStore.getState().activeMomentLoop) {
      usePlayerStore.getState().setActiveMomentLoop(null);
    }
    const requestId = ++this.routeRequestId;
    this.isRouting = true;

    usePlayerStore.getState().setIsBuffering(true);

    try {
      const soundCore = await this.ensureSoundCoreInitialized();
      if (!soundCore || this.routeRequestId !== requestId) return;
      if (usePlayerStore.getState().mode !== 'demo') return;

      const effectiveSrc = engineAudioBlobCache.get(rawSrc) ?? rawSrc;
      await soundCore.routeStream(effectiveSrc, requiresCORS);

      // Compute full audio timeline drops when CORS-accessible or same-origin
      if (requiresCORS || rawSrc.startsWith('/') || rawSrc.startsWith('blob:')) {
        void ensureTrackTimelineAnalysis(trackId, effectiveSrc);
      }

      // Pre-buffer into memory blob for instant replay
      if (requiresCORS && !rawSrc.startsWith('blob:') && !engineAudioBlobCache.has(rawSrc) && typeof fetch !== 'undefined') {
        void (async () => {
          try {
            const res = await fetch(rawSrc);
            if (res.ok) {
              const blob = await res.blob();
              engineAudioBlobCache.set(rawSrc, URL.createObjectURL(blob));
            }
          } catch {}
        })();
      }

      if (this.routeRequestId !== requestId) return;
      if (usePlayerStore.getState().mode !== 'demo') return;

      const storeState = usePlayerStore.getState();
      soundCore.setMasterVolume(storeState.isMuted ? 0 : storeState.volume);

      const activeAudio = soundCore.getActiveElement();
      if (!activeAudio) return;
      activeAudio.load();

      // Apply pending seek target
      if (storeState.seekTarget !== null && Number.isFinite(storeState.seekTarget)) {
        activeAudio.currentTime = Math.max(0, storeState.seekTarget) / 1000;
        storeState.clearSeekTarget();
        this.reactBridge.forceUpdate(activeAudio.currentTime * 1000, (t) => storeState.setCurrentTimeMs(t));
      }

      this.isRouting = false;

      if (!storeState.isPlaying || storeState.mode !== 'demo') return;

      await soundCore.resumeContext();
      if (this.routeRequestId !== requestId) return;

      try {
        await activeAudio.play();
        usePlayerStore.getState().setIsBuffering(false);
      } catch (err: any) {
        if (err?.name === 'NotAllowedError') {
          usePlayerStore.getState().setIsAutoplayBlocked(true);
        }
      }
    } catch (err) {
      console.warn('[EngineOrchestrator] routeTrack error:', err);
      usePlayerStore.getState().setIsBuffering(false);
    }
  }

  public async play(): Promise<void> {
    const soundCore = getSharedSoundCore();
    const activeAudio = soundCore.getActiveElement() ?? this.dspAudio;
    if (!activeAudio || !activeAudio.src) return;

    await this.ensureSoundCoreInitialized();
    await soundCore.resumeContext();

    try {
      await activeAudio.play();
      usePlayerStore.getState().setIsAutoplayBlocked(false);
      usePlayerStore.getState().setIsBuffering(false);
    } catch (err: any) {
      if (err?.name === 'NotAllowedError') {
        usePlayerStore.getState().setIsAutoplayBlocked(true);
      }
    }
  }

  public pause(): void {
    if (this.dspAudio && !this.dspAudio.paused) this.dspAudio.pause();
    if (this.nativeAudio && !this.nativeAudio.paused) this.nativeAudio.pause();
  }

  public seek(targetMs: number): void {
    const activeAudio = this.getActiveAudio();
    if (activeAudio && Number.isFinite(targetMs)) {
      activeAudio.currentTime = Math.max(0, targetMs) / 1000;
      this.reactBridge.forceUpdate(targetMs, (t) => usePlayerStore.getState().setCurrentTimeMs(t));
    }
  }

  public updateVolume(volume: number, isMuted: boolean): void {
    const targetVolume = isMuted ? 0 : volume;
    const soundCore = getSharedSoundCore();
    soundCore.setMasterVolume(targetVolume);
    if (this.nativeAudio) {
      this.nativeAudio.volume = targetVolume;
      this.nativeAudio.muted = isMuted;
    }
    if (this.dspAudio) {
      this.dspAudio.volume = 1.0;
      this.dspAudio.muted = false;
    }
  }

  public updateDsp(bands: number[], preamp: number, balance: number, mono: boolean): void {
    const soundCore = getSharedSoundCore();
    if (!soundCore.state.isInitialized) return;
    for (let i = 0; i < 10; i++) {
      soundCore.setBandGain(i, bands[i] ?? 0);
    }
    soundCore.setPreampGain(preamp);
    soundCore.setStereoBalance(balance);
    soundCore.setMono(mono);
  }

  public ensureSoundCoreInitialized = async (): Promise<SoundCore | null> => {
    if (!this.dspAudio || !this.nativeAudio) return null;
    const soundCore = getSharedSoundCore();
    if (!soundCore.state.isInitialized) {
      await soundCore.initialize(this.dspAudio, this.nativeAudio);
      const storeState = usePlayerStore.getState();
      for (let i = 0; i < 10; i++) {
        soundCore.setBandGain(i, storeState.eqBandsDb[i] ?? 0);
      }
      soundCore.setPreampGain(storeState.preampGainDb);
      soundCore.setStereoBalance(storeState.stereoBalance);
      soundCore.setMono(storeState.isMono);
      soundCore.setMasterVolume(storeState.isMuted ? 0 : storeState.volume);
      storeState.setAudioAnalysisStatus(soundCore.state.analysisAvailable, soundCore.state.degradationReason);
    }
    if (usePlayerStore.getState().mode === 'demo') {
      registerSoundCore(soundCore);
    }
    return soundCore;
  };

  private setupAudioListeners(audio: HTMLAudioElement): void {
    audio.addEventListener('playing', () => {
      if (audio === this.getActiveAudio()) {
        usePlayerStore.getState().setIsBuffering(false);
      }
    });
    audio.addEventListener('waiting', () => {
      if (audio === this.getActiveAudio()) {
        usePlayerStore.getState().setIsBuffering(true);
      }
    });
    audio.addEventListener('canplay', () => {
      if (audio === this.getActiveAudio()) {
        usePlayerStore.getState().setIsBuffering(false);
      }
    });
    audio.addEventListener('ended', () => {
      if (audio !== this.getActiveAudio()) return;
      if (Date.now() - this.lastTrackChangeEpoch < 2500) return;
      if (audio.currentTime < 2) return;
      usePlayerStore.getState().nextTrack();
    });
  }

  public dispose(): void {
    this.stopLoop();
    this.pause();
    this.dspAudio = null;
    this.nativeAudio = null;
    if (this.activeThemeLifecycle) {
      try {
        this.activeThemeLifecycle.dispose();
      } catch {}
      this.activeThemeLifecycle = null;
    }
  }
}

export function getSharedEngineOrchestrator(): EngineOrchestrator {
  return EngineOrchestrator.getInstance();
}
