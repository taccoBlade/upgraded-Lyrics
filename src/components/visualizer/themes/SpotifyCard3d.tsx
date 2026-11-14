'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { getAudioEnergy } from '@/lib/audioAnalysis';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';

export function SpotifyCard3d({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const lyrics = propLyrics || storeLyrics;
  const currentLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const prevLine = activeLineIndex > 0 ? lyrics[activeLineIndex - 1] : null;
  const nextLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(currentLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentLine, nextLine, currentTrack.durationMs]);

  // High-frequency 60fps word sync state derived from audio clock
  const [syncState, setSyncState] = useState(() => resolveWordSyncState(lineWords, currentTimeMs + syncOffsetMs));

  useEffect(() => {
    let animId: number;
    const updateSync = () => {
      const state = usePlayerStore.getState();
      const effectiveMs = state.currentTimeMs + state.syncOffsetMs;
      setSyncState(resolveWordSyncState(lineWords, effectiveMs));
      animId = requestAnimationFrame(updateSync);
    };
    animId = requestAnimationFrame(updateSync);
    return () => cancelAnimationFrame(animId);
  }, [lineWords]);

  // Audio energy tracking
  const [energy, setEnergy] = useState({ bass: 0.2, overall: 0.2 });
  useEffect(() => {
    let animId: number;
    const track = () => {
      const e = getAudioEnergy(isPlaying);
      setEnergy({ bass: e.bass, overall: e.overall });
      animId = requestAnimationFrame(track);
    };
    animId = requestAnimationFrame(track);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying]);

  // Interactive mouse/touch parallax tilt with bounded angles (+/- 8 degrees)
  const [mouseTilt, setMouseTilt] = useState({ x: 0, y: 0 });
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setMouseTilt({
      x: -ny * 10,
      y: nx * 12,
    });
  };

  const handleMouseLeave = () => {
    setMouseTilt({ x: 0, y: 0 });
  };

  // Restrained audio tilt integration
  const tiltX = mouseTilt.x + (energy.bass - 0.5) * 2;
  const tiltY = mouseTilt.y + (energy.overall - 0.5) * 2;
  const cardScale = 1.0 + energy.bass * 0.015;

  // Specular sheen sweep on word transitions
  const [specularFlash, setSpecularFlash] = useState(false);
  const prevWordRef = useRef(-1);
  useEffect(() => {
    if (syncState.activeWordIndex >= 0 && syncState.activeWordIndex !== prevWordRef.current) {
      prevWordRef.current = syncState.activeWordIndex;
      setSpecularFlash(true);
      const timer = setTimeout(() => setSpecularFlash(false), 320);
      return () => clearTimeout(timer);
    }
  }, [syncState.activeWordIndex]);

  // Album artwork reference
  const albumArtUrl = currentTrack?.albumArt;

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#060809] text-white select-none flex items-center justify-center pt-24 sm:pt-28 pb-28 sm:pb-32 px-4 sm:px-8 md:px-12 ${className}`}
      style={{
        backgroundImage: `
          radial-gradient(circle at 75% 50%, rgba(30, 215, 96, 0.08) 0%, transparent 60%),
          radial-gradient(circle at 25% 40%, rgba(20, 30, 25, 0.4) 0%, transparent 70%)
        `,
      }}
    >
      {/* Dynamic Ambient Backlight Glow extracted from Artwork & Spotify Emerald */}
      <div
        className="absolute w-[80vw] max-w-5xl h-[60vh] rounded-[100%] pointer-events-none filter blur-[120px] opacity-25 z-0"
        style={{
          background: 'radial-gradient(circle, #1DB954 0%, rgba(16, 185, 129, 0.4) 30%, transparent 70%)',
          transform: `translate(${mouseTilt.y * 3}px, ${-mouseTilt.x * 3}px)`,
        }}
      />

      {/* 3D Perspective Card Stage */}
      <div
        className="w-full max-w-5xl transition-transform duration-200 ease-out z-10"
        style={{
          perspective: '1200px',
        }}
      >
        <motion.div
          animate={{
            rotateX: tiltX,
            rotateY: tiltY,
            scale: cardScale,
          }}
          transition={{ type: 'spring', stiffness: 220, damping: 26, mass: 0.8 }}
          className="relative w-full aspect-[16/9] min-h-[440px] max-h-[76vh] rounded-[32px] sm:rounded-[40px] bg-[#0A0D0E]/95 border border-white/10 ring-1 ring-white/5 shadow-[0_30px_100px_rgba(0,0,0,0.9),0_0_50px_rgba(30,215,96,0.14)] backdrop-blur-3xl overflow-hidden flex flex-col justify-between p-8 sm:p-12 md:p-14"
          style={{
            transformStyle: 'preserve-3d',
          }}
        >
          {/* 1. HERO DIRECTIVE: Full-Height Blended Album Art on the Right Side */}
          {Boolean(albumArtUrl) ? (
            <div
              className="absolute right-0 top-0 bottom-0 w-full sm:w-[62%] pointer-events-none overflow-hidden rounded-r-[32px] sm:rounded-r-[40px] z-0"
              style={{
                maskImage:
                  'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.2) 18%, rgba(0,0,0,0.85) 48%, black 85%)',
                WebkitMaskImage:
                  'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.2) 18%, rgba(0,0,0,0.85) 48%, black 85%)',
              }}
            >
              <img
                src={albumArtUrl}
                alt=""
                crossOrigin="anonymous"
                className="w-full h-full object-cover object-center filter contrast-[118%] brightness-[0.92] saturate-110 scale-105"
              />
              {/* Subtle Emerald / Dark Vignette grading across the image */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A0D0E] via-transparent to-[#0A0D0E]/60 opacity-80" />
              <div className="absolute inset-0 bg-radial-at-c from-transparent via-[#0A0D0E]/30 to-[#0A0D0E] opacity-70" />
            </div>
          ) : (
            /* Fallback Atmospheric Gradient when no artwork available */
            <div
              className="absolute right-0 top-0 bottom-0 w-full sm:w-[62%] pointer-events-none rounded-r-[32px] sm:rounded-r-[40px] opacity-40 z-0"
              style={{
                background:
                  'radial-gradient(circle at 70% 40%, rgba(30,215,96,0.25) 0%, rgba(10,13,14,0.95) 75%)',
              }}
            />
          )}

          {/* 2. Undulating Silky 3D Wave Ribbon Lines & Star Glint Overlay */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible opacity-55"
            preserveAspectRatio="none"
            viewBox="0 0 1000 600"
          >
            <defs>
              <linearGradient id="waveEmeraldGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#1DB954" stopOpacity="0.05" />
                <stop offset="45%" stopColor="#1ED760" stopOpacity="0.45" />
                <stop offset="70%" stopColor="#00FFA3" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#1DB954" stopOpacity="0.08" />
              </linearGradient>
              <linearGradient id="ribbonFillGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#1ED760" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#1ED760" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Subtle filled wave ribbon */}
            <path
              d="M 0 380 Q 280 430 520 400 T 1000 440 L 1000 600 L 0 600 Z"
              fill="url(#ribbonFillGrad)"
            />

            {/* Main sweeping luminous ribbon curve */}
            <path
              d="M 0 380 Q 280 430 520 400 T 1000 440"
              fill="none"
              stroke="url(#waveEmeraldGrad)"
              strokeWidth="1.5"
            />

            {/* Secondary higher wave crest */}
            <path
              d="M 0 260 Q 320 210 600 240 T 1000 210"
              fill="none"
              stroke="url(#waveEmeraldGrad)"
              strokeWidth="1.0"
              strokeDasharray="4 6"
              opacity="0.35"
            />

            {/* Bottom tertiary wave ripple */}
            <path
              d="M 0 460 Q 360 480 680 460 T 1000 500"
              fill="none"
              stroke="url(#waveEmeraldGrad)"
              strokeWidth="0.8"
              opacity="0.25"
            />

            {/* Glowing 4-Point Starlight Diamond Pip on Wave Crest (at x=520, y=400) */}
            <g transform="translate(520, 400)">
              {/* Horizontal lens flare streak */}
              <line x1="-36" y1="0" x2="36" y2="0" stroke="#FFFFFF" strokeWidth="1" opacity="0.85" />
              <line x1="-16" y1="0" x2="16" y2="0" stroke="#00FFA3" strokeWidth="2.5" opacity="0.9" />

              {/* Radial diamond aura */}
              <circle r="12" fill="#1ED760" opacity="0.3" filter="blur(4px)" />
              <circle r="4" fill="#FFFFFF" opacity="0.95" />

              {/* 4-point star polygon */}
              <polygon
                points="0,-8 2,-2 8,0 2,2 0,8 -2,2 -8,0 -2,-2"
                fill="#FFFFFF"
                className="drop-shadow-[0_0_8px_#1ED760]"
              />
            </g>
          </svg>

          {/* Specular Sheen Lighting Sweep */}
          <div
            className={`absolute inset-0 pointer-events-none transition-opacity duration-300 z-10 ${
              specularFlash ? 'opacity-25' : 'opacity-0'
            }`}
            style={{
              background:
                'linear-gradient(135deg, rgba(255,255,255,0.3) 0%, rgba(30,215,96,0.15) 40%, transparent 60%)',
            }}
          />

          {/* 3. Top-Left Minimalist Audio Level Ruler Ticks */}
          <div
            className="relative z-20 flex items-center gap-1.5 opacity-65"
            style={{ transform: 'translateZ(25px)' }}
          >
            {[0.25, 0.45, 0.3, 0.65, 0.9, 0.4, 0.75, 0.35, 0.5, 0.3].map((base, i) => {
              const h = Math.max(4, Math.min(18, (base + energy.bass * 0.5) * 16));
              const isAccent = i === 4;
              return (
                <span
                  key={i}
                  className="w-[1.5px] rounded-full transition-all duration-100"
                  style={{
                    height: `${h}px`,
                    backgroundColor: isAccent ? '#1ED760' : 'rgba(255,255,255,0.4)',
                    boxShadow: isAccent ? '0 0 8px #1ED760' : 'none',
                  }}
                />
              );
            })}
          </div>

          {/* 4. Left-Aligned Kinetic Lyric Typography Stage */}
          <div
            className="relative z-20 my-auto flex flex-col items-start text-left max-w-xl sm:max-w-2xl py-2"
            style={{ transform: 'translateZ(45px)' }}
          >
            {/* Context: Previous Line (Subdued, elegant gray) */}
            {prevLine && (
              <p
                onClick={() => onLineClick?.(prevLine.timeMs)}
                className="mb-3 text-sm sm:text-base md:text-lg font-medium text-neutral-400/70 tracking-normal cursor-pointer hover:text-neutral-200 transition-colors line-clamp-1"
              >
                {prevLine.text}
              </p>
            )}

            {/* Active Lyric Line with Radiant Neon Green Word Glow */}
            <AnimatePresence mode="wait">
              {lineWords.length > 0 ? (
                <motion.div
                  key={`card-line-${activeLineIndex}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-wrap items-baseline gap-x-2.5 sm:gap-x-3.5 gap-y-1 sm:gap-y-2 py-1 leading-[1.05]"
                >
                  {lineWords.map((w, idx) => {
                    const isCurrent = idx === syncState.activeWordIndex;
                    const isPunch = w.isPunch;

                    return (
                      <span
                        key={w.id}
                        onClick={() => onLineClick?.(w.startMs)}
                        className={`cursor-pointer transition-all duration-150 font-black italic tracking-tight text-3xl sm:text-5xl md:text-6xl ${
                          isCurrent
                            ? 'text-[#1ED760] drop-shadow-[0_0_24px_rgba(30,215,96,0.95)] drop-shadow-[0_0_50px_rgba(0,255,163,0.7)] scale-105 inline-block'
                            : isPunch
                            ? 'text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)]'
                            : 'text-white/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)]'
                        }`}
                        style={{
                          textShadow: isCurrent
                            ? '0 0 20px #1ED760, 0 0 35px #00FFA3, 0 0 60px rgba(30,215,96,0.6)'
                            : 'none',
                        }}
                      >
                        {w.text}
                      </span>
                    );
                  })}
                </motion.div>
              ) : (
                <div className="font-mono text-xs uppercase tracking-widest text-neutral-500 py-3">
                  • • •
                </div>
              )}
            </AnimatePresence>

            {/* Upcoming / Continuation Line (Muted, Translucent) */}
            {nextLine && (
              <p
                onClick={() => onLineClick?.(nextLine.timeMs)}
                className="mt-2 text-2xl sm:text-4xl md:text-5xl font-black italic tracking-tight text-neutral-500/60 cursor-pointer hover:text-neutral-400 transition-colors line-clamp-1"
              >
                {nextLine.text}
              </p>
            )}
          </div>

          {/* 5. Minimal Bottom Corner Brand Rule */}
          <div
            className="relative z-20 flex items-center justify-between text-[10px] font-mono tracking-widest text-neutral-500 uppercase opacity-40"
            style={{ transform: 'translateZ(20px)' }}
          >
            <span>SPOTIFY 3D</span>
            <span className="hidden sm:inline">STUDIO IMMERSION</span>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default SpotifyCard3d;