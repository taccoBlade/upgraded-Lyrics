'use client';

import React, { useState, useRef, useCallback } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { BATHROOM_VIBES_TRACKS } from '@/data/demoTracks';
import { formatTime } from '@/lib/utils';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Radio,
  SlidersHorizontal,
  Search,
  Sparkles,
  RotateCcw,
  Timer,
  ListMusic,
  Upload,
} from 'lucide-react';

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
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);

  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const setSyncOffsetMs = usePlayerStore((s) => s.setSyncOffsetMs);
  const setMode = usePlayerStore((s) => s.setMode);

  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const observerMode = useSpotifyStore((s) => s.observerMode);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const executePlaybackCommand = useSpotifyStore((s) => s.executePlaybackCommand);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);
  const [showOffsetControls, setShowOffsetControls] = useState(false);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  // Calculate scrub percentage
  const displayTime = isScrubbing ? scrubTime : currentTimeMs;
  const progressPercent = durationMs > 0 ? Math.min(100, Math.max(0, (displayTime / durationMs) * 100)) : 0;

  // Handle Play / Pause with Spotify integration
  const handlePlayPause = useCallback(async () => {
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

  // Stepper adjustments for sync offset
  const adjustOffset = (delta: number) => {
    setSyncOffsetMs(syncOffsetMs + delta);
  };

  const resetOffset = () => {
    setSyncOffsetMs(0);
  };

  // Toggle Mode
  const handleToggleMode = () => {
    if (mode === 'demo') {
      if (!isAuthenticated) {
        openSetupModal();
      } else {
        setMode('spotify');
      }
    } else {
      setMode('demo');
    }
  };

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-full max-w-4xl px-4 select-none">
      <div className="relative rounded-2xl backdrop-blur-2xl bg-[#0a0a12]/80 border border-white/[0.12] shadow-2xl shadow-black/90 p-3 sm:p-4 flex flex-col space-y-3 ring-1 ring-white/5">
        {/* Scrub progress bar */}
        <div
          ref={progressBarRef}
          onMouseDown={handleMouseDown}
          className="group relative h-2 w-full bg-white/10 hover:bg-white/15 rounded-full cursor-pointer transition-all flex items-center"
        >
          {/* Progress fill */}
          <div
            className="h-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400 rounded-full relative"
            style={{ width: `${progressPercent}%` }}
          >
            {/* Scrubber thumb */}
            <div className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md shadow-black/50 scale-0 group-hover:scale-100 transition-transform" />
          </div>
        </div>

        {/* Player controls row */}
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Track Info */}
          <div className="flex items-center space-x-3 min-w-0 max-w-[200px] sm:max-w-xs">
            <div
              onClick={onOpenPlaylist || onOpenCommandBar}
              className="cursor-pointer group/track flex items-center space-x-3 min-w-0"
              title="Click to view full playlist"
            >
              <div className="relative w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 bg-neutral-900 border border-white/10 shadow-inner group-hover/track:border-cyan-400/50 transition-colors">
                <img
                  src={currentTrack.albumArt}
                  alt={currentTrack.title}
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover transition-transform group-hover/track:scale-110 duration-500"
                />
              </div>
              <div className="min-w-0 flex flex-col">
                <span className="text-sm font-semibold text-white truncate tracking-wide group-hover/track:text-cyan-300 transition-colors">
                  {currentTrack.title}
                </span>
                <div className="flex items-center space-x-1.5 truncate">
                  <span className="text-xs text-neutral-400 truncate">
                    {currentTrack.artist}
                  </span>
                  {isPlaying && (
                    <span className="hidden sm:inline-flex items-end space-x-0.5 h-3 flex-shrink-0" title="Audio Playing">
                      <span className="w-0.5 bg-cyan-400 rounded-full animate-bounce h-full" style={{ animationDuration: '0.6s' }} />
                      <span className="w-0.5 bg-violet-400 rounded-full animate-bounce h-2/3" style={{ animationDuration: '0.8s', animationDelay: '0.15s' }} />
                      <span className="w-0.5 bg-pink-400 rounded-full animate-bounce h-4/5" style={{ animationDuration: '0.5s', animationDelay: '0.3s' }} />
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Center: Playback Controls & Time */}
          <div className="flex flex-col items-center space-y-1">
            <div className="flex items-center space-x-3 sm:space-x-4">
              <button
                onClick={handlePrevTrack}
                className="p-2 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
                title="Previous Track"
              >
                <SkipBack size={18} />
              </button>

              <button
                onClick={handlePlayPause}
                className="p-3 rounded-full bg-white text-black hover:bg-neutral-200 active:scale-90 transition-all shadow-lg shadow-white/10"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause size={20} /> : <Play size={20} className="ml-0.5" />}
              </button>

              <button
                onClick={handleNextTrack}
                className="p-2 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
                title="Next Track"
              >
                <SkipForward size={18} />
              </button>
            </div>

            <div className="text-[11px] font-mono text-neutral-400 tracking-wider">
              {formatTime(displayTime)} / {formatTime(durationMs)}
            </div>
          </div>

          {/* Right: Actions, Sync Offset, Volume */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Sync Offset Pill */}
            <div className="relative">
              <button
                onClick={() => setShowOffsetControls(!showOffsetControls)}
                className={`px-2.5 py-1 rounded-full text-xs font-mono font-medium border transition-colors flex items-center space-x-1 ${
                  syncOffsetMs !== 0
                    ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                    : 'bg-white/5 text-neutral-400 border-white/10 hover:text-white hover:bg-white/10'
                }`}
                title="Adjust Lyric Sync Offset"
              >
                <SlidersHorizontal size={12} />
                <span>
                  {syncOffsetMs > 0 ? `+${syncOffsetMs}` : syncOffsetMs}ms
                </span>
              </button>

              {/* Offset Popover */}
              {showOffsetControls && (
                <div className="absolute bottom-full mb-3 right-0 rounded-xl backdrop-blur-xl bg-neutral-900/90 border border-white/10 p-2.5 shadow-2xl flex items-center space-x-2 z-50">
                  <button
                    onClick={() => adjustOffset(-50)}
                    disabled={syncOffsetMs <= -500}
                    className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 active:scale-95 text-xs text-white disabled:opacity-30 transition-all"
                  >
                    -50ms
                  </button>

                  <button
                    onClick={resetOffset}
                    className="flex items-center space-x-1 px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 text-xs text-neutral-300 transition-all"
                    title="Reset to 0ms"
                  >
                    <RotateCcw size={11} />
                    <span>0ms</span>
                  </button>

                  <button
                    onClick={() => adjustOffset(50)}
                    disabled={syncOffsetMs >= 500}
                    className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 active:scale-95 text-xs text-white disabled:opacity-30 transition-all"
                  >
                    +50ms
                  </button>
                </div>
              )}
            </div>

            {/* Mode Switcher Pill */}
            <button
              onClick={handleToggleMode}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border flex items-center space-x-1.5 transition-all ${
                mode === 'spotify'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                  : 'bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10 hover:text-white'
              }`}
              title={mode === 'spotify' ? 'Connected to Spotify' : 'Demo Mode (Local Tracks)'}
            >
              <Radio size={12} className={mode === 'spotify' ? 'animate-pulse text-emerald-400' : ''} />
              <span className="capitalize">{mode}</span>
              {mode === 'spotify' && observerMode && (
                <span className="text-[9px] uppercase px-1 py-0.2 bg-emerald-900/60 rounded text-emerald-300">
                  Obs
                </span>
              )}
            </button>

            {/* Volume Control */}
            <div className="hidden sm:flex items-center space-x-1.5">
              <button
                onClick={toggleMute}
                className="text-neutral-400 hover:text-white transition-colors p-1"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="w-16 h-1 bg-white/20 rounded-full appearance-none cursor-pointer accent-white"
                title={`Volume: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
              />
            </div>

            {/* Study HUD Trigger */}
            {onOpenStudyHud && (
              <button
                onClick={onOpenStudyHud}
                className="hidden sm:inline-flex p-1.5 rounded-lg text-neutral-400 hover:text-cyan-300 hover:bg-white/10 transition-colors"
                title="Zen Study HUD (Shortcut: 'S')"
              >
                <Timer size={16} />
              </button>
            )}

            {/* Story Flex Export Trigger */}
            {onOpenStoryFlex && (
              <button
                onClick={onOpenStoryFlex}
                className="hidden sm:inline-flex p-1.5 rounded-lg text-neutral-400 hover:text-violet-300 hover:bg-white/10 transition-colors"
                title="Export Story Card (Story Flex)"
              >
                <Sparkles size={16} />
              </button>
            )}

            {/* Quick Custom Audio Dropzone Trigger */}
            {onOpenCustomAudio && (
              <button
                onClick={onOpenCustomAudio}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-emerald-300 hover:bg-white/10 active:scale-95 transition-all"
                title="Load Full Songs & Lyrics (Seal / Local Audio)"
              >
                <Upload size={16} />
              </button>
            )}

            {/* Quick Playlist Browser Trigger */}
            {(onOpenPlaylist || onOpenCommandBar) && (
              <button
                onClick={onOpenPlaylist || onOpenCommandBar}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-cyan-300 hover:bg-white/10 active:scale-95 transition-all"
                title="Open Bathroom Vibes Playlist"
              >
                <ListMusic size={16} />
              </button>
            )}

            {/* Quick Command Bar Trigger */}
            {onOpenCommandBar && (
              <button
                onClick={onOpenCommandBar}
                className="hidden sm:inline-flex p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
                title="Command Bar (Cmd+K)"
              >
                <Search size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
