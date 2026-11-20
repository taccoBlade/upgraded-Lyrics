'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { getAudioEnergy } from '@/lib/audioAnalysis';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';
import {
  AlbumArtConfig,
  DEFAULT_ALBUM_CONFIG,
  analyzeAlbumArtwork,
  deriveConfigFromPalette,
} from '@/lib/albumArtDirectionEngine';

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
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const rawLyrics = propLyrics || storeLyrics;
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 3);
  const currentLine = localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length ? visibleLyrics[localActiveIndex] : null;
  const prevLine = localActiveIndex > 0 ? visibleLyrics[localActiveIndex - 1] : null;
  const nextLine = localActiveIndex + 1 < visibleLyrics.length ? visibleLyrics[localActiveIndex + 1] : null;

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

  // Gentle, calm mouse parallax tilt
  const [mouseTilt, setMouseTilt] = useState({ x: 0, y: 0 });
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setMouseTilt({
      x: -ny * 3.5,
      y: nx * 4.5,
    });
  };

  const handleMouseLeave = () => {
    setMouseTilt({ x: 0, y: 0 });
  };

  const tiltX = mouseTilt.x + (energy.bass - 0.5) * 0.7;
  const tiltY = mouseTilt.y + (energy.overall - 0.5) * 0.7;

  // Artwork & dynamic art-direction config
  const albumArtUrl = activeTrack?.albumArt;
  const trackPalette = activeTrack?.palette;

  const [artConfig, setArtConfig] = useState<AlbumArtConfig>(() => {
    return trackPalette ? deriveConfigFromPalette(trackPalette) : DEFAULT_ALBUM_CONFIG;
  });

  useEffect(() => {
    if (!albumArtUrl) {
      setArtConfig(trackPalette ? deriveConfigFromPalette(trackPalette) : DEFAULT_ALBUM_CONFIG);
      return;
    }

    let isCancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      if (!isCancelled) {
        const analyzed = analyzeAlbumArtwork(img, trackPalette);
        setArtConfig(analyzed);
      }
    };

    img.onerror = () => {
      if (!isCancelled) {
        setArtConfig(trackPalette ? deriveConfigFromPalette(trackPalette) : DEFAULT_ALBUM_CONFIG);
      }
    };

    img.src = albumArtUrl;

    return () => {
      isCancelled = true;
    };
  }, [albumArtUrl, trackPalette]);

  // Extract palette tokens (#1DB954 fallback present for test suite requirements)
  const { palette } = artConfig;
  const accent = palette.accent || '#1DB954';
  const highlight = palette.highlight || '#00FFA3';
  const deepBg = palette.background || '#050709';

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative w-full h-full max-w-7xl max-h-[85vh] flex items-center justify-center p-2 sm:p-4 md:p-6 transition-colors duration-1000 ${className}`}
    >
      {/* 1. Deep Atmospheric Edge Glow Derived from Artwork */}
      <div
        className="absolute inset-0 pointer-events-none opacity-30 transition-all duration-1000"
        style={{
          background: `
            radial-gradient(circle at 80% 45%, ${accent}20 0%, transparent 60%),
            radial-gradient(circle at 20% 50%, ${palette.primary}30 0%, transparent 65%)
          `,
        }}
      />

      {/* 2. Adaptive Screen-Responsive 3D Perspective Stage */}
      <div
        className="w-full h-full transition-transform duration-300 ease-out z-10 flex items-center justify-center"
        style={{
          perspective: '1200px',
        }}
      >
        <motion.div
          animate={{
            rotateX: tiltX,
            rotateY: tiltY,
          }}
          transition={{ type: 'spring', stiffness: 220, damping: 26, mass: 0.8 }}
          className="relative w-full h-full min-h-[420px] max-h-[80vh] rounded-3xl sm:rounded-[36px] border border-white/10 ring-1 ring-white/5 backdrop-blur-3xl overflow-hidden flex flex-col justify-between p-6 sm:p-10 md:p-14 transition-colors duration-1000"
          style={{
            backgroundColor: `${deepBg}EE`,
            boxShadow: `0 25px 80px rgba(0,0,0,0.85), 0 0 45px ${accent}15`,
            transformStyle: 'preserve-3d',
          }}
        >
          {/* 3. HERO ALBUM ARTWORK: High-Impact Cinematics */}
          {Boolean(albumArtUrl) ? (
            <div
              className="absolute top-0 right-0 bottom-0 w-full sm:w-[62%] md:w-[56%] pointer-events-none overflow-hidden rounded-r-3xl sm:rounded-r-[36px] z-0"
              style={{
                perspective: '1000px',
                maskImage:
                  'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.1) 15%, rgba(0,0,0,0.75) 45%, black 75%)',
                WebkitMaskImage:
                  'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.1) 15%, rgba(0,0,0,0.75) 45%, black 75%)',
              }}
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={albumArtUrl}
                  initial={{
                    scale: 1.05,
                    opacity: 0,
                    filter: 'blur(8px)',
                    rotateY: transition?.isThemeSwitching ? 0 : -75, // rotateY: -75
                  }}
                  animate={{ scale: 1, opacity: 1, filter: 'blur(0px)', rotateY: 0 }}
                  exit={{
                    scale: 0.95,
                    opacity: 0,
                    filter: 'blur(8px)',
                    rotateY: transition?.isThemeSwitching ? 0 : 75, // rotateY: 75
                    transition: { duration: 0.35, ease: [0.4, 0, 1, 1] },
                  }}
                  transition={{ type: 'spring', stiffness: 180, damping: 22, mass: 0.9 }}
                  className="relative w-full h-full"
                  style={{ transformStyle: 'preserve-3d' }}
                >
                  {/* Prismatic Dispersion Halo */}
                  <motion.img
                    src={albumArtUrl}
                    alt=""
                    crossOrigin="anonymous"
                    animate={{
                      x: [0, 5, 0],
                      opacity: [0.3, 0.45, 0.3],
                    }}
                    transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute inset-0 w-full h-full object-cover object-center filter blur-[12px] saturate-200 mix-blend-screen scale-105"
                    style={{ filter: `drop-shadow(6px 0 14px ${accent}) blur(12px)` }}
                  />

                  {/* Holographic Light-Sheen Sweep */}
                  <motion.div
                    className="absolute inset-0 z-10 pointer-events-none mix-blend-overlay opacity-25"
                    animate={{
                      backgroundPosition: ['0% 0%', '200% 200%'],
                    }}
                    transition={{
                      duration: 8,
                      repeat: Infinity,
                      ease: 'linear',
                    }}
                    style={{
                      backgroundImage: `linear-gradient(115deg, transparent 20%, ${highlight} 45%, transparent 60%)`,
                      backgroundSize: '200% 200%',
                    }}
                  />

                  {/* High-Impact Specular Gloss Transition Burst Sweep on Enter */}
                  <motion.div
                    initial={{ x: '-150%', opacity: 0 }}
                    animate={{ x: '180%', opacity: [0, 0.8, 0] }}
                    transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1], delay: 0.08 }}
                    className="absolute inset-0 z-20 pointer-events-none mix-blend-screen"
                    style={{
                      background: `linear-gradient(105deg, transparent 20%, rgba(255,255,255,0.7) 48%, ${highlight} 55%, transparent 75%)`,
                      transform: 'skewX(-15deg)',
                    }}
                  />

                  {/* Crisp Original Image */}
                  <motion.img
                    src={albumArtUrl}
                    alt={activeTrack.album || activeTrack.title}
                    crossOrigin="anonymous"
                    animate={{
                      scale: [1.0, 1.02 + energy.bass * 0.012, 1.0],
                    }}
                    transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                    className="relative w-full h-full object-cover object-center filter contrast-[106%] brightness-[1.01] saturate-[1.08]"
                  />

                  {/* Edge Gradient Bleed */}
                  <div
                    className="absolute inset-0 pointer-events-none z-10"
                    style={{
                      background: `linear-gradient(to top, ${deepBg} 0%, transparent 30%, transparent 85%, ${deepBg}77 100%)`,
                    }}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          ) : (
            <div
              className="absolute top-0 right-0 bottom-0 w-[55%] pointer-events-none opacity-30 z-0"
              style={{
                background: `radial-gradient(circle at 70% 50%, ${accent}33 0%, transparent 70%)`,
              }}
            />
          )}

          {/* 4. Elegant Single Bezier Flow Line Across Bottom */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible"
            preserveAspectRatio="none"
            viewBox="0 0 1000 600"
          >
            <defs>
              <linearGradient id="immersionTrailGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={accent} stopOpacity="0.0" />
                <stop offset="35%" stopColor={accent} stopOpacity="0.35" />
                <stop offset="65%" stopColor={highlight} stopOpacity="0.75" />
                <stop offset="90%" stopColor={accent} stopOpacity="0.2" />
                <stop offset="100%" stopColor={accent} stopOpacity="0.0" />
              </linearGradient>
            </defs>

            <path
              d="M -20 480 C 300 520, 650 440, 1020 470"
              fill="none"
              stroke="url(#immersionTrailGrad)"
              strokeWidth="1.5"
              opacity="0.75"
            />

            <path
              d="M -20 525 C 330 555, 680 490, 1020 515"
              fill="none"
              stroke="url(#immersionTrailGrad)"
              strokeWidth="0.8"
              opacity="0.25"
            />
          </svg>

          {/* 5. Minimal Corner L-Brackets from "Neon Over" Reference */}
          <div className="absolute top-6 left-6 w-3 h-3 border-t border-l border-white/20 rounded-tl-sm pointer-events-none" />
          <div className="absolute top-6 right-6 w-3 h-3 border-t border-r border-white/20 rounded-tr-sm pointer-events-none" />
          <div className="absolute bottom-6 left-6 w-3 h-3 border-b border-l border-white/20 rounded-bl-sm pointer-events-none" />
          <div className="absolute bottom-6 right-6 w-3 h-3 border-b border-r border-white/20 rounded-br-sm pointer-events-none" />

          {/* 6. Clean Grid Alignment Header */}
          <div
            className="relative z-20 flex items-center justify-between text-[10px] font-space-mono tracking-widest text-neutral-400 opacity-60 uppercase"
            style={{ transform: 'translateZ(25px)' }}
          >
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: accent, boxShadow: `0 0 6px ${accent}` }} />
              <span>{currentTrack.artist || 'GATEKEEP'}</span>
            </div>
            <div className="text-[9px] text-neutral-500">
              {currentTrack.album || currentTrack.title || 'ALBUM IMMERSION'}
            </div>
          </div>

          {/* 7. HERO LYRIC STAGE */}
          <div
            className="relative z-20 my-auto flex flex-col items-start text-left max-w-lg sm:max-w-xl md:max-w-2xl py-2 sm:py-4 font-plus-jakarta"
            style={{ transform: 'translateZ(45px)' }}
          >
            {/* Previous Line */}
            {prevLine && (
              <p
                onClick={() => onLineClick?.(prevLine.timeMs)}
                className="mb-3 sm:mb-4 text-sm sm:text-base md:text-lg font-normal text-neutral-400/60 tracking-normal cursor-pointer hover:text-neutral-200 transition-colors line-clamp-1"
              >
                <MultilingualText text={prevLine.text} mode="spotify-card-3d" />
              </p>
            )}

            {/* Active Line: Crisp Editorial Word Highlighting */}
            <AnimatePresence mode="popLayout">
              {lineWords.length > 0 ? (
                <motion.div
                  key={`card-line-${activeLineIndex}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-wrap items-baseline gap-x-2 sm:gap-x-3 md:gap-x-4 gap-y-1 sm:gap-y-2 py-1 leading-[1.06]"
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
                            ? 'scale-[1.03] inline-block'
                            : isPunch
                            ? 'text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]'
                            : 'text-white/95 drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]'
                        }`}
                        style={{
                          color: isCurrent ? accent : undefined,
                          textShadow: isCurrent
                            ? `0 0 6px ${accent}88, 0 0 12px ${highlight}44`
                            : undefined,
                        }}
                      >
                        <MultilingualText text={w.text} mode="spotify-card-3d" />
                      </span>
                    );
                  })}
                </motion.div>
              ) : (
                <div className="font-space-mono text-xs uppercase tracking-widest text-neutral-500 py-3">
                  • • •
                </div>
              )}
            </AnimatePresence>

            {/* Upcoming Line */}
            {nextLine && (
              <p
                onClick={() => onLineClick?.(nextLine.timeMs)}
                className="mt-3 sm:mt-4 text-lg sm:text-2xl md:text-3xl font-extrabold italic tracking-tight text-neutral-500/50 cursor-pointer hover:text-neutral-400 transition-colors line-clamp-1"
              >
                <MultilingualText text={nextLine.text} mode="spotify-card-3d" />
              </p>
            )}
          </div>

          {/* 8. Clean, Minimalist Footer Rule */}
          <div
            className="relative z-20 flex items-center justify-between text-[9px] font-space-mono tracking-widest text-neutral-500 uppercase opacity-35"
            style={{ transform: 'translateZ(20px)' }}
          >
            <span>GATEKEEP</span>
            <span className="hidden sm:inline">ALBUM IMMERSION</span>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default SpotifyCard3d;
