'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from '../ThemeRegistry';
import { getVerseForLineIndex, estimateWordTimings, LyricWord } from './wordTimingEngine';
import { generateNodeLayout } from './constellationLayout';
import { resolvePaletteFromTrack, ConstellationPalette } from './paletteExtractor';
import { ConstellationCanvas } from './ConstellationCanvas';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';

export const ConstellationTheme: React.FC<VisualizerThemeProps> = ({
  lyrics = [],
  onLineClick,
  className = '',
  isStoryMode = false,
}) => {
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const prefersReducedMotion = useReducedMotion() ?? false;
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(lyrics, 2);

  // Viewport dimensions with dynamic listener
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  useEffect(() => {
    const handleResize = () => {
      setDimensions({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    window.addEventListener('resize', handleResize);
    handleResize();
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isMobile = dimensions.height < 700 || dimensions.width < 600;

  // Track-adaptive palette resolution
  const palette: ConstellationPalette = useMemo(() => {
    return resolvePaletteFromTrack(currentTrack.palette);
  }, [currentTrack.palette]);

  // Fallback single line if verseSection not found
  const fallbackLine = localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length ? visibleLyrics[localActiveIndex] : null;
  const nextLine = localActiveIndex + 1 < visibleLyrics.length ? visibleLyrics[localActiveIndex + 1] : null;

  // Dynamic N-Star Word Mapping: Constellation stars map directly to active line's words
  const lineWords: LyricWord[] = useMemo(() => {
    if (!fallbackLine) return [];
    return estimateWordTimings(fallbackLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs, activeLineIndex);
  }, [fallbackLine, nextLine, currentTrack.durationMs, activeLineIndex]);

  const words: LyricWord[] = lineWords;
  const currentSeed = activeLineIndex >= 0 ? activeLineIndex : 0;

  // Spatial node coordinates distributed across usable visual stage: exactly 1 star per word
  const nodes = useMemo(() => {
    if (words.length === 0) return [];
    return generateNodeLayout(words, dimensions.width, dimensions.height, currentSeed);
  }, [words, dimensions.width, dimensions.height, currentSeed]);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden select-none pointer-events-none ${className}`}
      style={{
        backgroundColor: '#000000',
      }}
    >
      {/* 1. Song Cover Image: Dimmed Down with ~5% Subtle Blur */}
      {currentTrack.albumArt ? (
        <div className="absolute inset-0 w-full h-full overflow-hidden">
          <img
            src={currentTrack.albumArt}
            alt={currentTrack.title || 'Song Cover'}
            crossOrigin="anonymous"
            className="w-full h-full object-cover blur-[3px] scale-[1.02] pointer-events-none transition-opacity duration-500 ease-out"
          />
          {/* Uniform deep dimming layer so stars and lyrics stand out with maximum clarity */}
          <div className="absolute inset-0 bg-black/75 pointer-events-none" />
        </div>
      ) : (
        <div className="absolute inset-0 bg-[#000000]" />
      )}

      {/* 2. Decoupled 60fps HTML5 Canvas (Dynamic N-Star Word Constellation, In-Flight Shooting Star, Connecting Trails) */}
      <ConstellationCanvas
        nodes={nodes}
        words={words}
        palette={palette}
        seed={currentSeed}
        activeLineIndex={activeLineIndex}
        prefersReducedMotion={prefersReducedMotion}
        onWordClick={onLineClick}
      />
    </div>
  );
};
