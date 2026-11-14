'use client';

import React, { useMemo, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';

interface MemoryEcho {
  id: string;
  text: string;
  x: number; // percentage
  y: number; // percentage
  opacity: number;
  rotation: number;
  fontSize: string;
  driftX: number;
  driftY: number;
}

export function EmotionalDamage({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const visualIntensity = usePlayerStore((s) => s.visualIntensity);

  const lyrics = propLyrics || storeLyrics;
  const [isFractured, setIsFractured] = useState(false);
  const prevLineIndexRef = useRef(-1);

  // Memory fragments history buffer (Lingering afterimages)
  const [memoryEchoes, setMemoryEchoes] = useState<MemoryEcho[]>([]);

  // Current line analysis
  const currentLine = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length) return null;
    return analyzeLyricLine(lyrics[activeLineIndex].text);
  }, [lyrics, activeLineIndex]);

  const currentRawLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const nextRawLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentRawLine) return [];
    return computeLineWordTimings(currentRawLine, nextRawLine ? nextRawLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentRawLine, nextRawLine, currentTrack.durationMs]);

  // High-frequency 60fps word sync state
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

  // Emotional Collapse / Psychological Fracture on line transitions
  useEffect(() => {
    if (activeLineIndex >= 0 && activeLineIndex !== prevLineIndexRef.current) {
      const prevIdx = prevLineIndexRef.current;
      prevLineIndexRef.current = activeLineIndex;
      setIsFractured(true);

      const collapseDuration = visualIntensity === 'high' ? 720 : visualIntensity === 'low' ? 400 : 560;
      const timer = setTimeout(() => {
        setIsFractured(false);
      }, collapseDuration);

      // Accumulate previous words into deterministic afterimages
      if (prevIdx >= 0 && prevIdx < lyrics.length) {
        const words = lyrics[prevIdx].text.split(/\s+/).filter(Boolean);
        const countToEcho = Math.min(3, words.length);
        const newEchoes: MemoryEcho[] = [];

        // Deterministic quadrant placement so echoes haunt the periphery without blocking central focus
        const quadrants = [
          { x: 18, y: 24, rot: -5 },
          { x: 78, y: 28, rot: 4 },
          { x: 16, y: 72, rot: 3 },
          { x: 80, y: 74, rot: -4 },
        ];

        for (let i = 0; i < countToEcho; i++) {
          const w = words[i % words.length];
          const quad = quadrants[(prevIdx + i) % quadrants.length];
          newEchoes.push({
            id: `echo-${prevIdx}-${i}-${Date.now()}`,
            text: w,
            x: quad.x + ((i * 7) % 10),
            y: quad.y + ((i * 5) % 8),
            opacity: 0.22,
            rotation: quad.rot,
            fontSize: i === 0 ? 'text-lg sm:text-2xl font-serif italic' : 'text-sm sm:text-base font-mono',
            driftX: (i % 2 === 0 ? -12 : 12),
            driftY: (i % 2 === 0 ? 8 : -8),
          });
        }

        setMemoryEchoes((prev) => [...prev.slice(-6), ...newEchoes]);

        // Dissolution lifecycle: fades to faint ghost after 3.5s, dissolves after 8s
        setTimeout(() => {
          setMemoryEchoes((prev) =>
            prev.map((e) => (newEchoes.some((ne) => ne.id === e.id) ? { ...e, opacity: e.opacity * 0.4 } : e))
          );
        }, 3500);

        setTimeout(() => {
          setMemoryEchoes((prev) => prev.filter((e) => !newEchoes.some((ne) => ne.id === e.id)));
        }, 8000);
      }

      return () => clearTimeout(timer);
    }
  }, [activeLineIndex, lyrics, visualIntensity]);

  // Chromatic psychological displacement distance
  const chromaticShift = useMemo(() => {
    const base = visualIntensity === 'high' ? 4.5 : visualIntensity === 'low' ? 1.8 : 3.0;
    return isFractured ? base * 2.5 : base;
  }, [visualIntensity, isFractured]);

  const activeWord = syncState.activeWord?.text;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#070306] text-white flex flex-col items-center justify-center select-none pt-20 pb-24 sm:pt-24 sm:pb-28 px-6 ${className}`}
    >
      {/* 1. Psychological Burgundy Ambient Illumination & Atmospheric Dissociation Vignette */}
      <div
        className="absolute inset-0 pointer-events-none opacity-50 z-0"
        style={{
          background: 'radial-gradient(ellipse at 50% 50%, rgba(136,19,55,0.48) 0%, rgba(7,3,6,0.98) 75%)',
        }}
      />
      <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_180px_rgba(0,0,0,0.96)] z-0" />

      {/* 2. Subconscious Tension Lines & Fractured Geometry */}
      <svg className="absolute inset-0 w-full h-full opacity-20 pointer-events-none z-0" xmlns="http://www.w3.org/2000/svg">
        <line x1="0" y1="20%" x2="100%" y2="80%" stroke="#e11d48" strokeWidth="0.75" strokeDasharray="6 6" />
        <line x1="25%" y1="0" x2="75%" y2="100%" stroke="#e11d48" strokeWidth="0.75" strokeDasharray="8 8" />
        <line x1="90%" y1="10%" x2="10%" y2="90%" stroke="#38bdf8" strokeWidth="0.5" opacity="0.3" strokeDasharray="4 4" />
      </svg>

      {/* 3. Ghostly Album Art Silhouette Remnant */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0 opacity-[0.09]">
          <div
            className="w-full h-full bg-cover bg-center filter contrast-[220%] brightness-[0.25] saturate-200 scale-110"
            style={{
              backgroundImage: `url(${currentTrack.albumArt})`,
              transform: isFractured ? 'scale(1.18) rotate(1.5deg)' : 'scale(1.08)',
              transition: isFractured ? 'none' : 'transform 0.9s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </div>
      )}

      {/* 4. MEMORY ECHO ENGINE: Residual Typographic Ghosts in Periphery */}
      {memoryEchoes.map((echo) => (
        <motion.div
          key={echo.id}
          initial={{ opacity: 0, x: 0, y: 0, scale: 0.85 }}
          animate={{
            opacity: echo.opacity,
            x: echo.driftX,
            y: echo.driftY,
            scale: 1,
          }}
          transition={{ duration: 1.2, ease: 'easeOut' }}
          style={{
            position: 'absolute',
            left: `${echo.x}%`,
            top: `${echo.y}%`,
            transform: `translate(-50%, -50%) rotate(${echo.rotation}deg)`,
          }}
          className={`pointer-events-none select-none text-rose-300/35 ${echo.fontSize} filter blur-[0.8px] tracking-wider`}
        >
          <span>"{echo.text}"</span>
        </motion.div>
      ))}

      {/* Editorial Status Stamp */}
      <div className="relative z-10 mb-6 flex items-center justify-center gap-2 opacity-50 text-[10px] uppercase tracking-[0.3em] text-rose-400 font-mono">
        <span className={`w-1.5 h-1.5 rounded-full ${isFractured ? 'bg-red-500 animate-ping' : 'bg-rose-600'}`} />
        <span>FRACTURED MEMORY // DISSOCIATION</span>
      </div>

      {/* 5. Main Psychological Fragmented Lyric Stage */}
      <div className="relative z-20 max-w-5xl px-4 flex flex-col items-center justify-center text-center my-auto">
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`damage-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.92, filter: 'blur(10px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 1.08, filter: 'blur(14px)' }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className={`relative flex flex-wrap items-baseline justify-center gap-x-3 sm:gap-x-5 md:gap-x-7 gap-y-2 sm:gap-y-4 max-w-4xl ${
                isFractured ? 'translate-x-1.5 -rotate-1' : 'translate-x-0 rotate-0'
              } transition-transform duration-300`}
            >
              {/* Layer 1: Misregistered Crimson Chromatic Offset */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none flex flex-wrap items-baseline justify-center gap-x-3 sm:gap-x-5 md:gap-x-7 gap-y-2 sm:gap-y-4 select-none opacity-50 filter blur-[0.4px]"
                style={{
                  transform: `translate(${-chromaticShift}px, ${-chromaticShift * 0.4}px)`,
                }}
              >
                {currentLine.words.map((w: TokenizedWord) => (
                  <span
                    key={`red-${w.id}`}
                    className={`font-black uppercase tracking-tight text-[#e11d48] ${
                      w.isPunch ? 'text-4xl sm:text-6xl md:text-7xl font-serif italic' : 'text-2xl sm:text-4xl md:text-5xl'
                    }`}
                  >
                    {w.raw}
                  </span>
                ))}
              </div>

              {/* Layer 2: Misregistered Cyan Accent Offset */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none flex flex-wrap items-baseline justify-center gap-x-3 sm:gap-x-5 md:gap-x-7 gap-y-2 sm:gap-y-4 select-none opacity-30 filter blur-[0.4px]"
                style={{
                  transform: `translate(${chromaticShift * 0.8}px, ${chromaticShift * 0.3}px)`,
                }}
              >
                {currentLine.words.map((w: TokenizedWord) => (
                  <span
                    key={`cyan-${w.id}`}
                    className={`font-black uppercase tracking-tight text-[#38bdf8] ${
                      w.isPunch ? 'text-4xl sm:text-6xl md:text-7xl font-serif italic' : 'text-2xl sm:text-4xl md:text-5xl'
                    }`}
                  >
                    {w.raw}
                  </span>
                ))}
              </div>

              {/* Layer 3: Main High-Contrast Legible Core with Dissociation Jitter */}
              {currentLine.words.map((w: TokenizedWord, idx: number) => {
                const isPunch = w.isPunch;
                const isWordActive = activeWord && w.raw.toLowerCase().includes(activeWord.toLowerCase());
                const verticalJitter = isFractured ? ((idx % 3) - 1) * 7 : 0;
                const rot = isFractured ? ((idx % 5) - 2) * 2.2 : 0;

                return (
                  <motion.div
                    key={w.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.025, duration: 0.2 }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    style={{
                      transform: `translateY(${verticalJitter}px) rotate(${rot}deg)`,
                    }}
                    className={`relative cursor-pointer pointer-events-auto transition-transform hover:scale-105 active:scale-95 ${
                      isPunch
                        ? 'text-4xl sm:text-6xl md:text-7xl font-serif italic font-normal text-rose-100 drop-shadow-[0_0_35px_rgba(225,29,72,0.9)]'
                        : isWordActive
                        ? 'text-2xl sm:text-4xl md:text-5xl font-black uppercase tracking-tight text-white drop-shadow-[0_0_25px_#ffffff]'
                        : 'text-2xl sm:text-4xl md:text-5xl font-bold uppercase tracking-tight text-neutral-300 opacity-80'
                    }`}
                  >
                    <span>{w.raw}</span>
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-rose-400/60">
              —
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default EmotionalDamage;
