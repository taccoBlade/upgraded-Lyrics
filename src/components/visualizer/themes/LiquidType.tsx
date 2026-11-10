'use client';

import React, { useMemo, useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export function LiquidType({ lyrics: propLyrics, onLineClick, className = '', isStoryMode = false }: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = propLyrics || storeLyrics;

  const [isViscousStretch, setIsViscousStretch] = useState(false);
  const prevLineIndexRef = useRef(-1);

  // Viscous fluid stretch impulse on line transition
  useEffect(() => {
    if (activeLineIndex >= 0 && activeLineIndex !== prevLineIndexRef.current) {
      prevLineIndexRef.current = activeLineIndex;
      setIsViscousStretch(true);
      const timer = setTimeout(() => {
        setIsViscousStretch(false);
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [activeLineIndex]);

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
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#06020D] text-white flex items-center justify-center select-none font-sans ${className} ${
        isStoryMode ? 'p-8' : 'p-6 sm:p-12'
      }`}
    >
      {/* 1. Global Inline SVG Caustic Ripple Filter */}
      <svg className="hidden">
        <defs>
          <filter id="liquid-displacement-filter" x="0%" y="0%" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency={isViscousStretch ? '0.035 0.04' : '0.015 0.02'}
              numOctaves="3"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale={isViscousStretch ? 26 : 8}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>

      {/* 2. Warped Liquid Album Art Backdrop with Caustic Distortion */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0">
          <div
            className="w-full h-full bg-cover bg-center filter contrast-[180%] brightness-[0.22] saturate-150 scale-125"
            style={{
              backgroundImage: `url(${currentTrack.albumArt})`,
              filter: 'url(#liquid-displacement-filter) brightness(0.22) saturate(1.8)',
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#06020D] via-transparent to-[#06020D] opacity-80" />
        </div>
      )}

      {/* 3. Viscous Fluid Surface Sheen Overlay */}
      <div
        className="absolute inset-0 pointer-events-none opacity-20 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 40%, rgba(168,85,247,0.2) 0%, rgba(6,2,13,0.8) 70%)',
        }}
      />

      {/* 4. Top Liquid Status Indicator */}
      <div className="absolute top-6 left-6 right-6 flex items-center justify-between text-xs font-mono tracking-widest text-purple-400 uppercase pointer-events-none z-10">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-purple-500 animate-pulse" />
          <span>VISCOUS ENGINE // CAUSTIC 4K</span>
        </div>
        <div className="flex items-center gap-4 text-[10px]">
          <span>VISCOSITY: {isViscousStretch ? 'HIGH' : 'REST'}</span>
          <span className="text-neutral-400">FPS: 60</span>
        </div>
      </div>

      {/* 5. Main Fluid Lyric Stage with Elastic Viscous Text */}
      <div className="relative z-20 max-w-5xl px-6 flex flex-col items-center justify-center text-center">
        {/* Previous Line (Dissolved fluid echo) */}
        {prevLine && (
          <div className="mb-6 opacity-30 select-none pointer-events-none">
            <span
              className="text-sm sm:text-base font-sans italic text-purple-300"
              style={{ filter: 'blur(1px)' }}
            >
              ~ {prevLine} ~
            </span>
          </div>
        )}

        {/* Current Active Line */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`liquid-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.85, filter: 'blur(10px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 1.15, filter: 'blur(14px)' }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center justify-center gap-3 sm:gap-5 md:gap-6"
              style={{ filter: 'url(#liquid-displacement-filter)' }}
            >
              {currentLine.words.map((w: TokenizedWord, wIdx: number) => {
                const isPunch = w.isPunch;

                return (
                  <motion.div
                    key={w.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: wIdx * 0.04, duration: 0.2 }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    className={`cursor-pointer pointer-events-auto transition-transform hover:scale-110 active:scale-95 ${
                      isPunch
                        ? 'text-4xl sm:text-6xl md:text-8xl font-black italic tracking-tight text-white drop-shadow-[0_0_25px_rgba(168,85,247,0.8)]'
                        : 'text-3xl sm:text-5xl md:text-7xl font-extrabold tracking-normal text-purple-200 drop-shadow-[0_0_15px_rgba(168,85,247,0.4)]'
                    }`}
                  >
                    <span>{w.raw}</span>
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-purple-400 bg-black/60 px-4 py-2 border border-purple-500/30">
              [ SURFACE EQUILIBRIUM ]
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* 6. Bottom Caustic Status */}
      <div className="absolute bottom-6 left-6 right-6 flex items-center justify-between text-[9px] font-mono tracking-widest text-neutral-500 uppercase pointer-events-none z-10">
        <span>REFRACTION: 1.333 [WATER]</span>
        <span>DISPLACEMENT: DYNAMIC</span>
      </div>
    </div>
  );
}

export default LiquidType;
