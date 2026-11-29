'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Volume2, Volume1, VolumeX, SlidersHorizontal } from 'lucide-react';
import { CrossfadeSetting } from './CrossfadeSetting';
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
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<NodeJS.Timeout | null>(null);

  const effectiveVolume = isMuted ? 0 : volume;

  const handleMouseEnter = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsOpen(true);
  };

  const handleMouseLeave = () => {
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 150);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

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
      ref={containerRef}
      className="relative flex items-center group/vol"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      data-testid="volume-control-container"
    >
      {/* Dock Volume Button */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          onToggleMute();
        }}
        className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors focus:outline-none cursor-pointer"
        title={isMuted ? 'Unmute' : 'Mute'}
        aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
      >
        {getVolumeIcon()}
      </button>

      <button type="button" aria-label="Playback settings" aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/10">
        <SlidersHorizontal className="w-4 h-4" />
      </button>

      {/* Floating Micro-Popover (Zero dock expansion: floats strictly above volume icon) */}
      <div
        className={`absolute bottom-full mb-2.5 left-1/2 -translate-x-1/2 px-3 py-2 rounded-xl bg-[#0C0E14]/95 border border-white/15 backdrop-blur-2xl shadow-[0_12px_32px_rgba(0,0,0,0.85)] flex flex-col gap-3 z-50 w-52 transition-all duration-150 ${
          isOpen ? 'opacity-100 scale-100 pointer-events-auto' : 'opacity-0 scale-95 pointer-events-none'
        } before:content-[''] before:absolute before:inset-x-0 before:top-full before:h-3 before:pointer-events-auto`}
      >
        <div className="flex items-center gap-2.5 w-full">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onToggleMute();
          }}
          className="text-white/60 hover:text-white transition-colors cursor-pointer shrink-0"
          title={isMuted ? 'Unmute' : 'Mute'}
        >
          {getVolumeIcon()}
        </button>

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
          className="w-20 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer accent-[#1DB954] focus:outline-none"
          title={`Volume: ${Math.round(effectiveVolume * 100)}%`}
          aria-label="Volume slider"
        />

        <span className="text-[10px] font-mono text-neutral-300 w-7 text-right select-none shrink-0">
          {Math.round(effectiveVolume * 100)}%
        </span>
        </div>
        <div className="w-full border-t border-white/10 pt-2"><CrossfadeSetting /></div>
      </div>
    </div>
  );
}
