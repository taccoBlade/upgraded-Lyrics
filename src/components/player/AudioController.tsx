'use client';

import { useEffect, useRef, useCallback } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { registerActiveAnalyser } from '@/lib/audioAnalysis';
import { Volume2 } from 'lucide-react';

export function AudioController() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceConnectedRef = useRef(false);

  const mode = usePlayerStore((s) => s.mode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const currentTrackIdRef = useRef<string>(currentTrack.id);
  const seekTarget = usePlayerStore((s) => s.seekTarget);
  const isAutoplayBlocked = usePlayerStore((s) => s.isAutoplayBlocked);
  const lastTrackChangeTimeRef = useRef<number>(Date.now());

  const setCurrentTimeMs = usePlayerStore((s) => s.setCurrentTimeMs);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setIsAutoplayBlocked = usePlayerStore((s) => s.setIsAutoplayBlocked);
  const clearSeekTarget = usePlayerStore((s) => s.clearSeekTarget);
  const nextTrack = usePlayerStore((s) => s.nextTrack);

  const lastPollTimestamp = useSpotifyStore((s) => s.lastPollTimestamp);
  const spotifyProgressMs = useSpotifyStore((s) => s.spotifyProgressMs);

  // Sync volume and mute to audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
      audioRef.current.muted = isMuted;
    }
  }, [volume, isMuted]);

  // Handle Seek requests
  useEffect(() => {
    if (seekTarget !== null && audioRef.current && mode === 'demo') {
      audioRef.current.currentTime = seekTarget / 1000;
      clearSeekTarget();
    }
  }, [seekTarget, mode, clearSeekTarget]);

  const ensureAudioNodes = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || sourceConnectedRef.current) return;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.8;

      const source = ctx.createMediaElementSource(audio);
      source.connect(analyser);
      analyser.connect(ctx.destination);

      sourceConnectedRef.current = true;
      registerActiveAnalyser(analyser);
    } catch (err) {
      console.warn('Web Audio DSP connection skipped:', err);
    }
  }, []);

  // Immediately pause HTML audio when switching away from demo mode or when no audio source
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (mode !== 'demo' || !currentTrack.audioSrc) {
      if (!audio.paused) {
        audio.pause();
      }
    }
  }, [mode, currentTrack.audioSrc]);

  // Handle track changes in Demo mode
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || mode !== 'demo') return;

    const rawSrc = currentTrack.audioSrc;
    if (!rawSrc) {
      if (!audio.paused) audio.pause();
      return;
    }

    const resolvedTarget = new URL(rawSrc, window.location.origin).href;
    const trackChanged = currentTrackIdRef.current !== currentTrack.id;
    currentTrackIdRef.current = currentTrack.id;

    if (audio.src !== resolvedTarget || trackChanged) {
      lastTrackChangeTimeRef.current = Date.now();
      audio.src = rawSrc;
      audio.load();

      if (isPlaying) {
        audio
          .play()
          .then(() => {
            setIsAutoplayBlocked(false);
            ensureAudioNodes();
          })
          .catch((err) => {
            if (err.name === 'NotAllowedError') {
              setIsAutoplayBlocked(true);
            } else {
              console.warn('Audio play failed:', err);
            }
          });
      }
    }
  }, [currentTrack.id, currentTrack.audioSrc, mode, isPlaying, setIsAutoplayBlocked, ensureAudioNodes]);

  // Handle Play / Pause commands in Demo mode
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (mode !== 'demo' || !currentTrack.audioSrc) {
      if (!audio.paused) audio.pause();
      return;
    }

    if (isPlaying) {
      if (audio.paused) {
        audio
          .play()
          .then(() => {
            setIsAutoplayBlocked(false);
            ensureAudioNodes();
          })
          .catch((err) => {
            if (err.name === 'NotAllowedError') {
              setIsAutoplayBlocked(true);
            } else {
              console.warn('Audio play failed:', err);
            }
          });
      }
    } else {
      if (!audio.paused) {
        audio.pause();
      }
    }
  }, [isPlaying, mode, currentTrack.audioSrc, setIsAutoplayBlocked, ensureAudioNodes]);

  // High-frequency 60fps requestAnimationFrame synchronization loop
  const syncLoop = useCallback(() => {
    const playerState = usePlayerStore.getState();

    if (playerState.mode === 'demo') {
      const audio = audioRef.current;
      if (audio && !audio.paused && !audio.seeking) {
        const timeMs = Math.round(audio.currentTime * 1000);
        playerState.setCurrentTimeMs(timeMs);
      }
    } else if (playerState.mode === 'spotify') {
      // 60fps interpolation for Spotify observer mode
      const spotifyState = useSpotifyStore.getState();
      const lastPoll = spotifyState.lastPollTimestamp;
      const baseProgress = spotifyState.spotifyProgressMs;

      if (playerState.isPlaying && lastPoll > 0) {
        const elapsed = performance.now() - lastPoll;
        const interpolated = Math.min(
          playerState.durationMs,
          Math.max(0, Math.round(baseProgress + elapsed))
        );
        playerState.setCurrentTimeMs(interpolated);
      } else if (!playerState.isPlaying && baseProgress > 0 && playerState.currentTimeMs !== baseProgress) {
        playerState.setCurrentTimeMs(baseProgress);
      }
    }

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
  const handleEnded = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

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
  }, [nextTrack]);

  const handleError = useCallback((e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
    console.warn('Demo audio error encountered:', e);
    // CRITICAL: NEVER call nextTrack() on error to prevent cascading skip storms.
    // If an external audio preview fails (CORS / network / expired CDN URL), fall back safely to a reliable local audio track:
    const audio = audioRef.current;
    if (audio && audio.src && audio.src.includes('audio-ssl.itunes.apple.com')) {
      audio.src = '/demo/bathroom-vibes/somebody-else.mp3';
      audio.load();
      if (usePlayerStore.getState().isPlaying) {
        audio.play().catch(() => {});
      }
    }
  }, []);

  const handleManualUnmute = () => {
    if (audioRef.current) {
      audioRef.current
        .play()
        .then(() => {
          setIsAutoplayBlocked(false);
          setIsPlaying(true);
        })
        .catch((err) => {
          console.error('Manual play failed:', err);
        });
    }
  };

  return (
    <>
      {/* Hidden audio element for Demo playback with CORS and resilience guards */}
      <audio
        ref={audioRef}
        preload="auto"
        crossOrigin="anonymous"
        onEnded={handleEnded}
        onError={handleError}
      />

      {/* Autoplay Resilience Pill */}
      {isAutoplayBlocked && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 animate-bounce">
          <button
            onClick={handleManualUnmute}
            className="flex items-center space-x-2.5 px-5 py-2.5 rounded-full bg-gradient-to-r from-violet-600 to-cyan-500 text-white font-medium text-sm shadow-xl shadow-cyan-500/20 hover:scale-105 active:scale-95 transition-all border border-white/20"
          >
            <Volume2 className="w-4 h-4 animate-pulse" />
            <span>Audio blocked by browser — Click to Unmute &amp; Play</span>
          </button>
        </div>
      )}
    </>
  );
}
