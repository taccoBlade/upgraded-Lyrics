'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type Hls from 'hls.js';
import { getSharedFrameBus, clampDeltaTime } from '@/engine/runtime';
import { musicRequestHeaders } from '@/lib/account/client';
import { SyncCore } from '@/engine/sync';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { YouTubeEmbedPlayer } from './YouTubeEmbedPlayer';

const silence = { bass: 0, mid: 0, treble: 0, overall: 0, analysisAvailable: false } as const;
const BACKGROUND_TRANSITION_MS = 1500;

async function supportsDirectAudio(source: string, signal: AbortSignal) {
  async function probe(range: string) {
    const response = await fetch(source, { headers: { Range: range }, signal, cache: 'no-store' });
    await response.body?.cancel();
    return response.status === 206 ? response.headers.get('content-range') : null;
  }
  const first = await probe('bytes=0-0');
  const size = Number(first?.match(/^bytes 0-0\/(\d+)$/)?.[1]);
  if (!Number.isSafeInteger(size) || size < 1) return false;
  // Some signed streams serve the beginning but refuse ranges later in the file.
  const last = size - 1;
  return last === 0 || await probe(`bytes=${last}-${last}`) === `bytes ${last}-${last}/${size}`;
}

// The existing dock is the only playback UI; this element supplies audio and timing.
export function YouTubeMusicPlayer({ videoId }: { videoId: string }) {
  const [transport, setTransport] = useState<'auto' | 'segmented' | 'embed'>('auto');
  const onUnavailable = useCallback((trySegmented: boolean) => {
    setTransport(trySegmented ? 'segmented' : 'embed');
  }, []);
  useEffect(() => {
    if (transport !== 'embed') return;
    const trackId = 'ytmusic:' + videoId;
    usePlayerStore.setState({ youtubeFallbackTrackId: trackId });
    return () => {
      if (usePlayerStore.getState().youtubeFallbackTrackId === trackId)
        usePlayerStore.setState({ youtubeFallbackTrackId: null });
    };
  }, [transport, videoId]);
  return transport === 'embed' ? <YouTubeEmbedPlayer videoId={videoId} />
    : <DirectMusicPlayer key={transport} videoId={videoId} preferSegmented={transport === 'segmented'} onUnavailable={onUnavailable} />;
}

function DirectMusicPlayer({ videoId, preferSegmented, onUnavailable }: {
  videoId: string; preferSegmented: boolean; onUnavailable: (trySegmented: boolean) => void;
}) {
  const host = useRef<HTMLAudioElement>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const audio = host.current!;
    const store = usePlayerStore;
    let disposed = false, started = false, failed = false;
    let switching = false;
    let usingDirectFile = false;
    let hasPlayed = false;
    let hiddenSince: number | null = null;
    let triedBackgroundResume = false;
    let hls: Hls | undefined;
    let frame = 0, frameIndex = 0, previousTime = performance.now(), clock = 0, lastBridge = 0;
    const controller = new AbortController();
    const sync = new SyncCore();
    const initial = store.getState();
    sync.loadLyrics(initial.lyrics, initial.durationMs);
    sync.setSyncOffsetMs(initial.syncOffsetMs);
    initial.setAudioAnalysisStatus(false, 'UNSUPPORTED');
    const active = () => !disposed && store.getState().currentTrack.id === 'ytmusic:' + videoId && store.getState().mode === 'demo';

    function fail(message: string) {
      if (!active()) return;
      failed = true;
      store.setState({ isPlaying: false, isBuffering: false, playbackError: message });
    }
    function startFallback() {
      if (!active() || switching) return;
      switching = true;
      const state = store.getState();
      store.setState({
        isBuffering: state.isPlaying,
        playbackError: null,
        seekTarget: state.seekTarget ?? (started ? Math.round(audio.currentTime * 1000) : state.currentTimeMs),
      });
      onUnavailable(usingDirectFile);
    }
    function updateVolume() {
      const s = store.getState();
      audio.volume = s.volume;
      audio.muted = s.isMuted;
    }
    function applySeek() {
      const s = store.getState();
      if (s.seekTarget === null || audio.readyState < 1) return;
      try {
        const target = Math.max(0, s.seekTarget / 1000);
        if (Math.abs(audio.currentTime - target) > 0.05) audio.currentTime = target;
        s.clearSeekTarget();
      } catch { /* Retry when metadata arrives. */ }
    }
    function play() {
      if (!started || failed || switching || !active()) return;
      void audio.play().catch(error => {
        if (!active()) return;
        if (error?.name === 'NotAllowedError') {
          store.setState({ isPlaying: false, isBuffering: false, isAutoplayBlocked: true });
        } else if (error?.name !== 'AbortError') startFallback();
      });
    }
    function tick(now: number) {
      if (!active()) return;
      const s = store.getState();
      const time = Math.round(audio.currentTime * 1000) || 0;
      const delta = clampDeltaTime(now - previousTime);
      previousTime = now;
      if (s.isPlaying && !s.isBuffering) clock += delta;
      getSharedFrameBus().broadcast({
        timeMs: time, pulse: silence, sync: sync.resolveWordSyncState(time, sync.findActiveLineIndex(time)),
        deltaTimeMs: delta, clockTimeMs: clock, frameIndex: ++frameIndex, isPlaying: s.isPlaying,
      });
      if (now - lastBridge >= 90) {
        lastBridge = now;
        updatePosition();
      }
      frame = requestAnimationFrame(tick);
    }
    // The browser can stop rendering frames while its media player keeps running.
    const updatePosition = () => {
      if (!active() || !started) return;
      const s = store.getState();
      const time = Math.round(audio.currentTime * 1000);
      const duration = Math.round(audio.duration * 1000);
      if (Number.isFinite(time) && time !== s.currentTimeMs && s.seekTarget === null) s.setCurrentTimeMs(time);
      if (Number.isFinite(duration) && duration > 0 && duration !== s.durationMs) s.setDurationMs(duration);
    };
    function recoverBackgroundPause() {
      if (!active() || !hasPlayed || !document.hidden || !audio.paused || audio.ended ||
          audio.error || failed || switching || triedBackgroundResume || !store.getState().isPlaying) return false;
      const { audioSession } = navigator as Navigator & { audioSession?: { state: string } };
      if (audioSession?.state === 'interrupted') return false;
      hiddenSince ??= performance.now();
      if (performance.now() - hiddenSince > BACKGROUND_TRANSITION_MS) return false;
      triedBackgroundResume = true;
      play();
      return true;
    }
    const onVisibilityChange = () => {
      updatePosition();
      if (document.hidden) {
        hiddenSince ??= performance.now();
        recoverBackgroundPause();
        return;
      }
      hiddenSince = null;
      triedBackgroundResume = false;
      if (store.getState().isPlaying && audio.paused && !audio.ended) play();
    };
    const onPlaying = () => {
      if (!active()) return;
      hasPlayed = true;
      store.setState({ isPlaying: true, isBuffering: false, isAutoplayBlocked: false, playbackError: null });
    };
    const onPause = () => {
      if (!active() || switching || !audio.paused || audio.ended || audio.error) return;
      if (!recoverBackgroundPause()) store.setState({ isPlaying: false, isBuffering: false });
    };
    const onWaiting = () => { if (active()) store.setState({ isBuffering: true }); };
    const onLoaded = () => { if (active()) applySeek(); };
    const onError = startFallback;
    const onEnded = () => {
      if (!active()) return;
      const s = store.getState();
      if (s.repeatMode === 'track' || (s.repeatMode === 'queue' && s.queue.length === 1)) {
        audio.currentTime = 0;
        play();
      } else if (s.queueIndex + 1 < s.queue.length || s.repeatMode === 'queue') s.nextTrack();
      else store.setState({ isPlaying: false, isBuffering: false });
    };
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('timeupdate', updatePosition);
    audio.addEventListener('durationchange', updatePosition);
    audio.addEventListener('error', onError);
    audio.addEventListener('ended', onEnded);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const unsubscribe = store.subscribe((s, prev) => {
      if (!active()) return;
      if (s.lyrics !== prev.lyrics || s.durationMs !== prev.durationMs) sync.loadLyrics(s.lyrics, s.durationMs);
      if (s.syncOffsetMs !== prev.syncOffsetMs) sync.setSyncOffsetMs(s.syncOffsetMs);
      if (failed && s.isPlaying && !prev.isPlaying) { setAttempt(n => n + 1); return; }
      if (!started) return;
      if (s.volume !== prev.volume || s.isMuted !== prev.isMuted) updateVolume();
      if (s.seekTarget !== null && s.seekTarget !== prev.seekTarget) applySeek();
      if (s.isPlaying !== prev.isPlaying) { if (s.isPlaying) play(); else audio.pause(); }
    });

    void (async () => {
      let authorized = false;
      try {
        const response = await fetch('/api/music?play=' + videoId, {
          headers: await musicRequestHeaders(), signal: controller.signal, cache: 'no-store', credentials: 'same-origin',
        });
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) throw new Error('Sign in with Google to play this recording.');
          throw new Error('Could not start the music session. Press Retry.');
        }
        authorized = true;
        const mediaSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        const source = '/api/music/stream?videoId=' + videoId;
        const playlist = source + '&format=hls';
        const nativeHls = Boolean(audio.canPlayType('application/vnd.apple.mpegurl'));
        const probeSignal = AbortSignal.any([mediaSignal, AbortSignal.timeout(4500)]);
        const direct = !preferSegmented && await supportsDirectAudio(source, probeSignal).catch(() => false);
        let useHls = false;
        const mediaSource = !nativeHls && !direct ? (await import('hls.js')).default : undefined;
        if (!direct && (nativeHls || mediaSource?.isSupported())) {
          const response = await fetch(playlist, { signal: mediaSignal, cache: 'no-store' });
          useHls = response.ok;
          await response.body?.cancel();
        }
        if (!direct && !useHls) throw new Error('The music provider could not serve this recording.');
        if (!active()) return;
        usingDirectFile = direct;
        started = true;
        updateVolume();
        if (useHls && !nativeHls && mediaSource) {
          hls = new mediaSource({ maxBufferLength: 90, maxMaxBufferLength: 90 });
          hls.on(mediaSource.Events.MANIFEST_PARSED, () => {
            if (active() && store.getState().isPlaying) play();
          });
          hls.on(mediaSource.Events.ERROR, (_, detail) => {
            if (detail.fatal) startFallback();
          });
          hls.loadSource(playlist);
          hls.attachMedia(audio);
        } else {
          audio.src = useHls ? playlist : source;
          audio.load();
          if (store.getState().isPlaying) play();
        }
        frame = requestAnimationFrame(tick);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (authorized) startFallback();
        else fail(error instanceof Error ? error.message : 'Could not start this recording.');
      }
    })();

    return () => {
      disposed = true;
      controller.abort();
      unsubscribe();
      cancelAnimationFrame(frame);
      hls?.destroy();
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('timeupdate', updatePosition);
      audio.removeEventListener('durationchange', updatePosition);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('ended', onEnded);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [videoId, attempt, preferSegmented, onUnavailable]);

  return <audio ref={host} aria-hidden="true" preload="none" />;
}
