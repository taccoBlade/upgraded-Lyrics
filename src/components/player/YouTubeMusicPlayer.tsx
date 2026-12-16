'use client';

import { useCallback, useEffect, useRef } from 'react';
import type Hls from 'hls.js';
import { getSharedFrameBus, clampDeltaTime, RUNTIME_CONSTANTS, ThrottledReactBridge } from '@/engine/runtime';
import { playbackInBackground } from '@/lib/playbackVisibility';
import { getSharedSoundCore } from '@/engine/sound';
import { registerSoundCore } from '@/lib/audioAnalysis';
import { SyncCore } from '@/engine/sync';
import {
  DEFAULT_FLOW_PRESET,
  DjPlanningClock,
  TransitionStateMachine,
  computeSmartDjTransition,
  evaluateStrategyDspFrame,
  type DeckDspFrame,
  type DjAudioCueData,
  getCachedTrackAudioCues,
  getSharedFlowScheduler,
  registerSessionAnalysisStatusUpdater,
  registerSessionStreamUrl,
  scheduleSessionLookahead,
  type DjMixPresetId,
  type DjTransitionBars,
  type DjTrackInput,
  type DjTransitionSummary,
  type TransitionPlan,
} from '@/engine/flow';
import {
  findAlternateStreamFallback,
  findExactJioSaavnFallback,
  resolveNextPreloadTrack,
} from '@/engine/catalog/streamFallback';
import { isFeatureEntitledForCurrentIdentity } from '@/lib/account/entitlements';
import { musicRequestHeaders } from '@/lib/account/client';
import { alignYouTubeStreamWithAudioAnalysis } from '@/lib/audioSyncAligner';
import { youtubeVideoId } from '@/lib/youtubeMusic';
import { usePlayerStore } from '@/stores/usePlayerStore';

type YouTubeWindow = Window & { YT?: typeof YT; onYouTubeIframeAPIReady?: () => void };
type DeckSlot = 'A' | 'B';
type DeckTransport = 'none' | 'audio' | 'hls' | 'yt-embed';
type AudioOrigin = 'youtube' | 'studio';

interface DeckRuntime {
  slot: DeckSlot;
  videoId: string;
  trackId: string;
  origin: AudioOrigin;
  transport: DeckTransport;
  streamUrl?: string;
  hls?: Hls;
  ytPlayer?: YT.Player;
  ytReady: boolean;
  lastVolume?: number;
  lastMuted?: boolean;
  ytPlaying: boolean;
  ytBuffering: boolean;
  cuedStartSec: number;
  controller?: AbortController;
  started: boolean;
  failed: boolean;
  hasPlayed: boolean;
  loadSeq: number;
}

interface CrossfadeRuntime {
  status: 'PREPARING' | 'ARMED' | 'WAITING_STANDBY_START' | 'EXECUTING' | 'FAILED';
  outgoingSlot: DeckSlot;
  incomingSlot: DeckSlot;
  outgoingTrackId: string;
  incomingTrackId: string;
  incomingVideoId: string;
  startTimeMs: number;
  waitStartWallMs: number;
  durationMs: number;
  outgoingCues?: DjAudioCueData;
  incomingCues?: DjAudioCueData;
  requestedPreset: DjMixPresetId;
  requestedBars: DjTransitionBars;
  requestedSmartSkip: boolean;
  cueOutMs: number;
  cueInMs: number;
  rateIncoming: number;
  outgoingTrack: DjTrackInput;
  incomingTrack: DjTrackInput;
  summary: DjTransitionSummary;
  plan: TransitionPlan;
}

function evaluateDeckMix(cf: CrossfadeRuntime, progress: number) {
  return evaluateStrategyDspFrame(cf.plan.strategy, progress, {
    initialRateIncoming: cf.rateIncoming,
    headroomDb: cf.plan.headroomDb,
    durationMs: cf.durationMs,
    outgoingBpm: cf.summary.outgoingBpm,
    beatOffsetMs: cf.summary.beatOffsetMs === undefined ? undefined :
      cf.summary.beatOffsetMs + cf.cueOutMs - cf.startTimeMs,
  });
}

const silence = { bass: 0, mid: 0, treble: 0, overall: 0, analysisAvailable: false } as const;
const VARIANT_EDIT_RE = /\b(live|unplugged|acoustic|remix|mashup|cover|karaoke|slowed|reverb|lofi|8d|sped\s*up)\b/i;

let ytApiPromise: Promise<typeof YT> | undefined;
let ytStreamBlockedUntilMs = 0;

function loadYouTubeIframeApi(): Promise<typeof YT> {
  const win = window as YouTubeWindow;
  if (win.YT?.Player) return Promise.resolve(win.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise<typeof YT>((resolve, reject) => {
    const script = document.createElement('script');
    const previous = win.onYouTubeIframeAPIReady;
    const fail = () => {
      clearTimeout(timer);
      win.onYouTubeIframeAPIReady = previous;
      script.remove();
      ytApiPromise = undefined;
      reject(new Error('Could not load the YouTube player.'));
    };
    const timer = window.setTimeout(fail, 15000);
    win.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      win.onYouTubeIframeAPIReady = previous;
      resolve(win.YT!);
      previous?.();
    };
    script.onerror = fail;
    script.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

async function supportsDirectAudio(source: string, signal: AbortSignal): Promise<boolean> {
  async function probe(range: string) {
    const response = await fetch(source, { headers: { Range: range }, signal, cache: 'no-store' });
    await response.body?.cancel();
    if (response.status >= 500) {
      ytStreamBlockedUntilMs = Date.now() + 60_000;
    }
    return response.status === 206 ? response.headers.get('content-range') : null;
  }
  const first = await probe('bytes=0-0');
  const size = Number(first?.match(/^bytes 0-0\/(\d+)$/)?.[1]);
  if (!Number.isSafeInteger(size) || size < 1) return false;
  const last = size - 1;
  return last === 0 || (await probe(`bytes=${last}-${last}`)) === `bytes ${last}-${last}/${size}`;
}

function resolveAutonomousSettings(state: {
  flowPreset: DjMixPresetId;
  flowBars: DjTransitionBars;
  flowSmartSkip: boolean;
}) {
  const isOwnerStudio = isFeatureEntitledForCurrentIdentity('djFlowConsole');
  return {
    effPreset: (isOwnerStudio ? state.flowPreset : 'auto') as DjMixPresetId,
    effBars: (isOwnerStudio ? state.flowBars : 'auto') as DjTransitionBars,
    effSmartSkip: isOwnerStudio ? state.flowSmartSkip : true,
  };
}

function resolveCrossfadeMs(trackDurationMs: number, plannedMs: number): number {
  if (!Number.isFinite(trackDurationMs) || trackDurationMs < 12_000) return 0;
  if (trackDurationMs >= DEFAULT_FLOW_PRESET.minTrackDurationForCrossfadeMs) {
    return Math.min(DEFAULT_FLOW_PRESET.maxCrossfadeMs, Math.max(2500, plannedMs || DEFAULT_FLOW_PRESET.defaultCrossfadeMs));
  }
  return Math.min(4500, Math.max(2000, Math.round(trackDurationMs * 0.22)));
}

function makeEmptyDeck(slot: DeckSlot): DeckRuntime {
  return {
    slot,
    videoId: '',
    trackId: '',
    origin: 'youtube',
    transport: 'none',
    ytReady: false,
    ytPlaying: false,
    ytBuffering: false,
    cuedStartSec: 0,
    started: false,
    failed: false,
    hasPlayed: false,
    loadSeq: 0,
  };
}

function setPreservesPitch(audio: HTMLAudioElement): void {
  const media = audio as HTMLAudioElement & { mozPreservesPitch?: boolean; webkitPreservesPitch?: boolean };
  if ('preservesPitch' in media) media.preservesPitch = true;
  if (typeof media.webkitPreservesPitch === 'boolean') media.webkitPreservesPitch = true;
  if (typeof media.mozPreservesPitch === 'boolean') media.mozPreservesPitch = true;
}

/**
 * Persistent Dual-Deck YouTube + Audio DJ Mixing Player.
 * Never remounted between consecutive `ytmusic:` tracks so Deck A & Deck B execute smooth
 * equal-power / bass-swap / filter-sweep DJ transitions and autonomous audio lyric alignment.
 */
export function YouTubeMusicPlayer({ videoId }: { videoId: string }) {
  const audioARef = useRef<HTMLAudioElement | null>(null);
  const audioBRef = useRef<HTMLAudioElement | null>(null);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);
  const keepaliveAudioRef = useRef<HTMLAudioElement | null>(null);
  const keepaliveUrlRef = useRef<string | null>(null);
  const ytHostARef = useRef<HTMLDivElement | null>(null);
  const ytHostBRef = useRef<HTMLDivElement | null>(null);

  const decksRef = useRef<Record<DeckSlot, DeckRuntime>>({
    A: makeEmptyDeck('A'),
    B: makeEmptyDeck('B'),
  });
  const activeSlotRef = useRef<DeckSlot>('A');
  const flowFsmRef = useRef<TransitionStateMachine>(new TransitionStateMachine());
  const crossfadeRef = useRef<CrossfadeRuntime | null>(null);
  const disposedRef = useRef(false);

  const rafRef = useRef<number | null>(null);
  const bgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaReclaimTimersRef = useRef<number[]>([]);

  const clearMediaReclaimTimers = useCallback(() => {
    for (const tid of mediaReclaimTimersRef.current) {
      window.clearTimeout(tid);
    }
    mediaReclaimTimersRef.current = [];
  }, []);

  const ensureSubAudibleKeepaliveSrc = useCallback((keepalive: HTMLAudioElement) => {
    if (keepalive.dataset.subAudibleReady === '1' && keepalive.src) return;
    if (typeof URL === 'undefined' || typeof Blob === 'undefined') return;
    const sampleRate = 8000;
    const numSamples = 8000;
    const buf = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buf);
    const writeStr = (offset: number, s: string) => {
      for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);
    // Physically inaudible 22 Hz non-zero signal so Chromium keeps parent MediaSession alive over child YT iframes.
    for (let i = 0; i < numSamples; i++) {
      view.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 22 * i) / sampleRate) * 6), true);
    }
    if (keepaliveUrlRef.current) {
      URL.revokeObjectURL(keepaliveUrlRef.current);
    }
    keepaliveUrlRef.current = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    keepalive.src = keepaliveUrlRef.current;
    keepalive.dataset.subAudibleReady = '1';
  }, []);

  const reclaimParentMediaSession = useCallback(() => {
    clearMediaReclaimTimers();
    const keepalive = keepaliveAudioRef.current;
    if (!keepalive || typeof window === 'undefined') return;
    ensureSubAudibleKeepaliveSrc(keepalive);
    keepalive.loop = true;
    keepalive.volume = 0.025;
    keepalive.muted = false;

    const dispatchReclaim = () => {
      window.dispatchEvent(new CustomEvent('gatekeep-mediasession-reclaim'));
    };
    dispatchReclaim();

    // Bounce parent keepalive shortly after YT iframe starts playing so Android Brave hands lock-screen focus back to GATEKEEP.
    const bounceAt = (delayMs: number) => {
      const tid = window.setTimeout(() => {
        const deck = decksRef.current[activeSlotRef.current];
        const ka = keepaliveAudioRef.current;
        if (!ka || !usePlayerStore.getState().isPlaying || deck.transport !== 'yt-embed') return;
        if (!ka.paused) ka.pause();
        const resumeTid = window.setTimeout(() => {
          if (!usePlayerStore.getState().isPlaying || decksRef.current[activeSlotRef.current].transport !== 'yt-embed') return;
          void ka.play().catch(() => {});
          dispatchReclaim();
        }, 45);
        mediaReclaimTimersRef.current.push(resumeTid);
      }, delayMs);
      mediaReclaimTimersRef.current.push(tid);
    };

    bounceAt(140);
    bounceAt(950);
  }, [clearMediaReclaimTimers, ensureSubAudibleKeepaliveSrc]);
  const syncCoreRef = useRef(new SyncCore());
  const bridgeRef = useRef(new ThrottledReactBridge(RUNTIME_CONSTANTS.REACT_BRIDGE_INTERVAL_MS));
  const frameIndexRef = useRef(0);
  const planningClock = useRef(new DjPlanningClock());
  const clockMsRef = useRef(0);
  const lastTickMsRef = useRef(0);
  const trackRetryAttemptRef = useRef(0);

  const getDeckAudio = useCallback((slot: DeckSlot): HTMLAudioElement | null => {
    return slot === 'A' ? audioARef.current : audioBRef.current;
  }, []);

  const getYtHost = useCallback((slot: DeckSlot): HTMLDivElement | null => {
    return slot === 'A' ? ytHostARef.current : ytHostBRef.current;
  }, []);

  const ensureSoundCoreReady = useCallback(async () => {
    const a = audioARef.current;
    const b = audioBRef.current;
    const n = nativeAudioRef.current;
    if (!a || !b || !n) return null;

    const core = getSharedSoundCore();
    if (!core.state.isInitialized) {
      await core.initialize(a, n, undefined, b);
      const st = usePlayerStore.getState();
      for (let i = 0; i < 10; i++) core.setBandGain(i, st.eqBandsDb[i] ?? 0);
      core.setPreampGain(st.preampGainDb);
      core.setStereoBalance(st.stereoBalance);
      core.setMono(st.isMono);
      core.setMasterVolume(st.isMuted ? 0 : st.volume * st.sleepGain);
    }
    return core;
  }, []);

  const applyDeckMixFrame = useCallback((slot: DeckSlot, frame: Pick<DeckDspFrame, 'gain'> & Partial<DeckDspFrame>) => {
    const { gain } = frame;
    const deck = decksRef.current[slot];
    const st = usePlayerStore.getState();
    const masterVol = st.isMuted ? 0 : st.volume * st.sleepGain;
    const safeGain = Math.max(0, Math.min(1, Number.isFinite(gain) ? gain : 1));

    if (deck.transport === 'yt-embed' && deck.ytPlayer && deck.ytReady) {
      try {
        const volume = Math.round(safeGain * masterVol * 100);
        if (deck.lastVolume !== volume) {
          deck.ytPlayer.setVolume(volume);
          deck.lastVolume = volume;
        }
        if (deck.lastMuted !== st.isMuted) {
          if (st.isMuted) deck.ytPlayer.mute();
          else deck.ytPlayer.unMute();
          deck.lastMuted = st.isMuted;
        }
      } catch {}
    } else if (deck.transport === 'audio' || deck.transport === 'hls') {
      const core = getSharedSoundCore();
      if (core.state.isInitialized) {
        core.setDeckDjState(slot, { ...frame, gain: safeGain });
      }
      const el = getDeckAudio(slot);
      if (el) {
        el.volume = core.state.isInitialized && core.state.analysisAvailable ? 1.0 : safeGain * masterVol;
        el.muted = st.isMuted;
      }
    }
  }, [getDeckAudio]);

  const stopAndClearDeck = useCallback((slot: DeckSlot) => {
    const deck = decksRef.current[slot];
    deck.loadSeq += 1;
    deck.controller?.abort();
    deck.controller = undefined;
    deck.started = false;
    deck.failed = false;
    deck.hasPlayed = false;
    deck.ytPlaying = false;
    deck.ytBuffering = false;
    deck.cuedStartSec = 0;
    deck.videoId = '';
    deck.trackId = '';
    deck.streamUrl = undefined;
    deck.lastVolume = undefined;
    deck.lastMuted = undefined;

    if (deck.hls) {
      deck.hls.destroy();
      deck.hls = undefined;
    }

    const audio = getDeckAudio(slot);
    if (audio) {
      audio.pause();
      audio.playbackRate = 1;
      if (typeof audio.removeAttribute === 'function') {
        audio.removeAttribute('src');
        if (typeof audio.load === 'function') audio.load();
      } else {
        audio.src = '';
      }
    }

    if (deck.ytPlayer && deck.ytReady) {
      try {
        deck.ytPlayer.pauseVideo();
        deck.ytPlayer.setVolume(0);
      } catch {}
    }
    deck.transport = 'none';
  }, [getDeckAudio]);

  const syncKeepaliveAudio = useCallback((shouldRun: boolean) => {
    if (!shouldRun) clearMediaReclaimTimers();
    const keepalive = keepaliveAudioRef.current;
    if (!keepalive) return;
    if (!shouldRun) {
      if (!keepalive.paused) keepalive.pause();
      return;
    }
    if (!keepaliveUrlRef.current && typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
      // 0.25s silent mono PCM WAV keeps top-level document MediaSession active in mobile Brave during cross-origin YT embeds.
      const samples = 2000;
      const dataSize = samples * 2;
      const buf = new ArrayBuffer(44 + dataSize);
      const view = new DataView(buf);
      const writeStr = (off: number, s: string) => {
        for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
      };
      writeStr(0, 'RIFF');
      view.setUint32(4, 36 + dataSize, true);
      writeStr(8, 'WAVE');
      writeStr(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, 8000, true);
      view.setUint32(28, 16000, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, 'data');
      view.setUint32(40, dataSize, true);
      keepaliveUrlRef.current = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
      keepalive.src = keepaliveUrlRef.current;
    }
    ensureSubAudibleKeepaliveSrc(keepalive);
    keepalive.loop = true;
    keepalive.volume = 0.025;
    keepalive.muted = false;
    if (keepalive.paused && keepalive.src) {
      void keepalive.play().catch(() => {});
    }
  }, [clearMediaReclaimTimers, ensureSubAudibleKeepaliveSrc]);

  const syncDeckOwnershipToStore = useCallback((slot: DeckSlot) => {
    const deck = decksRef.current[slot];
    const core = getSharedSoundCore();
    const store = usePlayerStore.getState();

    if (deck.transport === 'yt-embed') {
      registerSoundCore(null);
      store.setAudioAnalysisStatus(false, 'UNSUPPORTED');
      if (core.state.isInitialized) {
        core.setDeckGains(slot === 'A' ? 1 : 0, slot === 'B' ? 1 : 0);
        core.resetDeckDjFilters();
      }
      usePlayerStore.setState({ youtubeFallbackTrackId: deck.trackId || null });
      syncKeepaliveAudio(store.isPlaying);
    } else if (deck.transport === 'audio' || deck.transport === 'hls') {
      syncKeepaliveAudio(false);
      if (core.state.isInitialized) {
        core.setActiveDspSlot(slot);
        core.setDeckGains(slot === 'A' ? 1 : 0, slot === 'B' ? 1 : 0);
        core.resetDeckDjFilters();
        registerSoundCore(core);
        store.setAudioAnalysisStatus(core.state.analysisAvailable, core.state.degradationReason);
      }
      if (store.youtubeFallbackTrackId) {
        usePlayerStore.setState({ youtubeFallbackTrackId: null });
      }
    }

    if (deck.trackId && store.currentTrack.id === deck.trackId) {
      store.applyAutonomousAudioAlignment(deck.origin);
    }
  }, [syncKeepaliveAudio]);

  const cancelActiveCrossfade = useCallback(() => {
    const cf = crossfadeRef.current;
    if (!cf) return;
    crossfadeRef.current = null;
    flowFsmRef.current.cancel('pause');
    flowFsmRef.current.resetToIdle();
    const activeSlot = activeSlotRef.current;
    applyDeckMixFrame(activeSlot, { gain: 1 });
    const standbySlot: DeckSlot = activeSlot === 'A' ? 'B' : 'A';
    stopAndClearDeck(standbySlot);
    const core = getSharedSoundCore();
    if (core.state.isInitialized) core.resetDeckDjFilters();
    usePlayerStore.getState().setFlowLiveTelemetry({ status: 'IDLE', progress: 0, plan: null });
  }, [applyDeckMixFrame, stopAndClearDeck]);

  const getDeckCurrentTimeMs = useCallback((slot: DeckSlot): number => {
    const deck = decksRef.current[slot];
    if (!deck.started) return 0;
    if (deck.transport === 'yt-embed' && deck.ytPlayer && deck.ytReady) {
      try {
        return Math.max(0, Math.round((deck.ytPlayer.getCurrentTime() || 0) * 1000));
      } catch {
        return 0;
      }
    }
    const audio = getDeckAudio(slot);
    if (audio && audio.readyState >= 1) {
      return Math.max(0, Math.round((audio.currentTime || 0) * 1000));
    }
    return 0;
  }, [getDeckAudio]);

  const getDeckDurationMs = useCallback((slot: DeckSlot): number => {
    const deck = decksRef.current[slot];
    if (deck.transport === 'yt-embed' && deck.ytPlayer && deck.ytReady) {
      try {
        const d = deck.ytPlayer.getDuration();
        return Number.isFinite(d) && d > 0 ? Math.round(d * 1000) : 0;
      } catch {
        return 0;
      }
    }
    const audio = getDeckAudio(slot);
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      return Math.round(audio.duration * 1000);
    }
    return 0;
  }, [getDeckAudio]);

  const isDeckPlayingNow = useCallback((slot: DeckSlot): boolean => {
    const deck = decksRef.current[slot];
    if (!deck.started) return false;
    if (deck.transport === 'yt-embed') return deck.ytPlaying;
    const audio = getDeckAudio(slot);
    return Boolean(audio && !audio.paused && audio.readyState >= 2);
  }, [getDeckAudio]);

  const playDeck = useCallback((slot: DeckSlot, suppressAutoplayBlock = false) => {
    const deck = decksRef.current[slot];
    if (!deck.started || deck.failed || !usePlayerStore.getState().isPlaying) return;
    if (deck.transport === 'yt-embed' && deck.ytPlayer && deck.ytReady) {
      syncKeepaliveAudio(activeSlotRef.current === slot || !suppressAutoplayBlock);
      try {
        deck.ytPlayer.playVideo();
      } catch {}
      return;
    }
    const audio = getDeckAudio(slot);
    if (!audio) return;
    if (activeSlotRef.current === slot) syncKeepaliveAudio(false);
    const core = getSharedSoundCore();
    if (core.state.isInitialized) {
      void core.resumeContext().catch(() => {});
    }
    void audio.play().catch((err) => {
      if (disposedRef.current || activeSlotRef.current !== slot) return;
      if (err?.name === 'NotAllowedError' && !suppressAutoplayBlock) {
        usePlayerStore.setState({ isPlaying: false, isBuffering: false, isAutoplayBlocked: true });
      }
    });
  }, [getDeckAudio]);

  const pauseDeck = useCallback((slot: DeckSlot) => {
    const deck = decksRef.current[slot];
    if (activeSlotRef.current === slot) syncKeepaliveAudio(false);
    if (deck.transport === 'yt-embed' && deck.ytPlayer && deck.ytReady) {
      try {
        deck.ytPlayer.pauseVideo();
      } catch {}
      return;
    }
    const audio = getDeckAudio(slot);
    if (audio && !audio.paused) audio.pause();
  }, [getDeckAudio, syncKeepaliveAudio]);

  const seekDeckSec = useCallback((slot: DeckSlot, sec: number) => {
    const deck = decksRef.current[slot];
    const safeSec = Math.max(0, sec);
    if (deck.transport === 'yt-embed' && deck.ytPlayer && deck.ytReady) {
      try {
        deck.ytPlayer.seekTo(safeSec, true);
      } catch {}
      return;
    }
    const audio = getDeckAudio(slot);
    if (audio && audio.readyState >= 1) {
      try {
        if (Math.abs((audio.currentTime || 0) - safeSec) > 0.15) audio.currentTime = safeSec;
      } catch {}
    }
  }, [getDeckAudio]);

  const commitCrossfadeHandoverRef = useRef<(cf: CrossfadeRuntime) => boolean>(() => false);
  const loadDeckRef = useRef<(
    slot: DeckSlot,
    track: { videoId: string; title: string; artist: string; durationMs: number },
    opts: { isForeground: boolean; startSec: number; autoplay: boolean; initialGain: number; rate?: number; preferYtEmbed?: boolean }
  ) => Promise<void>>(async () => {});

  const handleForegroundEnded = useCallback((slot: DeckSlot) => {
    if (disposedRef.current || activeSlotRef.current !== slot) return;
    const sleep = usePlayerStore.getState();
    if (decksRef.current[slot].trackId !== sleep.currentTrack.id) return;
    if (sleep.sleepTimer?.choice === 'end' || (!sleep.isPlaying && sleep.sleepGain === 0)) {
      cancelActiveCrossfade();
      usePlayerStore.setState({ isPlaying: false, isBuffering: false, sleepTimer: null, sleepGain: 0 });
      return;
    }
    if (!sleep.isPlaying) return;
    const cf = crossfadeRef.current;
    if (
      cf &&
      cf.outgoingSlot === slot &&
      (cf.status === 'EXECUTING' || cf.status === 'WAITING_STANDBY_START') &&
      decksRef.current[cf.incomingSlot].started &&
      !decksRef.current[cf.incomingSlot].failed
    ) {
      if (!isDeckPlayingNow(cf.incomingSlot)) playDeck(cf.incomingSlot, true);
      if (commitCrossfadeHandoverRef.current(cf)) return;
    }
    if (cf && cf.outgoingSlot === slot) cancelActiveCrossfade();

    const s = usePlayerStore.getState();
    if (s.repeatMode === 'track' || (s.repeatMode === 'queue' && s.queue.length === 1)) {
      seekDeckSec(slot, 0);
      playDeck(slot);
    } else if (s.queueIndex + 1 < s.queue.length || s.repeatMode === 'queue') {
      s.nextTrack();
    } else {
      usePlayerStore.setState({ isPlaying: false, isBuffering: false });
    }
  }, [cancelActiveCrossfade, isDeckPlayingNow, playDeck, seekDeckSec]);

  const mountOrCueYtEmbedDeck = useCallback(async (
    slot: DeckSlot,
    vid: string,
    loadSeq: number,
    opts: { isForeground: boolean; startSec: number; autoplay: boolean; initialGain: number },
    signal: AbortSignal
  ) => {
    const api = await loadYouTubeIframeApi();
    if (signal.aborted || disposedRef.current || decksRef.current[slot].loadSeq !== loadSeq) return;

    const deck = decksRef.current[slot];
    deck.transport = 'yt-embed';
    deck.origin = 'youtube';

    const updateYtVol = () => {
      const cf = crossfadeRef.current;
      const isIdleActive = activeSlotRef.current === slot && (!cf || cf.status !== 'EXECUTING');
      const g = isIdleActive ? 1 : opts.initialGain;
      const st = usePlayerStore.getState();
      if (deck.ytPlayer) {
        try {
          deck.ytPlayer.setVolume(Math.round(g * (st.isMuted ? 0 : st.volume * st.sleepGain) * 100));
          if (st.isMuted) deck.ytPlayer.mute();
          else deck.ytPlayer.unMute();
        } catch {}
      }
    };

    if (deck.ytPlayer && deck.ytReady) {
      deck.started = true;
      deck.cuedStartSec = Math.max(0, Math.floor(opts.startSec));
      updateYtVol();
      if (opts.autoplay) {
        deck.ytPlayer.loadVideoById({ videoId: vid, startSeconds: Math.max(0, opts.startSec) });
      } else {
        deck.ytPlayer.cueVideoById({ videoId: vid, startSeconds: Math.max(0, opts.startSec) });
      }
      if (opts.isForeground) {
        const st = usePlayerStore.getState();
        if (st.seekTarget !== null) st.clearSeekTarget();
        syncDeckOwnershipToStore(slot);
      }
      return;
    }

    const mount = getYtHost(slot);
    if (!mount) throw new Error('Player host unavailable.');
    const node = document.createElement('div');
    mount.replaceChildren(node);

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('YouTube player timed out.')), 20000);
      const player = new api.Player(node, {
        width: '100%',
        height: '100%',
        videoId: vid,
        playerVars: {
          origin: location.origin,
          playsinline: 1,
          controls: 0,
          disablekb: 1,
          start: opts.startSec > 0.5 ? Math.floor(opts.startSec) : undefined,
        },
        events: {
          onReady: () => {
            clearTimeout(timeout);
            if (disposedRef.current || decksRef.current[slot].loadSeq !== loadSeq) {
              resolve();
              return;
            }
            deck.ytPlayer = player;
            deck.ytReady = true;
            deck.started = true;
            deck.cuedStartSec = opts.startSec > 0.5 ? Math.floor(opts.startSec) : 0;
            try {
              player.getIframe().setAttribute('tabindex', '-1');
            } catch {}
            updateYtVol();
            if (opts.isForeground) {
              syncDeckOwnershipToStore(slot);
              const s = usePlayerStore.getState();
              if (s.isPlaying) {
                if (s.seekTarget !== null) {
                  player.seekTo(s.seekTarget / 1000, true);
                  s.clearSeekTarget();
                } else if (opts.startSec > 0.5) {
                  player.seekTo(opts.startSec, true);
                }
                player.playVideo();
              }
            }
            resolve();
          },
          onAutoplayBlocked: () => {
            if (disposedRef.current) return;
            if (activeSlotRef.current === slot) {
              usePlayerStore.setState({ isPlaying: false, isBuffering: false, isAutoplayBlocked: true });
            }
          },
          onStateChange: ({ data }) => {
            if (disposedRef.current || deck.ytPlayer !== player || !deck.videoId || deck.transport !== 'yt-embed') return;
            deck.ytPlaying = data === api.PlayerState.PLAYING;
            deck.ytBuffering = data === api.PlayerState.BUFFERING;
            if (deck.ytPlaying && !usePlayerStore.getState().isPlaying) {
              pauseDeck(slot);
              return;
            }

            // Standby incoming embed deck started during DJ crossfade waiting window -> start mix sweep!
            const cf = crossfadeRef.current;
            if (cf && cf.incomingSlot === slot && cf.status === 'WAITING_STANDBY_START' && deck.ytPlaying) {
              cf.status = 'EXECUTING';
              cf.startTimeMs = getDeckCurrentTimeMs(cf.outgoingSlot);
              return;
            }
            // Some mobile browsers allow only one active embed. Finish the swap
            // only if the incoming deck is already playing and no pause was requested.
            if (cf?.outgoingSlot === slot && data === api.PlayerState.PAUSED &&
                (cf.status === 'EXECUTING' || cf.status === 'WAITING_STANDBY_START') &&
                usePlayerStore.getState().isPlaying && isDeckPlayingNow(cf.incomingSlot)) {
              commitCrossfadeHandoverRef.current(cf);
              return;
            }
            if (activeSlotRef.current !== slot || deck.failed || deck.trackId !== usePlayerStore.getState().currentTrack.id) return;
            if (data === api.PlayerState.ENDED) {
              handleForegroundEnded(slot);
            } else if (data === api.PlayerState.PLAYING || data === api.PlayerState.PAUSED) {
              const nowPlaying = data === api.PlayerState.PLAYING;
              usePlayerStore.setState({
                isPlaying: nowPlaying,
                isBuffering: false,
                isAutoplayBlocked: false,
                playbackError: null,
              });
              if (nowPlaying && deck.transport === 'yt-embed') {
                reclaimParentMediaSession();
              }
            } else if (data === api.PlayerState.BUFFERING) {
              usePlayerStore.setState({ isBuffering: true });
            }
          },
          onError: ({ data }) => {
            if (disposedRef.current || !deck.videoId || deck.transport !== 'yt-embed') return;
            deck.ytPlaying = false;
            const cf = crossfadeRef.current;
            if (cf && cf.incomingSlot === slot) {
              cf.status = 'FAILED';
              flowFsmRef.current.triggerFallback('network_error');
              flowFsmRef.current.resetToIdle();
              return;
            }
            if (activeSlotRef.current !== slot) return;
            deck.failed = true;
            usePlayerStore.setState({
              isPlaying: false,
              isBuffering: false,
              playbackError: [100, 101, 150].includes(data)
                ? 'YouTube has made this recording unavailable in the embedded player.'
                : `YouTube playback failed (${data}). Press Play to retry.`,
            });
          },
        },
      });
    });
  }, [getDeckCurrentTimeMs, getYtHost, handleForegroundEnded, isDeckPlayingNow, pauseDeck, syncDeckOwnershipToStore]);

  const loadTrackIntoDeck = useCallback(async (
    slot: DeckSlot,
    track: { videoId: string; title: string; artist: string; durationMs: number },
    opts: { isForeground: boolean; startSec: number; autoplay: boolean; initialGain: number; rate?: number; preferYtEmbed?: boolean }
  ) => {
    stopAndClearDeck(slot);
    const deck = decksRef.current[slot];
    const loadSeq = deck.loadSeq;
    const controller = new AbortController();
    deck.controller = controller;
    deck.videoId = track.videoId;
    deck.trackId = 'ytmusic:' + track.videoId;

    const isStillTarget = () =>
      !disposedRef.current &&
      !controller.signal.aborted &&
      decksRef.current[slot].loadSeq === loadSeq &&
      decksRef.current[slot].videoId === track.videoId;

    try {
      const authRes = await fetch('/api/music?play=' + track.videoId, {
        headers: await musicRequestHeaders(),
        signal: controller.signal,
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!authRes.ok) {
        if (authRes.status === 401 || authRes.status === 403) {
          throw new Error('Sign in with Google to play this recording.');
        }
        throw new Error('Could not start the music session. Press Retry.');
      }
      if (!isStillTarget()) return;

      const mediaSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
      let chosenUrl: string | null = null;
      let chosenOrigin: AudioOrigin = 'youtube';
      let useHls = false;

      if (!opts.preferYtEmbed) {
        const ytDirectUrl = '/api/music/stream?videoId=' + track.videoId;
        const ytPlaylistUrl = ytDirectUrl + '&format=hls';
        const isVariant = VARIANT_EDIT_RE.test(track.title || '');

        const ytStreamProbe =
          Date.now() < ytStreamBlockedUntilMs
            ? Promise.resolve<{ kind: 'direct' | 'hls'; url: string } | null>(null)
            : (async () => {
                try {
                  const sSig = AbortSignal.any([mediaSignal, AbortSignal.timeout(3500)]);
                  if (await supportsDirectAudio(ytDirectUrl, sSig).catch(() => false)) {
                    return { kind: 'direct' as const, url: ytDirectUrl };
                  }
                  const hlsRes = await fetch(ytPlaylistUrl, { signal: sSig, cache: 'no-store' }).catch(() => null);
                  if (hlsRes?.ok) {
                    await hlsRes.body?.cancel();
                    return { kind: 'hls' as const, url: ytPlaylistUrl };
                  }
                  if (hlsRes && hlsRes.status >= 500) ytStreamBlockedUntilMs = Date.now() + 60_000;
                } catch {}
                return null;
              })();

        const studioProbe =
          !isVariant && track.title && track.artist
            ? findAlternateStreamFallback(
                { title: track.title, artist: track.artist, durationMs: track.durationMs },
                AbortSignal.any([mediaSignal, AbortSignal.timeout(4500)]),
                { bitrate: 320, fastOnly: true, looseDuration: true }
              ).catch(() => null)
            : Promise.resolve(null);

        const [studioAlt, ytDirect] = await Promise.all([studioProbe, ytStreamProbe]);
        if (!isStillTarget()) return;

        if (studioAlt?.expectedCORS && studioAlt.url) {
          chosenUrl = studioAlt.url;
          chosenOrigin = 'studio';
        } else if (ytDirect) {
          chosenUrl = ytDirect.url;
          chosenOrigin = 'youtube';
          useHls = ytDirect.kind === 'hls';
        }
      }

      if (chosenUrl) {
        await ensureSoundCoreReady();
        const audio = getDeckAudio(slot);
        if (!isStillTarget() || !audio) return;

        deck.transport = useHls ? 'hls' : 'audio';
        deck.origin = chosenOrigin;
        deck.streamUrl = chosenUrl;
        deck.started = true;

        setPreservesPitch(audio);
        audio.crossOrigin = 'anonymous';
        audio.preload = 'auto';
        audio.playbackRate = opts.rate ?? 1;

        if (opts.isForeground) {
          syncDeckOwnershipToStore(slot);
        }
        applyDeckMixFrame(slot, { gain: opts.initialGain });

        const seekToTarget = () => {
          if (!isStillTarget() || (opts.isForeground && usePlayerStore.getState().currentTrack.id !== deck.trackId)) return;
          const st = usePlayerStore.getState();
          const targetSec = opts.isForeground && st.seekTarget !== null ? st.seekTarget / 1000 : opts.startSec;
          if (opts.isForeground && st.seekTarget !== null) st.clearSeekTarget();
          if (targetSec > 0.2 && audio.readyState >= 1 && Math.abs((audio.currentTime || 0) - targetSec) > 0.25) {
            try {
              audio.currentTime = targetSec;
            } catch {}
          }
        };

        if (useHls && !audio.canPlayType('application/vnd.apple.mpegurl')) {
          const HlsCtor = (await import('hls.js')).default;
          if (!isStillTarget()) return;
          if (HlsCtor.isSupported()) {
            const hls = new HlsCtor({ maxBufferLength: 90, maxMaxBufferLength: 90 });
            deck.hls = hls;
            hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
              if (!isStillTarget()) return;
              seekToTarget();
              if (opts.autoplay && (opts.isForeground ? usePlayerStore.getState().isPlaying : true)) {
                playDeck(slot, !opts.isForeground);
              }
            });
            hls.on(HlsCtor.Events.ERROR, (_, detail) => {
              if (detail.fatal && isStillTarget()) {
                void mountOrCueYtEmbedDeck(slot, track.videoId, loadSeq, opts, controller.signal);
              }
            });
            hls.loadSource(chosenUrl);
            hls.attachMedia(audio);
          } else {
            await mountOrCueYtEmbedDeck(slot, track.videoId, loadSeq, opts, controller.signal);
            return;
          }
        } else {
          audio.src = chosenUrl;
          audio.load();
          if (opts.startSec > 0.2 || (opts.isForeground && usePlayerStore.getState().seekTarget !== null)) {
            audio.addEventListener('loadedmetadata', seekToTarget, { once: true, signal: controller.signal });
          }
          if (opts.autoplay && (opts.isForeground ? usePlayerStore.getState().isPlaying : true)) {
            playDeck(slot, !opts.isForeground);
          }
        }

        // Sequential 1 -> 2 -> 3 -> 4 cue analysis in background (max 1 concurrent job, zero blocking)
        if (!useHls && chosenUrl) {
          const stNow = usePlayerStore.getState();
          registerSessionAnalysisStatusUpdater(stNow.setQueueEntryAnalysisStatus);
          registerSessionStreamUrl(deck.trackId, chosenUrl);
          void scheduleSessionLookahead(
            stNow.queue,
            stNow.queueIndex,
            stNow.queueRevision,
            Math.max(0, (track.durationMs || stNow.durationMs) - opts.startSec * 1000)
          ).catch(() => null);

          if (chosenOrigin === 'youtube' && opts.isForeground) {
            const stSnapshot = usePlayerStore.getState();
            if (!stSnapshot.youtubeIntroOffsetMs && !stSnapshot.manualSyncTouched) {
              const firstLyricMs = stSnapshot.lyrics[0]?.timeMs ?? 0;
              void (async () => {
                const studioUrl = track.title && track.artist
                  ? await findExactJioSaavnFallback({ title: track.title, artist: track.artist, durationMs: track.durationMs }, controller.signal, 160, true).catch(() => null)
                  : null;
                if (!isStillTarget()) return;
                const aligned = await alignYouTubeStreamWithAudioAnalysis(chosenUrl!, studioUrl, firstLyricMs, controller.signal);
                if (aligned && isStillTarget() && decksRef.current[slot].trackId === usePlayerStore.getState().currentTrack.id) {
                  usePlayerStore.getState().applyAutonomousAudioAlignment('youtube', aligned.shiftMs);
                }
              })();
            }
          }
        }
        return;
      }

      // Direct audio unavailable -> use persistent YT Embed deck cleanly (still supports Dual-Deck DJ Crossfades!)
      await mountOrCueYtEmbedDeck(slot, track.videoId, loadSeq, opts, controller.signal);
    } catch (error) {
      if (!isStillTarget()) return;
      const cf = crossfadeRef.current;
      if (cf && cf.incomingSlot === slot) {
        cf.status = 'FAILED';
        flowFsmRef.current.triggerFallback('network_error');
        flowFsmRef.current.resetToIdle();
        return;
      }
      if (opts.isForeground && activeSlotRef.current === slot) {
        deck.failed = true;
        usePlayerStore.setState({
          isPlaying: false,
          isBuffering: false,
          playbackError: error instanceof Error ? error.message : 'Could not start this recording.',
        });
      }
    }
  }, [applyDeckMixFrame, ensureSoundCoreReady, getDeckAudio, mountOrCueYtEmbedDeck, playDeck, stopAndClearDeck, syncDeckOwnershipToStore]);

  loadDeckRef.current = loadTrackIntoDeck;

  commitCrossfadeHandoverRef.current = (cf: CrossfadeRuntime) => {
    const incoming = decksRef.current[cf.incomingSlot];
    if (!incoming.started || incoming.failed) {
      cancelActiveCrossfade();
      return false;
    }

    const outgoingSlot = cf.outgoingSlot;
    const incomingSlot = cf.incomingSlot;
    const inAudio = getDeckAudio(incomingSlot);
    if (inAudio && incoming.transport !== 'yt-embed') {
      inAudio.playbackRate = 1;
    }

    activeSlotRef.current = incomingSlot;
    const incomingTimeMs = getDeckCurrentTimeMs(incomingSlot);

    applyDeckMixFrame(incomingSlot, { gain: 1 });
    stopAndClearDeck(outgoingSlot);
    syncDeckOwnershipToStore(incomingSlot);

    flowFsmRef.current.handover();
    flowFsmRef.current.complete();
    flowFsmRef.current.resetToIdle();
    crossfadeRef.current = null;
    usePlayerStore.getState().setFlowLiveTelemetry({ status: 'IDLE', progress: 0, plan: null });

    usePlayerStore.getState().nextTrack({ seamlessHandover: true, incomingTimeMs });
    usePlayerStore.getState().applyAutonomousAudioAlignment(incoming.origin);
    return true;
  };

  // Mount lifecycle: initialize SoundCore once and drive unified 60fps FrameBus + DJ Transition ticker
  useEffect(() => {
    disposedRef.current = false;
    void ensureSoundCoreReady();

    const initial = usePlayerStore.getState();
    syncCoreRef.current.loadLyrics(initial.lyrics, initial.durationMs);
    syncCoreRef.current.setSyncOffsetMs(initial.syncOffsetMs);

    const tick = (now: number) => {
      if (disposedRef.current) return;
      const store = usePlayerStore.getState();
      const isHidden = playbackInBackground();
      const slot = activeSlotRef.current;
      const deck = decksRef.current[slot];

      const scheduleNext = () => {
        if (disposedRef.current) return;
        if (isHidden) {
          if (store.isPlaying) {
            bgTimerRef.current = setTimeout(() => tick(performance.now()), 90);
          }
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      const rawDelta = lastTickMsRef.current > 0 ? now - lastTickMsRef.current : RUNTIME_CONSTANTS.FRAME_BUDGET_MS;
      lastTickMsRef.current = now;
      const deltaMs = clampDeltaTime(rawDelta);

      const playingNow = isDeckPlayingNow(slot);
      const timeMs = getDeckCurrentTimeMs(slot);
      const durMs = getDeckDurationMs(slot) || store.durationMs;

      if (store.isPlaying && !store.isBuffering && playingNow) {
        clockMsRef.current += deltaMs;
      }

      frameIndexRef.current++;
      if (!isHidden || store.isMiniOpen) {
        const sync = syncCoreRef.current;
        const core = getSharedSoundCore();
        const pulse =
          deck.transport !== 'yt-embed' && core.state.isInitialized && core.state.analysisAvailable
            ? core.getAudioEnergy()
            : silence;
        getSharedFrameBus().broadcast({
          timeMs,
          pulse,
          sync: sync.resolveWordSyncState(timeMs, sync.findActiveLineIndex(timeMs)),
          deltaTimeMs: deltaMs,
          clockTimeMs: clockMsRef.current,
          frameIndex: frameIndexRef.current,
          isPlaying: store.isPlaying,
        });
      }

      if (deck.started && store.seekTarget === null) {
        bridgeRef.current.tick(timeMs, (throttledMs) => {
          const cur = usePlayerStore.getState();
          if (cur.currentTrack.id === deck.trackId && cur.currentTimeMs !== throttledMs) {
            cur.setCurrentTimeMs(throttledMs);
          }
          if (durMs > 0 && cur.currentTrack.id === deck.trackId && cur.durationMs !== durMs) {
            cur.setDurationMs(durMs);
          }
        });
      }

      // Autonomous Dual-Deck DJ Mix Automation Engine (works for BOTH <audio> SoundCore DSP & YT Embed!)
      const cf = crossfadeRef.current;
      if (cf) {
        if (store.sleepTimer?.choice === 'end' || !store.isPlaying || store.mode !== 'demo' || store.currentTrack.id !== cf.outgoingTrackId) {
          cancelActiveCrossfade();
        } else if (cf.status === 'ARMED') {
          if (deck.started && store.isPlaying && durMs >= 12_000) {
            const { effPreset, effBars, effSmartSkip } = resolveAutonomousSettings(store);
            // The standby stream may finish decoding after we arm. Plan once per
            // new cue object and freeze timing when execution starts.
            const outgoingCues = getCachedTrackAudioCues(cf.outgoingTrackId);
            const incomingCues = getCachedTrackAudioCues(cf.incomingTrackId);
            if (cf.requestedPreset !== effPreset || cf.requestedBars !== effBars || cf.requestedSmartSkip !== effSmartSkip ||
                outgoingCues !== cf.outgoingCues || incomingCues !== cf.incomingCues) {
              const updated = computeSmartDjTransition(
                { ...cf.outgoingTrack, durationMs: durMs },
                cf.incomingTrack,
                {
                  preset: effPreset,
                  bars: effBars,
                  smartSkip: effSmartSkip,
                  outgoingCues, incomingCues,
                  outgoingAlbumArt: store.currentTrack.albumArt,
                  incomingAlbumArt: cf.summary.incomingAlbumArt,
                }
              );
              cf.requestedPreset = effPreset;
              cf.requestedBars = effBars;
              cf.requestedSmartSkip = effSmartSkip;
              cf.outgoingCues = outgoingCues;
              cf.incomingCues = incomingCues;
              cf.cueOutMs = updated.cueOutMs;
              cf.cueInMs = updated.cueInMs;
              cf.rateIncoming = updated.rateIncoming;
              cf.durationMs = resolveCrossfadeMs(durMs, updated.durationMs);
              cf.summary = updated;
              cf.plan = { ...cf.plan, strategy: updated.strategy ?? 'continuity', durationMs: cf.durationMs,
                cueInMs: cf.cueInMs, cueOutMs: cf.cueOutMs, rateIncoming: cf.rateIncoming };
              store.setFlowLiveTelemetry({ status: 'ARMED', progress: 0, plan: updated });
              if (Math.abs(getDeckCurrentTimeMs(cf.incomingSlot) - cf.cueInMs) > 100) {
                seekDeckSec(cf.incomingSlot, updated.cueInMs / 1000);
              }
            }

            const remainingMs = durMs - timeMs;
            const inDeck = decksRef.current[cf.incomingSlot];
            const leadMs = inDeck.transport === 'yt-embed' ? 1800 : 0;
            if (inDeck.started && !inDeck.failed && (timeMs + leadMs >= cf.cueOutMs || remainingMs <= cf.durationMs + leadMs)) {
              const execRes = flowFsmRef.current.beginExecution(store.queueRevision);
              if (execRes.valid) {
                cf.durationMs = Math.max(1200, Math.min(cf.durationMs, Math.max(1200, remainingMs - 150)));
                cf.startTimeMs = timeMs;
                applyDeckMixFrame(cf.incomingSlot, evaluateDeckMix(cf, 0).incoming);
                const inAudio = getDeckAudio(cf.incomingSlot);
                if (inAudio && inDeck.transport !== 'yt-embed') {
                  inAudio.playbackRate = cf.rateIncoming;
                }
                const targetStartSec = cf.cueInMs / 1000;
                if (inDeck.transport !== 'yt-embed' || Math.abs(inDeck.cuedStartSec - targetStartSec) > 1.5) {
                  seekDeckSec(cf.incomingSlot, targetStartSec);
                }
                playDeck(cf.incomingSlot, true);
                cf.waitStartWallMs = Date.now();
                cf.status = isDeckPlayingNow(cf.incomingSlot) ? 'EXECUTING' : 'WAITING_STANDBY_START';
                if (cf.status === 'EXECUTING') {
                  cf.startTimeMs = timeMs;
                }
              }
            }
          }
        } else if (cf.status === 'WAITING_STANDBY_START') {
          if (isDeckPlayingNow(cf.incomingSlot)) {
            cf.status = 'EXECUTING';
            cf.startTimeMs = timeMs;
            store.setFlowLiveTelemetry({ status: 'EXECUTING', progress: 0, plan: cf.summary });
          } else if (Date.now() - cf.waitStartWallMs > 7500) {
            cf.status = 'FAILED';
            flowFsmRef.current.triggerFallback('network_error');
            flowFsmRef.current.resetToIdle();
            store.setFlowLiveTelemetry({ status: 'IDLE', progress: 0, plan: null });
          }
        } else if (cf.status === 'EXECUTING') {
          const elapsed = Math.max(0, timeMs - cf.startTimeMs);
          const progress = elapsed / Math.max(1, cf.durationMs);
          const djFrame = evaluateDeckMix(cf, progress);
          applyDeckMixFrame(cf.outgoingSlot, djFrame.outgoing);
          applyDeckMixFrame(cf.incomingSlot, djFrame.incoming);

          const inDeck = decksRef.current[cf.incomingSlot];
          const inAudio = getDeckAudio(cf.incomingSlot);
          if (inAudio && inDeck.transport !== 'yt-embed' && Math.abs(cf.rateIncoming - 1) > 0.002) {
            if (Math.abs(inAudio.playbackRate - djFrame.rateIncoming) > 0.0005) {
              inAudio.playbackRate = djFrame.rateIncoming;
            }
          }

          if (frameIndexRef.current % 6 === 0) {
            store.setFlowLiveTelemetry({ status: 'EXECUTING', progress: Math.max(0, Math.min(1, progress)), plan: cf.summary });
          }

          if (progress >= 1 || (durMs > 0 && durMs - timeMs <= 140)) {
            commitCrossfadeHandoverRef.current(cf);
          }
        }
      } else if (
        store.sleepTimer?.choice !== 'end' && store.isPlaying &&
        store.mode === 'demo' &&
        deck.started &&
        !deck.failed &&
        playingNow &&
        durMs >= 12_000 &&
        store.repeatMode !== 'track' &&
        planningClock.current.shouldPlan(store.currentTrack.id, store.queueRevision, timeMs)
      ) {
        const nextQ = resolveNextPreloadTrack(store.queue, store.queueIndex, store.repeatMode);
        const nextVid = youtubeVideoId(nextQ?.id);
        if (nextQ && nextVid && nextQ.id !== store.currentTrack.id) {
          const lastLyric = store.lyrics.length ? store.lyrics[store.lyrics.length - 1] : undefined;
          const firstLyric = store.lyrics.length ? store.lyrics[0] : undefined;
          const current = store.queue[store.queueIndex];
          const fromInput: DjTrackInput = {
            ...(current?.id === store.currentTrack.id ? current : {}),
            id: store.currentTrack.id,
            title: store.currentTrack.title,
            artist: store.currentTrack.artist,
            durationMs: durMs,
            firstLyricMs: firstLyric?.timeMs,
            lastLyricMs: lastLyric ? lastLyric.timeMs + 2500 : undefined,
          };
          const { effPreset, effBars, effSmartSkip } = resolveAutonomousSettings(store);
          const summary = computeSmartDjTransition(fromInput, nextQ, {
            preset: effPreset,
            bars: effBars,
            smartSkip: effSmartSkip,
            outgoingAlbumArt: store.currentTrack.albumArt,
            incomingAlbumArt: nextQ.albumArt,
          });
          const ytArmLeadMs = Math.max(DEFAULT_FLOW_PRESET.armLeadMs, 22_000);
          const armTriggerMs = Math.max(8_000, summary.cueOutMs - ytArmLeadMs);
          if (timeMs >= armTriggerMs || durMs - timeMs <= ytArmLeadMs) {
            const targetSlot: DeckSlot = slot === 'A' ? 'B' : 'A';
            const nowMs = Date.now();
            const queueRev = store.queueRevision;
            const fadeMs = resolveCrossfadeMs(durMs, summary.durationMs);
            const plan: TransitionPlan = {
              planId: `ytflow-${fromInput.id}-${nextQ.id}-${nowMs}`,
              queueRevision: queueRev,
              outgoingDeckId: slot === 'A' ? 'deckA' : 'deckB',
              incomingDeckId: targetSlot === 'A' ? 'deckA' : 'deckB',
              outgoingTrackId: fromInput.id,
              incomingTrackId: nextQ.id,
              strategy: summary.strategy ?? 'continuity',
              cueOutMs: summary.cueOutMs,
              cueInMs: summary.cueInMs,
              durationMs: fadeMs,
              rateOutgoing: 1,
              rateIncoming: summary.rateIncoming,
              lyricOwnership: 'outgoing',
              artworkOwnership: 'outgoing',
              headroomDb: -1,
              confidence: 0.9,
              fallbackStrategy: 'energy_reset',
              createdAtMs: nowMs,
              expiresAtMs: nowMs + Math.max(DEFAULT_FLOW_PRESET.planExpiryMs, 90_000),
              configVersion: DEFAULT_FLOW_PRESET.configVersion,
            };

            flowFsmRef.current.resetToIdle();
            flowFsmRef.current.beginAnalysis();
            if (flowFsmRef.current.setPlanned(plan, queueRev, nowMs).valid && fadeMs > 0) {
              const armRes = flowFsmRef.current.arm(queueRev, nowMs);
              if (armRes.valid) {
                store.commitNextQueueTrack(queueRev);
                crossfadeRef.current = {
                  status: 'ARMED',
                  outgoingSlot: slot,
                  incomingSlot: targetSlot,
                  outgoingTrackId: fromInput.id,
                  incomingTrackId: nextQ.id,
                  incomingVideoId: nextVid,
                  startTimeMs: 0,
                  waitStartWallMs: 0,
                  durationMs: fadeMs,
                  outgoingCues: getCachedTrackAudioCues(fromInput.id),
                  incomingCues: getCachedTrackAudioCues(nextQ.id),
                  requestedPreset: effPreset,
                  requestedBars: effBars,
                  requestedSmartSkip: effSmartSkip,
                  cueOutMs: summary.cueOutMs,
                  cueInMs: summary.cueInMs,
                  rateIncoming: summary.rateIncoming,
                  outgoingTrack: fromInput,
                  incomingTrack: nextQ,
                  summary,
                  plan,
                };
                store.setFlowLiveTelemetry({ status: 'ARMED', progress: 0, plan: summary });
                void loadDeckRef.current(
                  targetSlot,
                  { videoId: nextVid, title: nextQ.title, artist: nextQ.artist, durationMs: nextQ.durationMs },
                  { isForeground: false, startSec: summary.cueInMs / 1000, autoplay: false, initialGain: 0, rate: summary.rateIncoming }
                );
              }
            }
          }
        }
      }

      scheduleNext();
    };

    const wakeLoop = () => {
      if (bgTimerRef.current) {
        clearTimeout(bgTimerRef.current);
        bgTimerRef.current = null;
      }
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const st = usePlayerStore.getState();
      const slot = activeSlotRef.current;
      syncKeepaliveAudio(st.isPlaying && decksRef.current[slot].transport === 'yt-embed');
      tick(performance.now());
    };

    rafRef.current = requestAnimationFrame(tick);
    const resumeAudio = () => {
      const slot = activeSlotRef.current;
      const state = usePlayerStore.getState();
      if (state.isPlaying && state.currentTrack.id === decksRef.current[slot].trackId) {
        playDeck(slot);
        wakeLoop();
      }
    };
    window.addEventListener('gatekeep-resume-audio', resumeAudio);
    window.addEventListener('gatekeep-playback-visibility', wakeLoop);
    document.addEventListener('visibilitychange', wakeLoop);

    const unsubscribe = usePlayerStore.subscribe((s, prev) => {
      if (disposedRef.current) return;
      const slot = activeSlotRef.current;
      const deck = decksRef.current[slot];

      if (s.lyrics !== prev.lyrics || s.durationMs !== prev.durationMs) {
        syncCoreRef.current.loadLyrics(s.lyrics, s.durationMs);
      }
      if (s.syncOffsetMs !== prev.syncOffsetMs) {
        syncCoreRef.current.setSyncOffsetMs(s.syncOffsetMs);
      }
      if (s.eqBandsDb !== prev.eqBandsDb || s.preampGainDb !== prev.preampGainDb || s.stereoBalance !== prev.stereoBalance || s.isMono !== prev.isMono) {
        const core = getSharedSoundCore();
        if (core.state.isInitialized) {
          for (let i = 0; i < 10; i++) core.setBandGain(i, s.eqBandsDb[i] ?? 0);
          core.setPreampGain(s.preampGainDb);
          core.setStereoBalance(s.stereoBalance);
          core.setMono(s.isMono);
        }
      }
      if (s.sleepGain !== prev.sleepGain || s.volume !== prev.volume || s.isMuted !== prev.isMuted) {
        const core = getSharedSoundCore();
        if (core.state.isInitialized) core.setMasterVolume(s.isMuted ? 0 : s.volume * s.sleepGain);
        if (!crossfadeRef.current || crossfadeRef.current.status !== 'EXECUTING') {
          applyDeckMixFrame(slot, { gain: 1 });
        }
      }
      if (s.queueRevision !== prev.queueRevision) {
        getSharedFlowScheduler().invalidate(s.queueRevision, 'queue_revision_changed');
        const activeCf = crossfadeRef.current;
        if (activeCf && activeCf.plan.queueRevision !== s.queueRevision) {
          cancelActiveCrossfade();
        }
      }
      if (s.seekTarget !== null && s.seekTarget !== prev.seekTarget && deck.started && s.currentTrack.id === deck.trackId) {
        cancelActiveCrossfade();
        seekDeckSec(slot, s.seekTarget / 1000);
        s.clearSeekTarget();
      }
      if (s.isPlaying !== prev.isPlaying && s.currentTrack.id === deck.trackId) {
        if (deck.failed && s.isPlaying) {
          trackRetryAttemptRef.current += 1;
          void loadDeckRef.current(
            slot,
            { videoId: deck.videoId, title: s.currentTrack.title, artist: s.currentTrack.artist, durationMs: s.durationMs || s.currentTrack.durationMs },
            { isForeground: true, startSec: (s.currentTimeMs || 0) / 1000, autoplay: true, initialGain: 1 }
          );
          return;
        }
        if (deck.started) {
          if (s.isPlaying) {
            playDeck(slot);
            if (playbackInBackground()) wakeLoop();
          }
          else {
            cancelActiveCrossfade();
            pauseDeck(slot);
          }
        }
      }
    });

    const ytMountA = ytHostARef.current;
    const ytMountB = ytHostBRef.current;
    const currentDecks = decksRef.current;

    return () => {
      disposedRef.current = true;
      window.removeEventListener('gatekeep-resume-audio', resumeAudio);
      window.removeEventListener('gatekeep-playback-visibility', wakeLoop);
      document.removeEventListener('visibilitychange', wakeLoop);
      unsubscribe();
      if (bgTimerRef.current) clearTimeout(bgTimerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);

      const snapshotA = currentDecks.A;
      const snapshotB = currentDecks.B;
      stopAndClearDeck('A');
      stopAndClearDeck('B');
      syncKeepaliveAudio(false);
      if (keepaliveUrlRef.current && typeof URL !== 'undefined') {
        URL.revokeObjectURL(keepaliveUrlRef.current);
        keepaliveUrlRef.current = null;
      }
      try { snapshotA.ytPlayer?.destroy(); } catch {}
      try { snapshotB.ytPlayer?.destroy(); } catch {}
      ytMountA?.replaceChildren();
      ytMountB?.replaceChildren();

      registerSoundCore(null);
      const core = getSharedSoundCore();
      if (core.state.isInitialized) core.dispose();
    };
  }, [
    applyDeckMixFrame,
    cancelActiveCrossfade,
    ensureSoundCoreReady,
    getDeckAudio,
    getDeckCurrentTimeMs,
    getDeckDurationMs,
    isDeckPlayingNow,
    pauseDeck,
    playDeck,
    seekDeckSec,
    stopAndClearDeck,
    syncKeepaliveAudio,
  ]);

  // Respond when `videoId` changes (if seamless DJ handover already placed `videoId` on activeSlot, DO NOT reload!)
  useEffect(() => {
    const slot = activeSlotRef.current;
    const deck = decksRef.current[slot];
    if (deck.videoId === videoId && deck.started && !deck.failed) {
      syncDeckOwnershipToStore(slot);
      return;
    }

    cancelActiveCrossfade();
    const st = usePlayerStore.getState();
    const startSec = st.seekTarget !== null ? st.seekTarget / 1000 : 0;
    void loadTrackIntoDeck(
      slot,
      {
        videoId,
        title: st.currentTrack.title,
        artist: st.currentTrack.artist,
        durationMs: st.durationMs || st.currentTrack.durationMs,
      },
      { isForeground: true, startSec, autoplay: st.isPlaying, initialGain: 1 }
    );
  }, [videoId, cancelActiveCrossfade, loadTrackIntoDeck, syncDeckOwnershipToStore]);

  const makeAudioHandlers = (slot: DeckSlot) => ({
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (disposedRef.current || activeSlotRef.current !== slot) return;
      const deck = decksRef.current[slot];
      const dur = Math.round((e.currentTarget.duration || 0) * 1000);
      if (deck.started && Number.isFinite(dur) && dur > 0) {
        const cur = usePlayerStore.getState();
        if (cur.currentTrack.id === deck.trackId && cur.durationMs !== dur) cur.setDurationMs(dur);
      }
    },
    onPlaying: () => {
      if (disposedRef.current) return;
      if (!usePlayerStore.getState().isPlaying) {
        pauseDeck(slot);
        return;
      }
      const deck = decksRef.current[slot];
      const cf = crossfadeRef.current;
      if (cf && cf.incomingSlot === slot && cf.status === 'WAITING_STANDBY_START') {
        cf.status = 'EXECUTING';
        cf.startTimeMs = getDeckCurrentTimeMs(cf.outgoingSlot);
      }
      if (activeSlotRef.current !== slot || !deck.started) return;
      deck.hasPlayed = true;
      usePlayerStore.setState({ isPlaying: true, isBuffering: false, isAutoplayBlocked: false, playbackError: null });
    },
    onPause: () => {
      if (disposedRef.current || activeSlotRef.current !== slot) return;
      const deck = decksRef.current[slot];
      const audio = getDeckAudio(slot);
      if (!deck.started || !deck.hasPlayed || !audio || !audio.paused || audio.ended || audio.error) return;
      if (deck.trackId !== usePlayerStore.getState().currentTrack.id) return;
      usePlayerStore.setState({ isPlaying: false, isBuffering: false });
    },
    onWaiting: () => {
      if (!disposedRef.current && activeSlotRef.current === slot) {
        usePlayerStore.setState({ isBuffering: true });
      }
    },
    onEnded: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      const deck = decksRef.current[slot];
      if (e.currentTarget.ended && (deck.transport === 'audio' || deck.transport === 'hls')) handleForegroundEnded(slot);
    },
    onError: () => {
      if (disposedRef.current) return;
      const deck = decksRef.current[slot];
      const cf = crossfadeRef.current;
      if (cf && cf.incomingSlot === slot) {
        // Retry incoming track smoothly in YT Embed fallback if direct audio errored
        const inTrack = cf.incomingTrack;
        void loadTrackIntoDeck(
          slot,
          { videoId: cf.incomingVideoId, title: inTrack.title, artist: inTrack.artist || '', durationMs: inTrack.durationMs },
          { isForeground: false, startSec: cf.cueInMs / 1000, autoplay: false, initialGain: 0, preferYtEmbed: true }
        );
        return;
      }
      if (activeSlotRef.current !== slot || !deck.videoId) return;
      const st = usePlayerStore.getState();
      const resumeSec = Math.max(0, getDeckCurrentTimeMs(slot) / 1000);
      void loadTrackIntoDeck(
        slot,
        { videoId: deck.videoId, title: st.currentTrack.title, artist: st.currentTrack.artist, durationMs: st.durationMs || st.currentTrack.durationMs },
        { isForeground: true, startSec: resumeSec, autoplay: st.isPlaying, initialGain: 1, preferYtEmbed: true }
      );
    },
  });

  const handlersA = makeAudioHandlers('A');
  const handlersB = makeAudioHandlers('B');

  return (
    <aside
      aria-hidden="true"
      tabIndex={-1}
      style={{
        position: 'fixed',
        left: '-9999px',
        top: '0px',
        width: '200px',
        height: '200px',
        opacity: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: -50,
      }}
      className="[&_iframe]:pointer-events-none"
    >
      <audio ref={audioARef} crossOrigin="anonymous" preload="auto" {...handlersA} />
      <audio ref={audioBRef} crossOrigin="anonymous" preload="auto" {...handlersB} />
      <audio ref={nativeAudioRef} preload="auto" />
      <audio ref={keepaliveAudioRef} preload="auto" loop aria-hidden="true" />
      <div ref={ytHostARef} className="absolute inset-0 h-full w-full" />
      <div ref={ytHostBRef} className="absolute inset-0 h-full w-full" />
    </aside>
  );
}
