'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export function VoidTheme({ lyrics: propLyrics, onLineClick, className = '', isStoryMode = false }: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = propLyrics || storeLyrics;

  const currentLine = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length) return null;
    return analyzeLyricLine(lyrics[activeLineIndex].text);
  }, [lyrics, activeLineIndex]);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#000000] text-white flex items-center justify-center select-none font-sans ${className} ${
        isStoryMode ? 'p-8' : 'p-6 sm:p-16'
      }`}
    >
      {/* 1. Ghostly Cosmic Planetary Silhouette of Album Art */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
          <div className="relative w-80 h-80 sm:w-[480px] sm:h-[480px] rounded-full overflow-hidden opacity-20 filter blur-md">
            <img
              src={currentTrack.albumArt}
              alt=""
              className="w-full h-full object-cover filter grayscale contrast-150"
            />
            {/* Deep celestial radial mask */}
            <div
              className="absolute inset-0"
              style={{
                background: 'radial-gradient(circle, transparent 30%, #000 70%)',
              }}
            />
          </div>
        </div>
      )}

      {/* 2. Deep Celestial Dust (Subtle Sparse Particles) */}
      <div className="absolute inset-0 pointer-events-none opacity-25 z-0">
        <div className="absolute top-1/4 left-1/3 w-1 h-1 rounded-full bg-white/40 shadow-[0_0_6px_#fff]" />
        <div className="absolute top-2/3 left-1/5 w-1 h-1 rounded-full bg-white/30 shadow-[0_0_4px_#fff]" />
        <div className="absolute top-1/3 right-1/4 w-1.5 h-1.5 rounded-full bg-white/50 shadow-[0_0_8px_#fff]" />
        <div className="absolute bottom-1/4 right-1/3 w-1 h-1 rounded-full bg-white/30 shadow-[0_0_5px_#fff]" />
      </div>

      {/* 3. Weightless Minimal Typography Stage with Kinetic Drift */}
      <div className="relative z-20 max-w-4xl px-8 flex flex-col items-center justify-center text-center">
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`void-${activeLineIndex}`}
              initial={{ opacity: 0, y: 24, scale: 0.94, filter: 'blur(10px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -20, scale: 1.05, filter: 'blur(14px)' }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => {
                if (onLineClick && activeLineIndex >= 0) {
                  onLineClick(lyrics[activeLineIndex].timeMs);
                }
              }}
              className="cursor-pointer pointer-events-auto flex flex-wrap items-center justify-center gap-x-3 sm:gap-x-4 gap-y-2"
            >
              {currentLine.words.map((w: TokenizedWord, idx: number) => (
                <motion.span
                  key={w.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04, duration: 0.3 }}
                  className={`uppercase tracking-[0.35em] font-sans transition-colors ${
                    w.isPunch
                      ? 'text-2xl sm:text-3xl md:text-5xl font-normal text-white drop-shadow-[0_0_20px_rgba(255,255,255,0.7)]'
                      : 'text-xl sm:text-2xl md:text-4xl font-light text-neutral-300'
                  }`}
                >
                  {w.raw}
                </motion.span>
              ))}
            </motion.div>
          ) : (
            <div className="text-xs font-light tracking-[0.4em] text-neutral-600 uppercase">
              • SILENCE •
            </div>
          )}
        </AnimatePresence>

        {/* Minimal Track Stamp */}
        {Boolean(currentTrack?.title) && (
          <div className="mt-12 text-[10px] font-mono tracking-[0.4em] text-neutral-500 uppercase opacity-60">
            {currentTrack.title} — {currentTrack.artist}
          </div>
        )}
      </div>
    </div>
  );
}

export default VoidTheme;
