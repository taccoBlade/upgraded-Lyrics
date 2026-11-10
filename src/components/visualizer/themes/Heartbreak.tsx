'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export function Heartbreak({ lyrics: propLyrics, onLineClick, className = '', isStoryMode = false }: VisualizerThemeProps) {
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
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#100D0B] text-[#E8DCC4] flex items-center justify-center select-none font-serif ${className} ${
        isStoryMode ? 'p-8' : 'p-6 sm:p-14'
      }`}
    >
      {/* 1. Faded Polaroid Print of Album Art with Soft Vignette */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute right-8 bottom-16 sm:right-16 sm:bottom-20 w-36 sm:w-52 p-3 bg-[#EAE2D2] border border-[#BFA588]/40 shadow-2xl pointer-events-none z-0 transform rotate-3">
          <div className="relative w-full aspect-square overflow-hidden bg-black">
            <img
              src={currentTrack.albumArt}
              alt=""
              className="w-full h-full object-cover filter sepia-[0.4] contrast-125 brightness-90"
            />
            <div className="absolute inset-0 bg-[#4A1517] mix-blend-color opacity-20" />
          </div>
          <p className="mt-2 text-[9px] font-serif italic text-neutral-800 text-center tracking-tight truncate">
            {currentTrack.title}
          </p>
        </div>
      )}

      {/* 2. Warm Parchment Paper Grain Texture */}
      <div
        className="absolute inset-0 pointer-events-none opacity-20 z-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 50%, rgba(196,155,116,0.15) 0%, transparent 80%)',
        }}
      />
      <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_140px_rgba(0,0,0,0.95)] z-0" />

      {/* 3. Top Melancholic Date Stamp */}
      <div className="absolute top-8 left-8 right-8 flex items-center justify-between text-xs font-mono tracking-widest text-[#C49B74]/70 uppercase pointer-events-none z-10">
        <span>MEMOIR // CONFESSION</span>
        <span>ENTRY #{String(Math.max(1, activeLineIndex + 1)).padStart(2, '0')}</span>
      </div>

      {/* 4. Intimate Handwritten / Editorial Lyric Stage with Kinetic Fade */}
      <div className="relative z-20 max-w-4xl px-6 flex flex-col items-center justify-center text-center">
        {/* Previous Line (Fading Memory in Burgundy) */}
        {prevLine && (
          <div className="mb-6 opacity-35 select-none pointer-events-none">
            <span className="font-serif italic text-sm sm:text-lg text-[#9E2A2B] tracking-wide">
              "{prevLine}"
            </span>
          </div>
        )}

        {/* Current Active Confession Line */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`heartbreak-${activeLineIndex}`}
              initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -16, filter: 'blur(8px)' }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-wrap items-center justify-center gap-x-3 sm:gap-x-5 gap-y-2"
            >
              {currentLine.words.map((w: TokenizedWord, wIdx: number) => {
                const isPunch = w.isPunch;

                return (
                  <motion.span
                    key={w.id}
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: wIdx * 0.04, duration: 0.2 }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    className={`cursor-pointer pointer-events-auto transition-transform hover:scale-105 active:scale-95 ${
                      isPunch
                        ? 'text-4xl sm:text-6xl md:text-8xl font-serif italic font-normal text-white drop-shadow-md'
                        : 'text-3xl sm:text-5xl md:text-7xl font-serif font-light text-[#E8DCC4]'
                    }`}
                  >
                    {w.raw}
                  </motion.span>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-serif italic text-sm text-[#C49B74]/50">
              [ A silent recollection ]
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* 5. Bottom Confession Rule */}
      <div className="absolute bottom-8 left-8 right-8 flex items-center justify-between text-[9px] font-mono tracking-widest text-[#C49B74]/50 uppercase pointer-events-none z-10">
        <span>ARCHIVE: UNREQUITED</span>
        <span>STATUS: UNREAD</span>
      </div>
    </div>
  );
}

export default Heartbreak;
