'use client';

import { accountsEnabled } from '@/lib/account/client';
import type { TelemetryEventKind, TelemetryPlatform, TelemetrySeverity } from '@/lib/owner/adminAnalytics';
import { usePlayerStore } from '@/stores/usePlayerStore';

interface QueuedTelemetryEvent {
  kind: TelemetryEventKind;
  severity: TelemetrySeverity;
  trackId?: string;
  trackTitle?: string;
  trackArtist?: string;
  provider?: string;
  durationMs?: number;
  latencyMs?: number;
  message?: string;
  details?: Record<string, string | number | boolean>;
}

const DEVICE_ID_STORAGE_KEY = 'gatekeep_telemetry_device_id_v1';
const HEARTBEAT_INTERVAL_MS = 25_000;
const STALL_THRESHOLD_MS = 6_000;
const MAX_QUEUED_EVENTS = 25;

let activeTokenProvider: (() => string | null) | null = null;
const eventQueue: QueuedTelemetryEvent[] = [];
let recentErrorKeys = new Map<string, number>();

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `ephem-${Date.now().toString(36)}`;
  }
}

function detectPlatform(): { platform: TelemetryPlatform; label: string; appVersion: string } {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const hasAndroidBridge =
    typeof window !== 'undefined' &&
    Boolean((window as Window & { GatekeepAndroidPlayback?: unknown }).GatekeepAndroidPlayback);

  if (hasAndroidBridge) {
    const versionMatch = ua.match(/GatekeepAndroid\/([\w.-]+)/i);
    return { platform: 'android-app', label: 'Android APK', appVersion: versionMatch?.[1] || 'android' };
  }
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  if (isMobile) {
    return { platform: 'web-mobile', label: /iPhone|iPad|iPod/i.test(ua) ? 'iPhone Web' : 'Mobile Web', appVersion: 'web' };
  }
  return { platform: 'web-desktop', label: 'Desktop Web', appVersion: 'web' };
}

function readNetworkStats(): { networkType: string; rttMs: number } {
  try {
    const conn = (navigator as Navigator & { connection?: { effectiveType?: string; rtt?: number } }).connection;
    return {
      networkType: typeof conn?.effectiveType === 'string' ? conn.effectiveType : '',
      rttMs: typeof conn?.rtt === 'number' && Number.isFinite(conn.rtt) ? Math.round(conn.rtt) : 0,
    };
  } catch {
    return { networkType: '', rttMs: 0 };
  }
}

function guessTrackProvider(trackId: string): string {
  if (trackId.startsWith('vault:')) return 'vault';
  if (trackId.startsWith('ytmusic:')) return 'youtube-music';
  if (trackId.startsWith('spotify:')) return 'spotify';
  return 'demo';
}

/** Queue a lightweight diagnostic event if telemetry collector is active (fail-safe no-op otherwise). */
export function emitTelemetryEvent(ev: QueuedTelemetryEvent): void {
  if (typeof window === 'undefined' || !accountsEnabled || !activeTokenProvider) return;
  try {
    if (ev.severity === 'error' && ev.message) {
      const dedupeKey = `${ev.kind}:${ev.message.slice(0, 80)}`;
      const last = recentErrorKeys.get(dedupeKey) ?? 0;
      if (Date.now() - last < 15_000) return;
      recentErrorKeys.set(dedupeKey, Date.now());
      if (recentErrorKeys.size > 40) recentErrorKeys = new Map([[dedupeKey, Date.now()]]);
    }
    eventQueue.push(ev);
    if (eventQueue.length > MAX_QUEUED_EVENTS) {
      eventQueue.splice(0, eventQueue.length - MAX_QUEUED_EVENTS);
    }
  } catch {
    // Telemetry never throws into playback or UI paths.
  }
}

/** Passive read-only store & browser health observer for signed-in family sessions. */
export function startClientTelemetry(getToken: () => string | null): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !accountsEnabled) {
    return () => {};
  }

  activeTokenProvider = getToken;
  const deviceId = getOrCreateDeviceId();
  const { platform, label: deviceLabel, appVersion } = detectPlatform();
  const userAgentShort = (navigator.userAgent || '').slice(0, 120);

  let stallCount = 0;
  let errorCount = 0;
  let lastError = '';
  let bufferingStartedAt: number | null = null;
  let activeStallLogged = false;
  let lastFlushAt = 0;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const initialState = usePlayerStore.getState();
  let lastTrack = initialState.currentTrack;
  let lastTrackMaxPosMs = initialState.currentTimeMs;
  let lastTrackDurationMs = initialState.durationMs;

  const buildPayload = (token: string, useBeacon = false) => {
    const s = usePlayerStore.getState();
    const { networkType, rttMs } = readNetworkStats();
    const trackId = s.currentTrack.id || '';
    const batch = eventQueue.splice(0, MAX_QUEUED_EVENTS);
    const provider =
      s.mode === 'spotify'
        ? 'spotify'
        : s.activeAudioOrigin && s.activeAudioOrigin !== 'youtube'
          ? s.activeAudioOrigin
          : guessTrackProvider(trackId);

    const payload = {
      ...(useBeacon ? { token } : {}),
      session: {
        deviceId,
        deviceLabel,
        platform,
        appVersion,
        userAgentShort,
        isPlaying: s.isPlaying,
        isBuffering: s.isBuffering,
        mode: s.mode,
        trackId,
        trackTitle: s.currentTrack.title || '',
        trackArtist: s.currentTrack.artist || '',
        trackAlbumArt: s.currentTrack.albumArt || '',
        trackProvider: trackId ? provider : '',
        positionMs: Math.max(0, Math.round(s.currentTimeMs || 0)),
        durationMs: Math.max(0, Math.round(s.durationMs || s.currentTrack.durationMs || 0)),
        visualizerMode: s.visualizerMode,
        liteMode: false,
        flowPreset: s.flowLiveTelemetry?.plan?.effectivePreset || s.flowPreset || '',
        flowStatus: s.flowLiveTelemetry?.status || '',
        queueLength: s.queue.length,
        repeatMode: s.repeatMode,
        volume: s.volume,
        screenVisible: document.visibilityState === 'visible',
        networkType,
        rttMs,
        stallCount,
        errorCount,
        lastError,
      },
      events: batch,
    };
    return JSON.stringify(payload);
  };

  const flush = (force = false, useBeacon = false) => {
    try {
      const token = activeTokenProvider?.();
      if (!token) return;
      const now = Date.now();
      if (!force && now - lastFlushAt < 4_000 && eventQueue.length === 0) return;
      lastFlushAt = now;
      const body = buildPayload(token, useBeacon);
      if (useBeacon && typeof navigator.sendBeacon === 'function') {
        const queued = navigator.sendBeacon('/api/account/telemetry', new Blob([body], { type: 'application/json' }));
        if (queued) return;
      }
      void fetch('/api/account/telemetry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body,
        keepalive: useBeacon,
      }).catch(() => {});
    } catch {
      // Ignore network/telemetry errors completely.
    }
  };

  const scheduleFlush = (delayMs = 1_500) => {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flush(false, false);
    }, delayMs);
  };

  emitTelemetryEvent({
    kind: 'session_start',
    severity: 'info',
    message: `${deviceLabel} connected`,
    details: { platform, appVersion },
  });
  flush(true, false);

  const unsubscribe = usePlayerStore.subscribe((s, prev) => {
    try {
      if (s.currentTrack.id === lastTrack.id && s.currentTimeMs > lastTrackMaxPosMs) {
        lastTrackMaxPosMs = s.currentTimeMs;
      }
      if (s.durationMs > 0) lastTrackDurationMs = s.durationMs;

      if (s.currentTrack.id !== prev.currentTrack.id) {
        if (lastTrack.id && lastTrack.title && lastTrackDurationMs > 0) {
          const completed = lastTrackMaxPosMs / lastTrackDurationMs >= 0.72;
          emitTelemetryEvent({
            kind: completed ? 'track_completed' : 'track_skipped',
            severity: 'info',
            trackId: lastTrack.id,
            trackTitle: lastTrack.title,
            trackArtist: lastTrack.artist,
            provider: guessTrackProvider(lastTrack.id),
            durationMs: Math.round(lastTrackMaxPosMs),
            message: completed ? 'Completed track' : 'Skipped early',
          });
        }
        lastTrack = s.currentTrack;
        lastTrackMaxPosMs = s.currentTimeMs;
        lastTrackDurationMs = s.durationMs || s.currentTrack.durationMs || 0;
        if (s.currentTrack.id && s.currentTrack.title) {
          emitTelemetryEvent({
            kind: 'playback_start',
            severity: 'info',
            trackId: s.currentTrack.id,
            trackTitle: s.currentTrack.title,
            trackArtist: s.currentTrack.artist,
            provider: guessTrackProvider(s.currentTrack.id),
            durationMs: Math.round(lastTrackDurationMs),
            message: `Playing ${s.currentTrack.title}`,
          });
        }
        bufferingStartedAt = s.isPlaying && s.isBuffering ? Date.now() : null;
        activeStallLogged = false;
        scheduleFlush(800);
      } else if (s.isPlaying !== prev.isPlaying || s.visualizerMode !== prev.visualizerMode) {
        scheduleFlush(1_200);
      }

      if (
        s.flowLiveTelemetry?.status === 'EXECUTING' &&
        prev.flowLiveTelemetry?.status !== 'EXECUTING'
      ) {
        const activePreset = s.flowLiveTelemetry.plan?.effectivePreset || s.flowPreset || 'auto';
        emitTelemetryEvent({
          kind: 'dj_transition',
          severity: 'info',
          trackId: s.currentTrack.id,
          trackTitle: s.currentTrack.title,
          trackArtist: s.currentTrack.artist,
          message: `DJ Flow transition (${activePreset})`,
          details: { preset: activePreset },
        });
        scheduleFlush(1_200);
      }

      if (s.playbackError && s.playbackError !== prev.playbackError) {
        errorCount += 1;
        lastError = s.playbackError.slice(0, 240);
        emitTelemetryEvent({
          kind: 'playback_error',
          severity: 'error',
          trackId: s.currentTrack.id,
          trackTitle: s.currentTrack.title,
          trackArtist: s.currentTrack.artist,
          provider: guessTrackProvider(s.currentTrack.id),
          message: s.playbackError.slice(0, 300),
        });
        flush(true, false);
      }

      if (s.isPlaying && s.isBuffering) {
        if (bufferingStartedAt === null) bufferingStartedAt = Date.now();
      } else {
        if (activeStallLogged && bufferingStartedAt !== null) {
          emitTelemetryEvent({
            kind: 'stream_recovered',
            severity: 'info',
            trackId: s.currentTrack.id,
            trackTitle: s.currentTrack.title,
            trackArtist: s.currentTrack.artist,
            latencyMs: Date.now() - bufferingStartedAt,
            message: 'Stream recovered after buffering stall',
          });
        }
        bufferingStartedAt = null;
        activeStallLogged = false;
      }
    } catch {
      // Passive observer must never propagate errors.
    }
  });

  const onWindowError = (event: ErrorEvent) => {
    errorCount += 1;
    lastError = (event.message || 'Uncaught script error').slice(0, 240);
    emitTelemetryEvent({
      kind: 'client_error',
      severity: 'error',
      message: `${event.message || 'Script error'} (${event.filename ? event.filename.split('/').pop() : 'unknown'}:${event.lineno || 0})`,
    });
    scheduleFlush(1_000);
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason || 'Unhandled promise rejection');
    errorCount += 1;
    lastError = reason.slice(0, 240);
    emitTelemetryEvent({
      kind: 'client_error',
      severity: 'error',
      message: `Unhandled rejection: ${reason.slice(0, 260)}`,
    });
    scheduleFlush(1_000);
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') flush(true, true);
    else scheduleFlush(600);
  };
  const onPageHide = () => flush(true, true);

  const heartbeat = setInterval(() => {
    if (bufferingStartedAt !== null && !activeStallLogged && Date.now() - bufferingStartedAt >= STALL_THRESHOLD_MS) {
      activeStallLogged = true;
      stallCount += 1;
      const s = usePlayerStore.getState();
      lastError = 'Playback buffering > 6s';
      emitTelemetryEvent({
        kind: 'stream_stalled',
        severity: 'warn',
        trackId: s.currentTrack.id,
        trackTitle: s.currentTrack.title,
        trackArtist: s.currentTrack.artist,
        provider: guessTrackProvider(s.currentTrack.id),
        latencyMs: Date.now() - bufferingStartedAt,
        message: 'Stream buffered for over 6 seconds',
      });
    }
    if (document.visibilityState === 'visible' || usePlayerStore.getState().isPlaying) {
      flush(true, false);
    }
  }, HEARTBEAT_INTERVAL_MS);

  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  return () => {
    flush(true, true);
    unsubscribe();
    clearInterval(heartbeat);
    if (flushTimer) clearTimeout(flushTimer);
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    if (activeTokenProvider === getToken) activeTokenProvider = null;
  };
}
