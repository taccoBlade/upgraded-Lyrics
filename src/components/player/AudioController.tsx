'use client';

import { fetchLyrics } from '@/lib/lrclib';

import { useEffect, useRef, useCallback } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { registerSoundCore } from '@/lib/audioAnalysis';
import { playbackInBackground } from '@/lib/playbackVisibility';
import { getSharedSoundCore } from '@/engine/sound';
import { getSharedFrameBus, ThrottledReactBridge, RUNTIME_CONSTANTS, clampDeltaTime } from '@/engine/runtime';
import { SyncCore } from '@/engine/sync';
import { SeekTransactionController } from '@/engine/playback/SeekTransactionController';
import {
  DEFAULT_FLOW_PRESET,
  DjPlanningClock,
  TransitionStateMachine,
  clampRateWithinStretchCap,
  createLiveMixPlanner,
  reviewArmedMix,
  evaluateLiveMixFrame,
  liveMixTelemetry,
  updateLiveMix,
  type LiveMix,
  type StrategyDspEvaluation,
  getSharedFlowScheduler,
  registerSessionAnalysisStatusUpdater,
  registerSessionStreamUrl,
  scheduleSessionLookahead,
  slewPlaybackRateStep,
  type TransitionPlan,
} from '@/engine/flow';
import type { FrameSnapshot } from '@/engine/types/runtime';
import {
  findAlternateStreamFallback,
  findExactJioSaavnFallback,
  resolveNextPreloadTrack,
} from '@/engine/catalog/streamFallback';
import { FlowPlanner, getNexusRuntime } from '@/engine/nexus';

const corsPreflightCache = new Map<string, boolean>();

async function verifyStreamCorsForCrossfade(streamUrl: string): Promise<boolean> {
  if (typeof window === 'undefined') return true;
  if (streamUrl.startsWith('/') || streamUrl.startsWith('blob:')) return true;
  const cached = corsPreflightCache.get(streamUrl);
  if (cached !== undefined) return cached;
  try {
    const parsed = new URL(streamUrl, window.location.origin);
    if (
      parsed.origin === window.location.origin ||
      parsed.hostname === 'aac.saavncdn.com' ||
      parsed.hostname === 'tracks.monochrome.st'
    ) {
      corsPreflightCache.set(streamUrl, true);
      return true;
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tid = ctrl ? setTimeout(() => ctrl.abort(), 2000) : null;
    try {
      const res = await fetch(streamUrl, { method: 'HEAD', mode: 'cors', signal: ctrl?.signal });
      const ok = res.ok || (res.status === 405 && res.type === 'cors') || res.status === 429;
      if (corsPreflightCache.size > 200) corsPreflightCache.clear();
      corsPreflightCache.set(streamUrl, ok);
      return ok;
    } finally {
      if (tid !== null) clearTimeout(tid);
    }
  } catch {
    corsPreflightCache.set(streamUrl, false);
    return false;
  }
}

export { resolveLiveCrossfadeDurationMs } from '@/engine/flow';

export function isVaultTrackSource(
  provider?: string | null,
  trackId?: string | null,
  url?: string | null
): boolean {
  return (
    provider === 'vault' ||
    Boolean(trackId?.startsWith('vault:')) ||
    Boolean(url?.includes('/api/vault/stream/'))
  );
}

async function refreshVaultSignedStreamUrl(trackId: string): Promise<string | null> {
  const cleanId = trackId.replace(/^vault:/, '').trim();
  if (!cleanId) return null;
  try {
    const { musicRequestHeaders } = await import('@/lib/account/client');
    const headers = await musicRequestHeaders();
    const res = await fetch(`/api/vault/stream/${encodeURIComponent(cleanId)}?sign=1`, {
      headers,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: string };
    return typeof data?.url === 'string' && data.url.startsWith('/api/vault/stream/') ? data.url : null;
  } catch {
    return null;
  }
}

async function diagnoseVaultStreamFailure(
  streamUrl: string | null | undefined,
  mediaErrorCode?: number
): Promise<string> {
  const codeSuffix = mediaErrorCode ? ` [MediaError ${mediaErrorCode}]` : '';
  if (!streamUrl) {
    return `Vault audio stream unavailable${codeSuffix} — press play to retry.`;
  }
  try {
    const { musicRequestHeaders } = await import('@/lib/account/client');
    const authHeaders = await musicRequestHeaders();
    const res = await fetch(streamUrl, {
      headers: { ...authHeaders, Range: 'bytes=0-1' },
      cache: 'no-store',
      signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(4000) : undefined,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        code?: string;
        detail?: string;
        error?: string;
      } | null;
      const code = body?.code || '';
      const detail = body?.detail || '';
      if (code === 'NO_DRIVE_ENV') return 'No Drive env (503)';
      if (code === 'DRIVE_TOKEN_FAILED') return `OAuth ${detail || 'err (502)'}`;
      if (code === 'DRIVE_TIMEOUT') return 'Drive timeout (504)';
      if (code.startsWith('DRIVE_UPSTREAM_')) return `Drive ${detail || code.replace('DRIVE_UPSTREAM_', 'HTTP ')}`;
      if (detail) return `${detail} (${res.status})`;
      const reason = code || body?.error || res.statusText || 'Error';
      return `${reason} (${res.status})`;
    }
    void res.body?.cancel();
    return mediaErrorCode
      ? `Vault audio decode failed [MediaError ${mediaErrorCode}] — press play to retry.`
      : 'Vault audio playback blocked — press play to retry.';
  } catch {
    return `Vault audio network/stream error${codeSuffix} — press play to retry.`;
  }
}

const STALL_ZERO_WATCHDOG_MS = 5000;
const MID_STALL_WATCHDOG_MS = 2200;
const LOW_BUFFER_AHEAD_SEC = 6;
const PRELOAD_REMAINING_THRESHOLD_SEC = 30;

interface NetworkInfoLike {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
}

function getNetworkInfo(): NetworkInfoLike | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { connection?: NetworkInfoLike }).connection;
}

function isConstrainedNetwork(): boolean {
  const conn = getNetworkInfo();
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g') {
    return true;
  }
  return typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 2.5;
}

function getPreferredCompressedBitrate(): 320 | 160 {
  const conn = getNetworkInfo();
  if (!conn) return 320;
  if (conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g') {
    return 160;
  }
  if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.5) {
    return 160;
  }
  return 320;
}

function getBufferedAheadSec(audio: HTMLAudioElement): { aheadSec: number; bufferedEndSec: number } {
  const ranges = audio.buffered;
  if (!ranges || ranges.length === 0) return { aheadSec: 0, bufferedEndSec: 0 };
  const t = audio.currentTime || 0;
  for (let i = 0; i < ranges.length; i++) {
    const start = ranges.start(i);
    const end = ranges.end(i);
    if (t >= start - 0.5 && t <= end + 0.2) {
      return { aheadSec: Math.max(0, end - t), bufferedEndSec: end };
    }
  }
  return { aheadSec: 0, bufferedEndSec: ranges.end(ranges.length - 1) };
}

function isSecBuffered(audio: HTMLAudioElement, sec: number): boolean {
  const ranges = audio.buffered;
  if (!ranges || ranges.length === 0) return false;
  for (let i = 0; i < ranges.length; i++) {
    if (sec >= ranges.start(i) && sec <= ranges.end(i) - 1.5) {
      return true;
    }
  }
  return false;
}

function setMediaPreservesPitch(audio: HTMLAudioElement, preserve: boolean): void {
  const media = audio as HTMLAudioElement & {
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  if ('preservesPitch' in media) media.preservesPitch = preserve;
  if (typeof media.webkitPreservesPitch === 'boolean') media.webkitPreservesPitch = preserve;
  if (typeof media.mozPreservesPitch === 'boolean') media.mozPreservesPitch = preserve;
}

function resetDeckPlaybackRate(audio: HTMLAudioElement | null | undefined): void {
  if (!audio) return;
  setMediaPreservesPitch(audio, true);
  if (audio.playbackRate !== 1) audio.playbackRate = 1;
}

function applyOutgoingTapeRate(
  outgoingEl: HTMLAudioElement | null | undefined,
  djFrame: StrategyDspEvaluation,
  deltaMs: number
): void {
  if (!outgoingEl) return;
  const tapeRate =
    (djFrame as { outgoingTapeRate?: number }).outgoingTapeRate ??
    (djFrame.outgoing as { outgoingTapeRate?: number }).outgoingTapeRate;
  if (typeof tapeRate === 'number' && Number.isFinite(tapeRate) && tapeRate < 0.98) {
    const clampedRate = Math.max(0.22, Math.min(1, tapeRate));
    setMediaPreservesPitch(outgoingEl, false);
    const maxStep = Math.max(0.06, Math.min(0.35, (Math.max(16, deltaMs) / 1000) * 3.5));
    outgoingEl.playbackRate = slewPlaybackRateStep(outgoingEl.playbackRate || 1, clampedRate, maxStep);
  } else {
    resetDeckPlaybackRate(outgoingEl);
  }
}

function clampIncomingDuringHold(
  djFrame: StrategyDspEvaluation,
  summary: LiveMix['summary'],
  elapsedMs: number
): StrategyDspEvaluation {
  const holdMs = summary.incomingHoldMs ?? 0;
  if (holdMs > 0 && elapsedMs < holdMs) {
    if (djFrame.incoming.gain > 0.08) {
      const currRamp = (djFrame.incoming as { paramRampSec?: number }).paramRampSec;
      return {
        ...djFrame,
        incoming: {
          ...djFrame.incoming,
          gain: 0.08,
          ...(currRamp !== undefined ? { paramRampSec: Math.min(currRamp, 0.006) } : {}),
        } as StrategyDspEvaluation['incoming'],
      };
    }
    return djFrame;
  }
  if (summary.vocalProtected && djFrame.outgoing.gain > 0.85 && djFrame.incoming.gain > 0.85) {
    return {
      ...djFrame,
      incoming: { ...djFrame.incoming, gain: 0.72 },
    };
  }
  return djFrame;
}

export function AudioController() {
  const dspAudioRef = useRef<HTMLAudioElement | null>(null);
  const deck2AudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const flowFsmRef = useRef<TransitionStateMachine>(new TransitionStateMachine());
  const mixPlanner = useRef(createLiveMixPlanner(fetchLyrics));
  const crossfadeRef = useRef<LiveMix & {
    status: 'CHECKING_CORS' | 'ARMED' | 'EXECUTING' | 'FAILED';
    outgoingTrackId: string;
    incomingTrackId: string;
    incomingSrc: string;
    targetSlot: 'A' | 'B';
    brakeElapsedOffsetMs?: number;
  } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const bgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const miniRafRef = useRef<{ win: Window; id: number } | null>(null);
  const currentTrackIdRef = useRef<string>('');
  const requestedRawSrcRef = useRef<string>('');
  const routedSrcRef = useRef<string>('');
  const preloadedSrcRef = useRef<string>('');
  const preloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stallWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const midStallWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audiusFallbackTriedRef = useRef<boolean>(false);
  const compressedFallbackActiveRef = useRef<boolean>(false);
  const lowBufferUpgradeTriedRef = useRef<boolean>(false);
  const midStallCountRef = useRef<number>(0);
  const midReconnectCountRef = useRef<number>(0);
  const preloadScheduledForTrackRef = useRef<boolean>(false);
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
  const seekTxRef = useRef<SeekTransactionController>(new SeekTransactionController());
  const frameIndexRef = useRef<number>(0);
  const planningClock = useRef(new DjPlanningClock());
  const lookaheadKeyRef = useRef<string>('');
  const resolvedLookaheadNextRef = useRef<{ trackId: string; url: string } | null>(null);
  const lookaheadAbortRef = useRef<AbortController | null>(null);
  const clockTimeMsRef = useRef<number>(0);
  const lastRafTimeRef = useRef<number>(0);

  const mode = usePlayerStore((s) => s.mode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume * s.sleepGain);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const seekTarget = usePlayerStore((s) => s.seekTarget);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const durationMs = usePlayerStore((s) => s.durationMs);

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
      await soundCore.initialize(dspAudio, nativeAudio, undefined, deck2AudioRef.current ?? undefined);

      const storeState = usePlayerStore.getState();
      for (let i = 0; i < 10; i++) {
        soundCore.setBandGain(i, storeState.eqBandsDb[i] ?? 0);
      }
      soundCore.setPreampGain(storeState.preampGainDb);
      soundCore.setStereoBalance(storeState.stereoBalance);
      soundCore.setMono(storeState.isMono);
      soundCore.setMasterVolume(storeState.isMuted ? 0 : storeState.volume * storeState.sleepGain);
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
    if (midStallWatchdogRef.current) {
      clearTimeout(midStallWatchdogRef.current);
      midStallWatchdogRef.current = null;
    }
    fallbackInFlightRef.current = false;
  }, []);

  const clearPreloadElement = useCallback(() => {
    preloadedSrcRef.current = '';
    const el = preloadAudioRef.current;
    if (!el) return;
    if (typeof el.removeAttribute === 'function') {
      el.removeAttribute('src');
      if (typeof el.load === 'function') el.load();
    } else {
      el.src = '';
    }
  }, []);

  const stopAndClearDeck = useCallback((el: HTMLAudioElement | null | undefined) => {
    if (!el) return;
    resetDeckPlaybackRate(el);
    el.pause();
    if (typeof el.removeAttribute === 'function') {
      el.removeAttribute('src');
      if (typeof el.load === 'function') el.load();
    } else {
      el.src = '';
    }
  }, []);

  const cancelActiveCrossfade = useCallback(() => {
    const cf = crossfadeRef.current;
    if (!cf) return;
    crossfadeRef.current = null;
    planningClock.current = new DjPlanningClock();
    flowFsmRef.current.cancel('pause');
    flowFsmRef.current.resetToIdle();
    const soundCore = getSharedSoundCore();
    const activeSlot = soundCore.getActiveDspSlot();
    resetDeckPlaybackRate(dspAudioRef.current);
    resetDeckPlaybackRate(deck2AudioRef.current);
    resetDeckPlaybackRate(soundCore.getDeckElement('A'));
    resetDeckPlaybackRate(soundCore.getDeckElement('B'));
    resetDeckPlaybackRate(nativeAudioRef.current);
    soundCore.setDeckGains(activeSlot === 'A' ? 1 : 0, activeSlot === 'B' ? 1 : 0);
    soundCore.resetDeckDjFilters();
    usePlayerStore.getState().setFlowLiveTelemetry({ status: 'IDLE', progress: 0, plan: null });
    const standbyEl = soundCore.getDeckElement(cf.targetSlot);
    if (standbyEl && standbyEl !== soundCore.getActiveElement()) {
      stopAndClearDeck(standbyEl);
    }
  }, [stopAndClearDeck]);

  const pauseAllAudioDecks = useCallback(() => {
    for (const el of [dspAudioRef.current, deck2AudioRef.current, nativeAudioRef.current]) {
      if (el && !el.paused) el.pause();
    }
  }, []);

  // Clean unmount teardown
  useEffect(() => {
    return () => {
      cancelActiveCrossfade();
      lookaheadAbortRef.current?.abort();
      lookaheadAbortRef.current = null;
      seekTxRef.current.cancelAll('aborted');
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
    if (dspAudioRef.current) {
      dspAudioRef.current.volume = 1.0;
      dspAudioRef.current.muted = false;
    }
    if (deck2AudioRef.current) {
      deck2AudioRef.current.volume = 1.0;
      deck2AudioRef.current.muted = false;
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
      clearPendingAudioTimers();
      clearPreloadElement();
      pauseAllAudioDecks();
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
      if (resumePos > 0.5) {
        pendingResumeSecRef.current = resumePos;
      }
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
      const snap = usePlayerStore.getState();
      const qSnap = snap.queue.find((t) => t.id === trackId);
      const isVault = isVaultTrackSource(qSnap?.provider, trackId, snap.currentTrack.audioSrc || routedSrcRef.current);
      const timeoutMs = isVault ? 14_000 : STALL_ZERO_WATCHDOG_MS;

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

        // Metadata lookup and routing have their own timeouts. Let the selected
        // audio element start loading before measuring a zero-progress stall.
        if (isRoutingRef.current) {
          armZeroStallWatchdog(trackId, requestId);
          return;
        }

        const qTrack = latest.queue.find((t) => t.id === trackId);
        const vaultTrack = isVaultTrackSource(qTrack?.provider, trackId, latest.currentTrack.audioSrc || routedSrcRef.current);

        // Vault tracks stream privately from Google Drive; wait while actively loading or refresh signed URL instead of replacing via Audius/Jamendo
        if (vaultTrack) {
          const isLoading = (active?.readyState ?? 0) >= 1 || active?.networkState === 2;
          if (isLoading && retryAttemptRef.current === 0) {
            retryAttemptRef.current = 1;
            armZeroStallWatchdog(trackId, requestId);
            return;
          }
          if (retryAttemptRef.current < 2) {
            retryAttemptRef.current = 2;
            latest.setIsBuffering(true);
            void (async () => {
              const freshUrl = await refreshVaultSignedStreamUrl(trackId);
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
              const targetUrl = freshUrl || after.currentTrack.audioSrc || routedSrcRef.current;
              if (targetUrl) {
                await recoverStreamUrl(targetUrl, true, trackId, requestId, 0);
              }
            })();
            return;
          }
          latest.setIsBuffering(false);
          latest.setIsPlaying(false);
          latest.setPlaybackError('Vault audio stream timed out — press play to retry.');
          return;
        }

        // Wait once ONLY when Monochrome FLAC has actually received metadata/bytes (never spin 10s on 0-byte stalled sockets)
        const isMonochromeConnecting =
          (latest.currentTrack.audioSrc || routedSrcRef.current).startsWith('https://tracks.monochrome.st') &&
          (active?.readyState ?? 0) >= 1 &&
          (active?.buffered?.length ?? 0) > 0;
        if (isMonochromeConnecting && retryAttemptRef.current === 0) {
          retryAttemptRef.current = 1;
          armZeroStallWatchdog(trackId, requestId);
          return;
        }

        // If playback stayed stuck at 0:00, resolve fast compressed AAC first (before slow/offline searches)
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
              let alt = await findAlternateStreamFallback(latest.currentTrack, undefined, {
                bitrate: getPreferredCompressedBitrate(),
              });
              if (!alt) {
                const trackForNexus = qTrack ?? {
                  id: latest.currentTrack.id,
                  title: latest.currentTrack.title,
                  artist: latest.currentTrack.artist,
                  album: latest.currentTrack.album,
                  albumArt: latest.currentTrack.albumArt,
                  durationMs: latest.durationMs || 0,
                  palette: ['#18181b', '#27272a', '#3f3f46', '#52525b'] as [string, string, string, string],
                  provider: latest.currentTrack.id.startsWith('monochrome:') ? 'monochrome' : 'audius',
                  audioSrc: latest.currentTrack.audioSrc,
                };
                const nexusRes = await getNexusRuntime().resolver.resolvePlayableStream(trackForNexus);
                if (nexusRes.ok) {
                  alt = { url: nexusRes.stream.streamUrl, expectedCORS: nexusRes.stream.requiresCORS };
                }
              }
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
                compressedFallbackActiveRef.current = true;
                armZeroStallWatchdog(trackId, requestId);
                await recoverStreamUrl(alt.url, alt.expectedCORS, trackId, requestId, 0);
                return;
              }
              const primaryFallbackSrc = routedSrcRef.current || after.currentTrack.audioSrc;
              if (primaryFallbackSrc && retryAttemptRef.current < 2) {
                retryAttemptRef.current += 1;
                armZeroStallWatchdog(trackId, requestId);
                await recoverStreamUrl(primaryFallbackSrc, retryAttemptRef.current === 1, trackId, requestId, 0);
                return;
              }
              after.setIsBuffering(false);
              after.setIsPlaying(false);
              after.setPlaybackError('Audio stream temporarily unavailable — tap Play to retry or switch to Spotify.');
            } finally {
              if (routeRequestIdRef.current === requestId) {
                fallbackInFlightRef.current = false;
              }
            }
          })();
          return;
        }

        const primarySrc = routedSrcRef.current || latest.currentTrack.audioSrc;
        if (!retryTimerRef.current && primarySrc && retryAttemptRef.current < 2) {
          retryAttemptRef.current += 1;
          latest.setIsBuffering(true);
          armZeroStallWatchdog(trackId, requestId);
          void recoverStreamUrl(primarySrc, true, trackId, requestId, 0);
          return;
        }
        latest.setIsBuffering(false);
        latest.setIsPlaying(false);
        latest.setPlaybackError('Audio stream timed out — tap Play to retry or switch to Spotify.');
      }, timeoutMs);
    },
    [getActiveAudio, recoverStreamUrl]
  );

  // Keep the route identity in sync on both a fresh load and a deck handoff.
  // A stale requested URL would cause React to reload the mixed track at zero.
  const adoptTrack = useCallback((trackId: string, src: string, playingFromMix: boolean) => {
    currentTrackIdRef.current = trackId;
    requestedRawSrcRef.current = src;
    routedSrcRef.current = src;
    fallbackIdxRef.current = 0;
    pendingResumeSecRef.current = 0;
    retryAttemptRef.current = 0;
    hasProgressedRef.current = playingFromMix;
    audiusFallbackTriedRef.current = false;
    compressedFallbackActiveRef.current = false;
    lowBufferUpgradeTriedRef.current = false;
    midStallCountRef.current = 0;
    midReconnectCountRef.current = 0;
    preloadScheduledForTrackRef.current = false;
    lookaheadKeyRef.current = '';
    resolvedLookaheadNextRef.current = null;
    lookaheadAbortRef.current?.abort();
    lookaheadAbortRef.current = null;
    clearPendingAudioTimers();
    clearPreloadElement();
    lastTrackChangeTimeRef.current = Date.now();
  }, [clearPendingAudioTimers, clearPreloadElement]);

  // Handle track changes in Demo / Online Catalog mode via dual-element SoundCore
  useEffect(() => {
    if (mode !== 'demo') {
      routeRequestIdRef.current += 1;
      isRoutingRef.current = false;
      return;
    }

    const rawSrc = currentTrack.audioSrc;
    if (!rawSrc) {
      cancelActiveCrossfade();
      lookaheadAbortRef.current?.abort();
      lookaheadAbortRef.current = null;
      seekTxRef.current.cancelAll('aborted');
      routeRequestIdRef.current += 1;
      isRoutingRef.current = false;
      pauseAllAudioDecks();
      routedSrcRef.current = '';
      return;
    }

    const trackChanged = currentTrackIdRef.current !== currentTrack.id;
    const srcChanged = requestedRawSrcRef.current !== rawSrc;
    if (!trackChanged && !srcChanged) return;

    cancelActiveCrossfade();
    seekTxRef.current.cancelAll('aborted');
    adoptTrack(currentTrack.id, rawSrc, false);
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
        const nexusRuntime = getNexusRuntime();
        let resolvedSrc = rawSrc;
        let resolvedCORS = expectedCORS;

        // Guard quarantined/offline legacy Monochrome tracks only after an observed runtime failure
        const isQuarantinedLegacy =
          rawSrc.startsWith('https://tracks.monochrome.st') ||
          currentTrack.id.startsWith('monochrome:');
        if (
          isQuarantinedLegacy &&
          nexusRuntime.healthMonitor.getState('monochrome').failureCount > 0 &&
          !nexusRuntime.healthMonitor.canAttempt('monochrome')
        ) {
          const storeSnapshot = usePlayerStore.getState();
          const curTrack = storeSnapshot.currentTrack;
          const resolved = await nexusRuntime.resolver.resolvePlayableStream(
            matchingQueueTrack ?? {
              id: curTrack.id,
              title: curTrack.title,
              artist: curTrack.artist,
              album: curTrack.album,
              albumArt: curTrack.albumArt,
              durationMs: storeSnapshot.durationMs || 0,
              palette: ['#18181b', '#27272a', '#3f3f46', '#52525b'],
              provider: 'monochrome',
              audioSrc: rawSrc,
            }
          );
          if (routeRequestIdRef.current !== requestId) return;
          if (resolved.ok) {
            resolvedSrc = resolved.stream.streamUrl;
            resolvedCORS = resolved.stream.requiresCORS;
            routedSrcRef.current = resolvedSrc;
          } else {
            const alt = curTrack.title
              ? await findAlternateStreamFallback(
                  { title: curTrack.title, artist: curTrack.artist, durationMs: storeSnapshot.durationMs || 0 },
                  undefined,
                  { bitrate: getPreferredCompressedBitrate() }
                ).catch(() => null)
              : null;
            if (routeRequestIdRef.current !== requestId) return;
            if (alt) {
              compressedFallbackActiveRef.current = true;
              resolvedSrc = alt.url;
              resolvedCORS = alt.expectedCORS;
              routedSrcRef.current = resolvedSrc;
            }
          }
        } else if (rawSrc.startsWith('https://tracks.monochrome.st') && currentTrack.title) {
          // Prefer fast compressed 320/160 kbps AAC by default (~5x smaller & instant start vs 25-40 MB lossless FLAC)
          const constrained = isConstrainedNetwork();
          const alt = await findAlternateStreamFallback(
            {
              title: currentTrack.title,
              artist: currentTrack.artist,
              durationMs: usePlayerStore.getState().durationMs || 0,
            },
            undefined,
            { bitrate: getPreferredCompressedBitrate(), fastOnly: !constrained }
          ).catch(() => null);
          if (routeRequestIdRef.current !== requestId) return;
          if (alt) {
            compressedFallbackActiveRef.current = true;
            resolvedSrc = alt.url;
            resolvedCORS = alt.expectedCORS;
            routedSrcRef.current = resolvedSrc;
          }
        }

        const soundCore = await ensureSoundCoreInitialized();
        if (!soundCore || routeRequestIdRef.current !== requestId) return;
        if (usePlayerStore.getState().mode !== 'demo') return;

        // Give the media element exclusive use of the connection during startup.
        // Its range requests support progressive playback and browser caching.
        await soundCore.routeStream(resolvedSrc, resolvedCORS);
        if (routeRequestIdRef.current !== requestId) return;
        if (usePlayerStore.getState().mode !== 'demo') return;

        setAudioAnalysisStatus(soundCore.state.analysisAvailable, soundCore.state.degradationReason);

        const storeState = usePlayerStore.getState();
        soundCore.setMasterVolume(storeState.isMuted ? 0 : storeState.volume * storeState.sleepGain);

        const activeAudio = soundCore.getActiveElement();
        if (!activeAudio) return;
        // routeStream assigns src, which starts media selection automatically.

        // Apply any seekTarget queued before or during async routeStream + load()
        const postLoadState = usePlayerStore.getState();
        if (postLoadState.seekTarget !== null) {
          const queuedSeekMs = postLoadState.seekTarget;
          clearSeekTarget();
          isRoutingRef.current = false;
          if (Number.isFinite(queuedSeekMs) && queuedSeekMs > 0) {
            void seekTxRef.current.executeSeek(activeAudio, queuedSeekMs, {
              shouldPlay: () => {
                const s = usePlayerStore.getState();
                return s.mode === 'demo' && s.isPlaying;
              },
              fallbackDurationMs: postLoadState.durationMs,
              onBufferingChange: (buffering) => setIsBuffering(buffering),
              onSettled: (actualMs) => {
                lastSyncTimeMsRef.current = actualMs;
                throttledBridgeRef.current.forceUpdate(actualMs, (t) =>
                  usePlayerStore.getState().setCurrentTimeMs(t)
                );
              },
            });
            return;
          }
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
      cancelActiveCrossfade();
      lookaheadAbortRef.current?.abort();
      lookaheadAbortRef.current = null;
      seekTxRef.current.cancelAll('aborted');
      routeRequestIdRef.current += 1;
      if (isRoutingRef.current) {
        currentTrackIdRef.current = '';
        requestedRawSrcRef.current = '';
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
    adoptTrack,
    handlePlayError,
    armZeroStallWatchdog,
  ]);

  // Keep SyncCore loaded with authoritative lyrics & duration for 60fps word sync
  useEffect(() => {
    syncCoreRef.current.loadLyrics(lyrics, durationMs);
  }, [lyrics, durationMs]);

  // Handle Seek requests via Precise Seeking Transaction (deferred while async routeStream is pending)
  useEffect(() => {
    const routePending =
      isRoutingRef.current ||
      (mode === 'demo' &&
        Boolean(currentTrack.audioSrc) &&
        (currentTrackIdRef.current !== currentTrack.id || !routedSrcRef.current));
    if (routePending) return;

    const activeAudio = getActiveAudio();
    if (seekTarget !== null && activeAudio && mode === 'demo') {
      cancelActiveCrossfade();
      const requestedMs = seekTarget;
      clearSeekTarget();
      if (Number.isFinite(requestedMs)) {
        const requestedSec = Math.max(0, requestedMs / 1000);
        // Unbuffered seeks on tracks.monochrome.st FLACs hang/reset mid-file Range requests:
        // switch straight to the compressed AAC stream at requestedSec instead of stalling.
        if (
          routedSrcRef.current.startsWith('https://tracks.monochrome.st') &&
          requestedSec > 1 &&
          !isSecBuffered(activeAudio, requestedSec) &&
          !compressedFallbackActiveRef.current &&
          currentTrack.title
        ) {
          hasProgressedRef.current = true;
          seekTxRef.current.cancelAll('superseded');
          void resolveMidTrackRecovery(currentTrack.id, routeRequestIdRef.current, requestedSec, false);
          return;
        }

        void seekTxRef.current
          .executeSeek(activeAudio, requestedMs, {
            shouldPlay: () => {
              const s = usePlayerStore.getState();
              return s.mode === 'demo' && s.isPlaying;
            },
            fallbackDurationMs: usePlayerStore.getState().durationMs,
            onBufferingChange: (buffering) => setIsBuffering(buffering),
            onSettled: (actualMs) => {
              lastSyncTimeMsRef.current = actualMs;
              throttledBridgeRef.current.forceUpdate(actualMs, (t) =>
                usePlayerStore.getState().setCurrentTimeMs(t)
              );
            },
          })
          .then((entry) => {
            if (
              entry.outcome === 'settled' &&
              entry.bufferingLatencyMs >= 3000 &&
              activeAudio.readyState < 3 &&
              usePlayerStore.getState().isPlaying
            ) {
              hasProgressedRef.current = true;
              armMidTrackStallWatchdog(activeAudio, currentTrack.id, routeRequestIdRef.current);
            }
          });
      }
    }
  }, [seekTarget, mode, currentTrack.id, currentTrack.audioSrc, currentTrack.title, clearSeekTarget, getActiveAudio, setIsBuffering]);

  // Handle Play / Pause commands in Demo / Online Catalog mode
  useEffect(() => {
    if (mode !== 'demo' || !currentTrack.audioSrc) {
      pauseAllAudioDecks();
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

          const targetAudio = core?.getActiveElement() ?? activeAudio;
          if (!targetAudio.src) return;
          const latestBeforeLoad = usePlayerStore.getState();
          if (targetAudio.error || latestBeforeLoad.playbackError) {
            retryAttemptRef.current = 0;
            audiusFallbackTriedRef.current = false;
            fallbackIdxRef.current = 0;
            const resumeSec = Math.max(targetAudio.currentTime || 0, latestBeforeLoad.currentTimeMs / 1000);
            if (resumeSec > 0.5) {
              pendingResumeSecRef.current = resumeSec;
            }
            setIsBuffering(true);
            // A routed alternate is the active source for this recording.
            // Reloading it keeps retry and resume on the selected media element.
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
            handlePlayError(err, targetAudio, 'Audio play failed');
          }
        })();
      }
    } else {
      cancelActiveCrossfade();
      if (stallWatchdogRef.current) {
        clearTimeout(stallWatchdogRef.current);
        stallWatchdogRef.current = null;
      }
      if (midStallWatchdogRef.current) {
        clearTimeout(midStallWatchdogRef.current);
        midStallWatchdogRef.current = null;
      }
      pauseAllAudioDecks();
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
    cancelActiveCrossfade,
    pauseAllAudioDecks,
  ]);

  // Mobile lock screen and background audio persistence (keeps playing when screen is locked)
  useEffect(() => {
    const handleVisibilityChange = () => {
      const soundCore = getSharedSoundCore();
      const state = usePlayerStore.getState();
      if (state.mode !== 'demo' || !state.isPlaying) return;

      if (!playbackInBackground()) void soundCore.resumeContext().catch(() => {});
    };

    const resume = () => {
      const state = usePlayerStore.getState();
      if (!state.isPlaying || state.mode !== 'demo' || currentTrackIdRef.current !== state.currentTrack.id) return;
      const core = getSharedSoundCore();
      const audio = core.getActiveElement() ?? dspAudioRef.current;
      void core.resumeContext().catch(() => {});
      if (audio?.src) void audio.play().catch(() => {
        if (audio.paused && usePlayerStore.getState().currentTrack.id === state.currentTrack.id) state.setIsPlaying(false);
      });
    };
    window.addEventListener('gatekeep-resume-audio', resume);
    window.addEventListener('gatekeep-playback-visibility', handleVisibilityChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('gatekeep-resume-audio', resume);
      window.removeEventListener('gatekeep-playback-visibility', handleVisibilityChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const cancelSyncLoopSchedules = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (miniRafRef.current) {
      try {
        miniRafRef.current.win.cancelAnimationFrame(miniRafRef.current.id);
      } catch {}
      miniRafRef.current = null;
    }
    if (bgTimerRef.current !== null) {
      clearTimeout(bgTimerRef.current);
      bgTimerRef.current = null;
    }
  }, []);

  // High-frequency 60fps requestAnimationFrame synchronization loop (with PiP / background fallback across app switches)
  const syncLoopRef = useRef<() => void>(() => {});
  const scheduleNextSyncTick = useCallback((hidden: boolean, allowBgTick: boolean, docPipWin: Window | null) => {
    cancelSyncLoopSchedules();
    const tick = () => syncLoopRef.current();
    if (hidden) {
      if (docPipWin && !docPipWin.closed && typeof docPipWin.requestAnimationFrame === 'function') {
        try {
          miniRafRef.current = {
            win: docPipWin,
            id: docPipWin.requestAnimationFrame(tick),
          };
          return;
        } catch {}
      }
      if (allowBgTick) {
        // Maintain ~20Hz clock, lyric word highlights, FrameBus & FLOW progression when main tab rAF is throttled
        bgTimerRef.current = setTimeout(tick, 48);
        return;
      }
    }
    rafIdRef.current = requestAnimationFrame(tick);
  }, [cancelSyncLoopSchedules]);

  // The clock and the media element's ended event can each finish a mix.
  // Adopt the already-playing deck before publishing its track to React.
  const commitCrossfadeHandover = useCallback((activeCf: NonNullable<typeof crossfadeRef.current>) => {
    const playerState = usePlayerStore.getState();
    if (crossfadeRef.current !== activeCf || !playerState.isPlaying ||
        playerState.currentTrack.id !== activeCf.outgoingTrackId ||
        resolveNextPreloadTrack(playerState.queue, playerState.queueIndex, playerState.repeatMode)?.id !== activeCf.incomingTrackId) return false;
    const soundCore = getSharedSoundCore();
    const standbyEl = soundCore.getDeckElement(activeCf.targetSlot);
    if (!standbyEl || standbyEl.error || standbyEl.readyState < 2 || standbyEl.paused) {
      cancelActiveCrossfade();
      return false;
    }
    const outgoingSlot: 'A' | 'B' = activeCf.targetSlot === 'A' ? 'B' : 'A';
    const outgoingEl = soundCore.getDeckElement(outgoingSlot);
    resetDeckPlaybackRate(standbyEl);
    resetDeckPlaybackRate(outgoingEl);
    resetDeckPlaybackRate(dspAudioRef.current);
    resetDeckPlaybackRate(deck2AudioRef.current);
    soundCore.setActiveDspSlot(activeCf.targetSlot);
    soundCore.setDeckGains(activeCf.targetSlot === 'A' ? 1 : 0, activeCf.targetSlot === 'B' ? 1 : 0);
    soundCore.resetDeckDjFilters();
    playerState.setFlowLiveTelemetry({ status: 'IDLE', progress: 0, plan: null });
    stopAndClearDeck(outgoingEl);
    const incomingTimeMs = Math.round((standbyEl.currentTime || 0) * 1000);
    flowFsmRef.current.handover();
    flowFsmRef.current.complete();
    flowFsmRef.current.resetToIdle();
    adoptTrack(activeCf.incomingTrackId, activeCf.incomingSrc, true);
    lastSyncTimeMsRef.current = incomingTimeMs;
    crossfadeRef.current = null;
    playerState.nextTrack({ seamlessHandover: true, incomingTimeMs });
    return true;
  }, [adoptTrack, cancelActiveCrossfade, stopAndClearDeck]);

  const syncLoop = useCallback(() => {
    const playerState = usePlayerStore.getState();
    const isHidden = playbackInBackground();
    const docPipWin =
      typeof window !== 'undefined'
        ? ((window as { documentPictureInPicture?: { window?: Window | null } }).documentPictureInPicture?.window ?? null)
        : null;
    const hasOpenDocPip = Boolean(docPipWin && !docPipWin.closed);
    const keepRunningInBg =
      hasOpenDocPip ||
      playerState.isMiniOpen ||
      (playerState.isPlaying && playerState.mode === 'demo');

    if (isHidden && !keepRunningInBg) {
      lastRafTimeRef.current = 0;
      scheduleNextSyncTick(true, false, null);
      return;
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rawDelta = lastRafTimeRef.current > 0 ? now - lastRafTimeRef.current : RUNTIME_CONSTANTS.FRAME_BUDGET_MS;
    lastRafTimeRef.current = now;
    const deltaTimeMs = clampDeltaTime(rawDelta);

    frameIndexRef.current++;
    const seekActive = seekTxRef.current.isSeeking;
    const soundCore = getSharedSoundCore();
    const activeAudio = playerState.mode === 'demo' ? (soundCore.getActiveElement() ?? dspAudioRef.current) : null;

    if (
      isHidden &&
      playerState.isPlaying &&
      soundCore.state.isInitialized &&
      (playerState.isMiniOpen ||
        (playerState.mode === 'demo' && activeAudio !== null && activeAudio !== nativeAudioRef.current))
    ) {
      void soundCore.resumeContext().catch(() => {});
      if (!soundCore.state.analysisAvailable && activeAudio !== nativeAudioRef.current) {
        soundCore.getAudioEnergy();
      }
    }

    // Rule 2 & Single Clock Authority: advance narrative clock only when actively playing audible audio (freeze on pause/buffer/seek)
    const isActivelyAudible =
      playerState.isPlaying &&
      !playerState.isBuffering &&
      !seekActive &&
      (playerState.mode !== 'demo' ||
        (activeAudio !== null && !activeAudio.paused && !activeAudio.seeking && activeAudio.readyState >= 3));

    if (isActivelyAudible) {
      clockTimeMsRef.current += deltaTimeMs;
    }

    let timeMs = playerState.currentTimeMs;

    if (playerState.mode === 'demo') {
      if (seekActive) {
        timeMs = seekTxRef.current.frozenTargetMs;
      } else if (activeAudio) {
        timeMs = activeAudio.readyState >= 1 ? Math.round(activeAudio.currentTime * 1000) : 0;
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

      // Only extrapolate if Spotify is actively playing, has an active device, and poll is fresh (allow wider window when background timers throttle)
      if (playerState.isPlaying && spotifyState.hasActiveDevice && lastPoll > 0) {
        const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lastPoll;
        if (elapsed < 12_000) {
          timeMs = Math.min(
            playerState.durationMs,
            Math.max(0, Math.round(baseProgress + elapsed))
          );
        }
      } else if (!playerState.isPlaying && baseProgress >= 0) {
        timeMs = baseProgress;
      }
    }

    // Background playback still needs the mix clock, but can skip analysis and lyric rendering.
    if (!isHidden || hasOpenDocPip || playerState.isMiniOpen) {
      const pulse = soundCore.getAudioEnergy();
      syncCoreRef.current.setSyncOffsetMs(playerState.syncOffsetMs);
      const liveLineIndex =
        playerState.lyrics.length > 0
          ? syncCoreRef.current.findActiveLineIndex(timeMs)
          : playerState.activeLineIndex;
      const sync = syncCoreRef.current.resolveWordSyncState(timeMs, liveLineIndex);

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
    }

    // 2. Milestone 12: Decoupled low-frequency 10 Hz React bridge (frozen during active seek transactions)
    if (!seekActive) {
      throttledBridgeRef.current.tick(timeMs, (throttledTime) => {
        if (playerState.currentTimeMs !== throttledTime) {
          playerState.setCurrentTimeMs(throttledTime);
        }
      });
    }

    // Smoothly slew any post-handover playbackRate residual back toward natural 1.0x without pitch snaps
    if (!crossfadeRef.current && activeAudio && Math.abs((activeAudio.playbackRate || 1) - 1) > 0.0015) {
      activeAudio.playbackRate = slewPlaybackRateStep(activeAudio.playbackRate, 1.0, 0.004);
    }

    const activeCf = crossfadeRef.current;
    if (activeCf) {
      const nextExpected = resolveNextPreloadTrack(playerState.queue, playerState.queueIndex, playerState.repeatMode);
      if (
        !playerState.djMixEnabled ||
        playerState.sleepTimer?.choice === 'end' || !playerState.isPlaying ||
        playerState.mode !== 'demo' ||
        playerState.currentTrack.id !== activeCf.outgoingTrackId ||
        nextExpected?.id !== activeCf.incomingTrackId
      ) {
        cancelActiveCrossfade();
      } else if (activeCf.status === 'FAILED' || activeCf.status === 'CHECKING_CORS') {
        // Wait for async probe or rely on clean sequenced cut when failed
      } else if (activeCf.status === 'ARMED') {
        const standbyEl = soundCore.getDeckElement(activeCf.targetSlot);
        if (standbyEl?.error) {
          activeCf.status = 'FAILED';
          flowFsmRef.current.triggerFallback('network_error');
          flowFsmRef.current.resetToIdle();
          playerState.setFlowLiveTelemetry({ status: 'IDLE', progress: 0, plan: null });
        } else if (isActivelyAudible && activeAudio) {
          const trackDurMs =
            Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
              ? activeAudio.duration * 1000
              : playerState.durationMs;
          // Analysis must never hold up the standby stream. Revisit new evidence
          // while armed and freeze the decision at the first audible frame.
          if (timeMs >= (activeCf.nextReviewMs ?? 0)) {
            activeCf.nextReviewMs = timeMs + 400;
            const current =
              playerState.queue.find((t) => t.id === activeCf.outgoingTrackId) ??
              ({ ...playerState.currentTrack, durationMs: trackDurMs, provider: 'demo' as const });
            if (current.id === activeCf.outgoingTrackId && nextExpected?.id === activeCf.incomingTrackId) {
              const prevCueInMs = activeCf.cueInMs;
              const candidate = mixPlanner.current(current, nextExpected, trackDurMs, playerState, !soundCore.state.analysisAvailable);
              const updated = reviewArmedMix(activeCf, candidate, timeMs);
              if (updated !== activeCf.summary) {
                updateLiveMix(activeCf, updated, updated.durationMs);
                if (standbyEl && standbyEl.readyState >= 1 && updated.cueInMs !== prevCueInMs &&
                    Math.abs(standbyEl.currentTime * 1000 - updated.cueInMs) > 250) {
                  try { standbyEl.currentTime = updated.cueInMs / 1000; } catch {}
                }
                playerState.setFlowLiveTelemetry({ status: 'ARMED', progress: 0, plan: activeCf.summary });
              }
            }
          }

          const remainingMs = trackDurMs - timeMs;
          if (timeMs >= activeCf.cueOutMs || remainingMs <= activeCf.durationMs) {
            // A seek past an old cue is not time spent waiting for this load.
            activeCf.standbyRequestedMs ??= timeMs;
            const waitedMs = timeMs - activeCf.standbyRequestedMs;
            const pastCueFallback = waitedMs >= 1_200;
            const standbyReady = Boolean(
              standbyEl &&
              !standbyEl.error &&
              ((standbyEl.readyState >= 3 || (standbyEl.readyState >= 2 && !standbyEl.seeking)) ||
                (pastCueFallback && standbyEl.readyState >= 1))
            );
            if (standbyReady && standbyEl) {
              const nowMs = Date.now();
              let execRes = flowFsmRef.current.beginExecution(activeCf.plan.queueRevision, nowMs);
              if (!execRes.valid) {
                const syncedPlan: TransitionPlan = {
                  ...activeCf.plan,
                  queueRevision: playerState.queueRevision,
                  expiresAtMs: nowMs + Math.max(DEFAULT_FLOW_PRESET.planExpiryMs, 90_000),
                };
                activeCf.plan = syncedPlan;
                flowFsmRef.current.resetToIdle();
                flowFsmRef.current.beginAnalysis();
                if (
                  flowFsmRef.current.setPlanned(syncedPlan, playerState.queueRevision, nowMs).valid &&
                  flowFsmRef.current.arm(playerState.queueRevision, nowMs).valid
                ) {
                  execRes = flowFsmRef.current.beginExecution(playerState.queueRevision, nowMs);
                }
              }
              if (execRes.valid) {
                activeCf.status = 'EXECUTING';
                activeCf.startTimeMs = timeMs;
                activeCf.brakeElapsedOffsetMs = 0;
                updateLiveMix(activeCf, activeCf.summary, Math.min(activeCf.durationMs, Math.max(800, remainingMs - 120)));
                if (Math.abs((standbyEl.currentTime || 0) * 1000 - activeCf.cueInMs) > 250) {
                  try {
                    standbyEl.currentTime = activeCf.cueInMs / 1000;
                  } catch {}
                }
                setMediaPreservesPitch(standbyEl, true);
                standbyEl.playbackRate = clampRateWithinStretchCap(activeCf.rateIncoming, 4.0);

                const outgoingSlot: 'A' | 'B' = activeCf.targetSlot === 'B' ? 'A' : 'B';
                const initDj = evaluateLiveMixFrame(activeCf, 0);
                const holdMs = activeCf.summary.incomingHoldMs ?? 0;
                const safeInitIncoming =
                  holdMs > 0 || activeCf.summary.vocalProtected
                    ? { ...initDj.incoming, gain: 0, paramRampSec: 0.003 }
                    : { ...initDj.incoming, gain: Math.min(initDj.incoming.gain, 0.02), paramRampSec: 0.003 };
                soundCore.setDeckDjState(outgoingSlot, initDj.outgoing);
                soundCore.setDeckDjState(activeCf.targetSlot, safeInitIncoming);
                playerState.setFlowLiveTelemetry(
                  liveMixTelemetry(activeCf, { ...initDj, incoming: safeInitIncoming }, timeMs, standbyEl.currentTime * 1000)
                );
                void standbyEl.play().catch(() => {
                  cancelActiveCrossfade();
                });
              } else {
                // A transient queue-revision race must not discard an otherwise valid
                // armed handover. Keep the plan armed and retry on the next frame.
                playerState.setFlowLiveTelemetry({ status: 'ARMED', progress: 0, plan: activeCf.summary });
              }
            } else if (remainingMs <= 400 || waitedMs >= 12_000) {
              stopAndClearDeck(standbyEl);
              flowFsmRef.current.triggerFallback('network_error');
              flowFsmRef.current.resetToIdle();
              crossfadeRef.current = null;
              playerState.setFlowLiveTelemetry({ status: 'IDLE', progress: 0, plan: null });
            }
          }
        }
      } else if (activeCf.status === 'EXECUTING') {
        const canDriveMix =
          isActivelyAudible ||
          (playerState.isPlaying &&
            !seekActive &&
            activeAudio !== null &&
            !activeAudio.paused &&
            !activeAudio.seeking &&
            activeAudio.readyState >= 2);
        if (canDriveMix && activeAudio) {
          const outgoingSlot: 'A' | 'B' = activeCf.targetSlot === 'B' ? 'A' : 'B';
          const outgoingEl = soundCore.getDeckElement(outgoingSlot);
          const outRate = outgoingEl && !outgoingEl.paused ? outgoingEl.playbackRate : 1;
          if (outRate < 0.98 && deltaTimeMs > 0) {
            activeCf.brakeElapsedOffsetMs = (activeCf.brakeElapsedOffsetMs ?? 0) + deltaTimeMs * (1 - outRate);
          }
          const elapsed = Math.max(0, timeMs - activeCf.startTimeMs + (activeCf.brakeElapsedOffsetMs ?? 0));
          const progress = elapsed / Math.max(1, activeCf.durationMs);
          const djFrame = clampIncomingDuringHold(
            evaluateLiveMixFrame(activeCf, progress),
            activeCf.summary,
            elapsed
          );
          soundCore.setDeckDjState(outgoingSlot, djFrame.outgoing);
          soundCore.setDeckDjState(activeCf.targetSlot, djFrame.incoming);
          applyOutgoingTapeRate(outgoingEl, djFrame, deltaTimeMs);

          // Slew beatmatched standby playbackRate smoothly toward 1.0x across the second half of the overlap
          const standbyEl = soundCore.getDeckElement(activeCf.targetSlot);
          if (standbyEl && Math.abs(activeCf.rateIncoming - 1) > 0.002) {
            standbyEl.playbackRate = djFrame.rateIncoming;
          }

          if (frameIndexRef.current % 6 === 0) {
            playerState.setFlowLiveTelemetry(liveMixTelemetry(activeCf, djFrame, timeMs, (standbyEl?.currentTime ?? 0) * 1000));
          }

          const hasEndedNear =
            Number.isFinite(activeAudio.duration) &&
            activeAudio.duration > 0 &&
            activeAudio.duration * 1000 - timeMs <= 140;
          if (progress >= 1 || hasEndedNear) {
            commitCrossfadeHandover(activeCf);
          }
        }
      }
    } else if (
      playerState.djMixEnabled &&
      playerState.sleepTimer?.choice !== 'end' &&
      isActivelyAudible &&
      playerState.mode === 'demo' &&
      activeAudio &&
      activeAudio !== nativeAudioRef.current &&
      playerState.repeatMode !== 'track' &&
      planningClock.current.shouldPlan(playerState.currentTrack.id, playerState.queueRevision, timeMs)
    ) {
      const trackDurMs =
        Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
          ? activeAudio.duration * 1000
          : playerState.durationMs;
      const next = resolveNextPreloadTrack(playerState.queue, playerState.queueIndex, playerState.repeatMode);
      const nextSrc = next?.audioSrc || next?.stream?.streamUrl;
      if (
        trackDurMs >= 12_000 &&
        next &&
        next.id !== playerState.currentTrack.id &&
        nextSrc &&
        next.stream?.requiresCORS !== false
      ) {
        const fromQTrack =
          playerState.queue.find((t) => t.id === playerState.currentTrack.id) ??
          ({
            id: playerState.currentTrack.id,
            title: playerState.currentTrack.title,
            artist: playerState.currentTrack.artist,
            album: playerState.currentTrack.album,
            albumArt: playerState.currentTrack.albumArt,
            durationMs: trackDurMs,
            palette: playerState.currentTrack.palette,
            provider: 'demo',
            audioSrc: playerState.currentTrack.audioSrc,
          } as const);

        const initialSummary = mixPlanner.current(
          fromQTrack,
          next,
          trackDurMs,
          playerState,
          !soundCore.state.analysisAvailable
        );

        // Start sequential cue & loudness analysis well before the 14s arm window once startup buffering is clear.
        const lookaheadKey = `${fromQTrack.id}->${next.id}@${playerState.queueRevision}`;
        if (timeMs >= 1500 && hasProgressedRef.current && lookaheadKeyRef.current !== lookaheadKey) {
          const activeSrc = routedSrcRef.current || activeAudio.currentSrc || fromQTrack.audioSrc || playerState.currentTrack.audioSrc || '';
          const activeIsMonochrome = activeSrc.startsWith('https://tracks.monochrome.st');
          const { aheadSec, bufferedEndSec } = getBufferedAheadSec(activeAudio);
          const activeWellBuffered =
            activeAudio.readyState >= 3 &&
            (aheadSec >= 8 ||
              (Number.isFinite(activeAudio.duration) &&
                activeAudio.duration > 0 &&
                bufferedEndSec >= activeAudio.duration - 4));
          if (!activeIsMonochrome || activeWellBuffered || trackDurMs - timeMs <= DEFAULT_FLOW_PRESET.armLeadMs + 5000) {
            lookaheadKeyRef.current = lookaheadKey;
            const monochromeAllowed = getNexusRuntime().healthMonitor.canAttempt('monochrome');
            const shouldResolveNext = nextSrc.startsWith('https://tracks.monochrome.st') && Boolean(next.title);
            if (!shouldResolveNext) {
              if (activeSrc && (!activeIsMonochrome || monochromeAllowed)) {
                registerSessionAnalysisStatusUpdater(playerState.setQueueEntryAnalysisStatus);
                registerSessionStreamUrl(fromQTrack.id, activeSrc);
                if (!nextSrc.startsWith('https://tracks.monochrome.st') || (monochromeAllowed && !activeIsMonochrome)) {
                  registerSessionStreamUrl(next.id, nextSrc);
                }
                void scheduleSessionLookahead(playerState.queue, playerState.queueIndex, playerState.queueRevision,
                  Math.max(0, Math.min(trackDurMs - timeMs, initialSummary.cueOutMs - timeMs))).catch(() => undefined);
              }
            } else {
              lookaheadAbortRef.current?.abort();
              const probeCtrl = new AbortController();
              lookaheadAbortRef.current = probeCtrl;
              const reqId = routeRequestIdRef.current;
              const queueRev = playerState.queueRevision;
              void (async () => {
                let effectiveNextSrc =
                  resolvedLookaheadNextRef.current?.trackId === next.id
                    ? resolvedLookaheadNextRef.current.url
                    : null;
                if (!effectiveNextSrc) {
                  const timeoutSig =
                    typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
                      ? AbortSignal.any([probeCtrl.signal, AbortSignal.timeout(3200)])
                      : probeCtrl.signal;
                  effectiveNextSrc = await findExactJioSaavnFallback(
                    next,
                    timeoutSig,
                    getPreferredCompressedBitrate()
                  ).catch(() => null);
                  if (effectiveNextSrc && !probeCtrl.signal.aborted) {
                    resolvedLookaheadNextRef.current = { trackId: next.id, url: effectiveNextSrc };
                  }
                }
                const latest = usePlayerStore.getState();
                if (
                  probeCtrl.signal.aborted ||
                  routeRequestIdRef.current !== reqId ||
                  latest.queueRevision !== queueRev ||
                  latest.currentTrack.id !== fromQTrack.id
                ) {
                  return;
                }
                const resolvedNext = effectiveNextSrc || nextSrc;
                const nextIsMonochrome = resolvedNext.startsWith('https://tracks.monochrome.st');
                registerSessionAnalysisStatusUpdater(latest.setQueueEntryAnalysisStatus);
                if (activeSrc && (!activeIsMonochrome || monochromeAllowed)) {
                  registerSessionStreamUrl(fromQTrack.id, activeSrc);
                }
                if (resolvedNext && (!nextIsMonochrome || (monochromeAllowed && !activeIsMonochrome))) {
                  registerSessionStreamUrl(next.id, resolvedNext);
                }
                const liveDurMs =
                  Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
                    ? activeAudio.duration * 1000
                    : latest.durationMs || trackDurMs;
                const liveTimeMs = activeAudio.readyState >= 1 ? activeAudio.currentTime * 1000 : timeMs;
                await scheduleSessionLookahead(
                  latest.queue,
                  latest.queueIndex,
                  queueRev,
                  Math.max(0, Math.min(liveDurMs - liveTimeMs, initialSummary.cueOutMs - liveTimeMs))
                ).catch(() => undefined);
              })();
            }
          }
        }

        const armTriggerMs = Math.max(8_000, initialSummary.cueOutMs - DEFAULT_FLOW_PRESET.armLeadMs);
        if (timeMs < armTriggerMs && trackDurMs - timeMs > DEFAULT_FLOW_PRESET.armLeadMs) {
          scheduleNextSyncTick(isHidden, keepRunningInBg, docPipWin);
          return;
        }

        const registry = getNexusRuntime().registry;
        const defaultFlowCaps = {
          supportsSearch: true,
          permitsFullStreaming: true,
          permitsBackgroundPlayback: true,
          permitsSeeking: true,
          permitsPreloading: true,
          permitsCrossfade: true,
          permitsGapless: true,
          permitsWebAudioPCM: true,
          supportsDirectCORS: true,
          supportsByteRangeSeeking: true,
          requiresVisibleMediaElement: false,
          requiresUserAuth: false,
          requiresAppCredentials: false,
          allowsCommercialUse: false,
          maxDurationSec: null,
          supportedFormats: [],
          maxBitrateKbps: 320,
          expiresAfterMs: null,
        } as const;
        const fromCaps = registry.getAdapter(fromQTrack.provider)?.descriptor.capabilities ?? defaultFlowCaps;
        const toCaps = registry.getAdapter(next.provider)?.descriptor.capabilities ?? defaultFlowCaps;
        const planned = FlowPlanner.planTransition(fromQTrack, next, fromCaps, toCaps);
        const fadeMs = initialSummary.durationMs;

        if (planned.mode === 'harmonic_crossfade' && fadeMs > 0) {
          const activeSlot = soundCore.getActiveDspSlot();
          const targetSlot: 'A' | 'B' = activeSlot === 'A' ? 'B' : 'A';
          const outgoingDeckId = activeSlot === 'A' ? 'deckA' : 'deckB';
          const incomingDeckId = targetSlot === 'A' ? 'deckA' : 'deckB';
          const nowMs = Date.now();
          const outgoingTrackId = playerState.currentTrack.id;
          const queueRev = playerState.queueRevision;
          const plan: TransitionPlan = {
            planId: `flow-${outgoingTrackId}-${next.id}-${nowMs}`,
            queueRevision: queueRev,
            outgoingDeckId,
            incomingDeckId,
            outgoingTrackId,
            incomingTrackId: next.id,
            strategy: initialSummary.strategy ?? 'continuity',
            cueOutMs: initialSummary.cueOutMs,
            cueInMs: initialSummary.cueInMs,
            durationMs: fadeMs,
            rateOutgoing: 1,
            rateIncoming: initialSummary.rateIncoming,
            lyricOwnership: 'outgoing',
            artworkOwnership: 'outgoing',
            headroomDb: -1,
            confidence: planned.compatibilityScore,
            fallbackStrategy: 'energy_reset',
            createdAtMs: nowMs,
            expiresAtMs: nowMs + Math.max(DEFAULT_FLOW_PRESET.planExpiryMs, 90_000),
            configVersion: DEFAULT_FLOW_PRESET.configVersion,
          };

          flowFsmRef.current.resetToIdle();
          flowFsmRef.current.beginAnalysis();
          const setPlannedRes = flowFsmRef.current.setPlanned(plan, queueRev, nowMs);
          if (setPlannedRes.valid) {
            crossfadeRef.current = {
              status: 'CHECKING_CORS',
              outgoingTrackId,
              incomingTrackId: next.id,
              incomingSrc: nextSrc,
              startTimeMs: 0,
              durationMs: fadeMs,
              targetSlot,
              plan,
              cueOutMs: initialSummary.cueOutMs,
              cueInMs: initialSummary.cueInMs,
              rateIncoming: initialSummary.rateIncoming,
              summary: initialSummary,
            };

            const currentSrc =
              routedSrcRef.current || activeAudio.currentSrc || fromQTrack.audioSrc || playerState.currentTrack.audioSrc || '';

            // Resolve compressed AAC first if next track uses tracks.monochrome.st, then run CORS check + sequential 1->2->3->4 analysis
            void (async () => {
              const cachedSaavn =
                resolvedLookaheadNextRef.current?.trackId === next.id
                  ? resolvedLookaheadNextRef.current.url
                  : null;
              const armTimeoutSig =
                typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
                  ? AbortSignal.timeout(3500)
                  : undefined;
              const effectiveNextSrc = nextSrc.startsWith('https://tracks.monochrome.st')
                ? (cachedSaavn ??
                    (await findExactJioSaavnFallback(next, armTimeoutSig, getPreferredCompressedBitrate()).catch(() => null)) ??
                    nextSrc)
                : nextSrc;
              const preStates = usePlayerStore.getState();
              registerSessionAnalysisStatusUpdater(preStates.setQueueEntryAnalysisStatus);
              if (currentSrc) registerSessionStreamUrl(fromQTrack.id, currentSrc);
              registerSessionStreamUrl(next.id, effectiveNextSrc);

              void scheduleSessionLookahead(preStates.queue, preStates.queueIndex, queueRev,
                Math.max(0, trackDurMs - timeMs)).catch(() => undefined);
              const corsOk = await verifyStreamCorsForCrossfade(effectiveNextSrc);
              const cf = crossfadeRef.current;
              const latest = usePlayerStore.getState();
              const latestNext = resolveNextPreloadTrack(latest.queue, latest.queueIndex, latest.repeatMode);
              if (!cf || cf.plan.planId !== plan.planId || cf.outgoingTrackId !== outgoingTrackId || cf.incomingTrackId !== next.id || latest.currentTrack.id !== outgoingTrackId || latestNext?.id !== next.id) {
                return;
              }
              cf.incomingSrc = effectiveNextSrc;
              if (!corsOk) {
                cf.status = 'FAILED';
                flowFsmRef.current.triggerFallback('network_error');
                flowFsmRef.current.resetToIdle();
                latest.setFlowLiveTelemetry({ status: 'IDLE', progress: 0, plan: null });
                return;
              }

              const armRes = flowFsmRef.current.arm(latest.queueRevision);
              const standbyEl = soundCore.getDeckElement(targetSlot);
              if (!armRes.valid || !standbyEl) {
                getSharedFlowScheduler().invalidate(latest.queueRevision, 'arm_failed_or_stale');
                cf.status = 'FAILED';
                flowFsmRef.current.resetToIdle();
                return;
              }
              latest.commitNextQueueTrack(latest.queueRevision);
              standbyEl.pause();
              resetDeckPlaybackRate(standbyEl);
              soundCore.setDeckDjState(targetSlot, { gain: 0, paramRampSec: 0.003 });
              standbyEl.crossOrigin = 'anonymous';
              standbyEl.volume = 1.0;
              standbyEl.muted = false;
              standbyEl.preload = 'auto';
              standbyEl.src = effectiveNextSrc;
              const applyCueSeek = () => {
                if (crossfadeRef.current?.plan.planId !== plan.planId) return;
                const activeTargetSec = Math.max(0, (crossfadeRef.current.cueInMs ?? cf.cueInMs) / 1000);
                if (activeTargetSec > 0.1 && standbyEl.readyState >= 1 && Math.abs((standbyEl.currentTime || 0) - activeTargetSec) > 0.3) {
                  try {
                    standbyEl.currentTime = activeTargetSec;
                  } catch {}
                }
              };
              applyCueSeek();
              standbyEl.addEventListener('loadedmetadata', applyCueSeek, { once: true });
              standbyEl.addEventListener('canplay', applyCueSeek, { once: true });
              if (typeof standbyEl.load === 'function') standbyEl.load();
              cf.status = 'ARMED';
              preloadScheduledForTrackRef.current = true;
              latest.setFlowLiveTelemetry({ status: 'ARMED', progress: 0, plan: cf.summary });
            })();
          }
        }
      }
    }

    scheduleNextSyncTick(isHidden, keepRunningInBg, docPipWin);
  }, [cancelActiveCrossfade, commitCrossfadeHandover, scheduleNextSyncTick]);

  useEffect(() => {
    syncLoopRef.current = syncLoop;
  }, [syncLoop]);

  useEffect(() => {
    syncLoopRef.current = syncLoop;
    rafIdRef.current = requestAnimationFrame(() => syncLoopRef.current());

    // Immediately switch between foreground rAF and background PiP/timeout ticker on app switch or PiP toggle
    const wakeLoop = () => {
      cancelSyncLoopSchedules();
      syncLoopRef.current();
    };
    window.addEventListener('gatekeep-playback-visibility', wakeLoop);
    document.addEventListener('visibilitychange', wakeLoop);
    let prevMiniOpen = usePlayerStore.getState().isMiniOpen;
    let prevQueueRev = usePlayerStore.getState().queueRevision;
    const unsubStore = usePlayerStore.subscribe((state, prev) => {
      // React effects can be deferred while the WebView is backgrounded.
      if (!state.isPlaying && prev.isPlaying) {
        cancelActiveCrossfade();
        pauseAllAudioDecks();
      }
      if (state.isPlaying && !prev.isPlaying && playbackInBackground()) wakeLoop();
      if (state.isMiniOpen !== prevMiniOpen) {
        prevMiniOpen = state.isMiniOpen;
        wakeLoop();
      }
      if (state.queueRevision !== prevQueueRev) {
        prevQueueRev = state.queueRevision;
        lookaheadAbortRef.current?.abort();
        lookaheadAbortRef.current = null;
        getSharedFlowScheduler().invalidate(state.queueRevision, 'queue_revision_changed');
        const activeCf = crossfadeRef.current;
        // Appending behind the next track leaves the selected pair intact.
        if (activeCf && activeCf.plan.queueRevision !== state.queueRevision &&
          (state.currentTrack.id !== activeCf.outgoingTrackId ||
            resolveNextPreloadTrack(state.queue, state.queueIndex, state.repeatMode)?.id !== activeCf.incomingTrackId)) {
          cancelActiveCrossfade();
        }
      }
    });

    return () => {
      window.removeEventListener('gatekeep-playback-visibility', wakeLoop);
      document.removeEventListener('visibilitychange', wakeLoop);
      unsubStore();
      cancelSyncLoopSchedules();
    };
  }, [syncLoop, cancelSyncLoopSchedules, cancelActiveCrossfade, pauseAllAudioDecks]);

  // Resilient audio event listeners
  const handleEnded = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      const audio = e.currentTarget;
      if (!activeAudio || audio !== activeAudio) return;

      if (currentTrackIdRef.current !== usePlayerStore.getState().currentTrack.id) return;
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
        const sleep = usePlayerStore.getState();
        if (sleep.sleepTimer?.choice === 'end' || (!sleep.isPlaying && sleep.sleepGain === 0)) {
          usePlayerStore.setState({ isPlaying: false, isBuffering: false, sleepTimer: null, sleepGain: 0 });
          return;
        }
        if (!sleep.isPlaying) return;
        const cf = crossfadeRef.current;
        if (cf?.status === 'EXECUTING' && commitCrossfadeHandover(cf)) return;
        nextTrack();
      }
    },
    [nextTrack, commitCrossfadeHandover]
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

      const primarySrc = routedSrcRef.current || state.currentTrack.audioSrc || '';
      const isVault = isVaultTrackSource(qTrack?.provider, trackIdAtError, primarySrc);
      if (isVault) {
        const mediaErrCode = audio.error?.code;
        const reportVaultDiagnostic = (probeUrl: string | null | undefined) => {
          void (async () => {
            const detail = await diagnoseVaultStreamFailure(probeUrl, mediaErrCode);
            console.error('[AudioController] Vault stream diagnostic:', detail);
            const cur = usePlayerStore.getState();
            if (
              routeRequestIdRef.current === requestIdAtError &&
              cur.mode === 'demo' &&
              cur.currentTrack.id === trackIdAtError
            ) {
              cur.setIsBuffering(false);
              cur.setIsPlaying(false);
              cur.setPlaybackError(detail);
            }
          })();
        };

        if (!audiusFallbackTriedRef.current && usePlayerStore.getState().isPlaying) {
          audiusFallbackTriedRef.current = true;
          fallbackInFlightRef.current = true;
          state.setIsBuffering(true);
          void (async () => {
            try {
              const freshUrl = await refreshVaultSignedStreamUrl(trackIdAtError);
              const after = usePlayerStore.getState();
              if (
                routeRequestIdRef.current !== requestIdAtError ||
                after.mode !== 'demo' ||
                after.currentTrack.id !== trackIdAtError ||
                !after.isPlaying
              ) {
                return;
              }
              if (freshUrl && !audio.src.endsWith(freshUrl)) {
                await playRecovered(freshUrl, true);
                return;
              }
              after.setIsBuffering(false);
              after.setIsPlaying(false);
              after.setPlaybackError('Checking Vault stream…');
              reportVaultDiagnostic(freshUrl || primarySrc);
            } finally {
              if (routeRequestIdRef.current === requestIdAtError) {
                fallbackInFlightRef.current = false;
              }
            }
          })();
          return;
        }
        state.setIsBuffering(false);
        state.setIsPlaying(false);
        state.setPlaybackError('Checking Vault stream…');
        reportVaultDiagnostic(audio.currentSrc || primarySrc);
        return;
      }

      const isMonochromePrimary = primarySrc.startsWith('https://tracks.monochrome.st');
      // Guard dead Monochrome origins with NEXUS circuit breaker while retaining transient backoff contract
      const retryDelays = isMonochromePrimary
        ? (getNexusRuntime().healthMonitor.canAttempt('monochrome') ? [800, 1800, 3500] : [])
        : resumePos > 2
          ? [800]
          : [];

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
          void playRecovered(primarySrc, retryAttemptRef.current <= 2);
        }, delayMs);
        return true;
      };

      // Quick retry recovers cold TLS / transient 429 glitches automatically on first click
      if (retryAttemptRef.current < Math.min(2, retryDelays.length)) {
        if (schedulePrimaryRetry(retryAttemptRef.current)) return;
      }

      // Resolve alternate stream — fast compressed AAC first, then approved NEXUS providers
      if (!audiusFallbackTriedRef.current && state.currentTrack.title && qTrack?.provider !== 'audius' && qTrack?.provider !== 'demo') {
        audiusFallbackTriedRef.current = true;
        fallbackInFlightRef.current = true;
        state.setIsBuffering(true);
        void (async () => {
          try {
            let alt = await findAlternateStreamFallback(state.currentTrack, undefined, {
              bitrate: getPreferredCompressedBitrate(),
            });
            let nexusErrorMsg: string | undefined;
            if (!alt) {
              const trackForNexus = qTrack ?? {
                id: state.currentTrack.id,
                title: state.currentTrack.title,
                artist: state.currentTrack.artist,
                album: state.currentTrack.album,
                albumArt: state.currentTrack.albumArt,
                durationMs: state.durationMs || 0,
                palette: ['#18181b', '#27272a', '#3f3f46', '#52525b'] as [string, string, string, string],
                provider: state.currentTrack.id.startsWith('monochrome:') ? 'monochrome' : 'audius',
                audioSrc: state.currentTrack.audioSrc,
              };
              const nexusRes = await getNexusRuntime().resolver.resolvePlayableStream(trackForNexus);
              if (nexusRes.ok) {
                alt = { url: nexusRes.stream.streamUrl, expectedCORS: nexusRes.stream.requiresCORS };
              } else {
                nexusErrorMsg = nexusRes.message;
              }
            }
            const latest = usePlayerStore.getState();
            if (routeRequestIdRef.current !== requestIdAtError || latest.mode !== 'demo' || latest.currentTrack.id !== trackIdAtError) {
              return;
            }
            if (alt && latest.isPlaying) {
              compressedFallbackActiveRef.current = true;
              await playRecovered(alt.url, alt.expectedCORS);
              return;
            }
            if (retryAttemptRef.current < retryDelays.length && latest.isPlaying) {
              if (schedulePrimaryRetry(retryAttemptRef.current)) return;
            }
            latest.setIsBuffering(false);
            latest.setIsPlaying(false);
            latest.setPlaybackError(
              nexusErrorMsg || 'Audio stream is rate-limited or unavailable right now.'
            );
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

  // Preload the next track ONLY once the active track is safely buffered or near its end so bandwidth stays dedicated
  const scheduleNextTrackPreload = useCallback(() => {
    if (preloadScheduledForTrackRef.current) return;
    const active = getActiveAudio();
    if (active && Number.isFinite(active.duration) && active.duration > 0) {
      const { bufferedEndSec } = getBufferedAheadSec(active);
      const remainingSec = Math.max(0, active.duration - (active.currentTime || 0));
      const fullyBuffered = bufferedEndSec >= active.duration - 4;
      if (!fullyBuffered && remainingSec > PRELOAD_REMAINING_THRESHOLD_SEC) {
        return;
      }
    }
    preloadScheduledForTrackRef.current = true;
    if (preloadTimerRef.current) clearTimeout(preloadTimerRef.current);
    preloadTimerRef.current = setTimeout(() => {
      const state = usePlayerStore.getState();
      if (state.mode !== 'demo' || !state.isPlaying) return;
      const next = resolveNextPreloadTrack(state.queue, state.queueIndex, state.repeatMode);
      const nextSrc = next?.audioSrc || next?.stream?.streamUrl;
      // Avoid parallel full-file preloads against tracks.monochrome.st, which triggers 429 rate limits
      if (nextSrc?.startsWith('https://tracks.monochrome.st')) return;
      const el = preloadAudioRef.current;
      if (!el || !nextSrc || nextSrc === routedSrcRef.current || nextSrc === preloadedSrcRef.current) return;
      preloadedSrcRef.current = nextSrc;
      el.src = nextSrc;
    }, 1500);
  }, [getActiveAudio]);

  const resolveMidTrackRecovery = useCallback(
    async (trackId: string, requestId: number, resumePos: number, isProactiveLowBuffer: boolean) => {
      const latest = usePlayerStore.getState();
      if (
        routeRequestIdRef.current !== requestId ||
        latest.mode !== 'demo' ||
        latest.currentTrack.id !== trackId ||
        !latest.isPlaying ||
        fallbackInFlightRef.current ||
        seekTxRef.current.isSeeking
      ) {
        return;
      }

      const currentSrc = routedSrcRef.current || latest.currentTrack.audioSrc || '';
      const qTrack = latest.queue.find((t) => t.id === trackId);
      fallbackInFlightRef.current = true;
      if (!isProactiveLowBuffer) {
        latest.setIsBuffering(true);
      }

      try {
        // 1. If already on 320 kbps AAC and still stalling, step down to 160 kbps AAC (half bandwidth)
        if (currentSrc.includes('_320.mp4')) {
          const stepDownUrl = currentSrc.replace(/_320\.mp4$/, '_160.mp4');
          const livePos = getActiveAudio()?.currentTime || resumePos;
          await recoverStreamUrl(stepDownUrl, true, trackId, requestId, livePos);
          return;
        }

        // 2. Upgrade/failover giant FLAC or stalled external stream to compressed 320/160 kbps AAC (never hijack private Vault tracks)
        if (
          !compressedFallbackActiveRef.current &&
          latest.currentTrack.title &&
          !isVaultTrackSource(qTrack?.provider, trackId, currentSrc) &&
          qTrack?.provider !== 'audius' &&
          qTrack?.provider !== 'demo'
        ) {
          compressedFallbackActiveRef.current = true;
          audiusFallbackTriedRef.current = true;
          const alt = await findAlternateStreamFallback(latest.currentTrack, undefined, {
            bitrate: getPreferredCompressedBitrate(),
          });
          const after = usePlayerStore.getState();
          if (
            routeRequestIdRef.current !== requestId ||
            after.mode !== 'demo' ||
            after.currentTrack.id !== trackId ||
            !after.isPlaying
          ) {
            return;
          }
          if (alt) {
            if (isProactiveLowBuffer && typeof fetch !== 'undefined' && alt.expectedCORS) {
              // Warm MP4 header/moov atom in HTTP cache while current buffer keeps playing
              await fetch(alt.url, { headers: { Range: 'bytes=0-262143' } }).catch(() => {});
            }
            const livePos = getActiveAudio()?.currentTime || resumePos;
            await recoverStreamUrl(alt.url, alt.expectedCORS, trackId, requestId, livePos);
            return;
          }
        }

        if (isProactiveLowBuffer) return;

        // 3. Try remaining explicit fallback mirrors (e.g. Unreleased Vault hosts)
        const fallbacks = qTrack?.stream?.fallbackUrls;
        if (fallbacks && fallbackIdxRef.current < fallbacks.length) {
          const nextUrl = fallbacks[fallbackIdxRef.current++];
          const livePos = getActiveAudio()?.currentTime || resumePos;
          await recoverStreamUrl(nextUrl, false, trackId, requestId, livePos);
          return;
        }

        // 4. Re-anchor a stalled Range socket (e.g. Vault / Google Drive) cleanly from currentTime
        if (currentSrc && midReconnectCountRef.current < 2) {
          midReconnectCountRef.current += 1;
          const active = getActiveAudio();
          const livePos = active?.currentTime || resumePos;
          const keepCors = active !== nativeAudioRef.current;
          await recoverStreamUrl(currentSrc, keepCors, trackId, requestId, livePos);
        }
      } finally {
        if (routeRequestIdRef.current === requestId) {
          fallbackInFlightRef.current = false;
          const active = getActiveAudio();
          if (active && !active.paused && active.readyState >= 3) {
            usePlayerStore.getState().setIsBuffering(false);
          }
        }
      }
    },
    [getActiveAudio, recoverStreamUrl]
  );

  const armMidTrackStallWatchdog = useCallback(
    (audio: HTMLAudioElement, trackId: string, requestId: number) => {
      if (midStallWatchdogRef.current || fallbackInFlightRef.current || seekTxRef.current.isSeeking) return;
      const timeAtArm = audio.currentTime || 0;
      if (timeAtArm < 0.35) return;

      midStallCountRef.current += 1;
      const delayMs = midStallCountRef.current >= 2 ? 450 : MID_STALL_WATCHDOG_MS;

      midStallWatchdogRef.current = setTimeout(() => {
        midStallWatchdogRef.current = null;
        const latest = usePlayerStore.getState();
        const active = getActiveAudio();
        if (
          !active ||
          routeRequestIdRef.current !== requestId ||
          latest.mode !== 'demo' ||
          latest.currentTrack.id !== trackId ||
          !latest.isPlaying ||
          seekTxRef.current.isSeeking
        ) {
          return;
        }
        const progressed = (active.currentTime || 0) - timeAtArm >= 0.35;
        if (progressed && active.readyState >= 3) return;
        void resolveMidTrackRecovery(trackId, requestId, active.currentTime || timeAtArm, false);
      }, delayMs);
    },
    [getActiveAudio, resolveMidTrackRecovery]
  );

  const maybeUpgradeLowBuffer = useCallback(
    (audio: HTMLAudioElement) => {
      const src = routedSrcRef.current;
      if (
        !src.startsWith('https://tracks.monochrome.st') ||
        lowBufferUpgradeTriedRef.current ||
        compressedFallbackActiveRef.current ||
        fallbackInFlightRef.current ||
        audio.currentTime < 3 ||
        !Number.isFinite(audio.duration) ||
        audio.duration <= 0 ||
        audio.duration - audio.currentTime <= 12
      ) {
        return;
      }
      const { aheadSec } = getBufferedAheadSec(audio);
      if (aheadSec < LOW_BUFFER_AHEAD_SEC) {
        lowBufferUpgradeTriedRef.current = true;
        const trackId = currentTrackIdRef.current;
        if (trackId) {
          void resolveMidTrackRecovery(trackId, routeRequestIdRef.current, audio.currentTime, true);
        }
      }
    },
    [resolveMidTrackRecovery]
  );

  const handleProgress = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const audio = e.currentTarget;
      const activeAudio = getActiveAudio();
      if (!activeAudio || audio !== activeAudio || seekTxRef.current.isSeeking) return;
      scheduleNextTrackPreload();
      maybeUpgradeLowBuffer(audio);
    },
    [getActiveAudio, scheduleNextTrackPreload, maybeUpgradeLowBuffer]
  );

  const handleMetadata = useCallback((event: React.SyntheticEvent<HTMLAudioElement>) => {
    const audio = event.currentTarget;
    const state = usePlayerStore.getState();
    if (audio === getActiveAudio() && pendingResumeSecRef.current > 0.5) {
      audio.currentTime = pendingResumeSecRef.current;
      pendingResumeSecRef.current = 0;
    }
    if (state.mode === 'demo' && audio === getActiveAudio() &&
        (!state.currentTrack.durationMs || isVaultTrackSource(undefined, state.currentTrack.id, routedSrcRef.current)) &&
        Number.isFinite(audio.duration) && audio.duration > 0) {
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

      const timeMs = Math.round(audio.currentTime * 1000);
      if (Math.abs(timeMs - lastSyncTimeMsRef.current) >= 200) {
        lastSyncTimeMsRef.current = timeMs;
        const store = usePlayerStore.getState();
        store.setCurrentTimeMs(timeMs);
        if (
          store.isBuffering &&
          audio.readyState >= 3 &&
          !fallbackInFlightRef.current &&
          !isRoutingRef.current &&
          !seekTxRef.current.isSeeking
        ) {
          store.setIsBuffering(false);
        }
        if (midStallWatchdogRef.current && audio.readyState >= 3) {
          clearTimeout(midStallWatchdogRef.current);
          midStallWatchdogRef.current = null;
        }
        scheduleNextTrackPreload();
        maybeUpgradeLowBuffer(audio);
      }
    },
    [scheduleNextTrackPreload, maybeUpgradeLowBuffer]
  );

  const handleWaiting = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const audio = e.currentTarget;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (audio !== activeAudio) return;

      if (audio.readyState < 3) {
        usePlayerStore.getState().setIsBuffering(true);
      }
      if (hasProgressedRef.current && audio.currentTime >= 0.35 && currentTrackIdRef.current) {
        armMidTrackStallWatchdog(audio, currentTrackIdRef.current, routeRequestIdRef.current);
      }
      // Resilient buffer recovery: if stream underruns, resume when buffer recovers
      setTimeout(() => {
        const state = usePlayerStore.getState();
        if (state.mode === 'demo' && state.isPlaying && audio.readyState >= 2) {
          if (audio.paused) audio.play().catch(() => {});
          else if (audio.readyState >= 3 && !fallbackInFlightRef.current) state.setIsBuffering(false);
        }
      }, 1000);
    },
    [armMidTrackStallWatchdog]
  );

  const handleCanPlay = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const audio = e.currentTarget;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (audio !== activeAudio) return;
      if (seekTxRef.current.isSeeking) return;

      const state = usePlayerStore.getState();
      if (
        state.isBuffering &&
        !fallbackInFlightRef.current &&
        !isRoutingRef.current &&
        (audio.readyState >= 3 || hasProgressedRef.current || !state.isPlaying)
      ) {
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
    if (!usePlayerStore.getState().isPlaying) {
      e.currentTarget.pause();
      return;
    }
    retryAttemptRef.current = 0;
    audiusFallbackTriedRef.current = false;
    fallbackInFlightRef.current = false;
    if (midStallWatchdogRef.current) {
      clearTimeout(midStallWatchdogRef.current);
      midStallWatchdogRef.current = null;
    }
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

  const handleAudioPause = useCallback((e: React.SyntheticEvent<HTMLAudioElement>) => {
    // Keep buffering indicator visible across retry/fallback reloads
    if (retryTimerRef.current || isRoutingRef.current || fallbackInFlightRef.current) return;
    const audio = e.currentTarget;
    const state = usePlayerStore.getState();
    if (audio !== getActiveAudio() || !audio.paused || audio.ended || audio.error ||
        audio.seeking || seekTxRef.current.isSeeking || !audio.currentSrc ||
        state.currentTrack.id !== currentTrackIdRef.current || state.mode !== 'demo') return;
    usePlayerStore.setState({ isPlaying: false, isBuffering: false });
  }, [getActiveAudio]);

  const handleSeeked = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const audio = e.currentTarget;
      const soundCore = getSharedSoundCore();
      const activeAudio = soundCore.getActiveElement() ?? dspAudioRef.current;
      if (audio !== activeAudio) return;
      if (seekTxRef.current.isSeeking) return;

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
        onStalled={handleWaiting}
        onProgress={handleProgress}
        onTimeUpdate={handleTimeUpdate}
        onPlaying={handleAudioPlaying}
        onPause={handleAudioPause}
        onCanPlay={handleCanPlay}
        onCanPlayThrough={handleCanPlay}
      />
      <audio
        ref={deck2AudioRef}
        onLoadedMetadata={handleMetadata}
        preload="auto"
        crossOrigin="anonymous"
        onEnded={handleEnded}
        onError={handleError}
        onSeeked={handleSeeked}
        onWaiting={handleWaiting}
        onStalled={handleWaiting}
        onProgress={handleProgress}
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
        onStalled={handleWaiting}
        onProgress={handleProgress}
        onTimeUpdate={handleTimeUpdate}
        onPlaying={handleAudioPlaying}
        onPause={handleAudioPause}
        onCanPlay={handleCanPlay}
        onCanPlayThrough={handleCanPlay}
      />
      <audio
        ref={preloadAudioRef}
        preload="metadata"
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
