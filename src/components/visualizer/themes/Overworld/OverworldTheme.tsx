'use client';

import React, { useMemo, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { getDailyVariation } from '@/engine/director';
import { VisualizerThemeProps } from '../ThemeRegistry';
import { BIOMES } from './overworldBiomes';
import { OverworldLandscape } from './OverworldLandscape';
import { OverworldLyrics } from './OverworldLyrics';
import { OverworldSnow } from './OverworldSnow';
import { useHiddenWorld } from '@/hooks/useHiddenWorld';

export const OverworldTheme: React.FC<VisualizerThemeProps> = ({
  lyrics = [],
  onLineClick,
  className = '',
}) => {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const { scene: hwScene, isHiddenWorldActive } = useHiddenWorld(
    'overworld',
    lyrics.length > 0 ? lyrics : storeLyrics,
    rootRef
  );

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
      ref={rootRef}
      className={`fixed inset-0 w-screen h-screen overflow-hidden select-none pointer-events-none ${className}`}
      style={{ backgroundColor: '#07030b' }}
    >
      {/* 1. CINEMATIC LIVING MINECRAFT LANDSCAPE + LUCID INTERVAL DEPTH / ANOMALY */}
      <OverworldLandscape
        albumArt={currentTrack.albumArt}
        albumName={currentTrack.album || currentTrack.title}
        lucidScene={isHiddenWorldActive ? hwScene : null}
      />

      {/* 2. BACKGROUND SNOW LAYER */}
      <OverworldSnow
        layer="background"
        paused={!isPlaying}
        particleCount={isHiddenWorldActive ? Math.max(8, Math.round(dailyWeather.bgCount * 0.65)) : dailyWeather.bgCount}
        wind={[dailyWeather.wind - 0.3, dailyWeather.wind + 0.3]}
      />

      {/* 3. FLOATING KINETIC MINECRAFT LYRICS */}
      <div className="fixed inset-0 z-20 flex items-center justify-center pointer-events-auto px-4 pt-16 sm:pt-20 pb-36 sm:pb-44">
        <OverworldLyrics
          lyrics={lyrics}
          onLineClick={onLineClick}
          accentColor={currentBiome.accentColor}
          isHiddenWorldActive={isHiddenWorldActive}
          hiddenWorldElapsedMs={hwScene.elapsedMs}
        />
      </div>

      {/* 4. FOREGROUND SNOW LAYER */}
      <OverworldSnow
        layer="foreground"
        paused={!isPlaying}
        particleCount={isHiddenWorldActive ? Math.max(4, Math.round(dailyWeather.fgCount * 0.6)) : dailyWeather.fgCount}
        wind={[dailyWeather.wind - 0.2, dailyWeather.wind + 0.4]}
      />
    </div>
  );
};

export default OverworldTheme;
