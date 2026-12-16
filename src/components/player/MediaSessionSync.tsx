'use client';

import { useCallback, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { youtubeVideoId } from '@/lib/youtubeMusic';
import { MediaSessionManager } from '@/engine/playback/MediaSessionManager';

export function MediaSessionSync() {
  const managerRef = useRef<MediaSessionManager | null>(null);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentSec = usePlayerStore((s) => Math.floor(s.currentTimeMs / 1000));
  const durationMs = usePlayerStore((s) => s.durationMs);
  const youtubeFallbackTrackId = usePlayerStore((s) => s.youtubeFallbackTrackId);

  useEffect(() => {
    const bridge = (window as Window & { GatekeepAndroidPlayback?: { postMessage(message: string): void } })
      .GatekeepAndroidPlayback;
    if (!bridge) return;
    // Publish before WebView can suspend React commits during screen lock.
    const publish = () => {
      const { currentTrack: track, mode, isPlaying } = usePlayerStore.getState();
      const cover = track.albumArt || '';
      const active = mode === 'demo' && Boolean(track.title);
      bridge.postMessage(JSON.stringify({
        active, playing: active && isPlaying,
        title: track.title.slice(0, 256), artist: (track.artist || '').slice(0, 256),
        cover: cover.startsWith('https://') && cover.length <= 2048 ? cover : '',
        video: youtubeVideoId(track.id),
      }));
    };
    publish();
    const stop = usePlayerStore.subscribe((s, prev) => {
      if (s.isPlaying !== prev.isPlaying || s.mode !== prev.mode || s.currentTrack !== prev.currentTrack) publish();
    });
    document.addEventListener('visibilitychange', publish);
    window.addEventListener('gatekeep-screen-off', publish);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', publish);
      window.removeEventListener('gatekeep-screen-off', publish);
    };
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
    if (!audioSession) return;
    const previous = audioSession.type;
    audioSession.type = 'playback';
    return () => { audioSession.type = previous; };
  }, [isPlaying]);

  const registerActionHandlers = useCallback((manager: MediaSessionManager) => {
    const pause = () => {
      const state = usePlayerStore.getState();
      if (state.mode === 'spotify') {
        useSpotifyStore.getState().executePlaybackCommand('pause');
      } else {
        state.setIsPlaying(false);
      }
    };

    manager.setActionHandlers({
      play: () => {
        const state = usePlayerStore.getState();
        if (state.mode === 'spotify') {
          useSpotifyStore.getState().executePlaybackCommand('play');
        } else {
          state.setIsPlaying(true);
        }
      },
      pause,
      seekto: (details) => {
        if (details.seekTime !== undefined) {
          usePlayerStore.getState().seekTo(details.seekTime * 1000);
        }
      },
      seekforward: (details) => {
        const offsetSec = details.seekOffset ?? 10;
        const state = usePlayerStore.getState();
        state.seekTo(state.currentTimeMs + offsetSec * 1000);
      },
      seekbackward: (details) => {
        const offsetSec = details.seekOffset ?? 10;
        const state = usePlayerStore.getState();
        state.seekTo(state.currentTimeMs - offsetSec * 1000);
      },
      previoustrack: () => usePlayerStore.getState().prevTrack(),
      nexttrack: () => usePlayerStore.getState().nextTrack(),
      stop: () => {
        const state = usePlayerStore.getState();
        state.setIsPlaying(false);
        state.seekTo(0);
      },
    });
    return pause;
  }, []);

  const syncMetadataAndState = useCallback((manager: MediaSessionManager) => {
    if (!manager.isSupported()) return;
    const state = usePlayerStore.getState();
    const track = state.currentTrack;
    if (track && track.title) {
      manager.updateMetadata({
        title: track.title,
        artist: track.artist || 'Unknown Artist',
        album: track.album || 'GATEKEEP',
        albumArt: track.albumArt || undefined,
      });
    } else {
      manager.updateMetadata(null);
    }
    manager.updatePlaybackState(state.isPlaying ? 'playing' : 'paused');
  }, []);

  // Initialize and wire action handlers + re-assert ownership when screen locks or fallback iframe starts
  useEffect(() => {
    const manager = new MediaSessionManager();
    managerRef.current = manager;
    const pause = registerActionHandlers(manager);
    const play = () => usePlayerStore.getState().setIsPlaying(true);
    const next = () => usePlayerStore.getState().nextTrack();
    const previous = () => usePlayerStore.getState().prevTrack();
    window.addEventListener('gatekeep-android-play', play);
    window.addEventListener('gatekeep-android-next', next);
    window.addEventListener('gatekeep-android-previous', previous);
    window.addEventListener('gatekeep-android-pause', pause);

    const onVisibility = () => {
      registerActionHandlers(manager);
      syncMetadataAndState(manager);
    };
    window.addEventListener('gatekeep-mediasession-reclaim', onVisibility);
    window.addEventListener('focus', onVisibility);
    window.addEventListener('pageshow', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('gatekeep-android-play', play);
      window.removeEventListener('gatekeep-android-next', next);
      window.removeEventListener('gatekeep-android-previous', previous);
      window.removeEventListener('gatekeep-android-pause', pause);
      window.removeEventListener('gatekeep-mediasession-reclaim', onVisibility);
      window.removeEventListener('focus', onVisibility);
      window.removeEventListener('pageshow', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
      manager.dispose();
    };
  }, [registerActionHandlers, syncMetadataAndState]);

  // Sync metadata, action handlers & playback state across native audio and YT fallback transitions
  useEffect(() => {
    const manager = managerRef.current;
    if (!manager || !manager.isSupported()) return;

    registerActionHandlers(manager);
    syncMetadataAndState(manager);

    if (!youtubeFallbackTrackId && !isPlaying) return;
    // Cross-origin YT embed overrides child-frame mediaSession on buffer/play; reclaim parent session repeatedly after settle.
    const reclaimDelays = youtubeFallbackTrackId ? [160, 650, 1400, 2800] : [350];
    const reclaimTimers = reclaimDelays.map((delayMs) =>
      window.setTimeout(() => {
        registerActionHandlers(manager);
        syncMetadataAndState(manager);
      }, delayMs)
    );
    return () => {
      for (const tid of reclaimTimers) {
        window.clearTimeout(tid);
      }
    };
  }, [
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artist,
    currentTrack?.album,
    currentTrack?.albumArt,
    isPlaying,
    youtubeFallbackTrackId,
    registerActionHandlers,
    syncMetadataAndState,
  ]);

  // Sync position state (throttled inside manager)
  useEffect(() => {
    const manager = managerRef.current;
    if (!manager || !manager.isSupported()) return;

    if (durationMs > 0) {
      manager.updatePositionState({
        duration: durationMs / 1000,
        position: currentSec,
        playbackRate: 1.0,
      });
    }
  }, [currentSec, durationMs]);

  return null;
}
