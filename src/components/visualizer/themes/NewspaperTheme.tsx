'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export function NewspaperTheme({ lyrics: propLyrics, onLineClick, className = '', isStoryMode = false }: VisualizerThemeProps) {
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
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#161310] text-[#F4EFE6] flex flex-col justify-between select-none font-serif ${className} ${
        isStoryMode ? 'p-8' : 'p-6 sm:p-12 md:p-16'
      }`}
    >
      {/* 1. Newsprint Halftone Engraving Block of Album Art */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute right-6 top-24 sm:right-16 sm:top-28 w-36 sm:w-48 border border-[#D8D2C2]/40 p-2 bg-[#1C1814] pointer-events-none z-0 shadow-lg">
          <div className="relative w-full aspect-square overflow-hidden">
            <img
              src={currentTrack.albumArt}
              alt=""
              className="w-full h-full object-cover filter grayscale contrast-[200%] brightness-90"
            />
            {/* Halftone newsprint dot matrix overlay */}
            <div
              className="absolute inset-0 opacity-40 mix-blend-multiply"
              style={{
                backgroundImage: 'radial-gradient(circle at 2px 2px, #000 1.2px, transparent 0)',
                backgroundSize: '3px 3px',
              }}
            />
          </div>
          <p className="mt-1.5 text-[8px] font-mono uppercase tracking-widest text-[#D8D2C2]/70 text-center border-t border-[#D8D2C2]/20 pt-1 truncate">
            FIG 1. // {currentTrack.artist}
          </p>
        </div>
      )}

      {/* 2. Vintage Newsprint Header & Masthead */}
      <div className="w-full flex flex-col border-b-2 border-[#D8D2C2]/40 pb-4 z-10">
        <div className="flex items-center justify-between text-[10px] font-mono tracking-widest text-[#D8D2C2]/60 uppercase border-b border-[#D8D2C2]/20 pb-1 mb-2">
          <span>VOL. CXLII ... No. 49,281</span>
          <span>THE DAILY CHRONICLE</span>
          <span>SPECIAL EDITION • $0.15</span>
        </div>
        <div className="flex items-center justify-between">
          <h2 className="text-xl sm:text-2xl md:text-3xl font-serif font-black uppercase tracking-wider">
            THE CHRONICLE DISPATCH
          </h2>
          <span className="text-xs font-mono tracking-widest text-neutral-400">
            {currentTrack.title}
          </span>
        </div>
      </div>

      {/* 3. Front-Page Broadsheet Headline Stage */}
      <div className="my-auto w-full max-w-5xl mx-auto flex flex-col items-center justify-center text-center relative z-20 py-8">
        {/* Subhead Deck (Previous Line) */}
        {prevLine && (
          <div className="mb-6 opacity-45 select-none pointer-events-none">
            <span className="font-serif italic text-sm sm:text-lg text-[#D8D2C2] tracking-normal">
              "{prevLine}"
            </span>
          </div>
        )}

        {/* Lead Headline Typography with Kinetic Punch */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`news-${activeLineIndex}`}
              initial={{ opacity: 0, y: 25, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 1.04 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-wrap items-center justify-center gap-x-4 sm:gap-x-6 gap-y-2 sm:gap-y-4"
            >
              {currentLine.words.map((w: TokenizedWord, wIdx: number) => {
                const isPunch = w.isPunch;

                return (
                  <motion.span
                    key={w.id}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: wIdx * 0.04, duration: 0.2 }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    className={`cursor-pointer pointer-events-auto transition-transform hover:scale-105 active:scale-95 ${
                      isPunch
                        ? 'text-4xl sm:text-6xl md:text-7xl lg:text-8xl font-serif font-black uppercase tracking-tight text-[#FFF] drop-shadow-md underline decoration-[#D8D2C2]/50'
                        : 'text-3xl sm:text-5xl md:text-6xl lg:text-7xl font-serif font-bold tracking-tight text-[#E8E2D5]'
                    }`}
                  >
                    {w.raw}
                  </motion.span>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-[#D8D2C2]/50 border-t border-b border-[#D8D2C2]/30 py-2 px-6">
              [ EDITION ON PRESS ]
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* 4. Column Footers (Authentic Newspaper Layout Rules) */}
      <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-4 border-t-2 border-[#D8D2C2]/40 pt-3 text-[9px] font-mono text-[#D8D2C2]/70 uppercase tracking-widest z-10">
        <div>SECTION A • FRONT PAGE</div>
        <div className="hidden sm:block">WEATHER: OVERCAST 58°F</div>
        <div className="hidden sm:block">COLD-TYPE BROADSHEET</div>
        <div className="text-right">CONTINUED ON PAGE A12</div>
      </div>
    </div>
  );
}

export default NewspaperTheme;
