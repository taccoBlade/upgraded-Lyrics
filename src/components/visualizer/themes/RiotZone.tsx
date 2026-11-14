'use client';

import React, { useMemo, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';

export function RiotZone({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = propLyrics || storeLyrics;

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

  // Photocopier exposure flash on line change
  const [photoFlash, setPhotoFlash] = useState(false);
  const prevLineIdxRef = useRef(-1);
  useEffect(() => {
    if (activeLineIndex >= 0 && activeLineIndex !== prevLineIdxRef.current) {
      prevLineIdxRef.current = activeLineIndex;
      setPhotoFlash(true);
      const timer = setTimeout(() => setPhotoFlash(false), 140);
      return () => clearTimeout(timer);
    }
  }, [activeLineIndex]);

  const currentLine = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length) return null;
    return analyzeLyricLine(lyrics[activeLineIndex].text);
  }, [lyrics, activeLineIndex]);

  const prevLine = useMemo(() => {
    if (activeLineIndex <= 0 || activeLineIndex - 1 >= lyrics.length) return null;
    return lyrics[activeLineIndex - 1].text;
  }, [lyrics, activeLineIndex]);

  const activeWord = syncState.activeWord?.text;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#131313] text-white flex flex-col items-center justify-center select-none font-mono pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
    >
      {/* Photocopier Xenon Flash Bulb sweep on line transition */}
      <div
        className={`fixed inset-0 pointer-events-none z-50 bg-white transition-opacity duration-150 ${
          photoFlash ? 'opacity-85' : 'opacity-0'
        }`}
      />

      {/* 1. Punk Zine Collage Cutout with Masking Tape */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute left-6 bottom-24 sm:left-12 sm:bottom-28 w-28 sm:w-40 p-2 bg-[#1C1C1C] border-2 border-dashed border-[#E60000] pointer-events-none z-0 transform -rotate-6 shadow-2xl">
          {/* Masking tape top strip */}
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-14 h-4 bg-[#F4E6BD]/80 border border-amber-300/40 transform rotate-2 shadow-sm" />
          <div className="relative w-full aspect-square overflow-hidden bg-black">
            <img
              src={currentTrack.albumArt}
              alt=""
              crossOrigin="anonymous"
              className="w-full h-full object-cover filter contrast-[240%] grayscale brightness-90"
            />
            <div className="absolute inset-0 bg-[#E60000] mix-blend-color-burn opacity-35" />
          </div>
          <span className="block mt-1 text-[8px] font-black tracking-widest text-white uppercase text-center bg-black px-1 truncate">
            {currentTrack.title}
          </span>
        </div>
      )}

      {/* 2. Photocopier Halftone Texture & Raw Paper Edge */}
      <div
        className="absolute inset-0 pointer-events-none opacity-20 z-0"
        style={{
          backgroundImage: `radial-gradient(circle at 2px 2px, rgba(255,255,255,0.25) 1px, transparent 0)`,
          backgroundSize: '4px 4px',
        }}
      />
      <div className="absolute inset-0 pointer-events-none border-[12px] sm:border-[16px] border-[#0A0A0A] shadow-[inset_0_0_80px_rgba(0,0,0,0.95)] z-0" />

      {/* Aesthetic Zine Header Watermark */}
      <div className="relative z-10 mb-4 opacity-40 text-[9px] uppercase tracking-[0.3em] font-mono text-neutral-400">
        RIOT ZONE // ZINE
      </div>

      {/* 3. Collage Typography Stage with Kinetic Stamped Paper Badges */}
      <div className="relative z-20 max-w-5xl px-4 flex flex-col items-center justify-center text-center">
        {/* Previous Line (Torn Tape Scrap) */}
        {prevLine && (
          <div className="mb-5 opacity-40 select-none pointer-events-none transform -rotate-1">
            <span className="bg-black/95 text-neutral-300 px-3 py-1 text-xs sm:text-sm uppercase tracking-wider border-b-2 border-[#E60000] shadow-[2px_2px_0px_#000]">
              {prevLine}
            </span>
          </div>
        )}

        {/* Current Line: Physical Slapped Paper Cutout Badges */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`riot-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.88, rotate: -2 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 1.1, rotate: 2 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-4 md:gap-5"
            >
              {currentLine.words.map((w: TokenizedWord, wIdx: number) => {
                const isPunch = w.isPunch;
                const isWordActive = activeWord && w.raw.toLowerCase().includes(activeWord.toLowerCase());
                const rot = ((wIdx % 5) - 2) * 2.8;

                return (
                  <motion.div
                    key={w.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: wIdx * 0.025, duration: 0.15 }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    className="cursor-pointer pointer-events-auto transform hover:scale-110 active:scale-95 transition-transform"
                    style={{ transform: `rotate(${rot}deg)` }}
                  >
                    {isPunch || isWordActive ? (
                      <span className="inline-block bg-[#E60000] text-black px-3 sm:px-5 py-1 text-3xl sm:text-5xl md:text-7xl font-black uppercase tracking-tighter shadow-[4px_4px_0px_#000] border-2 border-black scale-105">
                        {w.raw}
                      </span>
                    ) : wIdx % 2 === 0 ? (
                      <span className="inline-block bg-[#F5F2EB] text-black px-3 sm:px-4 py-1 text-2xl sm:text-4xl md:text-6xl font-extrabold uppercase tracking-tight shadow-[4px_4px_0px_#000] border border-black">
                        {w.raw}
                      </span>
                    ) : (
                      <span className="inline-block bg-black text-white px-3 sm:px-4 py-1 border-2 border-white text-2xl sm:text-4xl md:text-6xl font-bold uppercase tracking-tight shadow-[4px_4px_0px_#000]">
                        {w.raw}
                      </span>
                    )}
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] bg-[#E60000] text-black font-black px-4 py-2 shadow-[4px_4px_0px_#000]">
              [ FANZINE AMPLIFIED ]
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default RiotZone;