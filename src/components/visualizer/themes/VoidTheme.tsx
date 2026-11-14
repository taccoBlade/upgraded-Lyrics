'use client';

import React, { useMemo } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export function VoidTheme({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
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
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#000000] text-white flex flex-col items-center justify-center select-none pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
    >
      {/* 1. High-Fidelity Sharp Monochrome Circular Artwork Planetoid */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
          <div className="relative w-80 h-80 sm:w-[500px] sm:h-[500px] md:w-[540px] md:h-[540px] rounded-full overflow-hidden opacity-45 border border-white/10 shadow-[0_0_60px_rgba(255,255,255,0.08)]">
            <img
              src={currentTrack.albumArt}
              alt={currentTrack.album || currentTrack.title}
              crossOrigin="anonymous"
              className="w-full h-full object-cover filter grayscale contrast-140 brightness-90"
            />
            {/* Crisp circular edge feathering without muddy interior blur */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at center, transparent 65%, rgba(0,0,0,0.55) 88%, #000000 100%)',
              }}
            />
          </div>
        </div>
      )}

      {/* 2. Weightless Distant Starlight Points */}
      <div className="absolute inset-0 pointer-events-none opacity-20 z-0">
        <div className="absolute top-[20%] left-[18%] w-1 h-1 rounded-full bg-white/70 shadow-[0_0_4px_#fff]" />
        <div className="absolute top-[68%] left-[22%] w-1 h-1 rounded-full bg-white/50 shadow-[0_0_3px_#fff]" />
        <div className="absolute top-[32%] right-[16%] w-1.5 h-1.5 rounded-full bg-white/80 shadow-[0_0_5px_#fff]" />
        <div className="absolute bottom-[24%] right-[28%] w-1 h-1 rounded-full bg-white/60 shadow-[0_0_4px_#fff]" />
      </div>

      {/* 3. Static Celestial Typography Stage (No word sync jumping, peaceful cosmic stasis) */}
      <div className="relative z-20 max-w-4xl px-4 flex flex-col items-center justify-center text-center">
        {currentLine && currentLine.words.length > 0 ? (
          <div
            onClick={() => {
              if (onLineClick && activeLineIndex >= 0) {
                onLineClick(lyrics[activeLineIndex].timeMs);
              }
            }}
            className="cursor-pointer pointer-events-auto flex flex-wrap items-center justify-center gap-x-4 sm:gap-x-6 gap-y-3 max-w-full break-words"
          >
            {currentLine.words.map((w: TokenizedWord) => {
              const isPunch = w.isPunch;

              return (
                <span
                  key={w.id}
                  className={`uppercase tracking-[0.35em] transition-opacity duration-300 ${
                    isPunch
                      ? 'font-serif italic font-normal text-3xl sm:text-4xl md:text-5xl text-white drop-shadow-[0_0_12px_rgba(255,255,255,0.4)]'
                      : 'font-light text-2xl sm:text-3xl md:text-4xl text-neutral-200/90'
                  }`}
                  style={{
                    // Clean, sharp high-contrast typography
                    textShadow: isPunch
                      ? '0 0 10px rgba(255, 255, 255, 0.45), 0 0 25px rgba(255, 255, 255, 0.2)'
                      : '0 2px 8px rgba(0,0,0,0.8)',
                  }}
                >
                  {w.raw}
                </span>
              );
            })}
          </div>
        ) : (
          <div className="text-xs font-light tracking-[0.4em] text-neutral-600 uppercase">
            •
          </div>
        )}
      </div>
    </div>
  );
}

export default VoidTheme;
