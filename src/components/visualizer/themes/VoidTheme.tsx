'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';

export function VoidTheme({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const phase = transition.phase;
  const rawLyrics = propLyrics || storeLyrics;
  useThemeLifecycle();
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 5);

  const currentLine = useMemo(() => {
    if (localActiveIndex < 0 || localActiveIndex >= visibleLyrics.length) return null;
    return analyzeLyricLine(visibleLyrics[localActiveIndex].text);
  }, [visibleLyrics, localActiveIndex]);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#000000] text-white flex flex-col items-center justify-center select-none pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
    >
      {/* 1. Ethereal Dim Monochrome Circular Artwork Planetoid with Singularity Collapse & Star Birth Transition */}
      <AnimatePresence mode="wait">
        {Boolean(activeTrack?.albumArt) && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
            {/* Concentric Celestial Shockwave Ring on Star Birth */}
            {phase === 'enter' && (
              <motion.div
                initial={{ scale: 0, opacity: 0.9 }}
                animate={{ scale: [0, 4.5], opacity: [0.9, 0] }}
                transition={{ duration: 1.5, ease: [0.1, 0.8, 0.2, 1] }}
                className="absolute w-48 h-48 rounded-2xl border border-white/60 shadow-[0_0_80px_rgba(255,255,255,0.7)] pointer-events-none"
              />
            )}

            <motion.div
              key={activeTrack.albumArt}
              initial={{ scale: 0.08, opacity: 0, filter: 'brightness(300%) contrast(200%)' }}
              animate={{ scale: 1, opacity: 0.40, filter: 'brightness(70%) contrast(120%)' }}
              exit={{
                scale: 0.02,
                opacity: 0,
                filter: 'brightness(500%) contrast(300%)',
                boxShadow: '0 0 150px rgba(255,255,255,0.9)',
                transition: { duration: 0.85, ease: [0.4, 0, 1, 1] },
              }}
              transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-80 h-80 sm:w-[500px] sm:h-[500px] md:w-[540px] md:h-[540px] rounded-3xl overflow-hidden border border-white/10 shadow-[0_0_80px_rgba(0,0,0,0.95)]"
            >
              <img
                src={activeTrack.albumArt}
                alt={activeTrack.album || activeTrack.title}
                crossOrigin="anonymous"
                className="w-full h-full object-cover filter grayscale blur-[1.5px]"
              />
              {/* Deep void radial black fade */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at center, rgba(0,0,0,0.08) 25%, rgba(0,0,0,0.55) 65%, #000000 95%)',
                }}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 2. Weightless Distant Starlight Points */}
      <div className="absolute inset-0 pointer-events-none opacity-20 z-0">
        <div className="absolute top-[20%] left-[18%] w-1 h-1 rounded-full bg-white/70 shadow-[0_0_4px_#fff]" />
        <div className="absolute top-[68%] left-[22%] w-1 h-1 rounded-full bg-white/50 shadow-[0_0_3px_#fff]" />
        <div className="absolute top-[32%] right-[16%] w-1.5 h-1.5 rounded-full bg-white/80 shadow-[0_0_5px_#fff]" />
        <div className="absolute bottom-[24%] right-[28%] w-1 h-1 rounded-full bg-white/60 shadow-[0_0_4px_#fff]" />
      </div>

      {/* 3. Static Celestial Typography Stage (Intelligent length-aware scaling & composition) */}
      <div className="relative z-20 max-w-5xl px-4 flex flex-col items-center justify-center text-center font-manrope">
        {currentLine && currentLine.words.length > 0 ? (
          <div
            onClick={() => {
              if (onLineClick && localActiveIndex >= 0) {
                onLineClick(visibleLyrics[localActiveIndex].timeMs);
              }
            }}
            className={`cursor-pointer pointer-events-auto flex flex-wrap items-center justify-center max-w-full break-words ${
              currentLine.words.length <= 4
                ? 'gap-x-5 sm:gap-x-8 gap-y-4'
                : currentLine.words.length <= 8
                ? 'gap-x-4 sm:gap-x-6 gap-y-3'
                : 'gap-x-2.5 sm:gap-x-4 gap-y-2'
            }`}
          >
            {currentLine.words.map((w: TokenizedWord) => {
              const isPunch = w.isPunch;
              const totalWords = currentLine.words.length;

              // Intelligent lyric presentation: scale typography gracefully to avoid broken lines
              const fontSizeClasses =
                totalWords <= 3
                  ? isPunch
                    ? 'text-4xl sm:text-6xl md:text-7xl font-bold'
                    : 'text-3xl sm:text-5xl md:text-6xl font-normal'
                  : totalWords <= 6
                  ? isPunch
                    ? 'text-3xl sm:text-5xl md:text-6xl font-bold'
                    : 'text-2xl sm:text-4xl md:text-5xl font-normal'
                  : totalWords <= 10
                  ? isPunch
                    ? 'text-2xl sm:text-4xl md:text-5xl font-bold'
                    : 'text-xl sm:text-3xl md:text-4xl font-normal'
                  : isPunch
                  ? 'text-xl sm:text-2xl md:text-3xl font-bold'
                  : 'text-base sm:text-xl md:text-2xl font-normal';

              const trackingClass =
                totalWords <= 4
                  ? 'tracking-[0.35em]'
                  : totalWords <= 8
                  ? 'tracking-[0.25em]'
                  : 'tracking-[0.15em]';

              return (
                <span
                  key={w.id}
                  className={`uppercase ${trackingClass} transition-all duration-300 ${fontSizeClasses} ${
                    isPunch
                      ? 'text-white drop-shadow-[0_0_14px_rgba(255,255,255,0.45)]'
                      : 'text-neutral-200/90'
                  }`}
                  style={{
                    // Clean, sharp high-contrast typography
                    textShadow: isPunch
                      ? '0 0 10px rgba(255, 255, 255, 0.45), 0 0 25px rgba(255, 255, 255, 0.2)'
                      : '0 2px 8px rgba(0,0,0,0.8)',
                  }}
                >
                  <MultilingualText text={w.raw} mode="void" />
                </span>
              );
            })}
          </div>
        ) : (
          <div className="text-xs font-geist-mono font-light tracking-[0.4em] text-neutral-600 uppercase">
            •
          </div>
        )}
      </div>
    </div>
  );
}

export default VoidTheme;
