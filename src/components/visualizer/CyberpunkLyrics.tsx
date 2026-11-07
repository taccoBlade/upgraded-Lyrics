'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { formatTimecode } from '@/components/visualizer/keywordPuncher';
import { Terminal, Cpu, Zap, Activity } from 'lucide-react';

export interface CyberpunkLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
}

// Glitch displacement variants for the active cyberpunk lyric
export const CYBER_GLITCH_VARIANTS = {
  initial: {
    opacity: 0,
    x: -12,
    skewX: -8,
    filter: 'blur(4px)',
  },
  animate: {
    opacity: 1,
    x: 0,
    skewX: 0,
    filter: 'blur(0px)',
    transition: {
      type: 'spring' as const,
      stiffness: 350,
      damping: 22,
    },
  },
  glitchBurst: {
    x: [-3, 4, -4, 2, 0],
    y: [1, -2, 1, 0],
    skewX: [-4, 6, -2, 0],
    transition: {
      duration: 0.22,
      ease: 'easeInOut' as const,
    },
  },
  exit: {
    opacity: 0,
    x: 12,
    skewX: 6,
    filter: 'blur(4px)',
    transition: { duration: 0.15 },
  },
};

/**
 * Character scramble decoding hook for active line
 */
export function useCyberDecode(text: string, active: boolean, prefersReducedMotion: boolean) {
  const [displayText, setDisplayText] = useState(text);

  useEffect(() => {
    if (!active || prefersReducedMotion || !text) {
      setDisplayText(text);
      return;
    }

    const glyphs = '01XZ#$@!?%&><~/';
    let iteration = 0;
    const maxIterations = Math.min(text.length, 8);

    const interval = setInterval(() => {
      setDisplayText(
        text
          .split('')
          .map((char, index) => {
            if (char === ' ') return ' ';
            if (index < iteration) return text[index];
            return glyphs[Math.floor(Math.random() * glyphs.length)];
          })
          .join('')
      );

      iteration += 1;
      if (iteration > maxIterations) {
        clearInterval(interval);
        setDisplayText(text);
      }
    }, 20);

    return () => clearInterval(interval);
  }, [text, active, prefersReducedMotion]);

  return displayText;
}

/**
 * Format millisecond timestamp as Cyberpunk Terminal timecode [MM:SS.xx]
 * E.g., 102650ms -> [01:42.65]
 */
export function formatTerminalTime(ms: number): string {
  const safeMs = Math.max(0, isNaN(ms) ? 0 : ms);
  const totalSec = Math.floor(safeMs / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const cs = Math.floor((safeMs % 1000) / 10);
  return `[${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
}

/**
 * Isolated micro-component for 60fps running cyberpunk terminal timecode.
 * Subscribes to usePlayerStore.currentTimeMs in isolation, preventing
 * full React tree re-renders across CRT scanline filters, glitch layers,
 * and decorative telemetry nodes.
 */
export function CyberTerminalTimecode({ className = '' }: { className?: string }) {
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  return (
    <span className={`font-mono text-cyan-300 tabular-nums ${className}`}>
      {formatTerminalTime(currentTimeMs)}
    </span>
  );
}

/**
 * Isolated track title label for Cyberpunk HUD Header.
 * Prevents root component re-evaluations on track metadata changes.
 */
export function CyberTrackTitle() {
  const trackTitle = usePlayerStore((s) => s.currentTrack?.title);
  return (
    <span className="hidden sm:inline text-neutral-400 truncate max-w-xs">
      {trackTitle || 'SYNTH_STREAM'}
    </span>
  );
}

export function CyberpunkLyrics({
  className = '',
  customLyrics,
  onLineClick,
}: CyberpunkLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const lyrics = customLyrics || storeLyrics;
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [isGlitching, setIsGlitching] = useState(false);

  // Trigger glitch burst whenever activeLineIndex changes
  useEffect(() => {
    if (prefersReducedMotion) return;
    setIsGlitching(true);
    const t = setTimeout(() => setIsGlitching(false), 240);
    return () => clearTimeout(t);
  }, [activeLineIndex, prefersReducedMotion]);

  const activeLine =
    lyrics && activeLineIndex >= 0 && activeLineIndex < lyrics.length
      ? lyrics[activeLineIndex]
      : null;

  const decodedActiveText = useCyberDecode(
    activeLine ? activeLine.text : '',
    true,
    prefersReducedMotion
  );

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

  // Terminal context window: 2 previous lines and 2 upcoming lines
  const contextLines = useMemo(() => {
    if (!lyrics || lyrics.length === 0) return [];
    const start = Math.max(0, activeLineIndex - 2);
    const end = Math.min(lyrics.length, activeLineIndex + 3);
    return lyrics.slice(start, end).map((l, i) => ({
      ...l,
      originalIndex: start + i,
      isActive: start + i === activeLineIndex,
    }));
  }, [lyrics, activeLineIndex]);


  if (!lyrics || lyrics.length === 0) {
    return (
      <div
        className={`relative w-full flex-1 flex flex-col items-center justify-center p-8 font-mono text-cyan-400 space-y-3 ${className}`}
      >
        <Terminal size={36} className="text-lime-400 animate-pulse" />
        <p className="text-sm font-bold tracking-widest text-[#00ff88]">
          &gt; SYSTEM_IDLE // NO_LYRICS_STREAM
        </p>
        <p className="text-xs text-cyan-500/70">AWAITING_SYNTH_CARRIER_SIGNAL...</p>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full flex-1 h-[100dvh] max-h-[58vh] md:max-h-[64vh] overflow-hidden flex flex-col items-center justify-between p-4 font-mono select-none ${className}`}
    >
      {/* 1. CRT Scanlines Overlay via repeating linear gradient */}
      <div
        className="pointer-events-none absolute inset-0 z-20"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0, 0, 0, 0.45) 2px, rgba(0, 0, 0, 0.45) 4px)',
        }}
      />

      {/* 2. CRT Sweep Beam */}
      {!prefersReducedMotion && (
        <motion.div
          className="pointer-events-none absolute inset-x-0 h-20 z-20 opacity-15 bg-gradient-to-b from-transparent via-cyan-400 to-transparent"
          animate={{ y: ['-100%', '800%'] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
        />
      )}

      {/* 3. CRT Screen Tube Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-20"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 65%, rgba(5, 5, 10, 0.85) 100%)',
          boxShadow: 'inset 0 0 50px rgba(0, 240, 255, 0.08)',
        }}
      />

      {/* 4. Top Cyberpunk HUD Header */}
      <div className="relative z-10 w-full flex items-center justify-between px-3 py-1.5 text-[11px] text-cyan-400/80 border-b border-cyan-500/20 bg-cyan-950/20 rounded-t-lg backdrop-blur-sm">
        <div className="flex items-center space-x-2">
          <Terminal size={13} className="text-lime-400" />
          <span className="font-bold text-lime-400 tracking-wider">
            SYS.AUDIO // 0x{(activeLineIndex >= 0 ? activeLineIndex : 0)
              .toString(16)
              .toUpperCase()
              .padStart(2, '0')}
          </span>
          <span className="hidden sm:inline text-cyan-500/50">|</span>
          <CyberTrackTitle />
        </div>
        <div className="flex items-center space-x-3 text-[10px]">
          <span className="flex items-center space-x-1 text-emerald-400">
            <Activity size={11} className="animate-pulse" />
            <span>SYNC_LOCK 99.8%</span>
          </span>
          <CyberTerminalTimecode />
        </div>
      </div>

      {/* 5. Center Active Lyric Display with RGB Chromatic Split */}
      <div className="relative z-10 flex-1 w-full max-w-3xl flex flex-col items-center justify-center py-6 px-4">
        <AnimatePresence mode="wait">
          {activeLine ? (
            <motion.div
              key={activeLineIndex}
              variants={CYBER_GLITCH_VARIANTS}
              initial="initial"
              animate={isGlitching ? 'glitchBurst' : 'animate'}
              exit="exit"
              className="relative w-full text-center px-6 py-5 rounded-xl border border-lime-500/40 bg-lime-950/20 shadow-[0_0_35px_rgba(0,255,136,0.15)] backdrop-blur-md"
            >
              {/* Corner Bracket Notches */}
              <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-lime-400" />
              <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-lime-400" />
              <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-lime-400" />
              <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-lime-400" />

              {/* Sub-tag prefix */}
              <div className="mb-2 text-[10px] font-mono tracking-widest text-cyan-400/70 flex items-center justify-center space-x-2">
                <span>[0x{activeLineIndex.toString(16).toUpperCase().padStart(2, '0')}]</span>
                <span className="text-lime-400">&gt;&gt; ACTIVE_VOX &lt;&lt;</span>
                <span>{formatTerminalTime(activeLine.timeMs)}</span>
              </div>

              {/* RGB Split Chromatic Text Stack */}
              <div className="relative inline-block select-none max-w-full">
                {/* Magenta Layer (-2.5px shift) */}
                {!prefersReducedMotion && (
                  <span
                    className="absolute inset-0 text-rose-500 opacity-70 pointer-events-none select-none -translate-x-[2.5px] translate-y-[0.5px] blur-[0.5px] font-black text-2xl sm:text-4xl md:text-5xl uppercase tracking-wider leading-tight"
                    aria-hidden="true"
                  >
                    {activeLine.text}
                  </span>
                )}

                {/* Cyan Layer (+2.5px shift) */}
                {!prefersReducedMotion && (
                  <span
                    className="absolute inset-0 text-cyan-400 opacity-70 pointer-events-none select-none translate-x-[2.5px] -translate-y-[0.5px] blur-[0.5px] font-black text-2xl sm:text-4xl md:text-5xl uppercase tracking-wider leading-tight"
                    aria-hidden="true"
                  >
                    {activeLine.text}
                  </span>
                )}

                {/* Primary Neon Cyber Lime Front Layer */}
                <h2
                  className="relative z-10 font-black text-2xl sm:text-4xl md:text-5xl uppercase tracking-wider text-[#00ff88] drop-shadow-[0_0_20px_rgba(0,255,136,0.85)] leading-tight"
                  style={{
                    textShadow:
                      '-2px 0 0 rgba(0, 240, 255, 0.8), 2px 0 0 rgba(255, 0, 85, 0.8), 0 0 20px rgba(0, 255, 136, 0.7)',
                  }}
                >
                  {decodedActiveText}
                  <span className="inline-block w-2.5 h-6 sm:h-8 ml-2 bg-[#00ff88] animate-pulse align-middle" />
                </h2>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="standby"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-center text-cyan-400/60 text-sm font-mono"
            >
              &gt; STANDBY // SCANNING AUDIO FREQUENCIES...
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 6. Inactive Terminal Context Log Lines (Click to Seek) */}
      <div className="relative z-10 w-full max-w-2xl px-2 py-2 flex flex-col items-center space-y-1.5">
        {contextLines
          .filter((l) => !l.isActive)
          .map((line) => {
            const distance = Math.abs(line.originalIndex - activeLineIndex);
            const opacityClass =
              distance === 1
                ? 'opacity-40 hover:opacity-90 text-cyan-300'
                : 'opacity-20 hover:opacity-70 text-cyan-500';

            return (
              <button
                key={`${line.timeMs}-${line.originalIndex}`}
                onClick={() => handleSeek(line.timeMs)}
                className={`w-full text-center sm:text-left flex items-center justify-center sm:justify-start space-x-2 text-xs truncate transition-all cursor-pointer ${opacityClass}`}
                title={`Seek to ${formatTerminalTime(line.timeMs)}`}
              >
                <span className="text-[10px] text-cyan-600 font-mono">
                  {formatTerminalTime(line.timeMs)} &gt;
                </span>
                <span className="truncate">{line.text}</span>
              </button>
            );
          })}
      </div>

      {/* 7. Bottom Cyber Telemetry HUD */}
      <div className="relative z-10 w-full flex items-center justify-between px-3 py-1.5 text-[9px] text-neutral-400 border-t border-cyan-500/20 bg-cyan-950/20 rounded-b-lg backdrop-blur-sm">
        <div className="flex items-center space-x-2 text-cyan-400">
          <Zap size={11} className="text-lime-400" />
          <span className="hidden sm:inline">BUFFER: 100%</span>
          <span>DECODE: OK</span>
          <span>LATENCY: 0.12ms</span>
        </div>

        {/* Equalizer Meter */}
        <div className="flex items-end space-x-0.5 h-3">
          {[40, 75, 55, 90, 30, 85, 65, 45, 95, 60, 80, 50].map((h, i) => (
            <motion.div
              key={i}
              className="w-1 bg-gradient-to-t from-cyan-500 to-lime-400 rounded-xs"
              animate={
                prefersReducedMotion
                  ? { height: `${h * 0.5}%` }
                  : { height: [`${h * 0.3}%`, `${h}%`, `${h * 0.5}%`] }
              }
              transition={{
                duration: 0.6 + (i % 3) * 0.2,
                repeat: Infinity,
                repeatType: 'reverse',
                ease: 'easeInOut',
              }}
            />
          ))}
        </div>

        <div className="text-lime-400 font-mono">
          MODE: CYBERPUNK_GLITCH
        </div>
      </div>
    </div>
  );
}

export default CyberpunkLyrics;
