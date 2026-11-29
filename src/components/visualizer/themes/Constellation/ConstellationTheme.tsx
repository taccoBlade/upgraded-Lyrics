'use client';
import { useCoverDissolve } from '@/components/visualizer/useCoverDissolve';

import React, { useState, useEffect, useMemo } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from '../ThemeRegistry';
import { estimateWordTimings, LyricWord } from './wordTimingEngine';
import { generateNodeLayout } from './constellationLayout';
import { resolvePaletteFromTrack, ConstellationPalette } from './paletteExtractor';
import { ConstellationCanvas } from './ConstellationCanvas';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { getDailyVariation } from '@/engine/director';

export const ConstellationTheme: React.FC<VisualizerThemeProps> = ({
  lyrics = [],
  onLineClick,
  className = '',
  isStoryMode = false,
}) => {
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const cover = useCoverDissolve(currentTrack.albumArt);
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
  const currentSeed = useMemo(() => {
    const daily = getDailyVariation('constellation', currentTrack.id || 'default');
    let seed = (activeLineIndex + 1 + daily.constellationSeedOffset) | 0;
    for (const char of currentTrack.id) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) | 0;
    return seed;
  }, [currentTrack.id, activeLineIndex]);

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
      {currentTrack.albumArt && (
        <div
          aria-hidden="true"
          className="absolute inset-0 grid place-items-center"
          style={{
            background: `radial-gradient(ellipse at center, color-mix(in srgb, ${currentTrack.palette[1]} 50%, #090b11), #06080d 72%, #020305)`,
          }}
        >
          <div className="relative max-h-[86%] max-w-[92%] opacity-[.35]" style={{width: "min(92vw, 86dvh)", maskImage: "linear-gradient(to right, transparent, black 14%, black 86%, transparent), linear-gradient(to bottom, transparent, black 14%, black 86%, transparent)", maskComposite: "intersect"}}>
            <img src={cover.source} alt="" className="block max-h-[86dvh] w-full object-contain" />
            {cover.overlay("h-full w-full object-contain")}
          </div>
        </div>
      )}

      {/* 2. Decoupled 60fps HTML5 Canvas (Dynamic N-Star Word Constellation, In-Flight Shooting Star, Connecting Trails) */}
      <ConstellationCanvas
        nodes={nodes}
        words={words}
        palette={palette}
        activeLineIndex={activeLineIndex}
        prefersReducedMotion={prefersReducedMotion}
        onWordClick={onLineClick}
      />
    </div>
  );
};
