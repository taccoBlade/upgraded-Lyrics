'use client';

import { FloraTrim } from '@/components/visualizer/themes/FloraTakeoverOverlay';
import { useOwnerHideMode } from '@/components/owner/creativeAccess';

import { youtubeVideoId } from '@/lib/youtubeMusic';
import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import type { DjMixIntensity } from '@/engine/flow';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { AmbientUnderglow } from '@/components/AmbientUnderglow';
import { playMechanicalClick } from '@/lib/soundFx';
import { DockThumbnailCover } from './DockThumbnailCover';
import { FlowTimelineLayer } from './FlowTimelineLayer';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import {
  Archive,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Maximize2,
  Minimize2,
  Music,
  X,
  Check,
  ListMusic,
  Disc3,
  Loader2,
  PictureInPicture2,
  MoreHorizontal,
  Clock,
  RotateCcw,
} from 'lucide-react';
import { useLiteMode, setLiteMode } from '@/lib/lightGraphics';
import { Feather } from 'lucide-react';
import { SleepButton, SleepController } from './SleepTimer';
import { DevicePlayback } from './DevicePlayback';
import { VolumeControl } from './VolumeControl';
import { QueueDrawer } from './QueueDrawer';
import { SearchDiscoveryDrawer } from '@/components/catalog/SearchDiscoveryDrawer';
import { SoundLabDrawer } from '@/components/sound/SoundLabDrawer';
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
            <stop offset="0%" stopColor="var(--cover-start)" />
            <stop offset="100%" stopColor="var(--cover-end)" />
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
      className="h-full w-full origin-left cover-progress rounded-full motion-reduce:!transition-none"
      style={{
        transform: `scaleX(${progressPct / 100})`,
        transition: isDraggingScrubber ? 'none' : 'transform 105ms linear',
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

const MIX_INTENSITY_OPTIONS: ReadonlyArray<{
  id: 'off' | DjMixIntensity;
  label: string;
  badge: string;
  detail: string;
}> = [
  { id: 'off', label: 'Off', badge: 'Off', detail: 'Play full songs without DJ mixing' },
  { id: 'crossfade', label: 'Crossfade', badge: '9–12s', detail: 'Smooth 9–12 sec blend on both sides' },
  { id: 'light', label: 'Light Mix', badge: '1 min', detail: 'Pro-DJ transition inside the final minute' },
  { id: 'heavy', label: 'Heavy Mix', badge: '≤ 2 min', detail: 'Mix anywhere at best moments, 2 min max' },
];

function DjMixIcon({ active, intensity }: { active: boolean; intensity: DjMixIntensity }) {
  const knobX = !active
    ? '5.75'
    : intensity === 'crossfade'
      ? '8.25'
      : intensity === 'light'
        ? '10.25'
        : '11.5';
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Dual DJ decks + horizontal crossfader slider (clearly Mix, never Shuffle) */}
      <circle cx="7.5" cy="9" r="4.75" />
      <circle cx="7.5" cy="9" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="9" r="4.75" />
      <circle cx="16.5" cy="9" r="1.25" fill="currentColor" stroke="none" />
      <path d="M4.5 18.5h15" />
      <rect
        x={knobX}
        y="16.35"
        width="3.5"
        height="4.3"
        rx="1"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

function MixToggleButton() {
  const djMixEnabled = usePlayerStore((s) => s.djMixEnabled);
  const djMixIntensity = usePlayerStore((s) => s.djMixIntensity);
  const setDjMixEnabled = usePlayerStore((s) => s.setDjMixEnabled);
  const setDjMixIntensity = usePlayerStore((s) => s.setDjMixIntensity);
  const mixStatus = usePlayerStore((s) => s.flowLiveTelemetry.status);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      const enabled = localStorage.getItem('gatekeep_dj_mix_enabled_v1') === '1';
      const savedIntensity = localStorage.getItem('gatekeep_dj_mix_intensity_v1');
      const patch: Partial<{ djMixEnabled: boolean; djMixIntensity: DjMixIntensity }> = {};
      if (enabled) patch.djMixEnabled = true;
      if (savedIntensity === 'crossfade' || savedIntensity === 'light' || savedIntensity === 'heavy') {
        patch.djMixIntensity = savedIntensity;
      }
      if (Object.keys(patch).length > 0) usePlayerStore.setState(patch);
    } catch {}
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const activeId: 'off' | DjMixIntensity = djMixEnabled ? djMixIntensity : 'off';
  const shortLabel =
    !djMixEnabled
      ? 'Mix'
      : djMixIntensity === 'crossfade'
        ? 'Fade'
        : djMixIntensity === 'light'
          ? 'Light'
          : 'Heavy';

  const title = !djMixEnabled
    ? 'DJ Mix · Off (tap to choose Crossfade, Light, or Heavy mix)'
    : mixStatus === 'EXECUTING'
      ? `DJ Mix (${shortLabel}) · Mixing now`
      : `DJ Mix · ${shortLabel}`;

  const choose = (choice: 'off' | DjMixIntensity) => {
    triggerHaptic('light');
    playMechanicalClick();
    if (choice === 'off') {
      setDjMixEnabled(false);
    } else {
      setDjMixIntensity(choice);
      setDjMixEnabled(true);
    }
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div ref={wrap} className={dockStyles.mixWrap}>
      <button
        type="button"
        ref={trigger}
        aria-label={title}
        title={title}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-pressed={djMixEnabled}
        data-active={djMixEnabled ? 'true' : 'false'}
        className={dockStyles.mixBtn}
        onClick={() => {
          triggerHaptic('light');
          playMechanicalClick();
          setOpen((v) => !v);
        }}
      >
        <DjMixIcon active={djMixEnabled} intensity={djMixIntensity} />
        <span>{shortLabel}</span>
      </button>

      {open && (
        <div role="dialog" aria-label="DJ Mix intensity" className={dockStyles.mixPanel}>
          <div className="flex items-center justify-between">
            <strong className="text-sm font-medium text-white">DJ Mix Intensity</strong>
            <button
              type="button"
              aria-label="Close DJ Mix selector"
              className="p-1 text-neutral-400 hover:text-white cursor-pointer"
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <X size={15} />
            </button>
          </div>
          <p className="text-[11px] text-neutral-400 mt-1">
            {djMixEnabled ? `Active: ${MIX_INTENSITY_OPTIONS.find((o) => o.id === activeId)?.detail}` : 'Choose how aggressively DJ mode blends tracks.'}
          </p>
          <div className={dockStyles.mixOptions}>
            {MIX_INTENSITY_OPTIONS.map((opt) => {
              const selected = activeId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  className={dockStyles.mixOption}
                  onClick={() => choose(opt.id)}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium flex items-center gap-1.5">
                      <span>{opt.label}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-neutral-300">
                        {opt.badge}
                      </span>
                    </div>
                    <div className="text-[10px] text-neutral-400 truncate mt-0.5">{opt.detail}</div>
                  </div>
                  {selected && <Check size={14} className="shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function PersistentPlaybackDock() {
  const lite = useLiteMode();
  const hideMode = useOwnerHideMode();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 1000);
  const durationSec = Math.floor(durationMs / 1000);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const isHudDimmed = usePlayerStore((s) => s.isHudDimmed);
  const mode = usePlayerStore((s) => s.mode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const playbackError = usePlayerStore((s) => s.playbackError);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const trackLyricShiftMs = usePlayerStore((s) => s.trackLyricShiftMs);
  const setPlaybackError = usePlayerStore((s) => s.setPlaybackError);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const isSearchDrawerOpen = usePlayerStore((s) => s.isSearchDrawerOpen);
  const closeDiscovery = React.useCallback(() => usePlayerStore.getState().setIsSearchDrawerOpen(false), []);
  const isQueueDrawerOpen = usePlayerStore((s) => s.isQueueDrawerOpen);
  const setIsQueueDrawerOpen = usePlayerStore((s) => s.setIsQueueDrawerOpen);
  const isSoundLabOpen = usePlayerStore((s) => s.isSoundLabOpen);
  const setIsSoundLabOpen = usePlayerStore((s) => s.setIsSoundLabOpen);
  const eqBandsDb = usePlayerStore((s) => s.eqBandsDb);
  const preampGainDb = usePlayerStore((s) => s.preampGainDb);
  const stereoBalance = usePlayerStore((s) => s.stereoBalance);
  const isMono = usePlayerStore((s) => s.isMono);
  const isDspActive =
    eqBandsDb.some((g) => g !== 0) || preampGainDb !== 0 || stereoBalance !== 0 || isMono;
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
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

  // Secondary controls & Lyrics Sync popover state
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const [isSyncOpen, setIsSyncOpen] = useState(false);
  const [syncQuery, setSyncQuery] = useState('');
  const overflowRef = useRef<HTMLDivElement | null>(null);
  const syncRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hideMode) return;
    setIsOverflowOpen(false);
    setIsSyncOpen(false);
  }, [hideMode]);

  // Close overflow / sync popovers on click outside or Escape
  useEffect(() => {
    if (!isOverflowOpen && !isSyncOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (isOverflowOpen && overflowRef.current && !overflowRef.current.contains(target)) {
        setIsOverflowOpen(false);
      }
      if (isSyncOpen && syncRef.current && !syncRef.current.contains(target)) {
        setIsSyncOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOverflowOpen(false);
        setIsSyncOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOverflowOpen, isSyncOpen]);

  useEffect(() => {
    if (!isHudVisible) {
      setIsOverflowOpen(false);
      setIsSyncOpen(false);
    }
  }, [isHudVisible]);

  useEffect(() => {
    setSyncQuery('');
  }, [currentTrack.id]);

  const trimmedSyncQuery = syncQuery.trim().toLowerCase();
  const matchingSyncLines = lyrics
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => !trimmedSyncQuery || line.text.toLowerCase().includes(trimmedSyncQuery))
    .slice(0, 24);
  const shiftLabel = trackLyricShiftMs === 0
    ? '0.0s'
    : `${trackLyricShiftMs > 0 ? '+' : ''}${(trackLyricShiftMs / 1000).toFixed(1)}s`;

  // Has an active playing song with a title
  const hasSelectedTrack = Boolean(currentTrack?.title && (mode === 'demo' ? (currentTrack.audioSrc || youtubeVideoId(currentTrack.id)) : currentTrack.spotifyUri));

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
    playMechanicalClick();
    usePlayerStore.getState().setIsSearchDrawerOpen(true);
  };

  const totalTime = formatTime(durationSec);

  const isUnsentMobileLayout = visualizerMode === 'unsent';
  const mobileNavButtons = (
    <nav
      aria-label="Mobile navigation"
      className={`sm:hidden inline-flex items-center h-8 rounded-full bg-[#090B10]/85 backdrop-blur-xl border cover-pill shadow-[0_6px_20px_rgba(0,0,0,0.55)] p-0.5 gap-1 transition-all duration-400 ease-out ${
        isHudDimmed
          ? `opacity-0 scale-95 pointer-events-none ${isUnsentMobileLayout ? '-translate-y-1.5' : 'translate-y-1.5'}`
          : 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
      }`}
    >
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          usePlayerStore.getState().setIsSearchDrawerOpen(true);
        }}
        className="h-full px-3 rounded-full flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-[0.12em] text-neutral-100 active:bg-white/10 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40"
        title="GATEKEEP Music Library"
        aria-label="GATEKEEP Music Library"
        aria-haspopup="dialog"
        tabIndex={isHudDimmed ? -1 : 0}
      >
        <Music size={11} strokeWidth={1.8} className="shrink-0" />
        <span>Music</span>
      </button>

      <span aria-hidden="true" className="w-px h-3.5 bg-white/15 shrink-0" />

      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          playMechanicalClick();
          window.dispatchEvent(new Event('gatekeep:open-vault'));
        }}
        className="h-full px-3 rounded-full flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-[0.12em] text-[#F28B99] bg-[#8F1D2C]/15 active:bg-[#8F1D2C]/35 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40"
        aria-label="Unreleased Archive"
        title="Unreleased Collection"
        aria-haspopup="dialog"
        tabIndex={isHudDimmed ? -1 : 0}
      >
        <Archive size={11} strokeWidth={1.8} className="shrink-0" />
        <span>Unreleased</span>
      </button>
    </nav>
  );

  return (
    <>
      <SleepController />
      <DevicePlayback />
      {isHudVisible && !hideMode && isUnsentMobileLayout && (
        <div className="sm:hidden fixed top-[3.35rem] right-3 z-30 pointer-events-none">
          {mobileNavButtons}
        </div>
      )}

      <div
        className="fixed inset-x-0 z-30 pointer-events-none flex flex-col items-center gap-1.5 transition-all duration-500 ease-out bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:bottom-6"
      >
        {/* Mobile-only compact two-section pill centered above the dock (auto-hides during playback) */}
        {isHudVisible && !hideMode && !isUnsentMobileLayout && (
          <div className="sm:hidden w-[calc(100%-1.5rem)] max-w-[640px] flex justify-center pointer-events-none">
            {mobileNavButtons}
          </div>
        )}

      <motion.aside
        className="relative w-[calc(100%-1.5rem)] max-w-[640px] flex justify-center pointer-events-none select-none"
        aria-label="Playback dock"
      >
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
              className="pointer-events-auto relative bg-black/75 backdrop-blur-md border rounded-full cover-pill px-3.5 py-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.85)]"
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
                  className="w-7 h-7 rounded-full cover-play text-black flex items-center justify-center transition cursor-pointer hover:scale-105 active:scale-95"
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
            /* Centered Source-Neutral Idle State */
            <motion.div
              key="idle-prompt"
              data-flora-hud="dock"
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto relative bg-black/75 backdrop-blur-md border rounded-2xl cover-pill px-4 py-2 shadow-[0_16px_50px_rgba(0,0,0,0.85)] flex items-center gap-2"
            >
              <FloraTrim part="dock" />
              <AmbientUnderglow
                subtle={false}
                bottomStrip
                insetClass="inset-x-6 sm:inset-x-10"
                lineInsetClass="inset-x-10 sm:inset-x-14"
              />
              <button type="button" className="relative group flex items-center gap-3 min-h-11"
                onClick={handleIdleClick} aria-label="Nothing playing. Choose a track to begin.">
                {/* Source-neutral disc emblem */}
                <div className="relative w-9 h-9 rounded-xl bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:border-white/30 transition-all">
                  <Disc3 className="w-4 h-4 text-neutral-200 relative z-10" />
                </div>

                {/* Text Prompt */}
                <div className="flex flex-col text-left pr-2">
                  <span className="text-xs sm:text-sm font-semibold text-white tracking-tight leading-snug group-hover:text-neutral-100 transition-colors">
                    Nothing playing.
                  </span>
                  <span className="text-[11px] text-neutral-400 leading-tight mt-0.5">
                    Choose a track to begin.
                  </span>
                </div>
              </button>
              {!hideMode && <VolumeControl idle />}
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
              className={dockStyles.surface}
            >
              <FloraTrim part="dock" />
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
                  <div className="relative w-full h-[3px] group-hover/scrubber:h-[5px] bg-white/[0.14] group-hover/scrubber:bg-white/[0.24] rounded-full overflow-hidden transition-all duration-150 shadow-[0_1px_4px_rgba(0,0,0,0.7)]">
                    {isBuffering && mode === 'demo' ? (
                        <div className="h-full w-full bg-neutral-500 rounded-full" />
                    ) : (
                      <DockScrubberFill
                        durationMs={durationMs}
                        isDraggingScrubber={isDraggingScrubber}
                        hoverTimeMs={hoverTimeMs}
                      />
                    )}
                    {!hideMode && <FlowTimelineLayer durationMs={durationMs} />}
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
                                <button
                                  type="button"
                                  onClick={handleTogglePlay}
                                  className="shrink-0 underline underline-offset-2 text-white hover:text-emerald-300 cursor-pointer"
                                  title="Retry this recording"
                                >
                                  Retry
                                </button>
                              </span>
                            ) : isBuffering && mode === 'demo' ? (
                              <span className="text-neutral-300" role="status">Loading audio…</span>
                            ) : mode === 'spotify' ? (
                              <span className="inline-flex items-center gap-1.5 max-w-full">
                                <SpotifyBrandIcon className="w-3 h-3 shrink-0 opacity-90" fill="#1DB954" />
                                <span className="truncate">{currentTrack.artist || 'Spotify'}</span>
                              </span>
                            ) : (
                              currentTrack.artist || 'GATEKEEP Library'
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Elapsed / Total Time (Row 1 right on Mobile Container) */}
                      <div className={`${dockStyles.mobileTime} font-mono text-[10px] text-neutral-400 px-1`}>
                        <DockElapsedTime totalTime={totalTime} />
                      </div>
                    </div>

                    {/* Controls Container */}
                    <div className={dockStyles.controlsCluster}>
                      {!hideMode && (
                        <div className={dockStyles.leftUtilityGroup}>
                          <SleepButton />
                          <MixToggleButton />
                        </div>
                      )}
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
                          className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full cover-play text-black flex items-center justify-center transition cursor-pointer hover:scale-105 active:scale-95"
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
                        <div className={`${dockStyles.desktopTime} font-mono text-[10px] sm:text-[11px] text-neutral-400 px-2`}>
                          <DockElapsedTime totalTime={totalTime} />
                        </div>

                        {/* Volume Slider & Mute Toggle */}
                        {!hideMode && (
                        <div className="shrink-0">
                          <VolumeControl />
                        </div>
                        )}

                        {!hideMode && lyrics.length > 0 && (
                          <div ref={syncRef} className="absolute right-0 bottom-full">
                            {isSyncOpen && (
                              <div
                                role="dialog"
                                aria-label="Sync lyrics timing"
                                className="absolute bottom-full right-0 mb-2.5 w-[min(320px,calc(100vw-3.5rem))] p-3 rounded-2xl bg-[#0C0E14]/95 border border-white/15 shadow-[0_18px_48px_rgba(0,0,0,0.92)] backdrop-blur-2xl winter-frost-subtle z-50 text-left"
                              >
                                <div className="flex items-center justify-between gap-2 mb-2">
                                  <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-neutral-300">
                                    Lyrics Sync · <strong className="text-lime-300">{shiftLabel}</strong>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      triggerHaptic('light');
                                      usePlayerStore.getState().resetTrackLyricShift();
                                    }}
                                    disabled={trackLyricShiftMs === 0}
                                    className="inline-flex items-center gap-1 text-[10px] font-mono text-neutral-400 hover:text-white disabled:opacity-40 cursor-pointer"
                                    title="Reset lyric sync offset"
                                  >
                                    <RotateCcw size={11} />
                                    Reset
                                  </button>
                                </div>

                                <div className="grid grid-cols-4 gap-1.5 mb-2">
                                  {([-2000, -500, 500, 2000] as const).map((delta) => (
                                    <button
                                      key={delta}
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic('light');
                                        usePlayerStore.getState().shiftTrackLyrics(delta);
                                      }}
                                      className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 text-[11px] font-mono text-neutral-200 transition cursor-pointer"
                                    >
                                      {delta > 0 ? `+${delta / 1000}s` : `${delta / 1000}s`}
                                    </button>
                                  ))}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic('medium');
                                    usePlayerStore.getState().alignLyricLineToCurrentTime(0);
                                  }}
                                  className="w-full mb-2 px-3 py-1.5 rounded-lg bg-[#c6f36b] hover:bg-[#d7ffa0] text-[#11160b] text-[11px] font-semibold transition cursor-pointer"
                                >
                                  First lyric starts now
                                </button>

                                <input
                                  type="text"
                                  value={syncQuery}
                                  onChange={(e) => setSyncQuery(e.target.value)}
                                  placeholder="Type words you hear to match line…"
                                  aria-label="Filter lyrics to match current playback time"
                                  className="w-full mb-2 px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-lime-300/60"
                                />

                                <div className="max-h-40 overflow-y-auto flex flex-col gap-1 pr-0.5">
                                  {matchingSyncLines.map(({ line, index }) => (
                                    <button
                                      key={`${index}-${line.text}`}
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic('medium');
                                        usePlayerStore.getState().alignLyricLineToCurrentTime(index);
                                        setIsSyncOpen(false);
                                      }}
                                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-[11px] text-neutral-200 hover:bg-white/10 transition cursor-pointer"
                                      title="Snap this line to the current timestamp"
                                    >
                                      <span className="truncate">{line.text}</span>
                                      <span className="shrink-0 font-mono text-[10px] text-neutral-400">
                                        {formatSec(line.timeMs / 1000)}
                                      </span>
                                    </button>
                                  ))}
                                  {matchingSyncLines.length === 0 && (
                                    <span className="px-2 py-2 text-[11px] text-neutral-500">No matching lyric lines.</span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {!hideMode && (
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
                            <MoreHorizontal size={18} />
                          </button>

                          {isOverflowOpen && (
                            <div
                              role="menu"
                              className={dockStyles.morePanel}
                            >
                              <button type="button" role="menuitemcheckbox" aria-checked={lite}
                                onClick={() => setLiteMode(!lite)}>
                                <Feather size={15} /> Lite Mode
                                <span className={lite ? 'text-emerald-300' : 'text-neutral-400'}>{lite ? 'On' : 'Off'}</span>
                              </button>
                              <button type="button" role="menuitem" onClick={() => {
                                setIsOverflowOpen(false);
                                setIsQueueDrawerOpen(!isQueueDrawerOpen);
                              }}>
                                <ListMusic size={15} /> Play Queue
                              </button>
                              {lyrics.length > 0 && (
                                <button type="button" role="menuitem" aria-haspopup="dialog" aria-label="Sync lyrics timing"
                                  onClick={() => { setIsOverflowOpen(false); setIsSyncOpen(true); }}>
                                  <Clock size={15} /> Sync lyrics
                                  <span className="ml-auto text-neutral-400 tabular-nums">{shiftLabel}</span>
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
                        )}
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
      <MiniLyricsPortal container={pipContainer} />
    </>
  );
}

export default PersistentPlaybackDock;
