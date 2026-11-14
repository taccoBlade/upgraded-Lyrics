'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricWord, findActiveWordIndex } from './wordTimingEngine';
import { ConstellationPalette } from './paletteExtractor';

interface ConstellationLyricsProps {
  words: LyricWord[];
  currentLineText?: string;
  prevLineText?: string;
  nextLineText?: string;
  activeLineIndex: number;
  palette: ConstellationPalette;
  isMobile: boolean;
  prefersReducedMotion?: boolean;
  onLineClick?: (timeMs: number) => void;
}

export const ConstellationLyrics: React.FC<ConstellationLyricsProps> = ({
  words,
  currentLineText,
  prevLineText,
  nextLineText,
  activeLineIndex,
  palette,
  isMobile,
  prefersReducedMotion = false,
  onLineClick,
}) => {
  const [activeWordIdx, setActiveWordIdx] = useState<number>(-1);

  // High-frequency 60fps word sync listener directly attached to store playback clock
  useEffect(() => {
    let animId: number;

    const checkWordIndex = () => {
      const { currentTimeMs, syncOffsetMs } = usePlayerStore.getState();
      const effectiveTimeMs = currentTimeMs + syncOffsetMs;
      const idx = findActiveWordIndex(words, effectiveTimeMs);
      setActiveWordIdx(idx);
      animId = requestAnimationFrame(checkWordIndex);
    };

    animId = requestAnimationFrame(checkWordIndex);
    return () => cancelAnimationFrame(animId);
  }, [words]);

  if (activeLineIndex === -1 || (!currentLineText && words.length === 0)) {
    return (
      <div className="fixed inset-0 pointer-events-none flex items-center justify-center z-20">
        <div
          className="font-serif italic tracking-[0.25em] text-sm sm:text-base text-amber-200/40 uppercase"
          style={{ fontFamily: "'NT Lamore', Georgia, serif" }}
        >
          ✦ WAITING FOR VOCALS • STARGAZING ACTIVE ✦
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 pointer-events-none flex flex-col justify-end pb-24 sm:pb-32 px-4 sm:px-8 z-20 select-none">
      <div className="w-full max-w-5xl mx-auto flex flex-col items-center justify-center text-center">
        {/* Previous Line: Whispering Celestial Context */}
        <AnimatePresence mode="wait">
          {prevLineText && (
            <motion.div
              key={`prev-${activeLineIndex}-${prevLineText}`}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 0.45, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
              className="mb-4 sm:mb-6 text-xs sm:text-sm md:text-base font-serif italic tracking-[0.2em] uppercase text-amber-200/70 max-w-2xl truncate"
              style={{ fontFamily: "'NT Lamore', Georgia, serif" }}
            >
              ~ {prevLineText} ~
            </motion.div>
          )}
        </AnimatePresence>

        {/* Current Active Line: Hero Typography with Word-Level Synced Illumination */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`line-${activeLineIndex}`}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 1.04, y: -12 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.15 }
                : { duration: 0.35, ease: [0.16, 1, 0.3, 1] }
            }
            className="flex flex-wrap items-center justify-center gap-x-2.5 sm:gap-x-4 md:gap-x-6 gap-y-2 sm:gap-y-3.5 max-w-4xl px-2 text-center"
          >
            {words.map((w, wIdx) => {
              const isCurrent = wIdx === activeWordIdx;
              const isPast = activeWordIdx >= 0 && wIdx < activeWordIdx;

              return (
                <motion.span
                  key={w.id}
                  onClick={() => onLineClick?.(w.startMs)}
                  animate={{
                    scale: isCurrent ? (isMobile ? 1.06 : 1.12) : 1.0,
                    y: isCurrent ? -3 : 0,
                  }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.1 }
                      : { type: 'spring', stiffness: 340, damping: 24, mass: 0.8 }
                  }
                  className={`cursor-pointer pointer-events-auto transition-colors duration-150 select-none inline-block ${
                    isCurrent
                      ? 'text-white font-extrabold text-3xl sm:text-5xl md:text-6xl lg:text-7xl drop-shadow-[0_0_35px_rgba(255,255,255,1)] drop-shadow-[0_0_65px_rgba(226,184,87,0.85)]'
                      : isPast
                      ? 'text-white/85 font-bold text-2xl sm:text-4xl md:text-5xl lg:text-6xl hover:text-white'
                      : 'text-white/25 font-normal text-2xl sm:text-4xl md:text-5xl lg:text-6xl hover:text-white/60'
                  }`}
                  style={{
                    fontFamily: "'NT Lamore', Georgia, serif",
                    letterSpacing: '0.02em',
                  }}
                >
                  {w.text}
                </motion.span>
              );
            })}
          </motion.div>
        </AnimatePresence>

        {/* Next Line: Subtle Upcoming Preview in Cosmic Dust */}
        {nextLineText && (
          <div
            className="mt-4 sm:mt-6 text-[11px] sm:text-xs font-serif tracking-[0.18em] uppercase text-neutral-400/35 max-w-xl truncate"
            style={{ fontFamily: "'NT Lamore', Georgia, serif" }}
          >
            {nextLineText}
          </div>
        )}
      </div>
    </div>
  );
};
