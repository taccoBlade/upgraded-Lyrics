'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export function MirrorWorld({ lyrics: propLyrics, onLineClick, className = '', isStoryMode = false }: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = propLyrics || storeLyrics;

  const [ripplePulse, setRipplePulse] = useState(false);

  useEffect(() => {
    if (activeLineIndex >= 0) {
      setRipplePulse(true);
      const timer = setTimeout(() => setRipplePulse(false), 260);
      return () => clearTimeout(timer);
    }
  }, [activeLineIndex]);

  const currentLine = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length) return null;
    return analyzeLyricLine(lyrics[activeLineIndex].text);
  }, [lyrics, activeLineIndex]);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#04060C] text-white flex flex-col justify-center select-none font-sans ${className} ${
        isStoryMode ? 'p-8' : 'p-6 sm:p-14'
      }`}
    >
      {/* 1. Symmetrical Album Art Water Refraction Backdrop */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0">
          {/* Top Half Art */}
          <div
            className="absolute top-0 inset-x-0 h-1/2 bg-cover bg-center filter contrast-150 brightness-[0.2] saturate-150"
            style={{ backgroundImage: `url(${currentTrack.albumArt})` }}
          />
          {/* Mirrored Inverted Bottom Half with Caustic Blur */}
          <div
            className="absolute bottom-0 inset-x-0 h-1/2 bg-cover bg-center filter contrast-150 brightness-[0.14] saturate-150 blur-sm scale-y-[-1]"
            style={{
              backgroundImage: `url(${currentTrack.albumArt})`,
              transform: ripplePulse ? 'scaleY(-1.08) skewX(2deg)' : 'scaleY(-1)',
              transition: 'transform 0.25s ease-out',
            }}
          />
          {/* Gradient depth mask */}
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#04060C]/80 to-[#04060C]" />
        </div>
      )}

      {/* 2. Symmetrical Coordinate Waterline with Chromatic Flare */}
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex items-center justify-between px-8 text-[9px] font-mono tracking-widest text-cyan-400/60 pointer-events-none z-10">
        <span>X: 0.000 // REFLECTION PLANE</span>
        <div className={`flex-1 mx-4 h-[1px] transition-all duration-300 ${ripplePulse ? 'bg-cyan-300 shadow-[0_0_15px_#38bdf8]' : 'bg-cyan-400/20'}`} />
        <span>Y: SYMMETRICAL</span>
      </div>

      {/* 3. Top Half: Primary Real Typography with Kinetic Shockwave */}
      <div className="flex-1 flex items-end justify-center pb-8 relative z-20">
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`mirror-top-${activeLineIndex}`}
              initial={{ opacity: 0, y: 22, scale: 0.92, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -20, scale: 1.08, filter: 'blur(8px)' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center justify-center gap-3 sm:gap-5 md:gap-7 max-w-5xl"
            >
              {currentLine.words.map((w: TokenizedWord, wIdx: number) => (
                <motion.span
                  key={w.id}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: wIdx * 0.03, duration: 0.16 }}
                  onClick={() => {
                    if (onLineClick && activeLineIndex >= 0) {
                      onLineClick(lyrics[activeLineIndex].timeMs);
                    }
                  }}
                  className={`cursor-pointer pointer-events-auto uppercase transition-transform hover:scale-110 active:scale-95 ${
                    w.isPunch
                      ? 'text-4xl sm:text-6xl md:text-8xl font-black text-white drop-shadow-[0_0_35px_rgba(56,189,248,0.9)]'
                      : 'text-3xl sm:text-5xl md:text-6xl font-extrabold text-[#E0F2FE]'
                  }`}
                >
                  {w.raw}
                </motion.span>
              ))}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-cyan-400 bg-black/60 px-4 py-2 border border-cyan-400/30">
              [ REALITY // PRIMARY ]
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* 4. Bottom Half: Mirrored Inverted Twin with Bilateral Reflection */}
      <div className="flex-1 flex items-start justify-center pt-8 relative z-10 opacity-45 filter blur-[0.8px] pointer-events-none select-none">
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 && (
            <motion.div
              key={`mirror-bot-${activeLineIndex}`}
              initial={{ opacity: 0, scaleY: -1, y: -22, filter: 'blur(8px)' }}
              animate={{ opacity: 1, scaleY: -1, y: 0, filter: 'blur(0.8px)' }}
              exit={{ opacity: 0, scaleY: -1, y: 20, filter: 'blur(10px)' }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="flex flex-wrap items-center justify-center gap-3 sm:gap-5 md:gap-7 max-w-5xl"
            >
              {currentLine.words.map((w: TokenizedWord) => (
                <span
                  key={`inv-${w.id}`}
                  className={`uppercase ${
                    w.isPunch
                      ? 'text-4xl sm:text-6xl md:text-8xl font-black text-cyan-300 drop-shadow-[0_0_20px_rgba(56,189,248,0.7)]'
                      : 'text-3xl sm:text-5xl md:text-6xl font-extrabold text-cyan-400/60'
                  }`}
                  style={{
                    textShadow: '-3px 0 rgba(255,0,100,0.7), 3px 0 rgba(0,255,200,0.7)',
                  }}
                >
                  {w.raw}
                </span>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default MirrorWorld;
