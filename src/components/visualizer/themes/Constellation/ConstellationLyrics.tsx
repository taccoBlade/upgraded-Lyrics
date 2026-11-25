'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { cleanLyricText, cleanWordPunctuation } from '@/lib/lrclib';
import { MultilingualText } from '@/lib/typographyEngine';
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

  const cleanPrev = cleanLyricText(prevLineText || '');
  const cleanNext = cleanLyricText(nextLineText || '');
  const cleanCurrent = cleanLyricText(currentLineText || '');

  // Filter and sanitize words
  const cleanWords = words
    .map((w) => ({
      ...w,
      text: cleanWordPunctuation(w.text),
    }))
    .filter((w) => Boolean(w.text));

  if (activeLineIndex === -1 || (!cleanCurrent && cleanWords.length === 0)) {
    return (
      <div className="fixed inset-0 pointer-events-none flex items-center justify-center z-20">
        <div className="font-theme-meta tracking-[0.25em] text-xs sm:text-sm text-amber-200/40 uppercase">
          ✦ WAITING FOR VOCALS • STARGAZING ACTIVE ✦
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 pointer-events-none flex flex-col justify-end pb-20 sm:pb-24 px-4 sm:px-8 z-20 select-none">
      <div className="w-full max-w-4xl mx-auto flex flex-col items-center justify-center text-center">
        {/* Previous Line: Whispering Context */}
        <div className="w-full grid grid-cols-1 grid-rows-1 items-center justify-items-center min-h-[22px]">
          <AnimatePresence mode="popLayout">
            {cleanPrev && (
              <motion.div
                key={`prev-${activeLineIndex}-${cleanPrev}`}
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 0.45, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="col-start-1 row-start-1 mb-2.5 max-w-xl truncate text-xs sm:text-sm text-amber-200/60"
              >
                <MultilingualText
                  text={`~ ${cleanPrev} ~`}
                  mode="constellation"
                  className="opacity-70"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Current Active Line: High-Fidelity Floating Capsule Pill */}
        <div className="w-full grid grid-cols-1 grid-rows-1 items-center justify-items-center">
          <AnimatePresence mode="popLayout">
            <motion.div
              key={`line-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.98, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 1.02, y: -6 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.1 }
                  : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
              }
              className="col-start-1 row-start-1 flex flex-wrap items-center justify-center gap-x-2.5 sm:gap-x-4 gap-y-1.5 max-w-3xl px-6 sm:px-8 py-2.5 sm:py-3.5 rounded-full bg-black/45 backdrop-blur-xl border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.6)] text-center pointer-events-auto"
            >
            {cleanWords.length > 0 ? (
              cleanWords.map((w, wIdx) => {
                const isCurrent = wIdx === activeWordIdx;
                const isPast = activeWordIdx >= 0 && wIdx < activeWordIdx;

                return (
                  <motion.span
                    key={w.id || `${wIdx}-${w.text}`}
                    onClick={() => onLineClick?.(w.startMs)}
                    animate={{
                      scale: isCurrent ? 1.06 : 1.0,
                      y: isCurrent ? -1 : 0,
                    }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0.08 }
                        : { type: 'spring', stiffness: 380, damping: 26, mass: 0.7 }
                    }
                    className={`cursor-pointer transition-colors duration-150 select-none inline-block ${
                      isCurrent
                        ? 'text-white font-bold text-base sm:text-xl md:text-2xl drop-shadow-[0_0_24px_rgba(255,255,255,1)] drop-shadow-[0_0_40px_rgba(226,184,87,0.85)]'
                        : isPast
                        ? 'text-white/80 font-medium text-sm sm:text-lg md:text-xl hover:text-white'
                        : 'text-white/35 font-normal text-sm sm:text-lg md:text-xl hover:text-white/60'
                    }`}
                  >
                    <MultilingualText text={w.text} mode="constellation" />
                  </motion.span>
                );
              })
            ) : (
              <span className="text-white font-medium text-base sm:text-xl select-none">
                <MultilingualText text={cleanCurrent} mode="constellation" />
              </span>
            )}
          </motion.div>
        </AnimatePresence>
        </div>

        {/* Next Line: Subtle Upcoming Preview */}
        {cleanNext && (
          <div className="mt-2.5 max-w-lg truncate text-[11px] sm:text-[12px] text-neutral-400/40">
            <MultilingualText text={cleanNext} mode="constellation" />
          </div>
        )}
      </div>
    </div>
  );
};
