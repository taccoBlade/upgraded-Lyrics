'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { DockThumbnailCover } from './DockThumbnailCover';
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
      <div className="relative rounded-2xl bg-[#08090D]/90 backdrop-blur-2xl px-3.5 py-2.5 sm:px-4 sm:py-2.5 shadow-[0_16px_50px_rgba(0,0,0,0.85)] overflow-hidden transition-all duration-300">
        {/* Discrete Top Micro Progress Bar */}
        <div className="absolute top-0 inset-x-0 h-[2.5px] bg-white/[0.06]">
          <motion.div
            className="h-full bg-[#1DB954] shadow-[0_0_10px_#1DB954]"
            style={{ width: `${progressPct}%` }}
            transition={{ ease: 'linear', duration: 1 }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 sm:gap-3 min-w-0 mt-0.5">
          {/* Track Artwork & Info */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <DockThumbnailCover />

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
              className="w-7 h-7 text-neutral-300 hover:text-white flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
              title="Previous Track"
              aria-label="Previous track"
            >
              <SkipBack size={14} />
            </button>
            <button
              onClick={handleTogglePlay}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center transition cursor-pointer shadow-lg shadow-[#1DB954]/25 hover:scale-105 active:scale-95"
              title={isPlaying ? 'Pause' : 'Play'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause size={14} className="fill-black" />
              ) : (
                <Play size={14} className="fill-black ml-0.5" />
              )}
            </button>
            <button
              onClick={handleNext}
              className="w-7 h-7 text-neutral-300 hover:text-white flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
              title="Next Track"
              aria-label="Next track"
            >
              <SkipForward size={14} />
            </button>
          </div>

          {/* Timecode & Fullscreen Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 font-mono text-[10px] sm:text-[11px] text-neutral-300 bg-[#14151B]/90 px-3 py-1.5 rounded-full shadow-inner">
              <span className="text-white font-medium">{elapsedTime}</span>
              <span className="text-neutral-600">/</span>
              <span className="text-neutral-400">{totalTime}</span>
            </div>

            <button
              onClick={toggleFullscreen}
              className="w-7 h-7 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
              title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
              aria-label="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default PersistentPlaybackDock;
