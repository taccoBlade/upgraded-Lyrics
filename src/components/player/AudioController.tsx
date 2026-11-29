'use client';

import { useEffect, useRef, useCallback } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { liveQuery } from 'dexie';
import { useIdentity } from '@/lib/account/session';
import { getLibraryDb } from '@/engine/library/db';
import { useQueueCrossfade } from './useQueueCrossfade';
import { registerSoundCore } from '@/lib/audioAnalysis';
import { getSharedSoundCore } from '@/engine/sound';
import { getSharedFrameBus, ThrottledReactBridge, RUNTIME_CONSTANTS, clampDeltaTime } from '@/engine/runtime';
import { SyncCore } from '@/engine/sync';
import type { FrameSnapshot } from '@/engine/types/runtime';
import {
  findAlternateStreamFallback,
  resolveNextPreloadTrack,
} from '@/engine/catalog/streamFallback';

const STALL_ZERO_WATCHDOG_MS = 5000;

export function AudioController() {
  const dspAudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const currentTrackIdRef = useRef<string>('');
  const routedSrcRef = useRef<string>('');
  const preloadedSrcRef = useRef<string>('');
  const preloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stallWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audiusFallbackTriedRef = useRef<boolean>(false);
  const fallbackInFlightRef = useRef<boolean>(false);
  const hasProgressedRef = useRef<boolean>(false);
  const routeRequestIdRef = useRef<number>(0);
  const isRoutingRef = useRef<boolean>(false);
  const lastTrackChangeTimeRef = useRef<number>(Date.now());
  const lastSyncTimeMsRef = useRef<number>(0);
  const fallbackIdxRef = useRef<number>(0);
  const pendingResumeSecRef = useRef<number>(0);
  const retryAttemptRef = useRef<number>(0);
  const throttledBridgeRef = useRef<ThrottledReactBridge>(new ThrottledReactBridge(RUNTIME_CONSTANTS.REACT_BRIDGE_INTERVAL_MS));
  const syncCoreRef = useRef<SyncCore>(new SyncCore());
  const frameIndexRef = useRef<number>(0);
  const clockTimeMsRef = useRef<number>(0);
  const lastRafTimeRef = useRef<number>(0);

  const adoptDeck = useCallback((id: string, src: string) => {
    currentTrackIdRef.current = id;
    routedSrcRef.current = src;
    preloadedSrcRef.current = '';
    lastTrackChangeTimeRef.current = Date.now();
    hasProgressedRef.current = true;
    fallbackIdxRef.current = 0;
    audiusFallbackTriedRef.current = false;
  }, []);
  const tickCrossfade = useQueueCrossfade(preloadAudioRef, adoptDeck);
  const owner = useIdentity(s => s.user?.id);
  useEffect(() => {
    const db = getLibraryDb();
    usePlayerStore.setState({crossfadeSeconds: 0});
    const sub = liveQuery(() => db.preferences.get('crossfadeSeconds')).subscribe(row => {
      const value = row?.value;
      if (db === getLibraryDb()) usePlayerStore.setState({
        crossfadeSeconds: Number.isInteger(value) && value >= 0 && value <= 12 ? value : 0,
      });
    });
    return () => sub.unsubscribe();
  }, [owner]);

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

  const clearPendingAudioTimers = useCallback(() => {
    if (preloadTimerRef.current) {
      clearTimeout(preloadTimerRef.current);
      preloadTimerRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (stallWatchdogRef.current) {
      clearTimeout(stallWatchdogRef.current);
      stallWatchdogRef.current = null;
    }
    fallbackInFlightRef.current = false;
  }, []);

  const clearPreloadElement = useCallback(() => {
    preloadedSrcRef.current = '';
    const el = getSharedSoundCore().standby(preloadAudioRef.current);
    if (!el) return;
    if (typeof el.removeAttribute === 'function') {
      el.removeAttribute('src');
      if (typeof el.load === 'function') el.load();
    } else {
      el.src = '';
    }
  }, []);

  // Clean unmount teardown
  useEffect(() => {
    return () => {
      routeRequestIdRef.current += 1;
      isRoutingRef.current = false;
      currentTrackIdRef.current = '';
      routedSrcRef.current = '';
      clearPendingAudioTimers();
      clearPreloadElement();
      registerSoundCore(null);
      const core = getSharedSoundCore();
      if (core.state.isInitialized) {
        core.dispose();
      }
    };
  }, [clearPendingAudioTimers, clearPreloadElement]);

  // Sync volume and mute to SoundCore (dspAudio stays 1.0, masterGain & nativeAudio scale)
  useEffect(() => {
    const targetVolume = isMuted ? 0 : volume;
    const soundCore = getSharedSoundCore();
    soundCore.setMasterVolume(targetVolume);
    if (nativeAudioRef.current) {
      nativeAudioRef.current.volume = targetVolume;
      nativeAudioRef.current.muted = isMuted;
    }
    // Both DSP decks remain at unit volume. Their shared master controls mute.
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
      clearPendingAudioTimers();
      clearPreloadElement();
      if (dspAudioRef.current && !dspAudioRef.current.paused) {
        dspAudioRef.current.pause();
      }
      if (preloadAudioRef.current && !preloadAudioRef.current.paused) preloadAudioRef.current.pause();
      if (nativeAudioRef.current && !nativeAudioRef.current.paused) {
        nativeAudioRef.current.pause();
      }
      if (mode === 'spotify') {
        registerSoundCore(null);
        setAudioAnalysisStatus(false, 'UNSUPPORTED');
      }
    }
  }, [mode, currentTrack.audioSrc, setAudioAnalysisStatus, clearPendingAudioTimers, clearPreloadElement]);

  const handlePlayError = useCallback(
    (err: any, audio: HTMLAudioElement | null, label: string) => {
      if (err?.name === 'AbortError') return;
      if (err?.name === 'NotAllowedError') {
        setIsBuffering(false);
        setIsAutoplayBlocked(true);
        usePlayerStore.getState().setIsPlaying(false);
        return;
      }
      // Media load errors reject play() with NotSupportedError concurrently with onError; let handleError own retries/fallback.
      if (err?.name === 'NotSupportedError' || audio?.error || retryTimerRef.current) {
        console.warn(`${label} interrupted by source error (recovery active):`, err?.name || err);
        return;
      }
      setIsBuffering(false);
      usePlayerStore.getState().setIsPlaying(false);
      console.warn(`${label}:`, err);
    },
    [setIsAutoplayBlocked, setIsBuffering]
  );

  const recoverStreamUrl = useCallback(
    async (
      url: string,
      expectedCORS: boolean,
      trackId: string,
      requestId: number,
      resumePos = 0
    ) => {
      const soundCore = getSharedSoundCore();
      const prevEl = soundCore.getActiveElement();
      const prevSrc = prevEl?.src;
      await soundCore.routeStream(url, expectedCORS);
      const latest = usePlayerStore.getState();
      if (
        routeRequestIdRef.current !== requestId ||
        latest.mode !== 'demo' ||
        latest.currentTrack.id !== trackId
      ) {
        return;
      }
      routedSrcRef.current = url;
      const nextEl = soundCore.getActiveElement();
      if (!nextEl) return;
      // Assigning a new src in routeStream starts loading; only call load() when retrying the same URL on the same element.
      if (prevEl === nextEl && prevSrc === url && typeof nextEl.load === 'function') {
        nextEl.load();
      }
      if (resumePos > 0.5 && nextEl.readyState >= 1) {
        nextEl.currentTime = resumePos;
        pendingResumeSecRef.current = 0;
      }
      if (latest.isPlaying) {
        await nextEl.play().catch((err) => {
          if (err?.name !== 'AbortError' && err?.name !== 'NotSupportedError') {
            console.warn('[AudioController] Recovered play() failed:', err);
          }
        });
      }
    },
    []
  );

  const armZeroStallWatchdog = useCallback(
    (trackId: string, requestId: number) => {
      if (hasProgressedRef.current || stallWatchdogRef.current) return;
      stallWatchdogRef.current = setTimeout(() => {
        stallWatchdogRef.current = null;
        const latest = usePlayerStore.getState();
        const active = getActiveAudio();
        const currentSec = active?.currentTime || 0;
        if (currentSec >= 0.35) {
          hasProgressedRef.current = true;
          return;
        }
        if (
          routeRequestIdRef.current !== requestId ||
          latest.mode !== 'demo' ||
          latest.currentTrack.id !== trackId ||
          !latest.isPlaying ||
          hasProgressedRef.current ||
          fallbackInFlightRef.current
        ) {
          return;
        }

        const qTrack = latest.queue.find((t) => t.id === trackId);
        // If playback stayed stuck at 0:00 past 5s, immediately race alternate sources (JioSaavn 320 / HiFi mirrors / Audius)
        if (!audiusFallbackTriedRef.current && latest.currentTrack.title && qTrack?.provider !== 'audius' && qTrack?.provider !== 'demo') {
          audiusFallbackTriedRef.current = true;
          fallbackInFlightRef.current = true;
          latest.setIsBuffering(true);
          if (retryTimerRef.current) {
            clearTimeout(retryTimerRef.current);
            retryTimerRef.current = null;
          }
          void (async () => {
            try {
              const alt = await findAlternateStreamFallback(latest.currentTrack);
              const after = usePlayerStore.getState();
              if (
                routeRequestIdRef.current !== requestId ||
                after.mode !== 'demo' ||
                after.currentTrack.id !== trackId ||
                !after.isPlaying ||
                hasProgressedRef.current
              ) {
                return;
              }
              if (alt) {
                await recoverStreamUrl(alt.url, alt.expectedCORS, trackId, requestId, 0);
                return;
              }
              // No alternate catalog hit: nudge a single fresh primary reconnect if no retry timer is pending
              const primarySrc = after.currentTrack.audioSrc || routedSrcRef.current;
              if (!retryTimerRef.current && primarySrc) {
                await recoverStreamUrl(primarySrc, false, trackId, requestId, 0);
              }
            } finally {
              if (routeRequestIdRef.current === requestId) {
                fallbackInFlightRef.current = false;
              }
            }
          })();
          return;
        }

        const primarySrc = latest.currentTrack.audioSrc || routedSrcRef.current;
        if (!retryTimerRef.current && primarySrc && retryAttemptRef.current === 0) {
          retryAttemptRef.current = 1;
          latest.setIsBuffering(true);
          void recoverStreamUrl(primarySrc, false, trackId, requestId, 0);
        }
      }, STALL_ZERO_WATCHDOG_MS);
    },
    [getActiveAudio, recoverStreamUrl]
  );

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
      if (preloadAudioRef.current && !preloadAudioRef.current.paused) preloadAudioRef.current.pause();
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
    retryAttemptRef.current = 0;
    hasProgressedRef.current = false;
    audiusFallbackTriedRef.current = false;
    clearPendingAudioTimers();
    clearPreloadElement();
    lastTrackChangeTimeRef.current = Date.now();
    const requestId = ++routeRequestIdRef.current;
    isRoutingRef.current = true;
    setIsBuffering(true);
    if (usePlayerStore.getState().isPlaying) {
      armZeroStallWatchdog(currentTrack.id, requestId);
    }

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
          handlePlayError(err, activeAudio, 'Audio play failed');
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
    clearPendingAudioTimers,
    clearPreloadElement,
    handlePlayError,
    armZeroStallWatchdog,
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
      if (preloadAudioRef.current && !preloadAudioRef.current.paused) preloadAudioRef.current.pause();
      if (nativeAudioRef.current && !nativeAudioRef.current.paused) nativeAudioRef.current.pause();
      return;
    }

    const soundCore = getSharedSoundCore();
    const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
    if (!activeAudio) return;

    if (isPlaying) {
      if (!hasProgressedRef.current && activeAudio.currentTime < 0.35) {
        armZeroStallWatchdog(currentTrack.id, routeRequestIdRef.current);
      }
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

          let targetAudio = core?.getActiveElement() ?? activeAudio;
          if (!targetAudio.src) return;
          const latestBeforeLoad = usePlayerStore.getState();
          if (
            targetAudio.error ||
            latestBeforeLoad.playbackError ||
            (latestBeforeLoad.currentTrack.audioSrc && routedSrcRef.current !== latestBeforeLoad.currentTrack.audioSrc)
          ) {
            retryAttemptRef.current = 0;
            audiusFallbackTriedRef.current = false;
            fallbackIdxRef.current = 0;
            const resumeSec = Math.max(targetAudio.currentTime || 0, latestBeforeLoad.currentTimeMs / 1000);
            if (resumeSec > 0.5) {
              pendingResumeSecRef.current = resumeSec;
            }
            setIsBuffering(true);
            const primarySrc = latestBeforeLoad.currentTrack.audioSrc;
            let reloadedSameSrc = targetAudio.src === primarySrc;
            if (core && primarySrc && routedSrcRef.current !== primarySrc) {
              const prevEl = core.getActiveElement();
              const prevSrc = prevEl?.src;
              routedSrcRef.current = primarySrc;
              const qTrack = latestBeforeLoad.queue.find((t) => t.id === latestBeforeLoad.currentTrack.id);
              await core.routeStream(primarySrc, qTrack?.stream?.requiresCORS ?? true);
              if (routeRequestIdRef.current !== requestId) return;
              targetAudio = core.getActiveElement() ?? targetAudio;
              reloadedSameSrc = prevEl === targetAudio && prevSrc === primarySrc;
            }
            if (reloadedSameSrc && typeof targetAudio.load === 'function') targetAudio.load();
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
            handlePlayError(err, targetAudio, 'Audio play failed');
          }
        })();
      }
    } else {
      if (stallWatchdogRef.current) {
        clearTimeout(stallWatchdogRef.current);
        stallWatchdogRef.current = null;
      }
      if (dspAudioRef.current && !dspAudioRef.current.paused) {
        dspAudioRef.current.pause();
      }
      if (preloadAudioRef.current && !preloadAudioRef.current.paused) preloadAudioRef.current.pause();
      if (nativeAudioRef.current && !nativeAudioRef.current.paused) {
        nativeAudioRef.current.pause();
      }
    }
  }, [
    isPlaying,
    mode,
    currentTrack.id,
    currentTrack.audioSrc,
    ensureSoundCoreInitialized,
    setIsAutoplayBlocked,
    setIsBuffering,
    setAudioAnalysisStatus,
    handlePlayError,
    armZeroStallWatchdog,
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

    tickCrossfade();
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
    if (syncCoreRef.current.config.syncOffsetMs !== playerState.syncOffsetMs) {
      syncCoreRef.current.setSyncOffsetMs(playerState.syncOffsetMs);
    }
    syncCoreRef.current.loadLyrics(playerState.lyrics, playerState.durationMs);
    const sync = syncCoreRef.current.resolveWordSyncState(timeMs, syncCoreRef.current.findActiveLineIndex(timeMs));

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
  }, [tickCrossfade]);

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

      tickCrossfade();
      if (audio !== soundCore.getActiveElement()) return;
      // Cooldown guard: prevent spurious skips right after track load
      if (!audio.ended && Date.now() - lastTrackChangeTimeRef.current < 2500) {
        return;
      }

      // Progress guard: ignore ended event if audio played less than 2s (spurious browser event)
      if (!audio.ended && audio.currentTime < 2) {
        return;
      }

      // Only advance when audio actually reached the end of the track
      if (audio.duration && audio.currentTime >= audio.duration - 1.5) {
        const state = usePlayerStore.getState();
        if ((!state.queue.length || state.queueIndex >= 0) && state.repeatMode === 'off' && state.queueIndex === state.queue.length - 1) {
          state.setIsPlaying(false);
        } else nextTrack();
      }
    },
    [nextTrack, tickCrossfade]
  );

  const handleError = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      if (usePlayerStore.getState().mode !== 'demo') return;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      const audio = e.currentTarget;
      if (audio !== activeAudio) return;

      console.warn('Demo audio error encountered:', e);
      const state = usePlayerStore.getState();
      const trackIdAtError = state.currentTrack.id;
      const requestIdAtError = routeRequestIdRef.current;
      const resumePos = Math.max(audio.currentTime || 0, state.currentTimeMs / 1000);
      if (resumePos > 0.5) {
        pendingResumeSecRef.current = resumePos;
      }

      const playRecovered = (url: string, expectedCORS: boolean) =>
        recoverStreamUrl(url, expectedCORS, trackIdAtError, requestIdAtError, resumePos);

      if (audio === dspAudioRef.current && nativeAudioRef.current && audio.src) {
        console.warn('[AudioController] DSP audio error, seamlessly falling back to native audio:', audio.error?.message);
        const streamSrc = audio.src;
        void playRecovered(streamSrc, false);
        return;
      }

      // If native audio also failed (e.g. rate-limited/dead mirror), try next fallbackUrl
      const qTrack = state.queue.find((t) => t.id === trackIdAtError);
      const fallbacks = qTrack?.stream?.fallbackUrls;
      if (fallbacks && fallbackIdxRef.current < fallbacks.length) {
        const nextUrl = fallbacks[fallbackIdxRef.current++];
        console.warn(`[AudioController] Mirror failed, failing over to mirror #${fallbackIdxRef.current}:`, nextUrl);
        void playRecovered(nextUrl, false);
        return;
      }

      const primarySrc = state.currentTrack.audioSrc || routedSrcRef.current;
      const isMonochromePrimary = primarySrc.startsWith('https://tracks.monochrome.st');
      // 1 fast retry (1.2s) for transient hiccups, then failover to JioSaavn/HiFi/Audius, else spaced cooldown retries
      const retryDelays = isMonochromePrimary ? [1200, 2500, 4500, 8000] : resumePos > 2 ? [800] : [];

      const schedulePrimaryRetry = (attemptIdx: number) => {
        const delayMs = retryDelays[attemptIdx];
        if (!primarySrc || delayMs === undefined || !usePlayerStore.getState().isPlaying) return false;
        retryAttemptRef.current = attemptIdx + 1;
        state.setIsBuffering(true);
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          const latest = usePlayerStore.getState();
          if (
            routeRequestIdRef.current !== requestIdAtError ||
            latest.mode !== 'demo' ||
            latest.currentTrack.id !== trackIdAtError ||
            !latest.isPlaying
          ) {
            return;
          }
          void playRecovered(primarySrc, false);
        }, delayMs);
        return true;
      };

      // Single fast attempt recovers momentary glitches without downgrading source
      if (retryAttemptRef.current < Math.min(1, retryDelays.length)) {
        if (schedulePrimaryRetry(retryAttemptRef.current)) return;
      }

      // Next race JioSaavn 320 kbps AAC, Monochrome HiFi mirrors, and Audius in parallel
      if (!audiusFallbackTriedRef.current && state.currentTrack.title && qTrack?.provider !== 'audius' && qTrack?.provider !== 'demo') {
        audiusFallbackTriedRef.current = true;
        fallbackInFlightRef.current = true;
        state.setIsBuffering(true);
        void (async () => {
          try {
            const alt = await findAlternateStreamFallback(state.currentTrack);
            const latest = usePlayerStore.getState();
            if (routeRequestIdRef.current !== requestIdAtError || latest.mode !== 'demo' || latest.currentTrack.id !== trackIdAtError) {
              return;
            }
            if (alt && latest.isPlaying) {
              await playRecovered(alt.url, alt.expectedCORS);
              return;
            }
            if (retryAttemptRef.current < retryDelays.length && latest.isPlaying) {
              if (schedulePrimaryRetry(retryAttemptRef.current)) return;
            }
            latest.setIsBuffering(false);
            latest.setIsPlaying(false);
            latest.setPlaybackError('Audio stream is rate-limited or unavailable right now.');
          } finally {
            if (routeRequestIdRef.current === requestIdAtError) {
              fallbackInFlightRef.current = false;
            }
          }
        })();
        return;
      }

      if (retryAttemptRef.current < retryDelays.length && schedulePrimaryRetry(retryAttemptRef.current)) {
        return;
      }

      state.setIsBuffering(false);
      state.setIsPlaying(false);
      state.setPlaybackError('Audio stream is rate-limited or unavailable right now.');
    },
    [recoverStreamUrl]
  );

  // Gently preload the single next track in the queue once the current track is actively playing
  const scheduleNextTrackPreload = useCallback(() => {
    if (preloadTimerRef.current) clearTimeout(preloadTimerRef.current);
    preloadTimerRef.current = setTimeout(() => {
      const state = usePlayerStore.getState();
      if (state.mode !== 'demo' || !state.isPlaying || state.crossfadeSeconds) return;
      const next = resolveNextPreloadTrack(state.queue, state.queueIndex, state.repeatMode);
      const nextSrc = next?.audioSrc || next?.stream?.streamUrl;
      // Avoid parallel full-file preloads against tracks.monochrome.st, which triggers 429 rate limits
      if (nextSrc?.startsWith('https://tracks.monochrome.st')) return;
      const el = getSharedSoundCore().standby(preloadAudioRef.current);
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

      if (audio.currentTime >= 0.35 && !hasProgressedRef.current) {
        hasProgressedRef.current = true;
        if (stallWatchdogRef.current) {
          clearTimeout(stallWatchdogRef.current);
          stallWatchdogRef.current = null;
        }
      }

      tickCrossfade();
      if (audio !== soundCore.getActiveElement()) return;
      const timeMs = Math.round(audio.currentTime * 1000);
      if (Math.abs(timeMs - lastSyncTimeMsRef.current) >= 200) {
        lastSyncTimeMsRef.current = timeMs;
        usePlayerStore.getState().setCurrentTimeMs(timeMs);
      }
    },
    [tickCrossfade]
  );

  const handleWaiting = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const audio = e.currentTarget;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (audio !== activeAudio) return;

      usePlayerStore.getState().setIsBuffering(true);
      // The active element's canplay listener resumes playback when the buffer recovers.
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
      if (state.isBuffering && (hasProgressedRef.current || !state.isPlaying)) {
        state.setIsBuffering(false);
      }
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

  const handleAudioPlaying = useCallback((e: React.SyntheticEvent<HTMLAudioElement>) => {
    if (e.currentTarget !== getActiveAudio()) return;
    retryAttemptRef.current = 0;
    audiusFallbackTriedRef.current = false;
    fallbackInFlightRef.current = false;
    const active = getActiveAudio();
    if (active && active.currentTime >= 0.35) {
      hasProgressedRef.current = true;
      if (stallWatchdogRef.current) {
        clearTimeout(stallWatchdogRef.current);
        stallWatchdogRef.current = null;
      }
    }
    const state = usePlayerStore.getState();
    state.setIsBuffering(false);
    state.setPlaybackError(null);
    scheduleNextTrackPreload();
  }, [getActiveAudio, scheduleNextTrackPreload]);

  const handleAudioPause = useCallback(() => {
    // Keep buffering indicator visible across retry/fallback reloads
    if (retryTimerRef.current || isRoutingRef.current || fallbackInFlightRef.current) return;
    usePlayerStore.getState().setIsBuffering(false);
  }, []);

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
        onPlaying={handleAudioPlaying}
        onPause={handleAudioPause}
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
        onPlaying={handleAudioPlaying}
        onPause={handleAudioPause}
        onCanPlay={handleCanPlay}
        onCanPlayThrough={handleCanPlay}
      />
      <audio
        ref={preloadAudioRef}
        onLoadedMetadata={handleMetadata}
        preload="auto"
        crossOrigin="anonymous"
        onEnded={handleEnded}
        onError={handleError}
        onSeeked={handleSeeked}
        onWaiting={handleWaiting}
        onTimeUpdate={handleTimeUpdate}
        onPlaying={handleAudioPlaying}
        onPause={handleAudioPause}
        onCanPlay={handleCanPlay}
        onCanPlayThrough={handleCanPlay}
      />

    </>
  );
}
