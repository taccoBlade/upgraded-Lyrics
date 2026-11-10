'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export function BouncingBall({ lyrics: propLyrics, onLineClick, className = '', isStoryMode = false }: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = propLyrics || storeLyrics;

  const currentLine = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length) return null;
    return analyzeLyricLine(lyrics[activeLineIndex].text);
  }, [lyrics, activeLineIndex]);

  // Compute timing progress inside the current line for bouncing ball physics
  const { activeWordIndex, wordRatio } = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length || !currentLine) {
      return { activeWordIndex: 0, wordRatio: 0 };
    }
    const currentLineStart = lyrics[activeLineIndex].timeMs;
    const nextLineStart =
      activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1].timeMs : durationMs || currentLineStart + 4000;
    const lineDuration = Math.max(1000, nextLineStart - currentLineStart);
    const progress = Math.max(0, Math.min(1, (currentTimeMs - currentLineStart) / lineDuration));

    const totalWords = Math.max(1, currentLine.words.length);
    const wordFloat = progress * totalWords;
    const idx = Math.min(totalWords - 1, Math.floor(wordFloat));
    const subRatio = wordFloat - idx;

    return { activeWordIndex: idx, wordRatio: subRatio };
  }, [activeLineIndex, lyrics, durationMs, currentTimeMs, currentLine]);

  // Parabolic bounce arc Y offset with physics spring effect
  const bounceY = -Math.sin(wordRatio * Math.PI) * 36;
  const bounceScale = 1 + Math.sin(wordRatio * Math.PI) * 0.3;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#050914] text-white flex items-center justify-center select-none font-sans ${className} ${
        isStoryMode ? 'p-8' : 'p-6 sm:p-14'
      }`}
    >
      {/* 1. Neon Stage Backdrop with Blended Album Art */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0">
          <div
            className="w-full h-full bg-cover bg-center filter contrast-150 brightness-[0.18] saturate-150 scale-125"
            style={{ backgroundImage: `url(${currentTrack.albumArt})` }}
          />
          <div className="absolute inset-0 bg-radial-gradient from-transparent via-[#050914]/80 to-[#050914]" />
        </div>
      )}

      {/* 2. Musical Stage Grid */}
      <div
        className="absolute inset-0 pointer-events-none opacity-20 z-0"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, transparent, transparent 32px, rgba(255,215,0,0.12) 32px, rgba(255,215,0,0.12) 33px)',
        }}
      />

      {/* 3. Top Karaoke Status */}
      <div className="absolute top-6 left-6 right-6 flex items-center justify-between text-xs font-mono tracking-widest text-[#FFD700] uppercase pointer-events-none z-10">
        <span className="bg-[#FFD700]/20 px-3 py-1 border border-[#FFD700]/40 font-bold backdrop-blur-md">
          KARAOKE SYNC // SING-ALONG
        </span>
        <span className="font-bold">LINE #{activeLineIndex + 1}</span>
      </div>

      {/* 4. Bouncing Ball Karaoke Stage */}
      <div className="relative z-20 max-w-5xl px-6 flex flex-col items-center justify-center text-center">
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`bounce-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.06 }}
              transition={{ duration: 0.2 }}
              className="flex flex-wrap items-center justify-center gap-x-5 sm:gap-x-7 gap-y-7 max-w-5xl"
            >
              {currentLine.words.map((w: TokenizedWord, idx: number) => {
                const isCurrentWord = idx === activeWordIndex;
                const isPastWord = idx < activeWordIndex;

                return (
                  <div key={w.id} className="relative flex flex-col items-center">
                    {/* Synchronized Glowing Bouncing Orb with Squash & Stretch */}
                    {isCurrentWord && (
                      <motion.div
                        className="absolute -top-7 w-6 h-6 rounded-full bg-[#FFD700] shadow-[0_0_24px_#FFD700] pointer-events-none z-30"
                        style={{
                          transform: `translateY(${bounceY}px) scale(${bounceScale})`,
                        }}
                      >
                        <div className="absolute inset-1 rounded-full bg-white opacity-80" />
                      </motion.div>
                    )}

                    {/* Word Element with Kinetic Glow */}
                    <span
                      onClick={() => {
                        if (onLineClick && activeLineIndex >= 0) {
                          onLineClick(lyrics[activeLineIndex].timeMs);
                        }
                      }}
                      className={`cursor-pointer pointer-events-auto transition-all duration-200 text-3xl sm:text-5xl md:text-7xl font-black uppercase tracking-tight ${
                        isCurrentWord
                          ? 'text-[#FFD700] scale-110 drop-shadow-[0_0_28px_#FFD700]'
                          : isPastWord
                          ? 'text-[#FFE885] opacity-95 drop-shadow-[0_0_10px_rgba(255,215,0,0.4)]'
                          : 'text-white/35'
                      }`}
                    >
                      {w.raw}
                    </span>
                  </div>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-[#FFD700] bg-black/60 px-4 py-2 border border-[#FFD700]/40">
              [ BOUNCING BALL // WAITING ]
            </div>
          )}
        </AnimatePresence>

        {/* Bottom Guide Bar with Neon Glow */}
        <div className="mt-14 w-64 h-1.5 rounded-full bg-gradient-to-r from-transparent via-[#FFD700] to-transparent shadow-[0_0_16px_#FFD700]" />
      </div>
    </div>
  );
}

export default BouncingBall;
