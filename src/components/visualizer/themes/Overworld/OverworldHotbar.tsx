'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick } from '@/lib/soundFx';
import { BiomeId, TimeOfDay } from './types';
import { BIOME_LIST } from './overworldBiomes';

interface OverworldHotbarProps {
  currentBiomeId: BiomeId;
  onSelectBiome: (biome: BiomeId) => void;
  timeOfDay: TimeOfDay;
  onToggleTimeOfDay: () => void;
}

export const OverworldHotbar: React.FC<OverworldHotbarProps> = ({
  currentBiomeId,
  onSelectBiome,
  timeOfDay,
  onToggleTimeOfDay,
}) => {
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const setSyncOffsetMs = usePlayerStore((s) => s.setSyncOffsetMs);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const mode = usePlayerStore((s) => s.mode);

  const { isFullscreen, toggleFullscreen } = useFullscreen();

  const [activeSlot, setActiveSlot] = useState<number>(0);
  const [hoveredSlot, setHoveredSlot] = useState<number | null>(null);

  // Experience level & progress
  const progressRatio = durationMs > 0 ? Math.min(1, Math.max(0, currentTimeMs / durationMs)) : 0;
  const currentMinutes = Math.floor(currentTimeMs / 60000);
  const currentSeconds = Math.floor((currentTimeMs % 60000) / 1000);
  const formattedTime = `${currentMinutes}:${currentSeconds < 10 ? '0' : ''}${currentSeconds}`;

  // Slot actions
  const handleSlotClick = (index: number, action: () => void) => {
    setActiveSlot(index);
    triggerHaptic('light');
    playMechanicalClick();
    action();
  };

  const handlePlayToggle = () => {
    if (mode === 'spotify') {
      useSpotifyStore.getState().executePlaybackCommand(isPlaying ? 'pause' : 'play');
      setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 250);
    } else {
      togglePlay();
    }
  };

  const handleCycleBiome = () => {
    const currentIndex = BIOME_LIST.indexOf(currentBiomeId);
    const nextBiome = BIOME_LIST[(currentIndex + 1) % BIOME_LIST.length];
    onSelectBiome(nextBiome);
  };

  const hotbarSlots = [
    {
      id: 0,
      title: isPlaying ? 'Pause (Space)' : 'Play (Space)',
      icon: isPlaying ? '❚❚' : '▶',
      action: handlePlayToggle,
    },
    {
      id: 1,
      title: 'Previous (←)',
      icon: '◄◄',
      action: () => {
        if (mode === 'spotify') {
          useSpotifyStore.getState().executePlaybackCommand('previous');
          setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 350);
        } else {
          prevTrack();
        }
      },
    },
    {
      id: 2,
      title: 'Next (→)',
      icon: '►►',
      action: () => {
        if (mode === 'spotify') {
          useSpotifyStore.getState().executePlaybackCommand('next');
          setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 350);
        } else {
          nextTrack();
        }
      },
    },
    {
      id: 3,
      title: `Biome: ${currentBiomeId.replace('_', ' ').toUpperCase()}`,
      icon: '🌿',
      action: handleCycleBiome,
    },
    {
      id: 4,
      title: `Time: ${timeOfDay.toUpperCase()}`,
      icon: timeOfDay === 'night' ? '🌙' : timeOfDay === 'sunset' ? '🌅' : '☀️',
      action: onToggleTimeOfDay,
    },
    {
      id: 5,
      title: isFullscreen ? 'Windowed (F)' : 'Fullscreen (F)',
      icon: '⛶',
      action: toggleFullscreen,
    },
    {
      id: 6,
      title: `Sync Earlier [${syncOffsetMs}ms] ([)`,
      icon: '−50',
      action: () => setSyncOffsetMs(Math.max(-2000, syncOffsetMs - 50)),
    },
    {
      id: 7,
      title: `Sync Later [${syncOffsetMs}ms] (])`,
      icon: '+50',
      action: () => setSyncOffsetMs(Math.min(2000, syncOffsetMs + 50)),
    },
    {
      id: 8,
      title: isMuted ? 'Unmute' : 'Mute',
      icon: isMuted ? '🔇' : '🔊',
      action: toggleMute,
    },
  ];

  return (
    <div className="fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center select-none pointer-events-auto">
      {/* MINECRAFT ITEM TOOLTIP (Hover) */}
      <div className="h-6 flex items-center justify-center mb-1">
        {hoveredSlot !== null && (
          <div className="px-2.5 py-1 bg-[#100010]/90 border-2 border-[#2b0055] rounded-none shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
            <span className="font-minecraft text-xs text-white minecraft-shadow">
              {hotbarSlots[hoveredSlot].title}
            </span>
          </div>
        )}
      </div>

      {/* MINECRAFT EXPERIENCE BAR (Level progress) */}
      <div className="relative w-[340px] sm:w-[460px] h-3 bg-[#0d0d0d] border-2 border-[#3d3d3d] mb-1.5 flex items-center">
        {/* Green progress fill */}
        <div
          className="h-full bg-gradient-to-r from-[#00aa00] via-[#55ff55] to-[#80ff00] transition-all duration-150"
          style={{ width: `${progressRatio * 100}%` }}
        />
        {/* Experience Level Display in Center */}
        <span className="absolute left-1/2 -translate-x-1/2 -top-3.5 font-minecraft text-xs sm:text-sm font-bold text-[#55FF55] minecraft-shadow-green">
          {formattedTime}
        </span>
      </div>

      {/* 9-SLOT MINECRAFT HOTBAR */}
      <div className="flex items-center p-1 bg-[#8f8f8f] border-2 border-[#373737] shadow-[0_4px_20px_rgba(0,0,0,0.7)] gap-1">
        {hotbarSlots.map((slot) => {
          const isSelected = activeSlot === slot.id;

          return (
            <button
              key={slot.id}
              onClick={() => handleSlotClick(slot.id, slot.action)}
              onMouseEnter={() => setHoveredSlot(slot.id)}
              onMouseLeave={() => setHoveredSlot(null)}
              className={`relative w-8 h-8 sm:w-11 sm:h-11 flex items-center justify-center cursor-pointer transition-all ${
                isSelected
                  ? 'border-4 border-white bg-[#6b6b6b] -translate-y-1 shadow-[0_2px_8px_rgba(255,255,255,0.4)]'
                  : 'border-2 border-t-[#373737] border-l-[#373737] border-b-[#ffffff] border-r-[#ffffff] bg-[#8f8f8f] hover:bg-[#9e9e9e]'
              }`}
              title={slot.title}
            >
              <span className="font-minecraft text-xs sm:text-sm text-white minecraft-shadow">
                {slot.icon}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
