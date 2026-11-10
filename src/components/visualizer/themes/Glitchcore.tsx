'use client';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

const GLITCH_GLYPHS = ['Ø', '§', '0x', 'Δ', '¥', '▓', '▒', '░', '≠', '∞', '⚡'];

export function Glitchcore({ lyrics: propLyrics, onLineClick, className = '', isStoryMode = false }: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = propLyrics || storeLyrics;

  const [isGlitching, setIsGlitching] = useState(false);
  const [sliceOffset, setSliceOffset] = useState(0);
  const prevLineIndexRef = useRef(-1);

  // Controlled glitch burst on line advance
  useEffect(() => {
    if (activeLineIndex >= 0 && activeLineIndex !== prevLineIndexRef.current) {
      prevLineIndexRef.current = activeLineIndex;
      setIsGlitching(true);
      setSliceOffset((Math.random() - 0.5) * 32);
      const timer = setTimeout(() => {
        setIsGlitching(false);
        setSliceOffset(0);
      }, 180);
      return () => clearTimeout(timer);
    }
  }, [activeLineIndex]);

  const currentLine = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length) return null;
    return analyzeLyricLine(lyrics[activeLineIndex].text);
  }, [lyrics, activeLineIndex]);

  const prevLine = useMemo(() => {
    if (activeLineIndex <= 0 || activeLineIndex - 1 >= lyrics.length) return null;
    return lyrics[activeLineIndex - 1].text;
  }, [lyrics, activeLineIndex]);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#030305] text-white flex items-center justify-center select-none font-mono ${className} ${
        isStoryMode ? 'p-8' : 'p-6 sm:p-12'
      }`}
    >
      {/* 1. Blended Album Cover with RGB Tearing Slice */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0">
          <div
            className="w-full h-full bg-cover bg-center filter contrast-[220%] brightness-[0.20] saturate-150 scale-125"
            style={{
              backgroundImage: `url(${currentTrack.albumArt})`,
              transform: isGlitching ? `scale(1.28) skewX(${sliceOffset * 0.4}deg)` : 'scale(1.25)',
              transition: isGlitching ? 'none' : 'transform 0.4s ease-out',
            }}
          />
          {/* Glitch Channel Slice Panel */}
          {isGlitching && (
            <div
              className="absolute inset-x-0 h-16 bg-cover bg-center mix-blend-color-dodge opacity-60"
              style={{
                backgroundImage: `url(${currentTrack.albumArt})`,
                top: `${40 + sliceOffset}%`,
                filter: 'invert(1) hue-rotate(180deg)',
              }}
            />
          )}
        </div>
      )}

      {/* 2. CRT Scanline & RGB Digital Noise Grid */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25 z-0"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(255,255,255,0.08) 2px, rgba(255,255,255,0.08) 4px)',
          backgroundSize: '100% 4px',
        }}
      />

      {/* 3. Top System Telemetry Bar */}
      <div className="absolute top-6 left-6 right-6 flex items-center justify-between text-xs font-mono tracking-widest text-cyan-400 uppercase pointer-events-none z-10">
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 bg-cyan-400 animate-ping inline-block" />
          <span className="font-bold tracking-[0.2em]">DATACORRUPT // GLITCHCORE</span>
        </div>

        {/* Mini Album ID Badge */}
        {Boolean(currentTrack?.albumArt) && (
          <div className="hidden sm:flex items-center gap-2 px-2 py-0.5 border border-cyan-500/40 bg-black/60 backdrop-blur-md">
            <img
              src={currentTrack.albumArt}
              alt=""
              className="w-4 h-4 object-cover filter contrast-200"
            />
            <span className="text-[10px] text-cyan-300 font-mono">
              [TRK_0x{String(Math.max(1, activeLineIndex + 1)).padStart(2, '0')}]
            </span>
          </div>
        )}

        <div className="flex items-center gap-4 text-[10px]">
          <span className="text-pink-500">CORRUPT_ERR_0x9B</span>
          <span className="text-neutral-400">FPS: 60.0</span>
        </div>
      </div>

      {/* 4. Main Stage (Kinetic Typography with RGB Separation & Kinetic Whip) */}
      <div className="relative z-20 max-w-5xl px-6 flex flex-col items-center justify-center text-center">
        {/* Previous Line (Echo Artifact) */}
        {prevLine && (
          <div className="mb-4 opacity-30 select-none pointer-events-none font-mono text-xs sm:text-sm tracking-widest text-cyan-300">
            <span>&lt;&lt; {prevLine} &gt;&gt;</span>
          </div>
        )}

        {/* Current Active Glitch Typography */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`glitch-${activeLineIndex}`}
              initial={{
                opacity: 0,
                scale: 0.85,
                skewX: isGlitching ? 12 : 0,
                filter: 'blur(8px)',
              }}
              animate={{
                opacity: 1,
                scale: 1,
                skewX: 0,
                filter: 'blur(0px)',
              }}
              exit={{
                opacity: 0,
                scale: 1.15,
                skewX: -8,
                filter: 'blur(10px)',
              }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-4 md:gap-6 max-w-4xl"
            >
              {currentLine.words.map((w: TokenizedWord, idx: number) => {
                const isPunch = w.isPunch;
                const showGlitchGlyph = isGlitching && (idx % 2 === 0 || isPunch);
                const displayWord = showGlitchGlyph
                  ? GLITCH_GLYPHS[idx % GLITCH_GLYPHS.length] + w.cleaned.slice(1)
                  : w.raw;

                return (
                  <motion.div
                    key={w.id}
                    initial={{ opacity: 0, y: 15, scale: 0.8 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ delay: idx * 0.03, duration: 0.16 }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    className={`cursor-pointer pointer-events-auto transition-transform hover:scale-105 active:scale-95 ${
                      isPunch
                        ? 'text-4xl sm:text-6xl md:text-8xl font-black uppercase tracking-tighter'
                        : 'text-3xl sm:text-5xl md:text-6xl font-extrabold uppercase tracking-tight'
                    }`}
                    style={{
                      textShadow: isGlitching
                        ? '-6px 0 #FF003C, 6px 0 #00F0FF, 0 0 20px rgba(255,255,255,0.9)'
                        : isPunch
                        ? '-4px 0 #FF003C, 4px 0 #00F0FF, 0 0 15px rgba(0,240,255,0.5)'
                        : '-2px 0 rgba(255,0,60,0.6), 2px 0 rgba(0,240,255,0.6)',
                      transform: isGlitching && isPunch ? `translateX(${sliceOffset}px) skewX(8deg)` : undefined,
                    }}
                  >
                    <span>{displayWord}</span>
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-cyan-400 bg-black/90 px-4 py-2 border border-cyan-500/40">
              [ GLITCHCORE // READY ]
            </div>
          )}
        </AnimatePresence>

        {/* Bottom System Glitch Stamp */}
        <div className="mt-8 flex items-center gap-3 font-mono text-[9px] uppercase tracking-[0.25em] text-neutral-500">
          <span>PARITY: CORRUPTED</span>
          <span>•</span>
          <span>RGB DISPLACEMENT: {isGlitching ? '±6PX' : '±2PX'}</span>
          <span>•</span>
          <span>BUFFER: FLUSHED</span>
        </div>
      </div>
    </div>
  );
}

export default Glitchcore;
