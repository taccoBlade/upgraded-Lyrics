'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence, useAnimation, useReducedMotion, Variants } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import {
  analyzeLyricLine,
  formatTimecode,
  generateMeterHeights,
  TokenizedWord,
  AnalyzedLine,
} from '@/components/visualizer/keywordPuncher';
import { Radio, Music2, Eye, EyeOff, Activity } from 'lucide-react';

export interface VideoEditLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
}

// 3D Perspective Line Variants (Framer Motion 12 hardware accelerated)
export const LINE_3D_VARIANTS: Variants = {
  initial: {
    opacity: 0,
    scale: 0.4,
    z: -600,
    rotateX: 35,
    rotateY: -10,
    filter: 'blur(12px)',
  },
  animate: {
    opacity: 1,
    scale: [0.4, 1.12, 1.0],
    z: 0,
    rotateX: 0,
    rotateY: 0,
    filter: 'blur(0px)',
    transition: {
      duration: 0.52,
      ease: [0.22, 1, 0.36, 1],
      times: [0, 0.72, 1],
    },
  },
  exit: {
    opacity: 0,
    scale: 1.35,
    z: 350,
    rotateX: -20,
    filter: 'blur(16px)',
    transition: {
      duration: 0.3,
      ease: 'easeIn',
    },
  },
};

// Word Pop Variants
export const WORD_3D_VARIANTS: Variants = {
  initial: (custom: { index: number; isPunch: boolean }) => ({
    opacity: 0,
    scale: custom.isPunch ? 0.3 : 0.6,
    y: custom.isPunch ? 30 : 15,
    filter: 'blur(8px)',
  }),
  animate: (custom: { index: number; isPunch: boolean }) => ({
    opacity: 1,
    scale: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: {
      type: 'spring',
      stiffness: custom.isPunch ? 280 : 200,
      damping: custom.isPunch ? 16 : 22,
      mass: 0.7,
      delay: custom.index * 0.045,
    },
  }),
  exit: {
    opacity: 0,
    scale: 0.85,
    filter: 'blur(6px)',
    transition: { duration: 0.18 },
  },
};

/**
 * Isolated micro-component for 60fps running timecode.
 * Prevents full React tree re-renders across the heavy 3D lyric stage.
 */
export function ViewfinderTimecode() {
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  return (
    <span className="bg-black/50 px-2 py-0.5 rounded border border-white/10 text-[11px] sm:text-xs font-mono font-semibold tracking-widest text-white/90 tabular-nums">
      {formatTimecode(currentTimeMs, 30)}
    </span>
  );
}

/**
 * Isolated audio level meter bars (16 bands)
 */
function AudioMeterBars({ isPlaying }: { isPlaying: boolean }) {
  const [seed, setSeed] = useState(0);

  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setSeed((prev) => (prev + 1) % 1000);
    }, 90);
    return () => clearInterval(interval);
  }, [isPlaying]);

  const heights = useMemo(() => generateMeterHeights(16, seed, isPlaying), [seed, isPlaying]);

  return (
    <div className="flex items-end space-x-0.5 sm:space-x-1 h-5">
      {heights.map((h, i) => (
        <div
          key={i}
          className="w-1 rounded-t-sm transition-all duration-75"
          style={{
            height: `${h * 0.2}px`,
            backgroundColor: i >= 13 ? '#ef4444' : i >= 10 ? '#eab308' : '#06b6d4',
          }}
        />
      ))}
    </div>
  );
}

export function VideoEditLyrics({
  className = '',
  customLyrics,
  onLineClick,
}: VideoEditLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const lyrics = customLyrics || storeLyrics;
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [showOverlays, setShowOverlays] = useState(true);

  // Camera recoil animation control
  const cameraControls = useAnimation();
  const prevIndexRef = useRef(activeLineIndex);

  useEffect(() => {
    if (prefersReducedMotion || activeLineIndex < 0) return;

    if (prevIndexRef.current !== activeLineIndex) {
      prevIndexRef.current = activeLineIndex;

      // 120ms spring camera jitter / micro-zoom
      cameraControls.start({
        scale: [1.025, 0.998, 1.0],
        x: [(Math.random() - 0.5) * 3, 0],
        y: [(Math.random() - 0.5) * 3, 0],
        rotateZ: [(Math.random() - 0.5) * 0.5, 0],
        transition: {
          duration: 0.12,
          ease: [0.25, 1, 0.5, 1],
        },
      });
    }
  }, [activeLineIndex, cameraControls, prefersReducedMotion]);

  const activeLine =
    lyrics && activeLineIndex >= 0 && activeLineIndex < lyrics.length
      ? lyrics[activeLineIndex]
      : null;

  const prevLine =
    lyrics && activeLineIndex > 0 && activeLineIndex - 1 < lyrics.length
      ? lyrics[activeLineIndex - 1]
      : null;

  const nextLine =
    lyrics && activeLineIndex >= 0 && activeLineIndex + 1 < lyrics.length
      ? lyrics[activeLineIndex + 1]
      : null;

  const analyzed: AnalyzedLine | null = useMemo(() => {
    return activeLine ? analyzeLyricLine(activeLine.text) : null;
  }, [activeLine]);

  const handleSeek = useCallback(
    (timeMs: number) => {
      if (onLineClick) {
        onLineClick(timeMs);
      } else {
        seekTo(timeMs);
      }
    },
    [onLineClick, seekTo]
  );

  const primaryColor = currentTrack?.palette?.[2] || '#7C3AED';
  const secondaryColor = currentTrack?.palette?.[3] || '#06B6D4';

  if (!lyrics || lyrics.length === 0) {
    return (
      <div
        className={`relative w-full flex-1 flex flex-col items-center justify-center p-8 text-neutral-400 space-y-3 ${className}`}
      >
        <Music2 size={40} className="text-neutral-600 animate-pulse" />
        <p className="text-lg font-bold text-neutral-300 uppercase tracking-widest font-mono">
          [NO SYNCHRONIZED LYRICS]
        </p>
        <p className="text-xs text-neutral-500 font-mono">STANDBY FOR AUDIO CUES</p>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full flex-1 h-[100dvh] max-h-[58vh] md:max-h-[64vh] overflow-hidden flex flex-col items-center justify-center select-none ${className}`}
    >
      {/* 1. Retro Viewfinder Overlays */}
      {showOverlays && (
        <div className="absolute inset-0 pointer-events-none select-none z-20">
          {/* Top-left [● REC] */}
          <div className="absolute top-3 left-4 flex items-center space-x-2 font-mono text-xs">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
            </span>
            <span className="text-red-500 font-bold tracking-widest text-[11px] sm:text-xs">● REC</span>
            <span className="hidden sm:inline text-neutral-500 text-[10px] tracking-wider">
              RAW 4K 60FPS
            </span>
          </div>

          {/* Top-right Running Timecode (Isolated 60fps Micro-component) */}
          <div className="absolute top-3 right-4 font-mono text-xs text-white/80 tracking-widest tabular-nums flex items-center space-x-1.5">
            <span className="text-cyan-400 text-[10px] font-bold">TC</span>
            <ViewfinderTimecode />
          </div>

          {/* Frame Corner Brackets & Center Crosshair */}
          <div className="absolute inset-3 border border-white/10 rounded-2xl pointer-events-none">
            <div className="absolute -top-1 -left-1 w-4 h-4 border-t-2 border-l-2 border-white/60" />
            <div className="absolute -top-1 -right-1 w-4 h-4 border-t-2 border-r-2 border-white/60" />
            <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-2 border-l-2 border-white/60" />
            <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-2 border-r-2 border-white/60" />

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 pointer-events-none opacity-25 flex items-center justify-center">
              <div className="w-full h-[1px] bg-white absolute" />
              <div className="h-full w-[1px] bg-white absolute" />
            </div>
          </div>

          {/* Bottom-left Audio Level VU Meter */}
          <div className="absolute bottom-3 left-4 flex items-end space-x-1.5">
            <span className="font-mono text-[9px] text-neutral-500 mr-1 self-center">
              VU METER
            </span>
            <AudioMeterBars isPlaying={isPlaying} />
          </div>

          {/* Bottom-right Scene Tag */}
          <div className="absolute bottom-3 right-4 font-mono text-[10px] text-neutral-400 uppercase tracking-widest hidden sm:flex items-center space-x-1.5">
            <Activity size={10} className="text-cyan-400 animate-pulse" />
            <span>
              SCENE {String(Math.max(1, activeLineIndex + 1)).padStart(2, '0')} // KINETIC 3D
            </span>
          </div>
        </div>
      )}

      {/* Overlay Toggle Button */}
      <button
        onClick={() => setShowOverlays(!showOverlays)}
        className="absolute top-3 left-1/2 -translate-x-1/2 z-30 p-1 rounded-full bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white border border-white/10 text-[10px] font-mono flex items-center space-x-1 px-2.5 transition-colors cursor-pointer"
        title="Toggle Viewfinder Overlays"
      >
        {showOverlays ? <EyeOff size={11} /> : <Eye size={11} />}
        <span>{showOverlays ? 'HUD OFF' : 'HUD ON'}</span>
      </button>

      {/* 2. Camera Jitter Stage with 3D Perspective */}
      <motion.div
        animate={cameraControls}
        className="relative w-full h-full flex flex-col items-center justify-center [perspective:1200px] [transform-style:preserve-3d] px-4"
        style={{ perspective: '1200px', transformStyle: 'preserve-3d' }}
      >
        {/* Previous Line (Floating context above) */}
        {prevLine && (
          <div
            onClick={() => handleSeek(prevLine.timeMs)}
            className="mb-3 text-xs sm:text-sm font-bold uppercase tracking-wider text-white/30 hover:text-white/60 transition-colors cursor-pointer max-w-xl truncate filter blur-[1px]"
            title={`Seek to previous: ${prevLine.text}`}
          >
            {prevLine.text}
          </div>
        )}

        {/* Active Kinetic 3D Line */}
        <AnimatePresence mode="wait">
          {analyzed && (
            <motion.div
              key={`line-${activeLineIndex}-${activeLine?.timeMs}`}
              variants={prefersReducedMotion ? undefined : LINE_3D_VARIANTS}
              initial={prefersReducedMotion ? false : 'initial'}
              animate="animate"
              exit={prefersReducedMotion ? undefined : 'exit'}
              className="relative z-10 flex flex-wrap items-center justify-center gap-x-3.5 sm:gap-x-5 gap-y-2.5 sm:gap-y-4 px-4 max-w-4xl [transform-style:preserve-3d]"
              style={{ transformStyle: 'preserve-3d' }}
            >
              {analyzed.isStageDirection ? (
                /* Stage Direction / Atmospheric Cue */
                <motion.div
                  variants={WORD_3D_VARIANTS}
                  custom={{ index: 0, isPunch: true }}
                  className="flex items-center space-x-2.5 px-4 py-2 rounded-xl bg-cyan-950/40 border border-cyan-400/40 text-cyan-300 font-mono text-xs sm:text-sm tracking-widest uppercase shadow-lg shadow-cyan-500/10"
                >
                  <Radio size={14} className="animate-pulse text-cyan-400" />
                  <span>AUDIO CUE // {analyzed.stageCueText?.toUpperCase()}</span>
                </motion.div>
              ) : (
                /* Kinetic Typography Tokens */
                analyzed.words.map((word: TokenizedWord, wIdx: number) => {
                  if (word.role === 'punch') {
                    return (
                      <motion.div
                        key={word.id}
                        custom={{ index: wIdx, isPunch: true }}
                        variants={prefersReducedMotion ? undefined : WORD_3D_VARIANTS}
                        className="relative my-1 sm:my-2 select-none"
                      >
                        {/* Cyan chromatic aberration split layer */}
                        <span
                          aria-hidden="true"
                          className={`${word.scaleClass} absolute inset-0 text-cyan-400 opacity-60 translate-x-[-3px] translate-y-[-1px] select-none pointer-events-none blur-[1px]`}
                        >
                          {word.cleaned}
                        </span>

                        {/* Magenta chromatic aberration split layer */}
                        <span
                          aria-hidden="true"
                          className={`${word.scaleClass} absolute inset-0 text-fuchsia-500 opacity-60 translate-x-[3px] translate-y-[1px] select-none pointer-events-none blur-[1px]`}
                        >
                          {word.cleaned}
                        </span>

                        {/* Primary Punched Headline */}
                        <h1
                          className={word.scaleClass}
                          style={{
                            WebkitTextStroke: '2px white',
                            textShadow: `
                              -3px 0 0 rgba(6, 182, 212, 0.85),
                              3px 0 0 rgba(244, 63, 94, 0.85),
                              0 0 35px ${primaryColor}
                            `,
                          }}
                        >
                          {word.cleaned}
                        </h1>
                      </motion.div>
                    );
                  }

                  if (word.role === 'sideways') {
                    return (
                      <motion.div
                        key={word.id}
                        custom={{ index: wIdx, isPunch: false }}
                        variants={prefersReducedMotion ? undefined : WORD_3D_VARIANTS}
                        className="self-center flex items-center justify-center my-1 select-none"
                      >
                        <span
                          className="inline-block transform -rotate-90 origin-center text-[10px] sm:text-xs font-mono font-bold tracking-widest text-cyan-300 uppercase px-2 py-0.5 rounded bg-cyan-950/50 border border-cyan-400/40 shadow-sm"
                          style={{ writingMode: 'vertical-rl' }}
                        >
                          {word.cleaned}
                        </span>
                      </motion.div>
                    );
                  }

                  if (word.role === 'badge') {
                    return (
                      <motion.div
                        key={word.id}
                        custom={{ index: wIdx, isPunch: false }}
                        variants={prefersReducedMotion ? undefined : WORD_3D_VARIANTS}
                        className="self-center transform my-1 select-none"
                        style={{ transform: `rotate(${word.rotationDeg}deg)` }}
                      >
                        <span className="inline-block px-3 py-1 rounded-lg bg-gradient-to-r from-violet-600/40 to-fuchsia-600/40 border-2 border-fuchsia-400/60 text-fuchsia-200 text-sm sm:text-base font-black uppercase tracking-wider shadow-lg shadow-fuchsia-500/20">
                          {word.cleaned}
                        </span>
                      </motion.div>
                    );
                  }

                  return (
                    <motion.span
                      key={word.id}
                      custom={{ index: wIdx, isPunch: false }}
                      variants={prefersReducedMotion ? undefined : WORD_3D_VARIANTS}
                      className={word.scaleClass}
                    >
                      {word.cleaned}
                    </motion.span>
                  );
                })
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Next Line (Upcoming preview below) */}
        {nextLine && (
          <div
            onClick={() => handleSeek(nextLine.timeMs)}
            className="mt-3 text-[11px] sm:text-xs font-mono uppercase tracking-widest text-cyan-300/40 hover:text-cyan-300 transition-colors cursor-pointer max-w-xl truncate filter blur-[0.8px] flex items-center space-x-1"
            title={`Seek to next: ${nextLine.text}`}
          >
            <span>NEXT ❯</span>
            <span>{nextLine.text}</span>
          </div>
        )}
      </motion.div>
    </div>
  );
}

export default VideoEditLyrics;
