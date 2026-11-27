'use client';

import React, { useMemo } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { getDailyVariation } from '@/engine/director';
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
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  useThemeLifecycle();

  const currentBiome = BIOMES.plains;
  const dailyWeather = useMemo(() => {
    const v = getDailyVariation('overworld', currentTrack.id || 'default');
    if (v.weatherPreset === 'flurry') return { bgCount: 34, fgCount: 14, wind: v.windBias + 0.35 };
    if (v.weatherPreset === 'crosswind') return { bgCount: 26, fgCount: 10, wind: v.windBias + 0.75 };
    if (v.weatherPreset === 'mist') return { bgCount: 14, fgCount: 4, wind: v.windBias * 0.4 };
    return { bgCount: 22, fgCount: 8, wind: v.windBias };
  }, [currentTrack.id]);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden select-none pointer-events-none ${className}`}
      style={{ backgroundColor: '#07030b' }}
    >
      {/* 1. CINEMATIC LIVING MINECRAFT LANDSCAPE (No glitch lines, pure raytraced sunset loop) */}
      <OverworldLandscape
        albumArt={currentTrack.albumArt}
        albumName={currentTrack.album || currentTrack.title}
      />

      {/* 2. BACKGROUND SNOW LAYER (Daily weather variation behind floating lyrics) */}
      <OverworldSnow layer="background" particleCount={dailyWeather.bgCount} wind={[dailyWeather.wind - 0.3, dailyWeather.wind + 0.3]} />

      {/* 3. FLOATING KINETIC MINECRAFT LYRICS (Positioned in open twilight sky above landscape) */}
      <div className="fixed inset-0 z-20 flex items-center justify-center pointer-events-auto px-4 pt-16 sm:pt-20 pb-36 sm:pb-44">
        <OverworldLyrics
          lyrics={lyrics}
          onLineClick={onLineClick}
          accentColor={currentBiome.accentColor}
        />
      </div>

      {/* 4. FOREGROUND SNOW LAYER (Cinematic flakes falling gently in front of lyrics) */}
      <OverworldSnow layer="foreground" particleCount={dailyWeather.fgCount} wind={[dailyWeather.wind - 0.2, dailyWeather.wind + 0.4]} />
    </div>
  );
};

export default OverworldTheme;
