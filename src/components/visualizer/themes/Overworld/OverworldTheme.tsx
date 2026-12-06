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
    if (v.weatherPreset === 'flurry') return { bgCount: 160, fgCount: 72, wind: v.windBias + 0.55 };
    if (v.weatherPreset === 'crosswind') return { bgCount: 140, fgCount: 58, wind: v.windBias + 0.95 };
    if (v.weatherPreset === 'mist') return { bgCount: 105, fgCount: 42, wind: v.windBias * 0.45 };
    return { bgCount: 128, fgCount: 54, wind: v.windBias + 0.25 };
  }, [currentTrack.id]);

  return (
    <div
      ref={rootRef}
      className={`fixed inset-0 w-screen h-screen overflow-hidden select-none pointer-events-none ${className}`}
      style={{ backgroundColor: '#060c18' }}
    >
      {/* 1. CINEMATIC LIVING MINECRAFT CHRISTMAS CABIN VIDEO + LUCID INTERVAL DEPTH */}
      <OverworldLandscape
        albumArt={currentTrack.albumArt}
        albumName={currentTrack.album || currentTrack.title}
        lucidScene={isHiddenWorldActive ? hwScene : null}
      />

      {/* 2. BACKGROUND WINTER PIXEL SNOWFALL */}
      <OverworldSnow
        layer="background"
        paused={false}
        particleCount={isHiddenWorldActive ? Math.max(55, Math.round(dailyWeather.bgCount * 0.72)) : dailyWeather.bgCount}
        wind={[dailyWeather.wind - 0.35, dailyWeather.wind + 0.4]}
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

      {/* 4. FOREGROUND HOLIDAY SNOWFLAKES & GOLDEN GLINTS */}
      <OverworldSnow
        layer="foreground"
        paused={false}
        particleCount={isHiddenWorldActive ? Math.max(24, Math.round(dailyWeather.fgCount * 0.72)) : dailyWeather.fgCount}
        wind={[dailyWeather.wind - 0.25, dailyWeather.wind + 0.5]}
      />
    </div>
  );
};

export default OverworldTheme;
