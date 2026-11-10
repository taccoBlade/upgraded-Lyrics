'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export function SwissEditorial({ lyrics: propLyrics, onLineClick, className = '', isStoryMode = false }: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = propLyrics || storeLyrics;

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
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#0A0A0A] text-white flex flex-col justify-between select-none font-sans ${className} ${
        isStoryMode ? 'p-8' : 'p-6 sm:p-12 md:p-16'
      }`}
    >
      {/* 1. Asymmetric Architectural Photo Grid (B&W High-Contrast Album Art) */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute right-8 bottom-16 sm:right-16 sm:bottom-20 w-44 h-44 sm:w-64 sm:h-64 pointer-events-none z-0 border border-white/20 p-2 bg-black/60 backdrop-blur-md">
          <div className="relative w-full h-full overflow-hidden">
            <img
              src={currentTrack.albumArt}
              alt=""
              className="w-full h-full object-cover filter grayscale contrast-150 brightness-90"
            />
            {/* Registration Mark Crosshair */}
            <div className="absolute top-2 left-2 text-[8px] font-mono text-white/70 bg-black/80 px-1">
              REG. 45°
            </div>
            <div className="absolute bottom-2 right-2 text-[8px] font-mono text-[#FF3B30] bg-black/80 px-1 font-bold">
              FIG. {String(Math.max(1, activeLineIndex + 1)).padStart(2, '0')}
            </div>
          </div>
        </div>
      )}

      {/* 2. Swiss Architectural Grid Rules & Section Indicators */}
      <div className="w-full flex items-center justify-between border-b border-white/20 pb-4 text-xs font-mono tracking-widest text-neutral-400 z-10">
        <div className="flex items-center gap-4">
          <span className="w-3 h-3 bg-[#FF3B30] inline-block" />
          <span className="font-bold text-white uppercase tracking-widest">SWISS GRAPHIC TYPOGRAPHY</span>
          <span className="hidden sm:inline text-neutral-500">// § {String(Math.max(1, activeLineIndex + 1)).padStart(2, '0')}</span>
        </div>
        <div className="flex items-center gap-6 text-[10px] uppercase font-mono">
          <span className="hidden md:inline text-neutral-400">ZÜRICH • BASEL • 1957</span>
          <span className="text-white font-bold">{currentTrack.title}</span>
        </div>
      </div>

      {/* 3. Main Asymmetric Editorial Stage with Kinetic Punch */}
      <div className="my-auto w-full max-w-5xl mx-auto flex flex-col items-start text-left relative z-10">
        {/* Secondary Editorial Column: Previous Line */}
        {prevLine && (
          <div className="mb-4 pl-1 border-l-2 border-[#FF3B30] text-xs sm:text-sm font-mono uppercase tracking-widest text-neutral-400 opacity-60">
            <span className="text-[#FF3B30] font-bold mr-2">[PREV]</span>
            <span>{prevLine}</span>
          </div>
        )}

        {/* Primary Headline Typography */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`swiss-${activeLineIndex}`}
              initial={{ opacity: 0, x: -40, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 30, scale: 1.05 }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-wrap items-baseline gap-x-4 sm:gap-x-6 gap-y-2 sm:gap-y-4"
            >
              {currentLine.words.map((w: TokenizedWord, wIdx: number) => {
                const isPunch = w.isPunch;
                const isAccent = wIdx % 3 === 0;

                return (
                  <motion.span
                    key={w.id}
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: wIdx * 0.04, duration: 0.2 }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    className={`cursor-pointer pointer-events-auto uppercase transition-colors duration-150 leading-none ${
                      isPunch
                        ? 'text-5xl sm:text-7xl md:text-8xl lg:text-9xl font-black tracking-tighter text-white hover:text-[#FF3B30]'
                        : isAccent
                        ? 'text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight text-neutral-200 hover:text-white'
                        : 'text-3xl sm:text-5xl md:text-6xl font-bold tracking-tight text-neutral-400 hover:text-white'
                    }`}
                  >
                    {w.raw}
                  </motion.span>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-[#FF3B30] border-l-2 border-[#FF3B30] pl-3 py-1">
              [ EDITION READY ]
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* 4. Swiss Grid Bottom Metadata */}
      <div className="w-full flex items-center justify-between border-t border-white/20 pt-4 text-[10px] font-mono tracking-widest text-neutral-400 z-10">
        <span>GRID: 12-COL ASYMMETRIC</span>
        <div className="flex items-center gap-6">
          <span className="hidden sm:inline">TYPEFACE: AKZIDENZ-GROTESK</span>
          <span className="text-[#FF3B30] font-bold">SCALE: 1:1</span>
        </div>
      </div>
    </div>
  );
}

export default SwissEditorial;
