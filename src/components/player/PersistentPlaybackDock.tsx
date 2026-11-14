'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { Music, Play, Pause, SkipForward, SkipBack, Maximize2, Minimize2 } from 'lucide-react';

export function PersistentPlaybackDock() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  // Re-render once per second instead of 60fps to eliminate CPU thrashing
  const currentSec = usePlayerStore((s) => Math.floor(s.currentTimeMs / 1000));
  const durationSec = Math.floor((currentTrack.durationMs || 1000) / 1000);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const mode = usePlayerStore((s) => s.mode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const executePlaybackCommand = useSpotifyStore((s) => s.executePlaybackCommand);
  const pollCurrentlyPlaying = useSpotifyStore((s) => s.pollCurrentlyPlaying);
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  if (!isHudVisible) return null;

  const handleTogglePlay = async () => {
    triggerHaptic('light');
    if (mode === 'spotify') {
      await executePlaybackCommand(isPlaying ? 'pause' : 'play');
      setTimeout(pollCurrentlyPlaying, 250);
    } else {
      togglePlay();
    }
  };

  const handleNext = async () => {
    triggerHaptic('light');
    if (mode === 'spotify') {
      await executePlaybackCommand('next');
      setTimeout(pollCurrentlyPlaying, 350);
    } else {
      nextTrack();
    }
  };

  const handlePrev = async () => {
    triggerHaptic('light');
    if (mode === 'spotify') {
      await executePlaybackCommand('previous');
      setTimeout(pollCurrentlyPlaying, 350);
    } else {
      prevTrack();
    }
  };

  const progressPct = Math.max(0, Math.min(100, (currentSec / Math.max(1, durationSec)) * 100));

  const formatTime = (totalSec: number) => {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const totalTime = formatTime(durationSec);
  const elapsedTime = formatTime(currentSec);

  return (
    <aside
      className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-30 select-none w-[calc(100%-2rem)] max-w-sm sm:max-w-md pointer-events-auto"
      aria-label="Persistent playback dock"
    >
      <div className="relative rounded-2xl border border-white/10 bg-[#0A0C10]/85 backdrop-blur-2xl px-3.5 py-2.5 sm:px-4 sm:py-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.8)] overflow-hidden transition-all duration-300">
        {/* Discrete Top Micro Progress Bar */}
        <div className="absolute top-0 inset-x-0 h-[2px] bg-white/5">
          <motion.div
            className="h-full bg-emerald-400/90 shadow-[0_0_8px_#10B981]"
            style={{ width: `${progressPct}%` }}
            transition={{ ease: 'linear', duration: 1 }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 sm:gap-3 min-w-0 mt-0.5">
          {/* Track Artwork & Info */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            {currentTrack.albumArt ? (
              <img
                src={currentTrack.albumArt}
                alt={currentTrack.album || currentTrack.title}
                crossOrigin="anonymous"
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg object-cover border border-white/10 shadow-sm shrink-0"
              />
            ) : (
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg border border-white/10 bg-white/[0.04] flex items-center justify-center text-neutral-500 shrink-0">
                <Music size={16} />
              </div>
            )}

            <div className="min-w-0 flex flex-col justify-center">
              <span className="text-xs sm:text-[13px] font-semibold text-white tracking-tight truncate leading-tight">
                {currentTrack.title || 'Ready for Music'}
              </span>
              <span className="text-[10px] sm:text-[11px] text-neutral-400 truncate leading-tight mt-0.5">
                {currentTrack.artist || 'Play any song on Spotify to begin'}
              </span>
            </div>
          </div>

          {/* Quick Playback & Track Change Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              onClick={handlePrev}
              className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 text-neutral-300 hover:text-white flex items-center justify-center transition cursor-pointer"
              title="Previous Track"
              aria-label="Previous track"
            >
              <SkipBack size={12} />
            </button>
            <button
              onClick={handleTogglePlay}
              className="w-8 h-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black flex items-center justify-center transition cursor-pointer shadow-md"
              title={isPlaying ? 'Pause' : 'Play'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause size={13} className="fill-black" />
              ) : (
                <Play size={13} className="fill-black ml-0.5" />
              )}
            </button>
            <button
              onClick={handleNext}
              className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 text-neutral-300 hover:text-white flex items-center justify-center transition cursor-pointer"
              title="Next Track"
              aria-label="Next track"
            >
              <SkipForward size={12} />
            </button>
          </div>

          {/* Timecode & Fullscreen Trigger */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1 font-mono text-[10px] sm:text-[11px] text-neutral-400 bg-white/[0.04] px-2.5 py-1 rounded-full border border-white/5">
              <span className="text-white font-medium">{elapsedTime}</span>
              <span className="text-neutral-600">/</span>
              <span className="text-neutral-500">{totalTime}</span>
            </div>

            <button
              onClick={toggleFullscreen}
              className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer"
              title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
              aria-label="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default PersistentPlaybackDock;
