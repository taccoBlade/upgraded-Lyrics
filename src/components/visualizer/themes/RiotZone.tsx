'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export function RiotZone({ lyrics: propLyrics, onLineClick, className = '', isStoryMode = false }: VisualizerThemeProps) {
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
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#141414] text-white flex items-center justify-center select-none font-mono ${className} ${
        isStoryMode ? 'p-8' : 'p-6 sm:p-12'
      }`}
    >
      {/* 1. Punk Zine Collage Cutout with Masking Tape */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute left-6 bottom-16 sm:left-14 sm:bottom-20 w-32 sm:w-44 p-2 bg-[#222] border-2 border-dashed border-red-600 pointer-events-none z-0 transform -rotate-6 shadow-2xl">
          {/* Masking tape strip */}
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-14 h-4 bg-amber-100/70 border border-amber-300/40 transform rotate-2" />
          <div className="relative w-full aspect-square overflow-hidden">
            <img
              src={currentTrack.albumArt}
              alt=""
              className="w-full h-full object-cover filter contrast-[240%] grayscale brightness-90"
            />
            {/* Toner grit overlay */}
            <div className="absolute inset-0 bg-red-600 mix-blend-color-burn opacity-35" />
          </div>
          <span className="block mt-1 text-[8px] font-black tracking-widest text-white uppercase text-center bg-black px-1 truncate">
            {currentTrack.title}
          </span>
        </div>
      )}

      {/* 2. Photocopier Grit, Halftone Noise & Border */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25 z-0"
        style={{
          backgroundImage: `radial-gradient(circle at 2px 2px, rgba(255,255,255,0.15) 1px, transparent 0)`,
          backgroundSize: '5px 5px',
        }}
      />
      <div className="absolute inset-0 pointer-events-none border-[14px] border-[#0A0A0A] shadow-[inset_0_0_80px_rgba(0,0,0,0.9)] z-0" />

      {/* 3. Top Punk Banner Stamp */}
      <div className="absolute top-6 left-6 right-6 flex items-center justify-between text-xs font-mono tracking-widest text-[#E60000] uppercase pointer-events-none z-10">
        <span className="bg-black px-2 py-0.5 border border-red-600/50 font-black">RIOT ZONE // ZINE VOL. 04</span>
        <span className="text-white bg-[#E60000] px-2 py-0.5 font-bold">UNDERGROUND DIY</span>
      </div>

      {/* 4. Collage Typography Stage with Kinetic Brutalist Pop */}
      <div className="relative z-20 max-w-5xl px-6 flex flex-col items-center justify-center text-center">
        {/* Previous Line (Torn Tape Scrap) */}
        {prevLine && (
          <div className="mb-6 opacity-35 select-none pointer-events-none transform -rotate-1">
            <span className="bg-black/90 text-neutral-300 px-3 py-1 text-xs sm:text-sm uppercase tracking-wider border-b-2 border-red-600">
              {prevLine}
            </span>
          </div>
        )}

        {/* Current Line: Physical Slapped Paper Cutout Badges */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`riot-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.82, rotate: -3 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 1.15, rotate: 3 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 md:gap-5"
            >
              {currentLine.words.map((w: TokenizedWord, wIdx: number) => {
                const isPunch = w.isPunch;
                const rot = ((wIdx % 5) - 2) * 2.5;

                return (
                  <motion.div
                    key={w.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: wIdx * 0.035, duration: 0.16 }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    className="cursor-pointer pointer-events-auto transform hover:scale-110 active:scale-95 transition-transform"
                    style={{ transform: `rotate(${rot}deg)` }}
                  >
                    {isPunch ? (
                      <span className="inline-block bg-[#E60000] text-black px-3 sm:px-4 py-1 text-4xl sm:text-6xl md:text-8xl font-black uppercase tracking-tighter shadow-[4px_4px_0px_#000] border-2 border-black">
                        {w.raw}
                      </span>
                    ) : wIdx % 2 === 0 ? (
                      <span className="inline-block bg-white text-black px-3 py-1 text-3xl sm:text-5xl md:text-7xl font-extrabold uppercase tracking-tight shadow-[4px_4px_0px_#000]">
                        {w.raw}
                      </span>
                    ) : (
                      <span className="inline-block bg-black text-white px-3 py-1 border-2 border-white text-3xl sm:text-5xl md:text-7xl font-bold uppercase tracking-tight shadow-[4px_4px_0px_#000]">
                        {w.raw}
                      </span>
                    )}
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] bg-red-600 text-black font-black px-4 py-2">
              [ FANZINE AMPLIFIED ]
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* 5. Bottom Street Stencil Warning */}
      <div className="absolute bottom-6 left-6 right-6 flex items-center justify-between text-[9px] font-mono tracking-widest text-neutral-500 uppercase pointer-events-none z-10">
        <span>NO PERMISSION REQUIRED</span>
        <span>COPYLEFT // DISTRIBUTE WIDELY</span>
      </div>
    </div>
  );
}

export default RiotZone;
