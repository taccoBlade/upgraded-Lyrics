'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';

export function SwissEditorial({
  lyrics: propLyrics,
  onLineClick,
  className = '',
  isStoryMode = false,
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const lyrics = propLyrics || storeLyrics;

  const currentLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const prevLine = activeLineIndex > 0 ? lyrics[activeLineIndex - 1]?.text : null;
  const nextLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(currentLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentLine, nextLine, currentTrack.durationMs]);

  // High-frequency 60fps word sync state derived from audio clock
  const [syncState, setSyncState] = useState(() => resolveWordSyncState(lineWords, currentTimeMs + syncOffsetMs));

  useEffect(() => {
    let animId: number;
    const updateSync = () => {
      const state = usePlayerStore.getState();
      const effectiveMs = state.currentTimeMs + state.syncOffsetMs;
      setSyncState(resolveWordSyncState(lineWords, effectiveMs));
      animId = requestAnimationFrame(updateSync);
    };
    animId = requestAnimationFrame(updateSync);
    return () => cancelAnimationFrame(animId);
  }, [lineWords]);

  const sectionNumber = String(Math.max(1, activeLineIndex + 1)).padStart(2, '0');

  // Adaptive font scale calculation based on word count to prevent any overflow
  const lineWordCount = lineWords.length;
  const isLongLine = lineWordCount > 7;
  const isVeryLongLine = lineWordCount > 11;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#060606] text-white flex flex-col justify-between select-none font-sans ${className} ${
        isStoryMode ? 'p-6' : 'px-4 sm:px-8 md:px-12 pt-24 pb-28 sm:pt-28 sm:pb-32'
      }`}
      style={{
        backgroundImage: `
          linear-gradient(to right, rgba(255, 255, 255, 0.04) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(255, 255, 255, 0.04) 1px, transparent 1px)
        `,
        backgroundSize: '8.333% 80px',
      }}
    >
      {/* 1. Giant Monumental Swiss Numerals Background Slicing */}
      <div className="absolute right-4 bottom-12 pointer-events-none select-none z-0 opacity-15 font-black text-[22vw] leading-none text-white tracking-tighter">
        {sectionNumber}
      </div>

      {/* 2. Top Swiss Architectural Rules & Section Header (12-Column Header) */}
      <div className="w-full max-w-7xl mx-auto flex items-center justify-between border-b-2 border-white/20 pb-3 text-xs font-mono tracking-widest text-neutral-400 z-10">
        <div className="flex items-center gap-3 sm:gap-4">
          <span className="w-3.5 h-3.5 bg-[#FF3B30] inline-block shadow-sm ring-2 ring-[#FF3B30]/40 shrink-0" />
          <span className="font-black text-white uppercase tracking-[0.2em] text-xs sm:text-sm">
            SWISS GRAPHIC TYPOGRAPHY
          </span>
          <span className="hidden sm:inline text-[#FF3B30] font-black">// § {sectionNumber}</span>
        </div>
        <div className="flex items-center gap-4 sm:gap-6 text-[10px] uppercase font-mono">
          <span className="hidden md:inline text-neutral-400 font-bold">✚ ZÜRICH • BASEL • 1957</span>
          <span className="text-white font-black bg-white/10 px-2 py-0.5 max-w-[160px] sm:max-w-[260px] truncate">
            {currentTrack.title || 'EDITION 01'}
          </span>
        </div>
      </div>

      {/* 3. True 12-Column Modernist Asymmetric Layout Stage */}
      <div className="my-auto w-full max-w-7xl mx-auto grid grid-cols-12 gap-4 sm:gap-6 items-center relative z-10 py-4">
        {/* Main Kinetic Typography Column: Spans 12 cols on mobile, 8 or 9 cols on desktop */}
        <div className="col-span-12 lg:col-span-9 flex flex-col items-start text-left max-w-full">
          {/* Secondary Editorial Column: Previous Line */}
          {prevLine && (
            <div className="mb-4 pl-3 border-l-4 border-[#FF3B30] text-xs sm:text-sm font-mono uppercase tracking-widest text-neutral-400 opacity-80 max-w-full truncate">
              <span className="text-[#FF3B30] font-black mr-2.5">[VERSETZUNG]</span>
              <span className="text-neutral-300 font-semibold">{prevLine}</span>
            </div>
          )}

          {/* Primary Fluid Headline Typography with Content-Aware Sizing */}
          <AnimatePresence mode="wait">
            {lineWords.length > 0 ? (
              <motion.div
                key={`swiss-${activeLineIndex}`}
                initial={{ opacity: 0, x: -30, scale: 0.98 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 25, scale: 1.02 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-wrap items-baseline gap-x-3 sm:gap-x-5 gap-y-2 sm:gap-y-4 max-w-full break-words"
              >
                {lineWords.map((w, wIdx) => {
                  const isCurrent = wIdx === syncState.activeWordIndex;
                  const isPast = syncState.activeWordIndex >= 0 && wIdx < syncState.activeWordIndex;

                  return (
                    <motion.span
                      key={w.id}
                      onClick={() => {
                        if (onLineClick && activeLineIndex >= 0) {
                          onLineClick(w.startMs);
                        }
                      }}
                      className={`cursor-pointer pointer-events-auto uppercase transition-all duration-150 leading-[0.92] select-none break-words ${
                        isCurrent
                          ? 'font-black tracking-tighter bg-[#FF3B30] text-black px-3 sm:px-5 py-1 sm:py-1.5 shadow-2xl scale-105 inline-block ring-4 ring-[#FF3B30]/30'
                          : isPast
                          ? 'font-black tracking-tighter text-white opacity-90 hover:text-[#FF3B30]'
                          : 'font-extrabold tracking-tight text-neutral-400 opacity-35 hover:opacity-80'
                      } ${
                        isVeryLongLine
                          ? isCurrent
                            ? 'text-[clamp(1.8rem,4vw,3.6rem)]'
                            : 'text-[clamp(1.5rem,3.2vw,2.8rem)]'
                          : isLongLine
                          ? isCurrent
                            ? 'text-[clamp(2.2rem,5vw,4.8rem)]'
                            : 'text-[clamp(1.8rem,4vw,3.8rem)]'
                          : isCurrent
                          ? 'text-[clamp(2.8rem,7vw,6.5rem)]'
                          : isPast
                          ? 'text-[clamp(2.4rem,6vw,5.5rem)]'
                          : 'text-[clamp(2rem,5vw,4.5rem)]'
                      }`}
                    >
                      {w.text}
                    </motion.span>
                  );
                })}
              </motion.div>
            ) : (
              <div className="font-mono text-sm uppercase tracking-[0.3em] text-[#FF3B30] border-l-4 border-[#FF3B30] pl-4 py-2 font-black">
                [ EDITION READY // SWISS GRID ACTIVE ]
              </div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Architectural Asymmetric Photo Column: Spans 3 cols on desktop */}
        {Boolean(currentTrack?.albumArt) && (
          <div className="hidden lg:flex lg:col-span-3 flex-col items-end justify-center pointer-events-none">
            <div className="w-44 h-44 xl:w-52 xl:h-52 border-2 border-white/20 p-2 bg-black/90 backdrop-blur-md shadow-2xl relative">
              <div className="relative w-full h-full overflow-hidden">
                <img
                  src={currentTrack.albumArt}
                  alt=""
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover filter grayscale contrast-200 brightness-90"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Swiss Grid Bottom Metadata Rule */}
      {isHudVisible && (
        <div className="w-full max-w-7xl mx-auto flex items-center justify-between border-t-2 border-white/20 pt-3 text-[10px] font-mono tracking-widest text-neutral-400 z-10">
          <span className="font-bold">GRID: 12-COL ASYMMETRIC MÜLLER-BROCKMANN</span>
          <div className="flex items-center gap-4 sm:gap-6">
            <span className="hidden sm:inline font-bold">TYPEFACE: AKZIDENZ-GROTESK</span>
            <span className="bg-[#FF3B30] text-black font-black px-2 py-0.5">MASSSTAB: 1:1</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default SwissEditorial;
