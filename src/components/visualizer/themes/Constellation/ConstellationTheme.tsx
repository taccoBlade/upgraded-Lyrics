'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from '../ThemeRegistry';
import { getVerseForLineIndex, estimateWordTimings, LyricWord } from './wordTimingEngine';
import { generateNodeLayout } from './constellationLayout';
import { resolvePaletteFromTrack, ConstellationPalette } from './paletteExtractor';
import { ConstellationCanvas } from './ConstellationCanvas';
import { ConstellationLyrics } from './ConstellationLyrics';

export const ConstellationTheme: React.FC<VisualizerThemeProps> = ({
  lyrics = [],
  onLineClick,
  className = '',
  isStoryMode = false,
}) => {
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const prefersReducedMotion = useReducedMotion() ?? false;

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

  // Verse/Section Constellation Grouping:
  // Persistent star trails accumulate across the entire verse and dissolve when the verse finishes.
  const verseSection = useMemo(() => {
    return getVerseForLineIndex(lyrics, activeLineIndex, currentTrack.durationMs);
  }, [lyrics, activeLineIndex, currentTrack.durationMs]);

  // Fallback single line if verseSection not found
  const fallbackLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const nextLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;
  const prevLine = activeLineIndex > 0 && activeLineIndex - 1 < lyrics.length ? lyrics[activeLineIndex - 1] : null;

  // Single line word timings for primary typographic stage
  const lineWords: LyricWord[] = useMemo(() => {
    if (!fallbackLine) return [];
    return estimateWordTimings(fallbackLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs, activeLineIndex);
  }, [fallbackLine, nextLine, currentTrack.durationMs, activeLineIndex]);

  const words: LyricWord[] = useMemo(() => {
    if (verseSection) return verseSection.words;
    return lineWords;
  }, [verseSection, lineWords]);

  const currentSeed = verseSection ? verseSection.verseIndex : (fallbackLine ? Math.floor(Math.max(0, activeLineIndex) / 3) : 0);

  // Spatial node coordinates distributed across usable visual stage
  const nodes = useMemo(() => {
    if (words.length === 0) return [];
    return generateNodeLayout(words, dimensions.width, dimensions.height, currentSeed);
  }, [words, dimensions.width, dimensions.height, currentSeed]);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden select-none pointer-events-none ${className}`}
      style={{
        backgroundColor: palette.bgBase,
      }}
    >
      {/* 1. Track-Adaptive Ambient Starlight Atmosphere Glow */}
      <div
        className="absolute inset-0 pointer-events-none transition-colors duration-1000 -z-10"
        style={{
          background: `radial-gradient(ellipse at 50% 48%, ${palette.bgAtmosphere} 0%, transparent 75%)`,
        }}
      />

      {/* 2. Decoupled 60fps HTML5 Canvas (Persistent Verse Stars, In-Flight Shooting Star, Connecting Trails) */}
      <ConstellationCanvas
        nodes={nodes}
        words={words}
        palette={palette}
        seed={currentSeed}
        prefersReducedMotion={prefersReducedMotion}
      />

      {/* 3. High-Contrast Accessible DOM Typography Layer (NT Lamore) */}
      <ConstellationLyrics
        words={lineWords}
        currentLineText={fallbackLine?.text}
        prevLineText={prevLine?.text}
        nextLineText={nextLine?.text}
        activeLineIndex={activeLineIndex}
        palette={palette}
        isMobile={isMobile}
        prefersReducedMotion={prefersReducedMotion}
        onLineClick={onLineClick}
      />
    </div>
  );
};
