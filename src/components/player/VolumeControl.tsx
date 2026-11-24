'use client';

import React, { useState } from 'react';
import { Volume2, Volume1, VolumeX } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

interface VolumeControlProps {
  readonly volume: number;
  readonly isMuted: boolean;
  readonly onVolumeChange: (vol: number) => void;
  readonly onToggleMute: () => void;
}

export function VolumeControl({
  volume,
  isMuted,
  onVolumeChange,
  onToggleMute,
}: VolumeControlProps) {
  const [isHovered, setIsHovered] = useState(false);
  const effectiveVolume = isMuted ? 0 : volume;

  const getVolumeIcon = () => {
    if (isMuted || effectiveVolume === 0) {
      return <VolumeX className="w-4 h-4 text-white/50 hover:text-white" />;
    }
    if (effectiveVolume < 0.5) {
      return <Volume1 className="w-4 h-4 text-white/80 hover:text-white" />;
    }
    return <Volume2 className="w-4 h-4 text-white/90 hover:text-white" />;
  };

  return (
    <div
      className="relative flex items-center gap-1.5 px-1 py-1 rounded-full group/vol"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      data-testid="volume-control-container"
    >
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          onToggleMute();
        }}
        className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors focus:outline-none focus:ring-1 focus:ring-white/20"
        title={isMuted ? 'Unmute' : 'Mute'}
        aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
      >
        {getVolumeIcon()}
      </button>

      {/* Expanded Slider on hover or desktop */}
      <div
        className={`flex items-center transition-all duration-200 overflow-hidden ${
          isHovered ? 'w-20 opacity-100 mr-1' : 'w-0 opacity-0'
        }`}
      >
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={effectiveVolume}
          onChange={(e) => {
            const next = parseFloat(e.target.value);
            onVolumeChange(next);
          }}
          className="w-full h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-[#1DB954] focus:outline-none"
          title={`Volume: ${Math.round(effectiveVolume * 100)}%`}
          aria-label="Volume slider"
        />
      </div>
    </div>
  );
}
