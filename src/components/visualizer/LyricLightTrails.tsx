'use client';

import React from 'react';

interface LightTrailsProps {
  accentColor: string;
  highlightColor: string;
  activeWordIndex: number;
  wordProgress: number; // 0..1 within current active word
  energy: { bass: number; overall: number };
}

export function LyricLightTrails({
  accentColor,
  highlightColor,
  activeWordIndex,
  wordProgress,
  energy,
}: LightTrailsProps) {
  // Fixed lower-middle atmospheric curved trajectory matching reference
  // M 0 460 C 320 500, 680 430, 1000 460
  // Clean, uncluttered, elegant single flow with subtle secondary ripple
  const mainCurveD = 'M -20 460 C 320 505, 680 435, 1020 460';
  const secondaryCurveD = 'M -20 510 C 350 545, 710 495, 1020 520';

  // Strictly bounded horizontal transit across the center-right lower ribbon:
  // Starts safely at x=440 (avoiding lyrics on left) and stays within x=440..660
  // Synchronized strictly with actual lyric word index and progress
  const safeBaseX = 460;
  const wordStep = 22;
  const clampedOffset = ((activeWordIndex * wordStep + (wordProgress || 0) * wordStep) % 180);
  const starX = safeBaseX + clampedOffset;

  // Exact mathematical Bezier evaluation along M -20 460 C 320 505, 680 435, 1020 460
  // For t = starX / 1000:
  const t = Math.max(0, Math.min(1, starX / 1000));
  const p0 = 460;
  const p1 = 505;
  const p2 = 435;
  const p3 = 460;
  const starY =
    Math.pow(1 - t, 3) * p0 +
    3 * Math.pow(1 - t, 2) * t * p1 +
    3 * (1 - t) * Math.pow(t, 2) * p2 +
    Math.pow(t, 3) * p3 +
    (energy.bass - 0.5) * 4; // Minimal, restrained audio vibration (no flying or teleporting)

  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible"
      preserveAspectRatio="none"
      viewBox="0 0 1000 600"
    >
      <defs>
        {/* Dynamic Art-Derived Gradients */}
        <linearGradient id="lyricTrailGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={accentColor} stopOpacity="0.0" />
          <stop offset="35%" stopColor={accentColor} stopOpacity="0.3" />
          <stop offset="55%" stopColor={highlightColor} stopOpacity="0.75" />
          <stop offset="75%" stopColor={accentColor} stopOpacity="0.3" />
          <stop offset="100%" stopColor={accentColor} stopOpacity="0.0" />
        </linearGradient>

        <linearGradient id="ribbonFillAtmosphere" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={accentColor} stopOpacity="0.08" />
          <stop offset="60%" stopColor={accentColor} stopOpacity="0.02" />
          <stop offset="100%" stopColor="transparent" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Atmospheric Filled Ribbon Layer */}
      <path
        d="M -20 460 C 320 505, 680 435, 1020 460 L 1020 600 L -20 600 Z"
        fill="url(#ribbonFillAtmosphere)"
      />

      {/* Primary Lower-Middle Ribbon Path */}
      <path
        d={mainCurveD}
        fill="none"
        stroke="url(#lyricTrailGrad)"
        strokeWidth="1.6"
        opacity="0.8"
      />

      {/* Secondary Subdued Ribbon Line */}
      <path
        d={secondaryCurveD}
        fill="none"
        stroke="url(#lyricTrailGrad)"
        strokeWidth="0.8"
        opacity="0.3"
      />

      {/* FIXED ANCHORED CENTRAL GLOWING STAR (No random flying, no jumping) */}
      <g
        transform={`translate(${starX}, ${starY})`}
        style={{
          transition: 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Soft, Restrained Volumetric Aura */}
        <circle r="12" fill={accentColor} opacity="0.25" filter="blur(4px)" />
        <circle r="4" fill={highlightColor} opacity="0.75" />
        <circle r="1.5" fill="#FFFFFF" opacity="0.95" />

        {/* Horizontal Anamorphic Lens Flare Streaks */}
        <line
          x1="-28"
          y1="0"
          x2="28"
          y2="0"
          stroke="#FFFFFF"
          strokeWidth="0.75"
          opacity="0.75"
        />
        <line
          x1="-14"
          y1="0"
          x2="14"
          y2="0"
          stroke={highlightColor}
          strokeWidth="1.5"
          opacity="0.85"
        />

        {/* 4-Point Starlight Diamond Crosshair */}
        <polygon
          points="0,-7 2,-2 7,0 2,2 0,7 -2,2 -7,0 -2,-2"
          fill="#FFFFFF"
          style={{
            filter: `drop-shadow(0 0 6px ${accentColor})`,
          }}
        />
      </g>
    </svg>
  );
}
