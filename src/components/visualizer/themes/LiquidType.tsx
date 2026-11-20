'use client';

import React, { useMemo, useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';

export function LiquidType({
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
  const prefersReducedMotion = useReducedMotion() ?? false;
  const rawLyrics = propLyrics || storeLyrics;
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 5);

  const [isViscousStretch, setIsViscousStretch] = useState(false);
  const prevLineIndexRef = useRef(-1);

  // Viscous fluid stretch impulse on line transition
  useEffect(() => {
    if (activeLineIndex >= 0 && activeLineIndex !== prevLineIndexRef.current) {
      prevLineIndexRef.current = activeLineIndex;
      setIsViscousStretch(true);
      const timer = setTimeout(() => {
        setIsViscousStretch(false);
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [activeLineIndex]);

  const currentRawLine = localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length ? visibleLyrics[localActiveIndex] : null;
  const nextRawLine = localActiveIndex + 1 < visibleLyrics.length ? visibleLyrics[localActiveIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentRawLine) return [];
    return computeLineWordTimings(currentRawLine, nextRawLine ? nextRawLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentRawLine, nextRawLine, currentTrack.durationMs]);

  // High-frequency 60fps word sync state with change-detection throttling
  const [syncState, setSyncState] = useState(() => resolveWordSyncState(lineWords, currentTimeMs + syncOffsetMs));
  const syncStateRef = useRef(syncState);
  syncStateRef.current = syncState;

  useEffect(() => {
    let animId: number;
    let lastCheckMs = 0;

    const updateSync = () => {
      const state = usePlayerStore.getState();
      const effectiveMs = state.currentTimeMs + state.syncOffsetMs;

      if (Math.abs(effectiveMs - lastCheckMs) >= 16) {
        lastCheckMs = effectiveMs;
        const next = resolveWordSyncState(lineWords, effectiveMs);
        if (
          next.activeWordIndex !== syncStateRef.current.activeWordIndex ||
          next.isWaitingForVocal !== syncStateRef.current.isWaitingForVocal
        ) {
          setSyncState(next);
        }
      }
      animId = requestAnimationFrame(updateSync);
    };
    animId = requestAnimationFrame(updateSync);
    return () => cancelAnimationFrame(animId);
  }, [lineWords]);

  const currentLine = useMemo(() => {
    if (localActiveIndex < 0 || localActiveIndex >= visibleLyrics.length) return null;
    return analyzeLyricLine(visibleLyrics[localActiveIndex].text);
  }, [visibleLyrics, localActiveIndex]);

  const prevLine = useMemo(() => {
    if (localActiveIndex <= 0 || localActiveIndex - 1 >= visibleLyrics.length) return null;
    return visibleLyrics[localActiveIndex - 1].text;
  }, [visibleLyrics, localActiveIndex]);

  // 60fps Fluid Ripple Simulation Canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || prefersReducedMotion) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    const width = 240;
    const height = 160;
    canvas.width = width;
    canvas.height = height;

    // Dual buffer heightfields for wave propagation
    let currentWave = new Float32Array(width * height);
    let previousWave = new Float32Array(width * height);
    const damping = 0.965;

    const addDrop = (x: number, y: number, radius = 6, strength = 180) => {
      const startX = Math.max(1, x - radius);
      const endX = Math.min(width - 2, x + radius);
      const startY = Math.max(1, y - radius);
      const endY = Math.min(height - 2, y + radius);

      for (let j = startY; j <= endY; j++) {
        for (let i = startX; i <= endX; i++) {
          const dist = Math.hypot(i - x, j - y);
          if (dist < radius) {
            currentWave[j * width + i] += Math.cos((dist / radius) * Math.PI) * strength;
          }
        }
      }
    };

    // Inject drops on word transition
    addDrop(Math.floor(width * 0.5), Math.floor(height * 0.5), 10, 220);

    const imgData = ctx.createImageData(width, height);
    const data = imgData.data;

    const updateFluid = () => {
      for (let y = 1; y < height - 1; y++) {
        const row = y * width;
        for (let x = 1; x < width - 1; x++) {
          const idx = row + x;
          const val =
            (previousWave[idx - 1] +
              previousWave[idx + 1] +
              previousWave[idx - width] +
              previousWave[idx + width]) *
              0.5 -
            currentWave[idx];

          currentWave[idx] = val * damping;
        }
      }

      const temp = previousWave;
      previousWave = currentWave;
      currentWave = temp;

      for (let i = 0; i < currentWave.length; i++) {
        const px = i * 4;
        const val = currentWave[i];
        const highlight = Math.max(0, Math.min(255, val * 1.5));
        data[px] = 168; // Violet R
        data[px + 1] = 85;  // G
        data[px + 2] = 247; // B
        data[px + 3] = highlight * 0.35; // Alpha
      }

      ctx.putImageData(imgData, 0, 0);
      animId = requestAnimationFrame(updateFluid);
    };

    animId = requestAnimationFrame(updateFluid);

    return () => cancelAnimationFrame(animId);
  }, [activeLineIndex, prefersReducedMotion]);

  const activeWord = syncState.activeWord?.text;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#05020D] text-white flex flex-col items-center justify-center select-none pt-16 pb-20 sm:pt-20 sm:pb-24 px-6 ${className}`}
    >
      {/* 1. Global Inline SVG Caustic Ripple & Viscous Liquid Distortion Filter */}
      <svg className="hidden" aria-hidden="true">
        <defs>
          <filter id="liquid-displacement-filter" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency={isViscousStretch ? '0.035 0.04' : '0.015 0.02'}
              numOctaves="3"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale={isViscousStretch ? 22 : 6}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>

      {/* 2. Fluid Wave Simulation Canvas Backdrop */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none filter blur-md"
      />

      {/* Dynamic Submerged Liquid Artwork Backdrop with Viscous Transition */}
      <AnimatePresence mode="wait">
        {Boolean(activeTrack?.albumArt) && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0 overflow-hidden">
            <motion.div
              key={activeTrack.albumArt}
              initial={{ y: 90, scaleY: 0.6, opacity: 0, filter: 'blur(10px)' }}
              animate={{
                y: 0,
                scaleY: 1,
                opacity: 0.3,
                filter: 'blur(0px)',
                scale: isViscousStretch ? 1.05 : [1.0, 1.03, 0.99, 1.0],
              }}
              exit={{
                y: 80,
                scaleY: 2.2,
                opacity: 0,
                filter: 'blur(12px)',
                transition: { duration: 0.42, ease: 'easeIn' },
              }}
              transition={{
                y: { type: 'spring', stiffness: 280, damping: 20 },
                scaleY: { type: 'spring', stiffness: 280, damping: 20 },
                opacity: { duration: 0.4 },
                filter: { duration: 0.4 },
                scale: {
                  duration: isViscousStretch ? 0.35 : 12,
                  repeat: isViscousStretch ? 0 : Infinity,
                  ease: 'easeInOut',
                },
              }}
              className="relative w-80 h-80 sm:w-[480px] sm:h-[480px] md:w-[520px] md:h-[520px] rounded-[42px] overflow-hidden shadow-[0_0_120px_rgba(168,85,247,0.35)] border border-purple-500/20"
            >
              <img
                src={activeTrack.albumArt}
                alt={activeTrack.album || activeTrack.title}
                crossOrigin="anonymous"
                className="w-full h-full object-cover filter contrast-125 brightness-75"
              />
              {/* Deep fluid purple-black vignette matching the dark atmospheric background */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at center, transparent 35%, rgba(5,2,13,0.7) 75%, #05020D 100%)',
                }}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 3. Deep Ambient Liquid Mercury Glow Backdrop */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40 z-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 50%, rgba(168,85,247,0.25) 0%, rgba(5,2,13,0.95) 75%)',
        }}
      />

      {/* Floating Mercury Droplet Accents */}
      <div className="absolute top-1/4 left-1/6 w-32 h-32 rounded-full bg-gradient-to-tr from-purple-500/20 via-pink-400/10 to-transparent blur-2xl pointer-events-none animate-pulse" />
      <div className="absolute bottom-1/3 right-1/5 w-40 h-40 rounded-full bg-gradient-to-bl from-indigo-500/15 via-purple-400/10 to-transparent blur-3xl pointer-events-none" />

      {/* 4. Main Fluid Lyric Stage with Elastic Viscous Text */}
      <div className="relative z-20 max-w-5xl px-6 flex flex-col items-center justify-center text-center my-auto">
        
        {/* Previous Line (Dissolving into fluid mercury ripples) */}
        {prevLine && (
          <div
            onClick={() => {
              if (onLineClick && localActiveIndex > 0) {
                onLineClick(visibleLyrics[localActiveIndex - 1].timeMs);
              }
            }}
            className="mb-6 opacity-35 hover:opacity-75 transition-opacity cursor-pointer select-none pointer-events-auto"
          >
            <span
              className="text-xs sm:text-sm font-sans tracking-[0.2em] uppercase text-purple-300/70"
            >
              ~ {prevLine} ~
            </span>
          </div>
        )}

        {/* Current Active Line with Elastic Fluid Transitions */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`liquid-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.92, filter: 'blur(8px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 1.08, filter: 'blur(10px)' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center justify-center gap-3 sm:gap-5 md:gap-7"
              style={{ filter: prefersReducedMotion ? 'none' : 'url(#liquid-displacement-filter)' }}
            >
              {currentLine.words.map((w: TokenizedWord, wIdx: number) => {
                const isPunch = w.isPunch;
                const isWordActive = activeWord && w.raw.toLowerCase().includes(activeWord.toLowerCase());

                return (
                  <motion.div
                    key={w.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: wIdx * 0.025, duration: 0.18 }}
                    onClick={() => {
                      if (onLineClick && localActiveIndex >= 0) {
                        onLineClick(visibleLyrics[localActiveIndex].timeMs);
                      }
                    }}
                    className={`cursor-pointer pointer-events-auto transition-all duration-200 leading-tight ${
                      isWordActive || isPunch
                        ? 'text-4xl sm:text-6xl md:text-8xl font-black italic tracking-tight text-white scale-105'
                        : 'text-3xl sm:text-5xl md:text-7xl font-bold tracking-tight text-white/90'
                    }`}
                    style={{
                      // Volumetric neon liquid aura matching reference photo
                      textShadow:
                        isWordActive || isPunch
                          ? '0 0 15px #FFFFFF, 0 0 30px #E879F9, 0 0 60px #C026D3, 0 0 100px #9333EA'
                          : '0 2px 10px rgba(0,0,0,0.8)',
                      filter: isWordActive || isPunch ? 'drop-shadow(0 0 25px rgba(232,121,249,0.85))' : 'none',
                    }}
                  >
                    <span>{w.raw}</span>
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-purple-400/50">
              —
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default LiquidType;
