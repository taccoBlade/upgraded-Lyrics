'use client';

import React from 'react';

interface CinematicFrameOverlayProps {
  accentColor: string;
}

export function CinematicFrameOverlay({ accentColor }: CinematicFrameOverlayProps) {
  return (
    <div className="absolute inset-0 pointer-events-none z-30 select-none overflow-hidden">
      {/* 1. Thin Outer Border with Ambient Edge-Derived Illumination */}
      <div
        className="absolute inset-2 sm:inset-4 md:inset-6 rounded-[28px] sm:rounded-[36px] pointer-events-none border border-white/10 transition-colors duration-700"
        style={{
          boxShadow: `inset 0 0 30px rgba(0,0,0,0.7), 0 0 25px ${accentColor}14`,
        }}
      />

      {/* 2. Micro Reticle Corner Crop Marks (L-Brackets) */}
      {/* Top-Left */}
      <div className="absolute top-5 sm:top-7 md:top-9 left-5 sm:left-7 md:left-9 w-3.5 h-3.5 border-t border-l border-white/35 rounded-tl-sm pointer-events-none" />
      {/* Top-Right */}
      <div className="absolute top-5 sm:top-7 md:top-9 right-5 sm:right-7 md:right-9 w-3.5 h-3.5 border-t border-r border-white/35 rounded-tr-sm pointer-events-none" />
      {/* Bottom-Left */}
      <div className="absolute bottom-5 sm:bottom-7 md:bottom-9 left-5 sm:left-7 md:left-9 w-3.5 h-3.5 border-b border-l border-white/35 rounded-bl-sm pointer-events-none" />
      {/* Bottom-Right */}
      <div className="absolute bottom-5 sm:bottom-7 md:bottom-9 right-5 sm:right-7 md:right-9 w-3.5 h-3.5 border-b border-r border-white/35 rounded-br-sm pointer-events-none" />

      {/* 3. Subtle Vignette Arc from Neon Over reference */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none opacity-20"
        preserveAspectRatio="none"
        viewBox="0 0 1000 600"
      >
        <circle
          cx="500"
          cy="300"
          r="440"
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="0.75"
          strokeDasharray="2 6"
        />
      </svg>
    </div>
  );
}
