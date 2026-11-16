'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { DockThumbnailCover } from './DockThumbnailCover';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import { Play, Pause, SkipForward, SkipBack, Maximize2, Minimize2 } from 'lucide-react';

export function PersistentPlaybackDock() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const currentSec = usePlayerStore((s) => Math.floor(s.currentTimeMs / 1000));
  const durationSec = Math.floor((currentTrack.durationMs || 1000) / 1000);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const mode = usePlayerStore((s) => s.mode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const executePlaybackCommand = useSpotifyStore((s) => s.executePlaybackCommand);
  const pollCurrentlyPlaying = useSpotifyStore((s) => s.pollCurrentlyPlaying);
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  if (!isHudVisible) return null;

  // Has an active playing song with a title
  const isPlayingSong = Boolean(isPlaying && currentTrack?.title);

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

  const handleIdleClick = () => {
    triggerHaptic('medium');
    if (!isAuthenticated) {
      openSetupModal();
    } else {
      pollCurrentlyPlaying();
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
    <div
      className={`fixed inset-x-0 z-30 pointer-events-none flex justify-center transition-all duration-500 ease-out ${
        isPlayingSong
          ? 'bottom-4 sm:bottom-6'
          : 'top-1/2 -translate-y-1/2'
      }`}
    >
      <motion.aside
        layout
        transition={{
          layout: {
            type: 'spring',
            stiffness: 150,
            damping: 22,
            mass: 0.85,
          },
        }}
        className={`pointer-events-auto select-none ${
          isPlayingSong
            ? 'w-[calc(100%-2rem)] max-w-sm sm:max-w-md'
            : 'w-auto max-w-sm'
        }`}
        aria-label="Playback dock"
      >
        <motion.div
          layout
          className="relative rounded-2xl bg-[#08090D]/90 backdrop-blur-2xl border border-white/15 px-3.5 py-2.5 sm:px-4 sm:py-2.5 shadow-[0_16px_50px_rgba(0,0,0,0.85)] overflow-hidden"
        >
          <AnimatePresence mode="wait">
            {!isPlayingSong ? (
              /* Centered Idle State: "Play song from Spotify" */
              <motion.div
                key="idle-prompt"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                onClick={handleIdleClick}
                className="flex items-center gap-3 py-1 px-1 cursor-pointer group"
              >
                {/* Cinematic Pulsing Spotify Icon */}
                <div className="relative w-9 h-9 rounded-xl bg-[#1DB954]/15 border border-[#1DB954]/30 flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(29,185,84,0.3)] group-hover:scale-105 transition-transform">
                  <span className="absolute inset-0 rounded-xl bg-[#1DB954]/25 animate-ping opacity-60 pointer-events-none" />
                  <SpotifyBrandIcon className="w-5 h-5 relative z-10" fill="#1DB954" />
                </div>

                {/* Text Prompt */}
                <div className="flex flex-col text-left pr-2">
                  <span className="text-xs sm:text-sm font-bold text-white tracking-tight leading-snug group-hover:text-emerald-300 transition-colors">
                    Play song from Spotify
                  </span>
                  <span className="text-[10px] text-neutral-400 font-mono flex items-center gap-1.5 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Waiting for playback...</span>
                  </span>
                </div>
              </motion.div>
            ) : (
              /* Active Playback Dock State */
              <motion.div
                key="active-dock"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
              >
                {/* Discrete Top Micro Progress Bar */}
                <div className="absolute top-0 inset-x-0 h-[2.5px] bg-white/[0.06]">
                  <motion.div
                    className="h-full bg-[#1DB954] shadow-[0_0_10px_#1DB954]"
                    style={{ width: `${progressPct}%` }}
                    transition={{ ease: 'linear', duration: 1 }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 sm:gap-3 min-w-0 mt-0.5">
                  {/* Track Artwork & Info with Cinematic Cover Art Entrance */}
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <motion.div
                      initial={{ scale: 0.4, opacity: 0, rotate: -8 }}
                      animate={{ scale: 1, opacity: 1, rotate: 0 }}
                      transition={{
                        type: 'spring',
                        stiffness: 240,
                        damping: 18,
                        mass: 0.8,
                      }}
                      className="relative shrink-0 shadow-[0_0_15px_rgba(255,255,255,0.15)] rounded-lg"
                    >
                      <DockThumbnailCover />
                    </motion.div>

                    <div className="min-w-0 flex flex-col justify-center">
                      <span className="text-xs sm:text-[13px] font-semibold text-white tracking-tight truncate leading-tight">
                        {currentTrack.title}
                      </span>
                      <span className="text-[10px] sm:text-[11px] text-neutral-400 truncate leading-tight mt-0.5">
                        {currentTrack.artist || 'Spotify Stream'}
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
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.aside>
    </div>
  );
}

export default PersistentPlaybackDock;
