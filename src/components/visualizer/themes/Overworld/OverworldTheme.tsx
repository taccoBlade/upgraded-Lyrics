'use client';

import React from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from '../ThemeRegistry';
import { BIOMES } from './overworldBiomes';
import { OverworldLandscape } from './OverworldLandscape';
import { OverworldLyrics } from './OverworldLyrics';
import { OverworldSnow } from './OverworldSnow';

export const OverworldTheme: React.FC<VisualizerThemeProps> = ({
  lyrics = [],
  onLineClick,
  className = '',
}) => {
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTrack = usePlayerStore((s) => s.currentTrack);

  const currentBiome = BIOMES.plains;

  const progress = durationMs > 0 ? currentTimeMs / durationMs : 0;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden select-none pointer-events-none ${className}`}
      style={{ backgroundColor: '#07030b' }}
    >
      {/* 1. CINEMATIC LIVING MINECRAFT LANDSCAPE (No glitch lines, pure raytraced sunset loop) */}
      <OverworldLandscape
        biome={currentBiome}
        timeOfDay="sunset"
        progress={progress}
        isPlaying={isPlaying}
        albumArt={currentTrack.albumArt}
        albumName={currentTrack.album || currentTrack.title}
      />

      {/* 2. BACKGROUND SNOW LAYER (Drifting behind floating lyrics) */}
      <OverworldSnow layer="background" particleCount={55} />

      {/* 3. FLOATING KINETIC MINECRAFT LYRICS (Positioned in open twilight sky above landscape) */}
      <div className="fixed inset-0 z-20 flex items-center justify-center pointer-events-auto px-4 pt-16 sm:pt-20 pb-36 sm:pb-44">
        <OverworldLyrics
          lyrics={lyrics}
          onLineClick={onLineClick}
          accentColor={currentBiome.accentColor}
        />
      </div>

      {/* 4. FOREGROUND SNOW LAYER (Cinematic flakes falling gently in front of lyrics) */}
      <OverworldSnow layer="foreground" particleCount={32} />
    </div>
  );
};

export default OverworldTheme;
