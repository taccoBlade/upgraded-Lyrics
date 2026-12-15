'use client';

import { useEffect, useRef, useState } from 'react';
import { getSharedFrameBus, clampDeltaTime } from '@/engine/runtime';
import { musicRequestHeaders } from '@/lib/account/client';
import { SyncCore } from '@/engine/sync';
import { usePlayerStore } from '@/stores/usePlayerStore';

type YouTubeWindow = Window & { YT?: typeof YT; onYouTubeIframeAPIReady?: () => void };
let apiReady: Promise<typeof YT> | undefined;

function playerApi() {
  const win = window as YouTubeWindow;
  if (win.YT?.Player) return Promise.resolve(win.YT);
  if (apiReady) return apiReady;
  apiReady = new Promise<typeof YT>((resolve, reject) => {
    const script = document.createElement('script');
    const previous = win.onYouTubeIframeAPIReady;
    const fail = () => {
      clearTimeout(timer);
      win.onYouTubeIframeAPIReady = previous;
      script.remove();
      apiReady = undefined;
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
  return apiReady;
}

const silence = { bass: 0, mid: 0, treble: 0, overall: 0, analysisAvailable: false } as const;

export function YouTubeEmbedPlayer({ videoId }: { videoId: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const mount = host.current!;
    const node = document.createElement('div');
    mount.replaceChildren(node);
    const store = usePlayerStore;
    const active = () => !disposed && store.getState().currentTrack.id === 'ytmusic:' + videoId && store.getState().mode === 'demo';
    let disposed = false, ready = false, failed = false;
    let player: YT.Player | undefined;
    let frame = 0, frameIndex = 0, previousTime = performance.now(), clock = 0, lastBridge = 0;
    const sync = new SyncCore();
    const initial = store.getState();
    sync.loadLyrics(initial.lyrics, initial.durationMs);
    sync.setSyncOffsetMs(initial.syncOffsetMs);
    initial.setAudioAnalysisStatus(false, 'UNSUPPORTED');
    function fail(message: string) {
      if (!active()) return;
      failed = true;
      store.setState({ isPlaying: false, isBuffering: false, playbackError: message });
    }
    function updateVolume() {
      const s = store.getState();
      player?.setVolume(Math.round(s.volume * s.sleepGain * 100));
      if (s.isMuted) player?.mute(); else player?.unMute();
    }
    function applySeek() {
      const s = store.getState();
      if (s.seekTarget === null) return;
      player?.seekTo(s.seekTarget / 1000, true);
      s.clearSeekTarget();
    }
    function tick(now: number) {
      if (!active() || !player || !ready) return;
      const s = store.getState();
      const time = Math.round(player.getCurrentTime() * 1000) || 0;
      const delta = clampDeltaTime(now - previousTime);
      previousTime = now;
      if (s.isPlaying && !s.isBuffering) clock += delta;
      getSharedFrameBus().broadcast({ timeMs: time, pulse: silence, sync: sync.resolveWordSyncState(time, sync.findActiveLineIndex(time)),
        deltaTimeMs: delta, clockTimeMs: clock, frameIndex: ++frameIndex, isPlaying: s.isPlaying });
      if (now - lastBridge >= 90) {
        lastBridge = now;
        if (time !== s.currentTimeMs && s.seekTarget === null) s.setCurrentTimeMs(time);
        const duration = Math.round(player.getDuration() * 1000);
        if (duration > 0 && duration !== s.durationMs) s.setDurationMs(duration);
      }
      frame = requestAnimationFrame(tick);
    }
    const unsubscribe = store.subscribe((s, prev) => {
      if (!active()) return;
      if (s.lyrics !== prev.lyrics || s.durationMs !== prev.durationMs) sync.loadLyrics(s.lyrics, s.durationMs);
      if (s.syncOffsetMs !== prev.syncOffsetMs) sync.setSyncOffsetMs(s.syncOffsetMs);
      if (failed && s.isPlaying && !prev.isPlaying) { setAttempt(n => n + 1); return; }
      if (!ready || !player) return;
      if (s.sleepGain !== prev.sleepGain || s.volume !== prev.volume || s.isMuted !== prev.isMuted) updateVolume();
      if (s.seekTarget !== null && s.seekTarget !== prev.seekTarget) applySeek();
      if (s.isPlaying !== prev.isPlaying) {
        if (s.isPlaying) {
          if (s.seekTarget) applySeek(); else s.clearSeekTarget();
          player.playVideo();
        } else player.pauseVideo();
      }
    });
    const timeout = window.setTimeout(() => { if (!ready) fail('YouTube could not load this player. Press Play to retry.'); }, 22000);
    const controller = new AbortController();
    async function authorizePlayer() {
      const res = await fetch('/api/music?play=' + videoId, { headers: await musicRequestHeaders(), signal: controller.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('Could not start the music session. Press Retry.');
      return playerApi();
    }
    void authorizePlayer().then(api => {
      if (!active()) return;
      player = new api.Player(node, {
        width: '100%', height: '100%', videoId,
        playerVars: { origin: location.origin, playsinline: 1, controls: 0, disablekb: 1 },
        events: {
          onReady: () => {
            if (!active() || failed) return;
            clearTimeout(timeout);
            ready = true;
            player?.getIframe().setAttribute('tabindex', '-1');
            updateVolume();
            // Seeking from the unstarted state can itself start playback.
            const s = store.getState();
            if (s.isPlaying) {
              if (s.seekTarget) applySeek(); else s.clearSeekTarget();
              player?.playVideo();
            }
            frame = requestAnimationFrame(tick);
          },
          onAutoplayBlocked: () => {
            if (active()) store.setState({ isPlaying: false, isBuffering: false, isAutoplayBlocked: true });
          },
          onStateChange: ({ data }) => {
            if (!active() || failed) return;
            if (data === api.PlayerState.ENDED) {
              const s = store.getState();
              if (s.sleepTimer?.choice === 'end' || (!s.isPlaying && s.sleepGain === 0)) {
                store.setState({ isPlaying: false, isBuffering: false, sleepTimer: null, sleepGain: 0 });
              } else if (s.repeatMode === 'track' || (s.repeatMode === 'queue' && s.queue.length === 1)) {
                player?.seekTo(0, true); player?.playVideo();
              } else if (s.queueIndex + 1 < s.queue.length || s.repeatMode === 'queue') s.nextTrack();
              else store.setState({ isPlaying: false, isBuffering: false });
            } else if (data === api.PlayerState.PLAYING || data === api.PlayerState.PAUSED) {
              store.setState({ isPlaying: data === api.PlayerState.PLAYING, isBuffering: false, isAutoplayBlocked: false, playbackError: null });
            } else if (data === api.PlayerState.BUFFERING) store.setState({ isBuffering: true });
          },
          onError: ({ data }) => fail([100, 101, 150].includes(data)
            ? 'YouTube has made this recording unavailable in the embedded player.'
            : 'YouTube playback failed (' + data + '). Press Play to retry.'),
        },
      });
    }).catch(error => fail(error.message || 'Could not load the YouTube player. Press Play to retry.'));
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timeout);
      unsubscribe();
      cancelAnimationFrame(frame);
      player?.destroy();
      mount.replaceChildren();
    };
  }, [videoId, attempt]);
  return <aside aria-hidden="true" inert style={{ position: 'fixed', left: '-9999px', top: '0px', width: '200px', height: '200px', opacity: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: -50 }} className="[&_iframe]:pointer-events-none">
    <div ref={host} className="h-full w-full" />
  </aside>;
}
