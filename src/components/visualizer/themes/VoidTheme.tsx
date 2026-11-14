'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';

export function VoidTheme({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = propLyrics || storeLyrics;

  const currentLine = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length) return null;
    return analyzeLyricLine(lyrics[activeLineIndex].text);
  }, [lyrics, activeLineIndex]);

  const currentRawLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const nextRawLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;

  const lineWords = useMemo(() => {
    if (!currentRawLine) return [];
    return computeLineWordTimings(currentRawLine, nextRawLine ? nextRawLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentRawLine, nextRawLine, currentTrack.durationMs]);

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

  const activeWord = syncState.activeWord?.text;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#000000] text-white flex flex-col items-center justify-center select-none pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
    >
      {/* 1. Deep Celestial Singularity / Gravitational Corona */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
        <div className="relative w-80 h-80 sm:w-[520px] sm:h-[520px] rounded-full flex items-center justify-center">
          {/* Subtle Silver Stellar Corona */}
          <div
            className="absolute inset-0 rounded-full opacity-20 filter blur-2xl"
            style={{
              background: 'radial-gradient(circle, rgba(255,255,255,0.4) 0%, rgba(200,210,230,0.15) 40%, transparent 70%)',
            }}
          />
          {/* Inner Event Horizon */}
          <div className="w-56 h-56 sm:w-80 sm:h-80 rounded-full bg-[#000000] shadow-[0_0_80px_rgba(0,0,0,1)] border border-white/5" />
        </div>
      </div>

      {/* 2. Weightless Distant Starlight Points */}
      <div className="absolute inset-0 pointer-events-none opacity-30 z-0">
        <div className="absolute top-[20%] left-[18%] w-1 h-1 rounded-full bg-white/70 shadow-[0_0_6px_#fff]" />
        <div className="absolute top-[68%] left-[22%] w-1 h-1 rounded-full bg-white/50 shadow-[0_0_4px_#fff]" />
        <div className="absolute top-[32%] right-[16%] w-1.5 h-1.5 rounded-full bg-white/80 shadow-[0_0_8px_#fff]" />
        <div className="absolute bottom-[24%] right-[28%] w-1 h-1 rounded-full bg-white/60 shadow-[0_0_5px_#fff]" />
      </div>

      {/* 3. Weightless Minimal Typography Stage with Kinetic Drift */}
      <div className="relative z-20 max-w-4xl px-4 flex flex-col items-center justify-center text-center">
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`void-${activeLineIndex}`}
              initial={{ opacity: 0, y: 16, scale: 0.96, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -14, scale: 1.03, filter: 'blur(10px)' }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => {
                if (onLineClick && activeLineIndex >= 0) {
                  onLineClick(lyrics[activeLineIndex].timeMs);
                }
              }}
              className="cursor-pointer pointer-events-auto flex flex-wrap items-center justify-center gap-x-4 sm:gap-x-6 gap-y-3 max-w-full break-words"
            >
              {currentLine.words.map((w: TokenizedWord, idx: number) => {
                const isWordActive = activeWord && w.raw.toLowerCase().includes(activeWord.toLowerCase());
                const isPunch = w.isPunch;

                return (
                  <motion.span
                    key={w.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.03, duration: 0.25 }}
                    className={`uppercase tracking-[0.35em] transition-all duration-300 ${
                      isPunch
                        ? 'font-serif italic font-normal text-3xl sm:text-4xl md:text-5xl text-white drop-shadow-[0_0_24px_rgba(255,255,255,0.9)]'
                        : isWordActive
                        ? 'font-light text-2xl sm:text-3xl md:text-4xl text-white drop-shadow-[0_0_18px_rgba(255,255,255,0.8)]'
                        : 'font-light text-xl sm:text-2xl md:text-3xl text-neutral-400 opacity-70'
                    }`}
                  >
                    {w.raw}
                  </motion.span>
                );
              })}
            </motion.div>
          ) : (
            <div className="text-xs font-light tracking-[0.4em] text-neutral-600 uppercase">
              •
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default VoidTheme;