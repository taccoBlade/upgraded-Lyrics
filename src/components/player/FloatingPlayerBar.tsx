'use client';

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useStudyStore } from '@/stores/useStudyStore';
import { useDocumentPip } from '@/hooks/useDocumentPip';
import { BATHROOM_VIBES_TRACKS } from '@/data/demoTracks';
import { formatTime } from '@/lib/utils';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';

interface FloatingPlayerBarProps {
  onOpenCommandBar?: () => void;
  onOpenStudyHud?: () => void;
  onOpenStoryFlex?: () => void;
  onOpenPlaylist?: () => void;
  onOpenCustomAudio?: () => void;
}

export function FloatingPlayerBar({
  onOpenCommandBar,
  onOpenStudyHud,
  onOpenStoryFlex,
  onOpenPlaylist,
  onOpenCustomAudio,
}: FloatingPlayerBarProps) {
  const mode = usePlayerStore((s) => s.mode);
  const isStudyMode = useStudyStore((s) => s.isStudyMode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const cycleVisualizerMode = usePlayerStore((s) => s.cycleVisualizerMode);

  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const setSyncOffsetMs = usePlayerStore((s) => s.setSyncOffsetMs);

  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const executePlaybackCommand = useSpotifyStore((s) => s.executePlaybackCommand);

  const { isSupported: isPipSupported, pipWindow, openPip, closePip } = useDocumentPip();

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);
  const [showOffsetControls, setShowOffsetControls] = useState(false);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  // Auto-hide HUD on 2200ms idle
  const [isHudVisible, setIsHudVisible] = useState(true);
  const hideTimerRef = useRef<NodeJS.Timeout | null>(null);

  const resetHideTimer = useCallback(() => {
    setIsHudVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setIsHudVisible(false);
    }, 2200);
  }, []);

  useEffect(() => {
    resetHideTimer();

    const handleActivity = () => {
      resetHideTimer();
    };

    window.addEventListener('mousemove', handleActivity);
    window.addEventListener('mousedown', handleActivity);
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('touchstart', handleActivity, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('mousedown', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [resetHideTimer]);

  // Calculate scrub percentage
  const displayTime = isScrubbing ? scrubTime : currentTimeMs;
  const progressPercent = durationMs > 0 ? Math.min(100, Math.max(0, (displayTime / durationMs) * 100)) : 0;

  // Handle Play / Pause with Spotify integration
  const handlePlayPause = useCallback(async () => {
    playMechanicalClick();
    if (mode === 'spotify') {
      if (!isAuthenticated) {
        openSetupModal();
        return;
      }
      const targetAction = isPlaying ? 'pause' : 'play';
      const success = await executePlaybackCommand(targetAction);
      if (success) {
        usePlayerStore.getState().setIsPlaying(!isPlaying);
      }
    } else {
      togglePlay();
    }
  }, [mode, isPlaying, isAuthenticated, openSetupModal, executePlaybackCommand, togglePlay]);

  const loadCustomTrack = usePlayerStore((s) => s.loadCustomTrack);

  // Handle Next Track with Spotify and Bathroom Vibes playlist support
  const handleNextTrack = useCallback(async () => {
    playMechanicalClick();
    if (mode === 'spotify') {
      if (!isAuthenticated) {
        openSetupModal();
        return;
      }
      await executePlaybackCommand('next');
    } else {
      const bvIndex = BATHROOM_VIBES_TRACKS.findIndex((t) => t.id === currentTrack.id);
      if (bvIndex !== -1) {
        const nextBvTrack = BATHROOM_VIBES_TRACKS[(bvIndex + 1) % BATHROOM_VIBES_TRACKS.length];
        loadCustomTrack(nextBvTrack);
      } else {
        nextTrack();
      }
    }
  }, [mode, isAuthenticated, openSetupModal, executePlaybackCommand, currentTrack.id, loadCustomTrack, nextTrack]);

  // Handle Previous Track with Spotify and Bathroom Vibes playlist support
  const handlePrevTrack = useCallback(async () => {
    playMechanicalClick();
    if (mode === 'spotify') {
      if (!isAuthenticated) {
        openSetupModal();
        return;
      }
      await executePlaybackCommand('previous');
    } else {
      const bvIndex = BATHROOM_VIBES_TRACKS.findIndex((t) => t.id === currentTrack.id);
      if (bvIndex !== -1) {
        const prevBvTrack =
          BATHROOM_VIBES_TRACKS[(bvIndex - 1 + BATHROOM_VIBES_TRACKS.length) % BATHROOM_VIBES_TRACKS.length];
        loadCustomTrack(prevBvTrack);
      } else {
        prevTrack();
      }
    }
  }, [mode, isAuthenticated, openSetupModal, executePlaybackCommand, currentTrack.id, loadCustomTrack, prevTrack]);

  // Handle Scrub bar click / drag
  const handleSeekFromEvent = useCallback(
    (e: React.MouseEvent<HTMLDivElement> | MouseEvent) => {
      if (!progressBarRef.current || durationMs <= 0) return;
      const rect = progressBarRef.current.getBoundingClientRect();
      const clickX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const ratio = clickX / rect.width;
      const targetTimeMs = Math.round(ratio * durationMs);

      if (isScrubbing) {
        setScrubTime(targetTimeMs);
      } else {
        seekTo(targetTimeMs);
        if (mode === 'spotify' && isAuthenticated) {
          executePlaybackCommand('seek', targetTimeMs);
        }
      }
    },
    [durationMs, isScrubbing, seekTo, mode, isAuthenticated, executePlaybackCommand]
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsScrubbing(true);
    handleSeekFromEvent(e);

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!progressBarRef.current || durationMs <= 0) return;
      const rect = progressBarRef.current.getBoundingClientRect();
      const clickX = Math.max(0, Math.min(rect.width, moveEvent.clientX - rect.left));
      const ratio = clickX / rect.width;
      setScrubTime(Math.round(ratio * durationMs));
    };

    const handleMouseUp = (upEvent: MouseEvent) => {
      setIsScrubbing(false);
      if (progressBarRef.current && durationMs > 0) {
        const rect = progressBarRef.current.getBoundingClientRect();
        const clickX = Math.max(0, Math.min(rect.width, upEvent.clientX - rect.left));
        const ratio = clickX / rect.width;
        const finalTimeMs = Math.round(ratio * durationMs);
        seekTo(finalTimeMs);
        if (mode === 'spotify' && isAuthenticated) {
          executePlaybackCommand('seek', finalTimeMs);
        }
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const adjustOffset = (delta: number) => {
    playMechanicalClick();
    setSyncOffsetMs(syncOffsetMs + delta);
  };

  const resetOffset = () => {
    playMechanicalClick();
    setSyncOffsetMs(0);
  };

  // Handle Scrub bar touch for mobile devices
  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!progressBarRef.current || durationMs <= 0) return;
      const touch = e.touches[0];
      const rect = progressBarRef.current.getBoundingClientRect();
      const clickX = Math.max(0, Math.min(rect.width, touch.clientX - rect.left));
      const ratio = clickX / rect.width;
      const targetTimeMs = Math.round(ratio * durationMs);
      seekTo(targetTimeMs);
      if (mode === 'spotify' && isAuthenticated) {
        executePlaybackCommand('seek', targetTimeMs);
      }
    },
    [durationMs, seekTo, mode, isAuthenticated, executePlaybackCommand]
  );

  const hudFadeClass =
    isHudVisible || isScrubbing || showOffsetControls
      ? 'opacity-100 transition-opacity duration-200'
      : 'opacity-0 pointer-events-none transition-opacity duration-500';

  return (
    <>
      {/* 1. Bottom Edge Razor Scrubber */}
      <div
        ref={progressBarRef}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        className={`fixed bottom-0 left-0 right-0 h-1 bg-white/10 hover:h-2 transition-all cursor-pointer z-50 rounded-none ${hudFadeClass}`}
        title={`Timeline: ${formatTime(displayTime)} / ${formatTime(durationMs)}`}
      >
        <div
          className="h-full bg-[#FF1E1E] rounded-none transition-none"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* 2. Bottom-Left Vinyl/Cover Stamp */}
      <div
        className={`fixed bottom-6 left-6 z-40 flex items-center space-x-3 select-none ${hudFadeClass}`}
      >
        <div
          onClick={onOpenPlaylist || onOpenCommandBar}
          className="w-12 h-12 rounded-none border border-white/20 relative overflow-hidden bg-black flex-shrink-0 cursor-pointer group shadow-2xl"
          title="Click to view playlist"
        >
          <img
            src={currentTrack.albumArt}
            alt={currentTrack.title}
            crossOrigin="anonymous"
            className="w-full h-full object-cover rounded-none transition-transform group-hover:scale-105 duration-300"
          />
          {/* 1px crosshair overlay */}
          <div className="absolute inset-0 pointer-events-none opacity-40 group-hover:opacity-80 transition-opacity">
            <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-white" />
            <div className="absolute top-0 right-0 w-2 h-2 border-t border-r border-white" />
            <div className="absolute bottom-0 left-0 w-2 h-2 border-b border-l border-white" />
            <div className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-white" />
          </div>
        </div>

        <div className="flex flex-col min-w-0">
          <span className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-white truncate max-w-[180px] sm:max-w-xs">
            {currentTrack.title}
          </span>
          <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-neutral-400 truncate max-w-[180px] sm:max-w-xs">
            {currentTrack.artist}
          </span>
          <span className="text-[9px] font-mono text-neutral-500 tracking-widest tabular-nums">
            {formatTime(displayTime)} / {formatTime(durationMs)}
          </span>
        </div>
      </div>

      {/* 3. Bottom-Right Tactical Control Strip */}
      <div
        className={`fixed bottom-6 right-6 z-40 flex flex-wrap items-center gap-1.5 sm:gap-2 select-none ${hudFadeClass}`}
      >
        {/* [ PREV ] */}
        <button
          onClick={handlePrevTrack}
          className="border border-white/15 bg-black/60 backdrop-blur-md px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-neutral-300 hover:bg-white hover:text-black transition-colors rounded-none cursor-pointer"
          title="Previous Track"
        >
          [ PREV ]
        </button>

        {/* [ PLAY / PAUSE ] */}
        <button
          onClick={handlePlayPause}
          className="border border-white/25 bg-black/80 backdrop-blur-md px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white hover:bg-white hover:text-black transition-colors rounded-none cursor-pointer"
          title={isPlaying ? 'Pause' : 'Play'}
        >
          [ {isPlaying ? 'PAUSE' : 'PLAY'} ]
        </button>

        {/* [ NEXT ] */}
        <button
          onClick={handleNextTrack}
          className="border border-white/15 bg-black/60 backdrop-blur-md px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-neutral-300 hover:bg-white hover:text-black transition-colors rounded-none cursor-pointer"
          title="Next Track"
        >
          [ NEXT ]
        </button>

        {/* [ -0MS+ ] Offset Pill */}
        <div className="relative">
          <button
            onClick={() => setShowOffsetControls(!showOffsetControls)}
            className={`border border-white/15 bg-black/60 backdrop-blur-md px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest transition-colors rounded-none cursor-pointer flex items-center space-x-1 ${
              syncOffsetMs !== 0
                ? 'text-cyan-300 border-cyan-400/40 bg-cyan-950/40'
                : 'text-neutral-300 hover:bg-white hover:text-black'
            }`}
            title="Adjust Lyric Sync Offset"
          >
            <span>[ {syncOffsetMs === 0 ? '-0MS+' : `${syncOffsetMs > 0 ? `+${syncOffsetMs}` : syncOffsetMs}MS`} ]</span>
          </button>

          {showOffsetControls && (
            <div className="absolute bottom-full mb-2 right-0 rounded-none backdrop-blur-xl bg-black/90 border border-white/20 p-2 shadow-2xl flex items-center space-x-1.5 z-50">
              <button
                onClick={() => adjustOffset(-50)}
                disabled={syncOffsetMs <= -500}
                className="px-2 py-1 rounded-none border border-white/15 bg-black/80 hover:bg-white hover:text-black text-[10px] font-mono text-white disabled:opacity-30 transition-colors"
              >
                -50MS
              </button>
              <button
                onClick={resetOffset}
                className="px-2 py-1 rounded-none border border-white/15 bg-black/80 hover:bg-white hover:text-black text-[10px] font-mono text-neutral-300 transition-colors"
                title="Reset to 0ms"
              >
                0MS
              </button>
              <button
                onClick={() => adjustOffset(50)}
                disabled={syncOffsetMs >= 500}
                className="px-2 py-1 rounded-none border border-white/15 bg-black/80 hover:bg-white hover:text-black text-[10px] font-mono text-white disabled:opacity-30 transition-colors"
              >
                +50MS
              </button>
            </div>
          )}
        </div>

        {/* [ MODE: EDIT / CRT ] */}
        <button
          onClick={() => {
            playModeWhoosh();
            cycleVisualizerMode();
          }}
          className="border border-white/15 bg-black/60 backdrop-blur-md px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-neutral-200 hover:bg-white hover:text-black transition-colors rounded-none cursor-pointer"
          title="Cycle Visualizer Mode (Shortcut: 'V')"
        >
          [ MODE: {visualizerMode === 'video-edit' ? 'EDIT' : visualizerMode === 'cyberpunk' ? 'CRT' : 'SPATIAL'} ]
        </button>

        {/* [ PIP ] */}
        <button
          onClick={() => {
            playMechanicalClick();
            if (pipWindow) {
              closePip();
            } else {
              openPip(400, 260);
            }
          }}
          className={`border border-white/15 bg-black/60 backdrop-blur-md px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest transition-colors rounded-none cursor-pointer ${
            pipWindow
              ? 'bg-cyan-500 text-black border-cyan-400'
              : 'text-neutral-300 hover:bg-white hover:text-black'
          }`}
          title="Toggle Picture-in-Picture Floating Window"
        >
          [ PIP ]
        </button>

        {/* [ 9:16 FLEX ] */}
        <button
          onClick={() => {
            playMechanicalClick();
            if (onOpenStoryFlex) onOpenStoryFlex();
          }}
          className="border border-white/15 bg-black/60 backdrop-blur-md px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-violet-300 hover:bg-white hover:text-black transition-colors rounded-none cursor-pointer"
          title="Export 9:16 Story Card (Story Flex)"
        >
          [ 9:16 FLEX ]
        </button>

        {/* [ STUDY ] */}
        <button
          onClick={() => {
            playModeWhoosh();
            if (onOpenStudyHud) onOpenStudyHud();
          }}
          className={`border px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest transition-colors rounded-none cursor-pointer ${
            isStudyMode
              ? 'border-cyan-400/40 bg-cyan-950/60 text-cyan-200'
              : 'border-white/15 bg-black/60 backdrop-blur-md text-cyan-300 hover:bg-white hover:text-black'
          }`}
          title="Toggle Zen Study HUD (Shortcut: 'S')"
        >
          [ STUDY ]
        </button>

        {/* Optional Tactical Micro-Buttons */}
        {onOpenCustomAudio && (
          <button
            onClick={() => {
              playMechanicalClick();
              onOpenCustomAudio();
            }}
            className="hidden lg:inline-flex border border-white/15 bg-black/60 backdrop-blur-md px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-neutral-400 hover:bg-white hover:text-black transition-colors rounded-none cursor-pointer"
            title="Upload Custom Audio & LRC"
          >
            [ AUDIO ]
          </button>
        )}

        {onOpenCommandBar && (
          <button
            onClick={() => {
              playMechanicalClick();
              onOpenCommandBar();
            }}
            className="hidden lg:inline-flex border border-white/15 bg-black/60 backdrop-blur-md px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-neutral-400 hover:bg-white hover:text-black transition-colors rounded-none cursor-pointer"
            title="Command Bar (Cmd+K)"
          >
            [ ⌘K ]
          </button>
        )}
      </div>
    </>
  );
}

export default FloatingPlayerBar;
