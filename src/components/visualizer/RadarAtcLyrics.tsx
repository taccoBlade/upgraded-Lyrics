'use client';

import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export interface RadarAtcLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
}

export function RadarAtcLyrics({
  className = '',
  customLyrics,
  onLineClick,
}: RadarAtcLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const lyrics = customLyrics || storeLyrics;

  const [sweepAngle, setSweepAngle] = useState(0);
  const animFrameRef = useRef<number | null>(null);

  // Radar continuous 360-deg sweep loop
  useEffect(() => {
    let lastTime = performance.now();
    const updateSweep = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      setSweepAngle((prev) => (prev + dt * 0.08) % 360);
      animFrameRef.current = requestAnimationFrame(updateSweep);
    };
    animFrameRef.current = requestAnimationFrame(updateSweep);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  const currentLine = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length) return null;
    return analyzeLyricLine(lyrics[activeLineIndex].text);
  }, [lyrics, activeLineIndex]);

  const prevLine = useMemo(() => {
    if (activeLineIndex <= 0 || activeLineIndex - 1 >= lyrics.length) return null;
    return lyrics[activeLineIndex - 1].text;
  }, [lyrics, activeLineIndex]);

  // Cockpit simulated altitude & airspeed based on playback time
  const altitude = 12400 + Math.round(Math.sin(currentTimeMs * 0.001) * 120);
  const airspeed = 320 + Math.round(Math.cos(currentTimeMs * 0.0008) * 15);
  const heading = Math.round((currentTimeMs * 0.02) % 360);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#0A0700] text-[#FFB000] flex items-center justify-center select-none font-mono ${className}`}
    >
      {/* 1. Circular Radar HUD Vector Background */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40">
        {/* Radar Range Rings */}
        <div className="w-[85vmin] h-[85vmin] rounded-full border border-[#FFB000]/40 relative flex items-center justify-center">
          <div className="w-[60vmin] h-[60vmin] rounded-full border border-[#FFB000]/30 flex items-center justify-center">
            <div className="w-[35vmin] h-[35vmin] rounded-full border border-[#FFB000]/25 flex items-center justify-center">
              <div className="w-[12vmin] h-[12vmin] rounded-full border border-[#FFB000]/20" />
            </div>
          </div>

          {/* Compass Crosshairs */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-full h-[1px] bg-[#FFB000]/25" />
            <div className="absolute h-full w-[1px] bg-[#FFB000]/25" />
          </div>

          {/* Compass Heading Labels */}
          <span className="absolute top-2 text-[10px] tracking-widest text-[#FFB000]/80">000° N</span>
          <span className="absolute bottom-2 text-[10px] tracking-widest text-[#FFB000]/80">180° S</span>
          <span className="absolute left-2 text-[10px] tracking-widest text-[#FFB000]/80">270° W</span>
          <span className="absolute right-2 text-[10px] tracking-widest text-[#FFB000]/80">090° E</span>

          {/* Rotating Radar Sweep Line with Phosphor Trail */}
          <div
            className="absolute inset-0 rounded-full pointer-events-none"
            style={{
              transform: `rotate(${sweepAngle}deg)`,
              background: `conic-gradient(from 0deg, rgba(255,176,0,0.35) 0deg, rgba(255,176,0,0.05) 30deg, transparent 60deg)`,
            }}
          />
        </div>
      </div>

      {/* 2. Cockpit Altitude & Airspeed Tapes */}
      {/* Left Airspeed Tape */}
      <div className="absolute left-6 top-1/2 -translate-y-1/2 flex flex-col items-start gap-2 text-[10px] tracking-widest opacity-80 pointer-events-none hidden sm:flex">
        <span className="text-white font-bold bg-[#FFB000]/20 px-1 py-0.5 border border-[#FFB000]/40">
          IAS {airspeed} KT
        </span>
        <div className="h-44 w-12 border-l border-[#FFB000]/40 flex flex-col justify-between py-1 pl-2 text-[9px] text-[#FFB000]/70">
          <span>{airspeed + 20}</span>
          <span>{airspeed + 10}</span>
          <span className="text-[#FFB000] font-bold">► {airspeed}</span>
          <span>{airspeed - 10}</span>
          <span>{airspeed - 20}</span>
        </div>
      </div>

      {/* Right Altitude Tape */}
      <div className="absolute right-6 top-1/2 -translate-y-1/2 flex flex-col items-end gap-2 text-[10px] tracking-widest opacity-80 pointer-events-none hidden sm:flex">
        <span className="text-white font-bold bg-[#FFB000]/20 px-1 py-0.5 border border-[#FFB000]/40">
          ALT {altitude} FT
        </span>
        <div className="h-44 w-14 border-r border-[#FFB000]/40 flex flex-col justify-between py-1 pr-2 text-[9px] text-[#FFB000]/70 text-right">
          <span>{altitude + 200}</span>
          <span>{altitude + 100}</span>
          <span className="text-[#FFB000] font-bold">{altitude} ◄</span>
          <span>{altitude - 100}</span>
          <span>{altitude - 200}</span>
        </div>
      </div>

      {/* 3. Top Air Traffic Control Telemetry Bar */}
      <div className="absolute top-6 left-6 right-6 flex items-center justify-between text-[10px] tracking-widest uppercase opacity-85 pointer-events-none z-10">
        <div className="flex items-center gap-3">
          <span className="bg-[#FFB000]/20 border border-[#FFB000]/40 px-2 py-0.5">ATC RADAR VECTOR</span>
          <span>SQUAWK: 7700</span>
          <span>FREQ: 121.500</span>
        </div>
        <div className="flex items-center gap-3">
          <span>HDG: {heading}°</span>
          <span>RANGE: 40 NM</span>
          <span className="text-black bg-[#FFB000] px-2 py-0.5 font-bold animate-pulse">LOCK ACTIVE</span>
        </div>
      </div>

      {/* 4. Wireframe-Stroke Typography Stage with Target-Lock Brackets */}
      <div className="relative z-20 max-w-5xl px-6 py-12 flex flex-col items-center justify-center text-center">
        {/* Inactive Previous Line (Phosphor Fade) */}
        {prevLine && (
          <motion.div
            initial={{ opacity: 0.5 }}
            animate={{ opacity: 0.2 }}
            transition={{ duration: 0.3 }}
            className="mb-6 pointer-events-none select-none"
          >
            <span className="text-xs sm:text-sm uppercase tracking-[0.25em] text-[#FFB000]/50">
              {prevLine}
            </span>
          </motion.div>
        )}

        {/* Active Line (Wireframe-Stroke + Target-Lock Corner Brackets) */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`radar-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="flex flex-wrap items-center justify-center gap-3 sm:gap-5 md:gap-6 max-w-4xl"
            >
              {currentLine.words.map((w: TokenizedWord, idx: number) => {
                const isPunch = w.isPunch;

                return (
                  <motion.div
                    key={w.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      delay: idx * 0.035,
                      type: 'spring',
                      stiffness: 350,
                      damping: 22,
                    }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    className="relative cursor-pointer pointer-events-auto p-2"
                  >
                    {/* Target-Lock Corner Brackets on Punchline Words */}
                    {isPunch && (
                      <motion.div
                        initial={{ scale: 1.4, opacity: 0 }}
                        animate={{ scale: 1.0, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                        className="absolute inset-0 pointer-events-none"
                      >
                        {/* 4 Corner L-Brackets */}
                        <div className="absolute -top-1 -left-1 w-3 h-3 border-t-2 border-l-2 border-[#FFB000] shadow-[0_0_8px_#FFB000]" />
                        <div className="absolute -top-1 -right-1 w-3 h-3 border-t-2 border-r-2 border-[#FFB000] shadow-[0_0_8px_#FFB000]" />
                        <div className="absolute -bottom-1 -left-1 w-3 h-3 border-b-2 border-l-2 border-[#FFB000] shadow-[0_0_8px_#FFB000]" />
                        <div className="absolute -bottom-1 -right-1 w-3 h-3 border-b-2 border-r-2 border-[#FFB000] shadow-[0_0_8px_#FFB000]" />
                        <span className="absolute -top-4 left-0 text-[8px] tracking-widest text-[#FFB000] bg-black/90 px-1 border border-[#FFB000]/40">
                          ⌖ TGT LOCK
                        </span>
                      </motion.div>
                    )}

                    {/* Wireframe-Stroke Cockpit Typography */}
                    <span
                      className={`block uppercase font-black tracking-tight transition-transform hover:scale-105 active:scale-95 ${
                        isPunch
                          ? 'text-4xl sm:text-6xl md:text-7xl text-[#FFB000] drop-shadow-[0_0_20px_#FFB000]'
                          : 'text-3xl sm:text-5xl md:text-6xl'
                      }`}
                      style={{
                        WebkitTextStroke: isPunch ? '2px #FFB000' : '1.5px #FFB000',
                        color: isPunch ? 'rgba(255, 176, 0, 0.35)' : 'rgba(255, 176, 0, 0.12)',
                        textShadow: '0 0 12px rgba(255,176,0,0.8), 0 0 25px rgba(255,176,0,0.4)',
                      }}
                    >
                      {w.raw}
                    </span>
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="text-xs uppercase tracking-[0.3em] text-[#FFB000] bg-black/80 px-4 py-2 border border-[#FFB000]/40 shadow-[0_0_20px_#FFB000]">
              [ ATC RADAR // SCANNING SECTOR ]
            </div>
          )}
        </AnimatePresence>

        {/* Bottom Cockpit Status */}
        <div className="mt-8 flex items-center gap-3 text-[9px] uppercase tracking-[0.25em] text-[#FFB000]/60">
          <span>IFF: MODE 3/A</span>
          <span>•</span>
          <span>SWEEP: 4.2 RPM</span>
          <span>•</span>
          <span>POLARIZATION: HORIZ</span>
        </div>
      </div>
    </div>
  );
}

export default RadarAtcLyrics;
