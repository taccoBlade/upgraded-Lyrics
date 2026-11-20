'use client';

import React, { useState, useEffect } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from '../ThemeRegistry';
import { BIOMES } from './overworldBiomes';
import { OverworldLandscape } from './OverworldLandscape';
import { OverworldLyrics } from './OverworldLyrics';

export const OverworldTheme: React.FC<VisualizerThemeProps> = ({
  lyrics = [],
  onLineClick,
  className = '',
}) => {
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);

  const currentBiome = BIOMES.plains;

  // Mouse tracking for gentle 3D perspective parallax
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      setMousePos({ x: nx, y: ny });
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  const progress = durationMs > 0 ? currentTimeMs / durationMs : 0;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden select-none pointer-events-none ${className}`}
      style={{ backgroundColor: '#07030b' }}
    >
      {/* 1. CINEMATIC LIVING MINECRAFT LANDSCAPE (No glitch lines, pure raytraced sunset) */}
      <OverworldLandscape
        biome={currentBiome}
        timeOfDay="sunset"
        progress={progress}
        isPlaying={isPlaying}
        mousePos={mousePos}
      />

      {/* 2. AUTHENTIC MINECRAFT F3 DEBUG HUD (When HUD is toggled visible) */}
      {isHudVisible && (
        <div className="fixed top-16 left-6 z-20 flex flex-col space-y-0.5 select-none pointer-events-auto opacity-80 hover:opacity-100 transition-opacity">
          <div className="flex items-center gap-1.5 px-2 py-0.5 bg-black/40 border border-white/10 backdrop-blur-sm rounded">
            <span className="font-minecraft text-[10px] text-emerald-400 minecraft-shadow">
              MINECRAFT Java Edition // THE OVERWORLD
            </span>
          </div>
          <div className="flex flex-col text-[10px] font-minecraft text-[#DDDDDD] minecraft-shadow space-y-0.5 pl-1 pt-0.5">
            <p>XYZ: 142.500 / 64.000 / -256.000 (FACING: WEST)</p>
            <p>
              BIOME: <span className="text-[#55FF55]">minecraft:plains (river valley)</span>
            </p>
            <p>LIGHT: 9 (18:00 sunset)</p>
            <p className="text-neutral-400">SHADERS: Complementary Shaders v4.7</p>
            {syncOffsetMs !== 0 && (
              <p className="text-[#FFFF55]">
                SYNC: {syncOffsetMs > 0 ? `+${syncOffsetMs}` : syncOffsetMs}ms
              </p>
            )}
          </div>
        </div>
      )}

      {/* 3. FLOATING KINETIC MINECRAFT LYRICS (Positioned in open twilight sky above sun & landscape) */}
      <div className="fixed inset-0 z-20 flex items-center justify-center pointer-events-auto px-4 pt-16 sm:pt-20 pb-36 sm:pb-44">
        <OverworldLyrics
          lyrics={lyrics}
          onLineClick={onLineClick}
          accentColor={currentBiome.accentColor}
        />
      </div>
    </div>
  );
};

export default OverworldTheme;
