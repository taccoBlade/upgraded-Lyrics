'use client';

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, DEFAULT_SYNC_OFFSET_MS, type VisualizerMode } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { AmbientUnderglow } from '@/components/AmbientUnderglow';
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
  Search,
  ListMusic,
  SlidersHorizontal,
  Loader2,
  PictureInPicture2,
  MoreHorizontal,
} from 'lucide-react';
import { VolumeControl } from './VolumeControl';
import { QueueDrawer } from './QueueDrawer';
import { SearchDiscoveryDrawer } from '@/components/catalog/SearchDiscoveryDrawer';
import { SoundLabDrawer } from '@/components/sound/SoundLabDrawer';
import { DjFlowDrawer } from './DjFlowDrawer';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import { useMiniWindow } from '@/components/mini/useMiniWindow';
import { MiniLyricsPortal } from '@/components/mini/MiniLyricsPortal';
import dockStyles from './PersistentPlaybackDock.module.css';

function formatSec(sec: number): string {
  const safeSec = Math.max(0, sec);
  const m = Math.floor(safeSec / 60);
  const s = Math.floor(safeSec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// Isolated Elapsed Time Display: only this micro-component re-renders on 1 Hz sec ticks
const DockElapsedTime = React.memo(function DockElapsedTime({ totalTime }: { totalTime: string }) {
  const currentSec = usePlayerStore((s) => Math.floor(s.currentTimeMs / 1000));
  const m = Math.floor(currentSec / 60);
  const s = currentSec % 60;
  const elapsed = `${m}:${s.toString().padStart(2, '0')}`;

  return (
    <span className="inline-flex items-center gap-1 tabular-nums whitespace-nowrap">
      <span className="text-white font-medium tabular-nums">{elapsed}</span>
      <span className="text-neutral-600">/</span>
      <span className="text-neutral-400 tabular-nums">{totalTime}</span>
    </span>
  );
});

// Isolated Collapsed Pill Progress: prevents 10 Hz parent dock re-renders when HUD is hidden
const DockCollapsedProgress = React.memo(function DockCollapsedProgress({ durationMs }: { durationMs: number }) {
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const progressPct = durationMs > 0 ? Math.max(0, Math.min(100, (currentTimeMs / durationMs) * 100)) : 0;

  return (
    <>
      <svg
        className="pointer-events-none absolute -inset-x-3.5 -inset-y-1.5 w-[calc(100%+1.75rem)] h-[calc(100%+0.75rem)] overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="collapsed-loop-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#1DB954" />
          </linearGradient>
        </defs>
        <rect
          x="1"
          y="1"
          width="calc(100% - 2px)"
          height="calc(100% - 2px)"
          rx="20"
          ry="20"
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1.5"
        />
        <rect
          x="1"
          y="1"
          width="calc(100% - 2px)"
          height="calc(100% - 2px)"
          rx="20"
          ry="20"
          fill="none"
          stroke="url(#collapsed-loop-grad)"
          strokeWidth="1.75"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset={1 - progressPct / 100}
          style={{ transition: 'stroke-dashoffset 120ms linear' }}
        />
      </svg>

      <span className="text-[10px] font-mono tabular-nums text-neutral-300 min-w-[2.2rem] text-right">
        {formatSec(Math.floor(currentTimeMs / 1000))}
      </span>
    </>
  );
});

const DockCollapsedRemaining = React.memo(function DockCollapsedRemaining({ durationSec }: { durationSec: number }) {
  const currentSec = usePlayerStore((s) => Math.floor(s.currentTimeMs / 1000));
  return (
    <span className="text-[10px] font-mono tabular-nums text-neutral-400 min-w-[2.5rem] text-left">
      -{formatSec(Math.max(0, durationSec - currentSec))}
    </span>
  );
});

// Isolated Scrubber Fill Bar: only this bar updates on 10 Hz currentTimeMs ticks
const DockScrubberFill = React.memo(function DockScrubberFill({
  durationMs,
  isDraggingScrubber,
  hoverTimeMs,
}: {
  durationMs: number;
  isDraggingScrubber: boolean;
  hoverTimeMs: number | null;
}) {
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const displayedTimeMs = isDraggingScrubber && hoverTimeMs !== null ? hoverTimeMs : currentTimeMs;
  const progressPct = durationMs > 0 ? Math.max(0, Math.min(100, (displayedTimeMs / durationMs) * 100)) : 0;

  return (
    <div
      className="h-full bg-gradient-to-r from-emerald-500 to-[#1DB954] shadow-[0_0_12px_#1DB954] rounded-full"
      style={{
        width: `${progressPct}%`,
        transition: isDraggingScrubber ? 'none' : 'width 80ms linear',
      }}
    />
  );
});

// Isolated Scrubber Companion Icon: avoids re-rendering full dock for companion position updates
const DockScrubberCompanion = React.memo(function DockScrubberCompanion({
  durationMs,
  isDraggingScrubber,
  hoverTimeMs,
  visualizerMode,
}: {
  durationMs: number;
  isDraggingScrubber: boolean;
  hoverTimeMs: number | null;
  visualizerMode: VisualizerMode;
}) {
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const displayedTimeMs = isDraggingScrubber && hoverTimeMs !== null ? hoverTimeMs : currentTimeMs;
  const progressPct = durationMs > 0 ? Math.max(0, Math.min(100, (displayedTimeMs / durationMs) * 100)) : 0;

  return (
    <div
      className="absolute -top-2.5 pointer-events-none z-30 flex items-center justify-center select-none"
      style={{
        left: `calc(16px + (100% - 32px) * ${progressPct / 100})`,
        transform: 'translateX(-50%)',
        transition: isDraggingScrubber ? 'none' : 'left 80ms linear',
      }}
    >
      {visualizerMode === 'overworld' && (
        <svg viewBox="0 0 16 16" className="w-4 h-4 drop-shadow-[0_0_8px_#FBBF24]" fill="none">
          <rect x="7" y="1" width="2" height="2" fill="#FEF08A" />
          <rect x="6" y="3" width="4" height="2" fill="#FDE047" />
          <rect x="1" y="5" width="14" height="2" fill="#FACC15" />
          <rect x="2" y="7" width="12" height="2" fill="#EAB308" />
          <rect x="4" y="9" width="8" height="2" fill="#CA8A04" />
          <rect x="3" y="11" width="3" height="3" fill="#A16207" />
          <rect x="10" y="11" width="3" height="3" fill="#A16207" />
        </svg>
      )}

      {visualizerMode === 'constellation' && (
        <svg viewBox="0 0 24 24" className="w-4 h-4 drop-shadow-[0_0_8px_#FFFFFF]" fill="none">
          <path d="M12 0L13.8 8.8L24 12L13.8 15.2L12 24L10.2 15.2L0 12L10.2 8.8Z" fill="#FFFFFF" />
          <circle cx="12" cy="12" r="2.4" fill="#E2B857" />
        </svg>
      )}

      {visualizerMode === 'spotify-card-3d' && (
        <svg viewBox="0 0 24 16" className="w-5 h-3.5 drop-shadow-[0_0_8px_rgba(255,255,255,0.7)]" fill="none">
          <path d="M2 14L10 6L18 8L22 2" stroke="#E2E8F0" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="17" y="7" width="4" height="3" rx="1" fill="#38BDF8" />
          <circle cx="21" cy="10" r="1.2" fill="#F43F5E" />
        </svg>
      )}
    </div>
  );
});

/**
 * Displays track text cleanly truncated at rest, triggering a gentle CSS marquee
 * strictly on hover or keyboard focus when text exceeds available container width.
 */
const HoverMarqueeText = React.memo(function HoverMarqueeText({
  text,
  className,
  suffix,
}: {
  text: string;
  className: string;
  suffix?: React.ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  const measureOverflow = React.useCallback(() => {
    const wrap = wrapRef.current;
    const inner = textRef.current;
    if (!wrap || !inner) return;
    const diff = Math.ceil(inner.scrollWidth - wrap.clientWidth);
    setOverflowPx(diff > 2 ? diff : 0);
  }, []);

  useEffect(() => {
    measureOverflow();
    if (typeof ResizeObserver === 'undefined' || !wrapRef.current) return;
    const ro = new ResizeObserver(measureOverflow);
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [text, measureOverflow]);

  return (
    <div
      ref={wrapRef}
      tabIndex={overflowPx > 0 ? 0 : undefined}
      onMouseEnter={measureOverflow}
      onFocus={measureOverflow}
      data-overflow={overflowPx > 0 ? 'true' : 'false'}
      title={text}
      className={`${dockStyles.marqueeWrap} ${className}`}
      style={
        overflowPx > 0
          ? ({
              '--marquee-shift': `-${overflowPx + 12}px`,
              '--marquee-duration': `${Math.max(4, Math.min(12, overflowPx / 28 + 3)).toFixed(1)}s`,
            } as React.CSSProperties)
          : undefined
      }
    >
      <span ref={textRef} className={dockStyles.marqueeText}>
        {text}
        {suffix}
      </span>
    </div>
  );
});

// Catalog descriptors can contain format defaults. Only label bundled media
// or a MIME type the browser actually received for this recording.
const StreamFormat = React.memo(function StreamFormat({ src }: { src?: string }) {
  const [verified, setVerified] = useState<{ src: string; label: string } | null>(null);
  useEffect(() => {
    if (!src || typeof PerformanceObserver === 'undefined') return;
    const url = new URL(src, window.location.href).href;
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (entry.name !== url) continue;
        const type = (entry as PerformanceResourceTiming & { contentType?: string }).contentType;
        const label = type === 'audio/flac' || type === 'audio/x-flac' ? 'FLAC' : type === 'audio/mpeg' ? 'MP3' : '';
        if (label) setVerified({ src, label });
      }
    });
    observer.observe({ type: 'resource', buffered: true });
    return () => observer.disconnect();
  }, [src]);
  const bundledMp3 = src?.startsWith('/demo/bathroom-vibes/') && src.endsWith('.mp3');
  const label = src?.startsWith('/demo/') ? (bundledMp3 ? 'MP3' : '') : verified?.src === src ? verified?.label : '';
  return label ? <span className="ml-2 text-[10px] text-neutral-400" aria-label={`Audio format ${label}`}>{label}</span> : null;
});

export function PersistentPlaybackDock() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 1000);
  const durationSec = Math.floor(durationMs / 1000);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const mode = usePlayerStore((s) => s.mode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const playbackError = usePlayerStore((s) => s.playbackError);
  const setPlaybackError = usePlayerStore((s) => s.setPlaybackError);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const setSyncOffsetMs = usePlayerStore((s) => s.setSyncOffsetMs);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const isSearchDrawerOpen = usePlayerStore((s) => s.isSearchDrawerOpen);
  const closeDiscovery = React.useCallback(() => usePlayerStore.getState().setIsSearchDrawerOpen(false), []);
  const isQueueDrawerOpen = usePlayerStore((s) => s.isQueueDrawerOpen);
  const setIsQueueDrawerOpen = usePlayerStore((s) => s.setIsQueueDrawerOpen);
  const isSoundLabOpen = usePlayerStore((s) => s.isSoundLabOpen);
  const setIsSoundLabOpen = usePlayerStore((s) => s.setIsSoundLabOpen);
  const isFlowEnabled = usePlayerStore((s) => s.isFlowEnabled);
  const isFlowDrawerOpen = usePlayerStore((s) => s.isFlowDrawerOpen);
  const setIsFlowDrawerOpen = usePlayerStore((s) => s.setIsFlowDrawerOpen);
  const flowLiveStatus = usePlayerStore((s) => s.flowLiveTelemetry.status);
  const canUseDjMix = useAccountFeatureAccess('djFlowConsole');
  const eqBandsDb = usePlayerStore((s) => s.eqBandsDb);
  const preampGainDb = usePlayerStore((s) => s.preampGainDb);
  const stereoBalance = usePlayerStore((s) => s.stereoBalance);
  const isMono = usePlayerStore((s) => s.isMono);
  const isDspActive =
    eqBandsDb.some((g) => g !== 0) || preampGainDb !== 0 || stereoBalance !== 0 || isMono;
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const executePlaybackCommand = useSpotifyStore((s) => s.executePlaybackCommand);
  const pollCurrentlyPlaying = useSpotifyStore((s) => s.pollCurrentlyPlaying);
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const { isMiniOpen, toggleMini, pipContainer } = useMiniWindow();

  // Scrubber drag & debounce state
  const [isDraggingScrubber, setIsDraggingScrubber] = useState(false);
  const [hoverTimeMs, setHoverTimeMs] = useState<number | null>(null);
  const [hoverPositionPct, setHoverPositionPct] = useState<number>(0);
  const scrubberRef = useRef<HTMLDivElement | null>(null);

  const calculateSeekTimeFromEvent = (clientX: number): number => {
    if (!scrubberRef.current) return 0;
    const rect = scrubberRef.current.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * durationMs;
  };

  const commitSeek = (targetMs: number) => {
    if (!Number.isFinite(targetMs)) return;
    const clampedMs = Math.max(0, Math.min(durationMs, targetMs));
    usePlayerStore.getState().seekTo(clampedMs);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setIsDraggingScrubber(true);
    const targetMs = calculateSeekTimeFromEvent(e.clientX);
    const pct = Math.max(0, Math.min(100, (targetMs / (durationMs || 1)) * 100));
    setHoverTimeMs(targetMs);
    setHoverPositionPct(pct);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetMs = calculateSeekTimeFromEvent(e.clientX);
    const pct = Math.max(0, Math.min(100, (targetMs / (durationMs || 1)) * 100));
    setHoverTimeMs(targetMs);
    setHoverPositionPct(pct);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingScrubber) {
      setIsDraggingScrubber(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      const targetMs = calculateSeekTimeFromEvent(e.clientX);
      commitSeek(targetMs);
    }
  };

  const handlePointerLeave = () => {
    if (!isDraggingScrubber) {
      setHoverTimeMs(null);
    }
  };

  // Sync Delay popover & narrow-viewport overflow menu state
  const [isSyncPopoverOpen, setIsSyncPopoverOpen] = useState(false);
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const syncButtonRef = useRef<HTMLButtonElement | null>(null);
  const overflowRef = useRef<HTMLDivElement | null>(null);

  // Close sync popover / overflow menu on click outside or Escape
  useEffect(() => {
    if (!isSyncPopoverOpen && !isOverflowOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        isSyncPopoverOpen &&
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        !syncButtonRef.current?.contains(target)
      ) {
        setIsSyncPopoverOpen(false);
      }
      if (isOverflowOpen && overflowRef.current && !overflowRef.current.contains(target)) {
        setIsOverflowOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSyncPopoverOpen(false);
        setIsOverflowOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSyncPopoverOpen, isOverflowOpen]);

  useEffect(() => {
    if (!isHudVisible) {
      setIsSyncPopoverOpen(false);
      setIsOverflowOpen(false);
    }
  }, [isHudVisible]);

  // Has an active playing song with a title
  const hasSelectedTrack = Boolean(currentTrack?.title && (mode === 'demo' ? currentTrack.audioSrc : currentTrack.spotifyUri));

  const handleTogglePlay = async () => {
    triggerHaptic('light');
    if (mode === 'spotify') {
      const spotify = useSpotifyStore.getState();
      if (!isPlaying && (!spotify.hasActiveDevice || usePlayerStore.getState().currentTimeMs === 0) && currentTrack.spotifyUri) {
        await spotify.playTrackUri(currentTrack.spotifyUri);
      } else {
        await executePlaybackCommand(isPlaying ? 'pause' : 'play');
      }
      setTimeout(pollCurrentlyPlaying, 250);
    } else {
      setPlaybackError(null);
      togglePlay();
    }
  };

  const handlePlayOnSpotifyFallback = async () => {
    const spotify = useSpotifyStore.getState();
    if (!spotify.accessToken) {
      openSetupModal();
      return;
    }
    try {
      const q = encodeURIComponent(`${currentTrack.title} ${currentTrack.artist}`.trim());
      const res = await fetch(`https://api.spotify.com/v1/search?q=${q}&type=track&limit=1`, {
        headers: { Authorization: `Bearer ${spotify.accessToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        const hit = data?.tracks?.items?.[0];
        if (hit?.id) {
          setPlaybackError(null);
          await spotify.fetchAndPlayItem('track', hit.id);
          return;
        }
      }
    } catch {
      // Fallback search failed
    }
    spotify.openNoDeviceModal();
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

  const totalTime = formatTime(durationSec);

  return (
    <>
      <div
        className="fixed inset-x-0 z-30 pointer-events-none flex justify-center transition-all duration-500 ease-out bottom-4 sm:bottom-6"
      >
      <motion.aside
        className="relative w-[calc(100%-1.5rem)] max-w-[640px] flex justify-center pointer-events-none select-none"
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
              className="pointer-events-auto absolute bottom-full mb-3 right-0 max-w-[calc(100vw-2rem)] w-72 sm:w-80 p-3.5 rounded-2xl bg-[#0C0E14]/90 border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.9)] backdrop-blur-2xl winter-frost-subtle z-40 text-white"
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

        {/* Keep surface inside each animated state so container-query dock never squishes during collapse/expand */}
        <AnimatePresence mode="wait" initial={false}>
          {!isHudVisible ? (
            /* Collapsed Minimal Cinematic Pill (H) */
            <motion.div
              key="collapsed-pill"
              initial={{ opacity: 0, scale: 0.92, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 6 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto relative bg-black/75 backdrop-blur-md border rounded-full border-white/15 px-3.5 py-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.85)] winter-frost-subtle"
            >
              <AmbientUnderglow
                subtle
                bottomStrip={false}
                insetClass="inset-x-3"
                lineInsetClass="inset-x-6"
              />
              <div className="relative flex items-center gap-2.5">
                <DockCollapsedProgress durationMs={durationMs} />

                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="w-7 h-7 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center transition cursor-pointer shadow-md shadow-[#1DB954]/25 hover:scale-105 active:scale-95"
                  title={isBuffering && mode === 'demo' ? 'Loading audio...' : isPlaying ? 'Pause' : 'Play'}
                  aria-label={isBuffering && mode === 'demo' ? 'Loading audio' : isPlaying ? 'Pause' : 'Play'}
                >
                  {isBuffering && mode === 'demo' ? (
                    <Loader2 size={13} className="animate-spin text-black" />
                  ) : isPlaying ? (
                    <Pause size={12} className="fill-black" />
                  ) : (
                    <Play size={12} className="fill-black ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleNext}
                  className="w-7 h-7 rounded-full text-neutral-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                  title="Next Track"
                  aria-label="Next track"
                >
                  <SkipForward size={13} />
                </button>

                <DockCollapsedRemaining durationSec={durationSec} />
              </div>
            </motion.div>
          ) : !hasSelectedTrack ? (
            /* Centered Idle State: "Play song from Spotify" */
            <motion.div
              key="idle-prompt"
              initial={{ opacity: 0, scale: 0.95, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={handleIdleClick}
              className="pointer-events-auto relative bg-black/75 backdrop-blur-md border rounded-2xl border-white/15 px-4 py-2 shadow-[0_16px_50px_rgba(0,0,0,0.85)] winter-frost flex items-center gap-3 cursor-pointer group"
            >
              <AmbientUnderglow
                subtle={false}
                bottomStrip
                insetClass="inset-x-6 sm:inset-x-10"
                lineInsetClass="inset-x-10 sm:inset-x-14"
              />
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
              data-flora-hud="dock"
              initial={{ opacity: 0, scale: 0.97, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto w-full relative bg-black/75 backdrop-blur-md border rounded-2xl border-white/15 px-3 py-1.5 sm:px-3 sm:py-2 shadow-[0_16px_50px_rgba(0,0,0,0.85)] winter-frost"
            >
              <AmbientUnderglow
                subtle={false}
                bottomStrip
                insetClass="inset-x-6 sm:inset-x-10"
                lineInsetClass="inset-x-10 sm:inset-x-14"
              />
                {/* Curved Integrated Progress Bar hugging the dock's rounded top contour */}
                <div
                  ref={scrubberRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerLeave}
                  className="group/scrubber absolute -top-1.5 inset-x-0 h-4 cursor-pointer z-30 flex items-center px-4"
                  title="Click or drag to seek"
                  data-testid="interactive-seek-scrubber"
                >
                  <div className="w-full h-[3px] group-hover/scrubber:h-[5px] bg-white/[0.14] group-hover/scrubber:bg-white/[0.24] rounded-full overflow-hidden transition-all duration-150 shadow-[0_1px_4px_rgba(0,0,0,0.7)]">
                    {isBuffering && mode === 'demo' ? (
                        <div className="h-full w-full bg-neutral-500 rounded-full" />
                    ) : (
                      <DockScrubberFill
                        durationMs={durationMs}
                        isDraggingScrubber={isDraggingScrubber}
                        hoverTimeMs={hoverTimeMs}
                      />
                    )}
                  </div>

                  {/* Time Preview Tooltip */}
                  {(hoverTimeMs !== null || isDraggingScrubber) && (
                    <div
                      className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/90 border border-white/20 text-[10px] font-mono tabular-nums text-white pointer-events-none shadow-lg z-50 select-none backdrop-blur-md"
                      style={{
                        left: `${hoverPositionPct}%`,
                      }}
                    >
                      {formatSec(Math.floor((hoverTimeMs ?? 0) / 1000))}
                    </div>
                  )}
                </div>

                {/* Theme-Specific 60fps Ultra-Smooth Scrubber Companion */}
                {(visualizerMode === 'overworld' ||
                  visualizerMode === 'constellation' ||
                  visualizerMode === 'spotify-card-3d') && (
                  <DockScrubberCompanion
                    durationMs={durationMs}
                    isDraggingScrubber={isDraggingScrubber}
                    hoverTimeMs={hoverTimeMs}
                    visualizerMode={visualizerMode}
                  />
                )}

                <div className={`${dockStyles.dockContainer} mt-0.5`}>
                  <div className={dockStyles.dockRow}>
                    {/* Track Artwork & Flexible Track Info */}
                    <div className={dockStyles.trackSection}>
                      <div className={dockStyles.trackIdentity}>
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

                        <div className={dockStyles.trackText}>
                          <HoverMarqueeText
                            text={currentTrack.title}
                            className="text-xs sm:text-[13px] font-semibold text-white tracking-tight leading-tight"
                            suffix={mode === 'demo' ? <StreamFormat src={currentTrack.audioSrc} /> : undefined}
                          />
                          <span className="text-[10px] sm:text-[11px] text-neutral-400 truncate leading-tight mt-0.5">
                            {playbackError && mode === 'demo' ? (
                              <span className="text-neutral-300 flex items-center gap-2" role="status">
                                <span title={playbackError} className="truncate">{playbackError}</span>
                                {isAuthenticated && (
                                  <button
                                    type="button"
                                    onClick={handlePlayOnSpotifyFallback}
                                    className="shrink-0 underline underline-offset-2 text-white hover:text-neutral-200 cursor-pointer"
                                  >
                                    Play on Spotify
                                  </button>
                                )}
                              </span>
                            ) : isBuffering && mode === 'demo' ? (
                              <span className="text-neutral-300" role="status">Loading audio…</span>
                            ) : (
                              currentTrack.artist || 'Spotify Stream'
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Elapsed / Total Time (Row 1 right on Mobile Container) */}
                      <div className={`${dockStyles.mobileTime} font-mono text-[10px] text-neutral-300 bg-[#14151B]/90 px-2 py-0.5 rounded-full border border-white/5`}>
                        <DockElapsedTime totalTime={totalTime} />
                      </div>
                    </div>

                    {/* Controls Container */}
                    <div className={dockStyles.controlsCluster}>
                      {/* Sync Timing Calibration (Left on Mobile / Second on Desktop) */}
                      <div className={`${dockStyles.syncGroup} sm:order-2`}>
                        <button
                          ref={syncButtonRef}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            playMechanicalClick();
                            setIsSyncPopoverOpen((prev) => !prev);
                          }}
                          className={`relative h-6 sm:h-7 px-2 sm:px-2.5 rounded-full flex items-center gap-1 text-[10px] sm:text-[11px] font-mono transition-all cursor-pointer shrink-0 ${
                            syncOffsetMs !== 0
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                              : 'bg-[#14151B]/90 text-neutral-400 hover:text-white border border-white/5 hover:border-white/20'
                          }`}
                          title="Calibrate Lyric Sync Timing (Keyboard shortcuts: [ and ])"
                          aria-label={
                            syncOffsetMs !== 0
                              ? `Calibrate sync timing (${syncOffsetMs > 0 ? `+${syncOffsetMs}` : syncOffsetMs}ms)`
                              : 'Calibrate sync timing'
                          }
                        >
                          <Timer size={12} className={`shrink-0 ${syncOffsetMs !== 0 ? 'text-emerald-400' : 'text-neutral-400'}`} />
                          <span className={`${dockStyles.syncText} text-[9px] sm:text-[11px] whitespace-nowrap`}>
                            {syncOffsetMs > 0 ? `+${syncOffsetMs}ms` : syncOffsetMs < 0 ? `${syncOffsetMs}ms` : 'Sync'}
                          </span>
                        </button>
                      </div>

                      {/* Transport Controls (Centered on Mobile / First on Desktop) */}
                      <div className={`${dockStyles.transportGroup} sm:order-1`}>
                        <button
                          type="button"
                          onClick={handlePrev}
                          className="w-7 h-7 shrink-0 text-neutral-300 hover:text-white flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                          title="Previous Track"
                          aria-label="Previous track"
                        >
                          <SkipBack size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={handleTogglePlay}
                          className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center transition cursor-pointer shadow-lg shadow-[#1DB954]/25 hover:scale-105 active:scale-95"
                          title={isBuffering && mode === 'demo' ? 'Loading audio...' : isPlaying ? 'Pause' : 'Play'}
                          aria-label={isBuffering && mode === 'demo' ? 'Loading audio' : isPlaying ? 'Pause' : 'Play'}
                        >
                          {isBuffering && mode === 'demo' ? (
                            <Loader2 size={15} className="animate-spin text-black" />
                          ) : isPlaying ? (
                            <Pause size={14} className="fill-black" />
                          ) : (
                            <Play size={14} className="fill-black ml-0.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleNext}
                          className="w-7 h-7 shrink-0 text-neutral-300 hover:text-white flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                          title="Next Track"
                          aria-label="Next track"
                        >
                          <SkipForward size={14} />
                        </button>
                      </div>

                      {/* Right Utilities: Time, Volume, Queue, Secondary Utilities / Overflow */}
                      <div className={`${dockStyles.utilityGroup} sm:order-3`}>
                        {/* Desktop Elapsed / Total Time */}
                        <div className={`${dockStyles.desktopTime} font-mono text-[10px] sm:text-[11px] text-neutral-300 bg-[#14151B]/90 px-2 py-1 rounded-full`}>
                          <DockElapsedTime totalTime={totalTime} />
                        </div>

                        {/* Volume Slider & Mute Toggle */}
                        <div className="shrink-0">
                          <VolumeControl
                            volume={volume}
                            isMuted={isMuted}
                            onVolumeChange={setVolume}
                            onToggleMute={toggleMute}
                          />
                        </div>

                        {/* DJ FLOW Mix Console Button (Owner-gated) */}
                        {canUseDjMix && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              playMechanicalClick();
                              setIsFlowDrawerOpen(!isFlowDrawerOpen);
                            }}
                            className={`relative px-2 h-7 shrink-0 rounded-full flex items-center justify-center gap-1 text-[10px] font-mono font-semibold border transition cursor-pointer hover:scale-105 active:scale-95 ${
                              isFlowDrawerOpen
                                ? 'bg-[#1DB954]/20 border-[#1DB954]/50 text-[#1ed760]'
                                : isFlowEnabled
                                  ? 'bg-white/[0.06] border-white/15 text-emerald-300 hover:border-emerald-400/50'
                                  : 'bg-transparent border-white/10 text-neutral-500 hover:text-white'
                            }`}
                            title="FLOW DJ Mix Console — Beatmatch, Bass Cut, Filter & Auto-Skip"
                            aria-label="DJ Mix Console"
                          >
                            <SlidersHorizontal size={11} />
                            <span className="hidden sm:inline">MIX</span>
                            {flowLiveStatus === 'EXECUTING' && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#1DB954] animate-pulse" />
                            )}
                          </button>
                        )}

                        {/* Queue Button */}
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setIsQueueDrawerOpen(!isQueueDrawerOpen);
                          }}
                          className={`w-7 h-7 shrink-0 flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95 ${
                            isQueueDrawerOpen ? 'text-[#1DB954]' : 'text-neutral-400 hover:text-white'
                          }`}
                          title="Play Queue"
                          aria-label="Play Queue"
                        >
                          <ListMusic size={13} />
                        </button>

                        {/* GATEKEEP MINI Floating Window Button */}
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            playMechanicalClick();
                            toggleMini();
                          }}
                          className={`${dockStyles.secondaryUtil} w-7 h-7 transition cursor-pointer hover:scale-110 active:scale-95 ${
                            isMiniOpen ? 'text-sky-400' : 'text-neutral-400 hover:text-white'
                          }`}
                          title="GATEKEEP MINI — Always-on-top floating lyrics (M)"
                          aria-label="Toggle floating mini lyrics window"
                        >
                          <PictureInPicture2 size={13} />
                        </button>

                        {/* Fullscreen Button */}
                        <button
                          type="button"
                          onClick={toggleFullscreen}
                          className={`${dockStyles.secondaryUtil} w-7 h-7 text-neutral-400 hover:text-white transition cursor-pointer hover:scale-110 active:scale-95`}
                          title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
                          aria-label="Toggle Fullscreen"
                        >
                          {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                        </button>

                        {/* Compact Responsive Overflow Menu (shown <= 579px container width) */}
                        <div ref={overflowRef} className={dockStyles.overflowBtnWrap}>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              playMechanicalClick();
                              setIsOverflowOpen((prev) => !prev);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={isOverflowOpen}
                            aria-label="More player controls"
                            title="More player controls"
                            className="w-7 h-7 shrink-0 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer"
                          >
                            <MoreHorizontal size={14} />
                          </button>

                          {isOverflowOpen && (
                            <div
                              role="menu"
                              className="absolute bottom-full right-0 mb-2.5 min-w-[164px] p-1.5 rounded-xl bg-[#0C0E14]/90 border border-white/15 shadow-[0_16px_44px_rgba(0,0,0,0.9)] backdrop-blur-2xl winter-frost-subtle z-50 flex flex-col gap-0.5 text-left"
                            >
                              {canUseDjMix && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    triggerHaptic('light');
                                    playMechanicalClick();
                                    setIsFlowDrawerOpen(!isFlowDrawerOpen);
                                    setIsOverflowOpen(false);
                                  }}
                                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[11px] font-mono transition cursor-pointer ${
                                    isFlowDrawerOpen ? 'text-[#1DB954] bg-white/5' : 'text-neutral-300 hover:text-white hover:bg-white/10'
                                  }`}
                                >
                                  <span className="flex items-center gap-2">
                                    <SlidersHorizontal size={13} />
                                    <span>DJ Mix (FLOW)</span>
                                  </span>
                                </button>
                              )}
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  triggerHaptic('light');
                                  playMechanicalClick();
                                  toggleMini();
                                  setIsOverflowOpen(false);
                                }}
                                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[11px] font-mono transition cursor-pointer ${
                                  isMiniOpen ? 'text-sky-400 bg-white/5' : 'text-neutral-300 hover:text-white hover:bg-white/10'
                                }`}
                              >
                                <span className="flex items-center gap-2">
                                  <PictureInPicture2 size={13} />
                                  <span>Floating Mini</span>
                                </span>
                                <span className="text-[9px] text-neutral-500">M</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  toggleFullscreen();
                                  setIsOverflowOpen(false);
                                }}
                                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[11px] font-mono text-neutral-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                              >
                                <span className="flex items-center gap-2">
                                  {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                                  <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
                                </span>
                                <span className="text-[9px] text-neutral-500">F</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.aside>
      </div>

      {/* Drawers mounted outside the z-30 / pointer-events-none / -translate-y-1/2 dock wrapper */}
      <SearchDiscoveryDrawer
        isOpen={isSearchDrawerOpen}
        onClose={closeDiscovery}
      />
      <QueueDrawer
        isOpen={isQueueDrawerOpen}
        onClose={() => setIsQueueDrawerOpen(false)}
      />
      <SoundLabDrawer
        isOpen={isSoundLabOpen}
        onClose={() => setIsSoundLabOpen(false)}
      />
      {canUseDjMix && (
        <DjFlowDrawer
          isOpen={isFlowDrawerOpen}
          onClose={() => setIsFlowDrawerOpen(false)}
        />
      )}
      <MiniLyricsPortal container={pipContainer} />
    </>
  );
}

export default PersistentPlaybackDock;
