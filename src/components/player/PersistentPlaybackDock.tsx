'use client';

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, DEFAULT_SYNC_OFFSET_MS } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick } from '@/lib/soundFx';
import { DockThumbnailCover } from './DockThumbnailCover';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Maximize2,
  Minimize2,
  Timer,
  Minus,
  Plus,
  X,
  RotateCcw,
  Ticket,
} from 'lucide-react';
import { TicketStubExportModal } from '@/components/modals/TicketStubExportModal';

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
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const setSyncOffsetMs = usePlayerStore((s) => s.setSyncOffsetMs);
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const executePlaybackCommand = useSpotifyStore((s) => s.executePlaybackCommand);
  const pollCurrentlyPlaying = useSpotifyStore((s) => s.pollCurrentlyPlaying);
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  // Sync Delay popover state
  const [isSyncPopoverOpen, setIsSyncPopoverOpen] = useState(false);
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  // Keyboard shortcut [S] to open Ticket Stub export modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 's' || e.key === 'S') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          setIsTicketModalOpen((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close sync popover on click outside or Escape
  useEffect(() => {
    if (!isSyncPopoverOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsSyncPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSyncPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSyncPopoverOpen]);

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
        isPlayingSong ? 'bottom-4 sm:bottom-6' : 'top-1/2 -translate-y-1/2'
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
        className={`relative pointer-events-auto select-none ${
          isPlayingSong ? 'w-[calc(100%-1.5rem)] max-w-sm sm:max-w-lg' : 'w-auto max-w-sm'
        }`}
        aria-label="Playback dock"
      >
        {/* SYNC CALIBRATION MICRO-POPOVER */}
        <AnimatePresence>
          {isSyncPopoverOpen && (
            <motion.div
              ref={popoverRef}
              initial={{ opacity: 0, y: 8, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.95 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="absolute bottom-full mb-3 right-0 max-w-[calc(100vw-2rem)] w-72 sm:w-80 p-3.5 rounded-2xl bg-[#0C0E14]/95 border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.9)] backdrop-blur-2xl z-40 text-white"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="p-1 rounded-md bg-emerald-500/10 text-emerald-400">
                    <Timer size={13} />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold tracking-tight text-white uppercase font-mono block leading-none">
                      Lyric Sync Timing
                    </span>
                    <span className="text-[9px] text-neutral-400 font-mono">Calibrate audio & lyrics offset</span>
                  </div>
                </div>
                <button
                  onClick={() => setIsSyncPopoverOpen(false)}
                  className="text-neutral-400 hover:text-white transition p-1 rounded-lg hover:bg-white/10"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Live Offset Display & Stepper */}
              <div className="flex items-center justify-between py-3 px-1">
                <button
                  onClick={() => {
                    triggerHaptic('light');
                    playMechanicalClick();
                    setSyncOffsetMs(Math.max(-2000, syncOffsetMs - 50));
                  }}
                  className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 active:scale-95 border border-white/10 flex items-center justify-center text-white transition cursor-pointer"
                  title="Nudge -50ms (Delay lyrics)"
                >
                  <Minus size={15} />
                </button>

                <div className="flex flex-col items-center">
                  <span
                    className={`text-2xl font-mono font-bold tracking-tight ${
                      syncOffsetMs !== 0 ? 'text-emerald-400 drop-shadow-[0_0_10px_rgba(16,185,129,0.5)]' : 'text-white'
                    }`}
                  >
                    {syncOffsetMs > 0 ? `+${syncOffsetMs}ms` : `${syncOffsetMs}ms`}
                  </span>
                  <span className="text-[10px] text-neutral-400 font-mono mt-0.5">
                    {syncOffsetMs === DEFAULT_SYNC_OFFSET_MS
                      ? `Calibrated default (${DEFAULT_SYNC_OFFSET_MS}ms)`
                      : syncOffsetMs > 0
                      ? 'Lyrics advanced (+)'
                      : 'Lyrics delayed (-)'}
                  </span>
                </div>

                <button
                  onClick={() => {
                    triggerHaptic('light');
                    playMechanicalClick();
                    setSyncOffsetMs(Math.min(2000, syncOffsetMs + 50));
                  }}
                  className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 active:scale-95 border border-white/10 flex items-center justify-center text-white transition cursor-pointer"
                  title="Nudge +50ms (Advance lyrics)"
                >
                  <Plus size={15} />
                </button>
              </div>

              {/* Quick Preset Buttons */}
              <div className="grid grid-cols-5 gap-1.5 pt-1 pb-2.5">
                {[-300, -150, 0, 150, 300].map((preset) => {
                  const isCurrent = syncOffsetMs === preset;
                  return (
                    <button
                      key={preset}
                      onClick={() => {
                        triggerHaptic('light');
                        playMechanicalClick();
                        setSyncOffsetMs(preset);
                      }}
                      className={`py-1.5 rounded-lg text-[10px] font-mono font-medium transition cursor-pointer border ${
                        isCurrent
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-[0_0_8px_rgba(16,185,129,0.3)]'
                          : preset === 0
                          ? 'bg-neutral-800/80 hover:bg-neutral-700 text-neutral-200 border-white/10'
                          : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/5'
                      }`}
                    >
                      {preset === 0 ? '0★' : preset > 0 ? `+${preset}` : `${preset}`}
                    </button>
                  );
                })}
              </div>

              {/* Reset to the calibrated default. */}
              {syncOffsetMs !== DEFAULT_SYNC_OFFSET_MS && (
                <button
                  onClick={() => {
                    triggerHaptic('light');
                    playMechanicalClick();
                    setSyncOffsetMs(DEFAULT_SYNC_OFFSET_MS);
                  }}
                  className="w-full py-1 mb-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-[10px] font-mono text-neutral-300 flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <RotateCcw size={11} className="text-neutral-400" />
                  <span>Reset timing to default ({DEFAULT_SYNC_OFFSET_MS}ms)</span>
                </button>
              )}

              {/* Keyboard Shortcut Hints */}
              <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[9px] font-mono text-neutral-400">
                <span>Keyboard Shortcuts</span>
                <div className="flex items-center gap-1 text-neutral-300">
                  <kbd className="px-1.5 py-0.5 bg-white/10 rounded border border-white/10 text-[9px]">[</kbd>
                  <span>/</span>
                  <kbd className="px-1.5 py-0.5 bg-white/10 rounded border border-white/10 text-[9px]">]</kbd>
                  <span className="text-neutral-500 ml-1">(\ to reset)</span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div
          layout
          className="relative rounded-2xl bg-[#08090D]/90 backdrop-blur-2xl border border-white/15 px-3 py-1.5 sm:px-3 sm:py-2 shadow-[0_16px_50px_rgba(0,0,0,0.85)] overflow-hidden"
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

                <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 sm:flex sm:justify-between min-w-0 mt-0.5">
                  {/* Track Artwork & Info with Cinematic Cover Art Entrance */}
                  <div className="col-span-2 flex items-center gap-2 min-w-0 flex-1">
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

                  {/* Timecode, Sync Offset Calibration Pill & Fullscreen Trigger */}
                  <div className="flex justify-end items-center gap-1 sm:gap-1.5 shrink-0">
                    {/* Sync Timing Calibration Pill */}
                    <button
                      onClick={() => {
                        triggerHaptic('light');
                        playMechanicalClick();
                        setIsSyncPopoverOpen((prev) => !prev);
                      }}
                      className={`h-6 sm:h-7 px-2 sm:px-2.5 rounded-full flex items-center gap-1 text-[10px] sm:text-[11px] font-mono transition-all cursor-pointer ${
                        syncOffsetMs !== 0
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                          : 'bg-[#14151B]/90 text-neutral-400 hover:text-white border border-white/5 hover:border-white/20'
                      }`}
                      title="Calibrate Lyric Sync Timing (Keyboard shortcuts: [ and ])"
                      aria-label="Calibrate sync timing"
                    >
                      <Timer size={12} className={syncOffsetMs !== 0 ? 'text-emerald-400' : 'text-neutral-400'} />
                      <span className="hidden sm:inline">{syncOffsetMs > 0 ? `+${syncOffsetMs}ms` : syncOffsetMs < 0 ? `${syncOffsetMs}ms` : 'Sync'}</span>
                    </button>

                    {/* Elapsed / Total Time */}
                    <div className="flex items-center gap-1 font-mono text-[10px] sm:text-[11px] text-neutral-300 bg-[#14151B]/90 px-1 sm:px-2 py-1 rounded-full">
                      <span className="text-white font-medium">{elapsedTime}</span>
                      <span className="text-neutral-600">/</span>
                      <span className="text-neutral-400">{totalTime}</span>
                    </div>

                    {/* One-Click Aesthetic Story / Ticket Stub Export */}
                    <button
                      onClick={() => {
                        triggerHaptic('light');
                        playMechanicalClick();
                        setIsTicketModalOpen(true);
                      }}
                      className="w-7 h-7 text-neutral-400 hover:text-cyan-300 flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                      title="Export Aesthetic Concert Ticket Stub (S)"
                      aria-label="Export Ticket Stub"
                    >
                      <Ticket size={13} />
                    </button>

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

      {/* Aesthetic Story / Concert Ticket Stub Export Modal */}
      <TicketStubExportModal
        isOpen={isTicketModalOpen}
        onClose={() => setIsTicketModalOpen(false)}
      />
    </div>
  );
}

export default PersistentPlaybackDock;
