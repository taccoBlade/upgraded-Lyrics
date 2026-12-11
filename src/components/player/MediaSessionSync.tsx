'use client';

import { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { MediaSessionManager } from '@/engine/playback/MediaSessionManager';

export function MediaSessionSync() {
  const managerRef = useRef<MediaSessionManager | null>(null);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const mode = usePlayerStore((s) => s.mode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentSec = usePlayerStore((s) => Math.floor(s.currentTimeMs / 1000));
  const durationMs = usePlayerStore((s) => s.durationMs);

  useEffect(() => {
    const bridge = (window as Window & { GatekeepAndroidPlayback?: { postMessage(message: string): void } })
      .GatekeepAndroidPlayback;
    bridge?.postMessage(JSON.stringify({
      playing: mode === 'demo' && isPlaying && Boolean(currentTrack.title),
      title: currentTrack.title,
      artist: currentTrack.artist,
    }));
  }, [currentTrack.title, currentTrack.artist, isPlaying, mode]);

  useEffect(() => {
    if (!isPlaying) return;
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
    if (!audioSession) return;
    const previous = audioSession.type;
    audioSession.type = 'playback';
    return () => { audioSession.type = previous; };
  }, [isPlaying]);

  // Initialize and wire action handlers
  useEffect(() => {
    const manager = new MediaSessionManager();
    managerRef.current = manager;

    const pause = () => {
      const state = usePlayerStore.getState();
      if (state.mode === 'spotify') {
        useSpotifyStore.getState().executePlaybackCommand('pause');
      } else {
        state.setIsPlaying(false);
      }
    };
    window.addEventListener('gatekeep-android-pause', pause);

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

    return () => {
      window.removeEventListener('gatekeep-android-pause', pause);
      manager.dispose();
    };
  }, []);

  // Sync metadata
  useEffect(() => {
    const manager = managerRef.current;
    if (!manager || !manager.isSupported()) return;

    if (currentTrack && currentTrack.title) {
      manager.updateMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist || 'Unknown Artist',
        album: currentTrack.album || 'GATEKEEP',
        albumArt: currentTrack.albumArt || undefined,
      });
    } else {
      manager.updateMetadata(null);
    }
  }, [currentTrack?.title, currentTrack?.artist, currentTrack?.album, currentTrack?.albumArt]);

  // Sync playback state
  useEffect(() => {
    const manager = managerRef.current;
    if (!manager || !manager.isSupported()) return;

    manager.updatePlaybackState(isPlaying ? 'playing' : 'paused');
  }, [isPlaying]);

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
