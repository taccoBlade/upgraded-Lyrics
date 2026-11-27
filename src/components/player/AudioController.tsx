'use client';

import { useEffect, useRef, useCallback } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { registerSoundCore } from '@/lib/audioAnalysis';
import { getSharedSoundCore } from '@/engine/sound';
import { getSharedFrameBus, ThrottledReactBridge, RUNTIME_CONSTANTS, clampDeltaTime } from '@/engine/runtime';
import { SyncCore } from '@/engine/sync';
import type { FrameSnapshot } from '@/engine/types/runtime';
import {
  findExactAudiusFallback,
  findMonochromeMirrorFallback,
  resolveNextPreloadTrack,
} from '@/engine/catalog/streamFallback';

export function AudioController() {
  const dspAudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const currentTrackIdRef = useRef<string>('');
  const routedSrcRef = useRef<string>('');
  const preloadedSrcRef = useRef<string>('');
  const preloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audiusFallbackTriedRef = useRef<boolean>(false);
  const routeRequestIdRef = useRef<number>(0);
  const isRoutingRef = useRef<boolean>(false);
  const lastTrackChangeTimeRef = useRef<number>(Date.now());
  const lastSyncTimeMsRef = useRef<number>(0);
  const fallbackIdxRef = useRef<number>(0);
  const pendingResumeSecRef = useRef<number>(0);
  const transientRetryRef = useRef<boolean>(false);
  const throttledBridgeRef = useRef<ThrottledReactBridge>(new ThrottledReactBridge(RUNTIME_CONSTANTS.REACT_BRIDGE_INTERVAL_MS));
  const syncCoreRef = useRef<SyncCore>(new SyncCore());
  const frameIndexRef = useRef<number>(0);
  const clockTimeMsRef = useRef<number>(0);
  const lastRafTimeRef = useRef<number>(0);

  const mode = usePlayerStore((s) => s.mode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const seekTarget = usePlayerStore((s) => s.seekTarget);

  const eqBandsDb = usePlayerStore((s) => s.eqBandsDb);
  const preampGainDb = usePlayerStore((s) => s.preampGainDb);
  const stereoBalance = usePlayerStore((s) => s.stereoBalance);
  const isMono = usePlayerStore((s) => s.isMono);

  const setIsAutoplayBlocked = usePlayerStore((s) => s.setIsAutoplayBlocked);
  const setIsBuffering = usePlayerStore((s) => s.setIsBuffering);
  const clearSeekTarget = usePlayerStore((s) => s.clearSeekTarget);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const setAudioAnalysisStatus = usePlayerStore((s) => s.setAudioAnalysisStatus);

  const getActiveAudio = useCallback((): HTMLAudioElement | null => {
    const core = getSharedSoundCore();
    return core.getActiveElement() ?? dspAudioRef.current;
  }, []);

  const ensureSoundCoreInitialized = useCallback(async () => {
    const dspAudio = dspAudioRef.current;
    const nativeAudio = nativeAudioRef.current;
    if (!dspAudio || !nativeAudio) return null;

    const soundCore = getSharedSoundCore();
    if (!soundCore.state.isInitialized) {
      await soundCore.initialize(dspAudio, nativeAudio);

      const storeState = usePlayerStore.getState();
      for (let i = 0; i < 10; i++) {
        soundCore.setBandGain(i, storeState.eqBandsDb[i] ?? 0);
      }
      soundCore.setPreampGain(storeState.preampGainDb);
      soundCore.setStereoBalance(storeState.stereoBalance);
      soundCore.setMono(storeState.isMono);
      soundCore.setMasterVolume(storeState.isMuted ? 0 : storeState.volume);
      setAudioAnalysisStatus(soundCore.state.analysisAvailable, soundCore.state.degradationReason);
    }
    if (usePlayerStore.getState().mode === 'demo') {
      registerSoundCore(soundCore);
    }
    return soundCore;
  }, [setAudioAnalysisStatus]);

  // Clean unmount teardown
  useEffect(() => {
    return () => {
      routeRequestIdRef.current += 1;
      isRoutingRef.current = false;
      currentTrackIdRef.current = '';
      routedSrcRef.current = '';
      if (preloadTimerRef.current) {
        clearTimeout(preloadTimerRef.current);
        preloadTimerRef.current = null;
      }
      registerSoundCore(null);
      const core = getSharedSoundCore();
      if (core.state.isInitialized) {
        core.dispose();
      }
    };
  }, []);

  // Sync volume and mute to SoundCore (dspAudio stays 1.0, masterGain & nativeAudio scale)
  useEffect(() => {
    const targetVolume = isMuted ? 0 : volume;
    const soundCore = getSharedSoundCore();
    soundCore.setMasterVolume(targetVolume);
    if (nativeAudioRef.current) {
      nativeAudioRef.current.volume = targetVolume;
      nativeAudioRef.current.muted = isMuted;
    }
    if (dspAudioRef.current) {
      dspAudioRef.current.volume = 1.0;
      dspAudioRef.current.muted = false;
    }
  }, [volume, isMuted]);

  // Sync DSP parameters to SoundCore when updated
  useEffect(() => {
    const soundCore = getSharedSoundCore();
    if (!soundCore.state.isInitialized) return;
    for (let i = 0; i < 10; i++) {
      soundCore.setBandGain(i, eqBandsDb[i] ?? 0);
    }
    soundCore.setPreampGain(preampGainDb);
    soundCore.setStereoBalance(stereoBalance);
    soundCore.setMono(isMono);
  }, [eqBandsDb, preampGainDb, stereoBalance, isMono]);

  // Immediately pause HTML audio and cancel pending routes when switching away from demo mode or when no audio source
  useEffect(() => {
    if (mode !== 'demo' || !currentTrack.audioSrc) {
      routeRequestIdRef.current += 1;
      isRoutingRef.current = false;
      currentTrackIdRef.current = '';
      routedSrcRef.current = '';
      if (dspAudioRef.current && !dspAudioRef.current.paused) {
        dspAudioRef.current.pause();
      }
      if (nativeAudioRef.current && !nativeAudioRef.current.paused) {
        nativeAudioRef.current.pause();
      }
      if (mode === 'spotify') {
        registerSoundCore(null);
        setAudioAnalysisStatus(false, 'UNSUPPORTED');
      }
    }
  }, [mode, currentTrack.audioSrc, setAudioAnalysisStatus]);

  // Handle track changes in Demo / Online Catalog mode via dual-element SoundCore
  useEffect(() => {
    if (mode !== 'demo') {
      routeRequestIdRef.current += 1;
      isRoutingRef.current = false;
      return;
    }

    const rawSrc = currentTrack.audioSrc;
    if (!rawSrc) {
      routeRequestIdRef.current += 1;
      isRoutingRef.current = false;
      if (dspAudioRef.current && !dspAudioRef.current.paused) dspAudioRef.current.pause();
      if (nativeAudioRef.current && !nativeAudioRef.current.paused) nativeAudioRef.current.pause();
      routedSrcRef.current = '';
      return;
    }

    const trackChanged = currentTrackIdRef.current !== currentTrack.id;
    const srcChanged = routedSrcRef.current !== rawSrc;
    if (!trackChanged && !srcChanged) return;

    currentTrackIdRef.current = currentTrack.id;
    routedSrcRef.current = rawSrc;
    fallbackIdxRef.current = 0;
    pendingResumeSecRef.current = 0;
    transientRetryRef.current = false;
    audiusFallbackTriedRef.current = false;
    if (preloadTimerRef.current) {
      clearTimeout(preloadTimerRef.current);
      preloadTimerRef.current = null;
    }
    lastTrackChangeTimeRef.current = Date.now();
    const requestId = ++routeRequestIdRef.current;
    isRoutingRef.current = true;
    setIsBuffering(true);

    const matchingQueueTrack = usePlayerStore.getState().queue.find((t) => t.id === currentTrack.id);
    const expectedCORS = matchingQueueTrack?.stream?.requiresCORS ?? true;

    void (async () => {
      try {
        const soundCore = await ensureSoundCoreInitialized();
        if (!soundCore || routeRequestIdRef.current !== requestId) return;
        if (usePlayerStore.getState().mode !== 'demo') return;

        // Give the media element exclusive use of the connection during startup.
        // Its range requests support progressive playback and browser caching.
        await soundCore.routeStream(rawSrc, expectedCORS);
        if (routeRequestIdRef.current !== requestId) return;
        if (usePlayerStore.getState().mode !== 'demo') return;

        setAudioAnalysisStatus(soundCore.state.analysisAvailable, soundCore.state.degradationReason);

        const storeState = usePlayerStore.getState();
        soundCore.setMasterVolume(storeState.isMuted ? 0 : storeState.volume);

        const activeAudio = soundCore.getActiveElement();
        if (!activeAudio) return;
        // routeStream assigns src, which starts media selection automatically.

        // Apply any seekTarget queued before or during async routeStream + load()
        const postLoadState = usePlayerStore.getState();
        if (postLoadState.seekTarget !== null) {
          if (Number.isFinite(postLoadState.seekTarget)) {
            activeAudio.currentTime = Math.max(0, postLoadState.seekTarget) / 1000;
          }
          clearSeekTarget();
        }

        isRoutingRef.current = false;

        if (postLoadState.mode !== 'demo' || !postLoadState.isPlaying) return;

        if (soundCore.state.analysisAvailable) await soundCore.resumeContext();
        if (routeRequestIdRef.current !== requestId) return;
        const prePlayState = usePlayerStore.getState();
        if (prePlayState.mode !== 'demo' || !prePlayState.isPlaying) return;

        try {
          await activeAudio.play();
          if (routeRequestIdRef.current !== requestId) {
            activeAudio.pause();
            return;
          }
          const postPlayState = usePlayerStore.getState();
          if (postPlayState.mode !== 'demo' || !postPlayState.isPlaying) {
            activeAudio.pause();
            return;
          }
          setIsAutoplayBlocked(false);
          setAudioAnalysisStatus(soundCore.state.analysisAvailable, soundCore.state.degradationReason);
        } catch (err: any) {
          if (routeRequestIdRef.current !== requestId) return;
          setIsBuffering(false);
          if (err?.name === 'NotAllowedError') {
            setIsAutoplayBlocked(true);
            usePlayerStore.getState().setIsPlaying(false);
          } else if (err?.name !== 'AbortError') {
            usePlayerStore.getState().setIsPlaying(false);
            console.warn('Audio play failed:', err);
          }
        }
      } finally {
        if (routeRequestIdRef.current === requestId) {
          isRoutingRef.current = false;
        }
      }
    })();

    return () => {
      routeRequestIdRef.current += 1;
      if (isRoutingRef.current) {
        currentTrackIdRef.current = '';
        routedSrcRef.current = '';
      }
      isRoutingRef.current = false;
    };
  }, [
    currentTrack.id,
    currentTrack.audioSrc,
    mode,
    ensureSoundCoreInitialized,
    setIsAutoplayBlocked,
    setAudioAnalysisStatus,
    clearSeekTarget,
    setIsBuffering,
  ]);

  // Handle Seek requests (deferred while async routeStream + load() is pending)
  useEffect(() => {
    const routePending =
      isRoutingRef.current ||
      (mode === 'demo' &&
        Boolean(currentTrack.audioSrc) &&
        (currentTrackIdRef.current !== currentTrack.id || routedSrcRef.current !== currentTrack.audioSrc));
    if (routePending) return;

    const activeAudio = getActiveAudio();
    if (seekTarget !== null && activeAudio && mode === 'demo') {
      if (Number.isFinite(seekTarget)) {
        const targetSec = Math.max(0, seekTarget) / 1000;
        activeAudio.currentTime = targetSec;
        if (usePlayerStore.getState().isPlaying && activeAudio.paused) {
          activeAudio.play().catch(() => {});
        }
      }
      clearSeekTarget();
    }
  }, [seekTarget, mode, currentTrack.id, currentTrack.audioSrc, clearSeekTarget, getActiveAudio]);

  // Handle Play / Pause commands in Demo / Online Catalog mode
  useEffect(() => {
    if (mode !== 'demo' || !currentTrack.audioSrc) {
      if (dspAudioRef.current && !dspAudioRef.current.paused) dspAudioRef.current.pause();
      if (nativeAudioRef.current && !nativeAudioRef.current.paused) nativeAudioRef.current.pause();
      return;
    }

    const soundCore = getSharedSoundCore();
    const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
    if (!activeAudio) return;

    if (isPlaying) {
      if (!isRoutingRef.current && activeAudio.paused && activeAudio.src) {
        const requestId = routeRequestIdRef.current;
        void (async () => {
          const core = await ensureSoundCoreInitialized();
          if (routeRequestIdRef.current !== requestId) return;
          const afterInit = usePlayerStore.getState();
          if (afterInit.mode !== 'demo' || !afterInit.isPlaying) return;

          if (core) {
            if (core.state.analysisAvailable) await core.resumeContext();
            if (routeRequestIdRef.current !== requestId) return;
            const afterResume = usePlayerStore.getState();
            if (afterResume.mode !== 'demo' || !afterResume.isPlaying) return;
            setAudioAnalysisStatus(core.state.analysisAvailable, core.state.degradationReason);
          }

          const targetAudio = core?.getActiveElement() ?? activeAudio;
          if (!targetAudio.src) return;
          if (targetAudio.error) {
            const resumeSec = Math.max(targetAudio.currentTime || 0, usePlayerStore.getState().currentTimeMs / 1000);
            if (resumeSec > 0.5) {
              pendingResumeSecRef.current = resumeSec;
            }
            setIsBuffering(true);
            targetAudio.load();
          }
          try {
            await targetAudio.play();
            const afterPlay = usePlayerStore.getState();
            if (
              routeRequestIdRef.current !== requestId ||
              afterPlay.mode !== 'demo' ||
              !afterPlay.isPlaying
            ) {
              targetAudio.pause();
              return;
            }
            setIsAutoplayBlocked(false);
          } catch (err: any) {
            if (routeRequestIdRef.current !== requestId) return;
            setIsBuffering(false);
            if (err?.name === 'NotAllowedError') {
              setIsAutoplayBlocked(true);
              usePlayerStore.getState().setIsPlaying(false);
            } else if (err?.name !== 'AbortError') {
              usePlayerStore.getState().setIsPlaying(false);
              console.warn('Audio play failed:', err);
            }
          }
        })();
      }
    } else {
      if (dspAudioRef.current && !dspAudioRef.current.paused) {
        dspAudioRef.current.pause();
      }
      if (nativeAudioRef.current && !nativeAudioRef.current.paused) {
        nativeAudioRef.current.pause();
      }
    }
  }, [
    isPlaying,
    mode,
    currentTrack.audioSrc,
    ensureSoundCoreInitialized,
    setIsAutoplayBlocked,
    setIsBuffering,
    setAudioAnalysisStatus,
  ]);

  // Mobile lock screen and background audio persistence (keeps playing when screen is locked)
  useEffect(() => {
    const handleVisibilityChange = () => {
      const soundCore = getSharedSoundCore();
      const state = usePlayerStore.getState();
      if (state.mode !== 'demo' || !state.isPlaying) return;

      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (document.hidden) {
        // Device locked or tab backgrounded: prevent suspension and ensure continuous playback
        if (activeAudio && activeAudio.paused && !activeAudio.ended && activeAudio.src) {
          activeAudio.play().catch(() => {});
        }
      } else {
        // Device unlocked or foregrounded: resume AudioContext for 60fps visualizer spectrum
        void soundCore.resumeContext().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  // High-frequency 60fps requestAnimationFrame synchronization loop (Milestone 10, 11, 12)
  const syncLoop = useCallback(() => {
    if (typeof document !== 'undefined' && document.hidden) {
      lastRafTimeRef.current = 0;
      rafIdRef.current = requestAnimationFrame(syncLoop);
      return;
    }

    const playerState = usePlayerStore.getState();
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rawDelta = lastRafTimeRef.current > 0 ? now - lastRafTimeRef.current : RUNTIME_CONSTANTS.FRAME_BUDGET_MS;
    lastRafTimeRef.current = now;
    const deltaTimeMs = clampDeltaTime(rawDelta);

    frameIndexRef.current++;
    // Rule 2 temporal smoothness: advance monotonic clock at 16.667ms only while actively playing (pause freezes narrative clock)
    if (playerState.isPlaying) {
      clockTimeMsRef.current += RUNTIME_CONSTANTS.FRAME_BUDGET_MS;
    }

    let timeMs = playerState.currentTimeMs;

    if (playerState.mode === 'demo') {
      const soundCore = getSharedSoundCore();
      const audio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (audio && !audio.paused && !audio.seeking) {
        timeMs = Math.round(audio.currentTime * 1000);
      }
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
    } else if (playerState.mode === 'spotify') {
      // 60fps interpolation for Spotify observer mode
      const spotifyState = useSpotifyStore.getState();
      const lastPoll = spotifyState.lastPollTimestamp;
      const baseProgress = spotifyState.spotifyProgressMs;

      // Only extrapolate if Spotify is actively playing, has an active device, and poll is fresh (< 3000ms)
      if (playerState.isPlaying && spotifyState.hasActiveDevice && lastPoll > 0) {
        const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lastPoll;
        if (elapsed < 3000) {
          timeMs = Math.min(
            playerState.durationMs,
            Math.max(0, Math.round(baseProgress + elapsed))
          );
        }
      } else if (!playerState.isPlaying && baseProgress >= 0) {
        timeMs = baseProgress;
      }
    }

    // 1. Broadcast direct 60 FPS snapshot to all visualizer subscribers
    const soundCore = getSharedSoundCore();
    const pulse = soundCore.getAudioEnergy();
    syncCoreRef.current.setSyncOffsetMs(playerState.syncOffsetMs);
    const sync = syncCoreRef.current.resolveWordSyncState(timeMs, playerState.activeLineIndex);

    const snapshot: FrameSnapshot = {
      timeMs,
      pulse,
      sync,
      deltaTimeMs,
      frameIndex: frameIndexRef.current,
      clockTimeMs: clockTimeMsRef.current,
      isPlaying: playerState.isPlaying,
    };
    getSharedFrameBus().broadcast(snapshot);

    // 2. Milestone 12: Decoupled low-frequency 10 Hz React bridge for HUD & dock scrubbers
    throttledBridgeRef.current.tick(timeMs, (throttledTime) => {
      if (playerState.currentTimeMs !== throttledTime) {
        playerState.setCurrentTimeMs(throttledTime);
      }
    });

    rafIdRef.current = requestAnimationFrame(syncLoop);
  }, []);

  useEffect(() => {
    rafIdRef.current = requestAnimationFrame(syncLoop);
    return () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, [syncLoop]);

  // Resilient audio event listeners
  const handleEnded = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      const audio = e.currentTarget;
      if (!activeAudio || audio !== activeAudio) return;

      // Cooldown guard: prevent spurious skips right after track load
      if (Date.now() - lastTrackChangeTimeRef.current < 2500) {
        return;
      }

      // Progress guard: ignore ended event if audio played less than 2s (spurious browser event)
      if (audio.currentTime < 2) {
        return;
      }

      // Only advance when audio actually reached the end of the track
      if (audio.duration && audio.currentTime >= audio.duration - 1.5) {
        nextTrack();
      }
    },
    [nextTrack]
  );

  const handleError = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      if (usePlayerStore.getState().mode !== 'demo') return;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      const audio = e.currentTarget;
      if (audio !== activeAudio) return;

      console.warn('Demo audio error encountered:', e);
      const resumePos = Math.max(audio.currentTime || 0, usePlayerStore.getState().currentTimeMs / 1000);
      if (resumePos > 0.5) {
        pendingResumeSecRef.current = resumePos;
      }

      if (audio === dspAudioRef.current && nativeAudioRef.current && audio.src) {
        console.warn('[AudioController] DSP audio error, seamlessly falling back to native audio:', audio.error?.message);
        const streamSrc = audio.src;
        void (async () => {
          await soundCore.routeStream(streamSrc, false);
          const native = nativeAudioRef.current;
          if (native) {
            if (resumePos > 0.5 && native.readyState >= 1) {
              native.currentTime = resumePos;
              pendingResumeSecRef.current = 0;
            }
            if (usePlayerStore.getState().isPlaying) {
              await native.play().catch(() => {});
            }
          }
        })();
        return;
      }

      // If native audio also failed (e.g. rate-limited/dead mirror), try next fallbackUrl
      const state = usePlayerStore.getState();
      const trackIdAtError = state.currentTrack.id;
      const qTrack = state.queue.find((t) => t.id === trackIdAtError);
      const fallbacks = qTrack?.stream?.fallbackUrls;
      if (fallbacks && fallbackIdxRef.current < fallbacks.length) {
        const nextUrl = fallbacks[fallbackIdxRef.current++];
        console.warn(`[AudioController] Mirror failed, failing over to mirror #${fallbackIdxRef.current}:`, nextUrl);
        void (async () => {
          await soundCore.routeStream(nextUrl, false);
          if (usePlayerStore.getState().currentTrack.id !== trackIdAtError) return;
          routedSrcRef.current = nextUrl;
          const nextEl = soundCore.getActiveElement();
          if (nextEl) {
            if (resumePos > 0.5 && nextEl.readyState >= 1) {
              nextEl.currentTime = resumePos;
              pendingResumeSecRef.current = 0;
            }
            if (usePlayerStore.getState().isPlaying) {
              await nextEl.play().catch(() => {});
            }
          }
        })();
        return;
      }

      // 1-time transient network retry mid-song before falling back or failing
      if (!transientRetryRef.current && resumePos > 2 && routedSrcRef.current) {
        transientRetryRef.current = true;
        const retrySrc = routedSrcRef.current;
        setTimeout(() => {
          const latest = usePlayerStore.getState();
          if (latest.mode !== 'demo' || latest.currentTrack.id !== trackIdAtError || !latest.isPlaying) return;
          void (async () => {
            await soundCore.routeStream(retrySrc, false);
            const nextEl = soundCore.getActiveElement();
            if (nextEl) {
              if (resumePos > 0.5 && nextEl.readyState >= 1) {
                nextEl.currentTime = resumePos;
                pendingResumeSecRef.current = 0;
              }
              await nextEl.play().catch(() => {});
            }
          })();
        }, 800);
        return;
      }

      // Try Monochrome HiFi mirrors first, then exact 320kbps Audius fallback when primary stream is rate-limited/unavailable
      if (!audiusFallbackTriedRef.current && state.currentTrack.title && qTrack?.provider !== 'audius' && qTrack?.provider !== 'demo') {
        audiusFallbackTriedRef.current = true;
        void (async () => {
          const mirrorUrl = await findMonochromeMirrorFallback(state.currentTrack);
          const altUrl = mirrorUrl || (await findExactAudiusFallback(state.currentTrack));
          const latest = usePlayerStore.getState();
          if (latest.mode !== 'demo' || latest.currentTrack.id !== trackIdAtError) return;
          if (altUrl) {
            routedSrcRef.current = altUrl;
            await soundCore.routeStream(altUrl, !mirrorUrl);
            const nextEl = soundCore.getActiveElement();
            if (nextEl) {
              if (resumePos > 0.5 && nextEl.readyState >= 1) {
                nextEl.currentTime = resumePos;
                pendingResumeSecRef.current = 0;
              }
              if (usePlayerStore.getState().isPlaying) {
                await nextEl.play().catch(() => {
                  usePlayerStore.getState().setIsBuffering(false);
                  usePlayerStore.getState().setIsPlaying(false);
                });
              }
            }
            return;
          }
          latest.setIsBuffering(false);
          latest.setIsPlaying(false);
          latest.setPlaybackError('Audio stream is rate-limited or unavailable right now.');
        })();
        return;
      }

      state.setIsBuffering(false);
      state.setIsPlaying(false);
      state.setPlaybackError('Audio stream is rate-limited or unavailable right now.');
    },
    []
  );

  // Gently preload the single next track in the queue once the current track is actively playing
  const scheduleNextTrackPreload = useCallback(() => {
    if (preloadTimerRef.current) clearTimeout(preloadTimerRef.current);
    preloadTimerRef.current = setTimeout(() => {
      const state = usePlayerStore.getState();
      if (state.mode !== 'demo' || !state.isPlaying) return;
      const next = resolveNextPreloadTrack(state.queue, state.queueIndex, state.repeatMode);
      const nextSrc = next?.audioSrc || next?.stream?.streamUrl;
      const el = preloadAudioRef.current;
      if (!el || !nextSrc || nextSrc === routedSrcRef.current || nextSrc === preloadedSrcRef.current) return;
      preloadedSrcRef.current = nextSrc;
      el.src = nextSrc;
    }, 1500);
  }, []);

  const handleMetadata = useCallback((event: React.SyntheticEvent<HTMLAudioElement>) => {
    const audio = event.currentTarget;
    const state = usePlayerStore.getState();
    if (audio === getActiveAudio() && pendingResumeSecRef.current > 0.5) {
      audio.currentTime = pendingResumeSecRef.current;
      pendingResumeSecRef.current = 0;
    }
    if (state.mode === 'demo' && !state.currentTrack.durationMs && audio === getActiveAudio() &&
        state.currentTrack.audioSrc === routedSrcRef.current && Number.isFinite(audio.duration)) {
      state.setDurationMs(Math.round(audio.duration * 1000));
    }
  }, [getActiveAudio]);

  const handleTimeUpdate = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const audio = e.currentTarget;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (audio !== activeAudio || audio.seeking || audio.paused) return;

      const timeMs = Math.round(audio.currentTime * 1000);
      if (Math.abs(timeMs - lastSyncTimeMsRef.current) >= 200) {
        lastSyncTimeMsRef.current = timeMs;
        usePlayerStore.getState().setCurrentTimeMs(timeMs);
      }
    },
    []
  );

  const handleWaiting = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const audio = e.currentTarget;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (audio !== activeAudio) return;

      usePlayerStore.getState().setIsBuffering(true);
      // Resilient buffer recovery: if stream underruns, resume when buffer recovers
      setTimeout(() => {
        const state = usePlayerStore.getState();
        if (state.mode === 'demo' && state.isPlaying && audio.paused && audio.readyState >= 2) {
          audio.play().catch(() => {});
        }
      }, 1000);
    },
    []
  );

  const handleCanPlay = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const audio = e.currentTarget;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (audio !== activeAudio) return;

      const state = usePlayerStore.getState();
      if (state.isBuffering) state.setIsBuffering(false);
      if (state.mode === 'demo' && state.isPlaying && audio.paused) {
        audio.play().catch((err) => {
          if (err?.name !== 'AbortError') {
            console.warn('[AudioController] play() resume after canplay failed:', err);
          }
        });
      }
    },
    []
  );

  const handleSeeked = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const audio = e.currentTarget;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (audio !== activeAudio) return;

      const state = usePlayerStore.getState();
      if (state.mode === 'demo' && state.isPlaying && audio.paused) {
        audio.play().catch((err) => {
          if (err?.name !== 'AbortError') {
            console.warn('[AudioController] play() resume after seeked failed:', err);
          }
        });
      }
    },
    []
  );

  return (
    <>
      <audio
        ref={dspAudioRef}
        onLoadedMetadata={handleMetadata}
        preload="auto"
        crossOrigin="anonymous"
        onEnded={handleEnded}
        onError={handleError}
        onSeeked={handleSeeked}
        onWaiting={handleWaiting}
        onTimeUpdate={handleTimeUpdate}
        onPlaying={() => {
          const state = usePlayerStore.getState();
          state.setIsBuffering(false);
          state.setPlaybackError(null);
          scheduleNextTrackPreload();
        }}
        onPause={() => usePlayerStore.getState().setIsBuffering(false)}
        onCanPlay={handleCanPlay}
        onCanPlayThrough={handleCanPlay}
      />
      <audio
        ref={nativeAudioRef}
        onLoadedMetadata={handleMetadata}
        preload="auto"
        onEnded={handleEnded}
        onError={handleError}
        onSeeked={handleSeeked}
        onWaiting={handleWaiting}
        onTimeUpdate={handleTimeUpdate}
        onPlaying={() => {
          const state = usePlayerStore.getState();
          state.setIsBuffering(false);
          state.setPlaybackError(null);
          scheduleNextTrackPreload();
        }}
        onPause={() => usePlayerStore.getState().setIsBuffering(false)}
        onCanPlay={handleCanPlay}
        onCanPlayThrough={handleCanPlay}
      />
      <audio
        ref={preloadAudioRef}
        preload="auto"
        muted
        aria-hidden="true"
        onError={() => {
          if (preloadAudioRef.current) {
            preloadAudioRef.current.removeAttribute('src');
          }
        }}
      />
    </>
  );
}
