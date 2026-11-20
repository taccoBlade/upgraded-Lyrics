'use client';

import React, { useMemo, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';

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
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const rawLyrics = propLyrics || storeLyrics;
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 2);

  const currentRawLine = localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length ? visibleLyrics[localActiveIndex] : null;
  const nextRawLine = localActiveIndex + 1 < visibleLyrics.length ? visibleLyrics[localActiveIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentRawLine) return [];
    return computeLineWordTimings(currentRawLine, nextRawLine ? nextRawLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentRawLine, nextRawLine, currentTrack.durationMs]);

  // High-frequency 60fps word sync state with frame-throttled state updates
  const [syncState, setSyncState] = useState(() => resolveWordSyncState(lineWords, currentTimeMs + syncOffsetMs));
  const syncStateRef = useRef(syncState);
  syncStateRef.current = syncState;

  useEffect(() => {
    let animId: number;
    let lastCheckMs = 0;

    const updateSync = () => {
      const state = usePlayerStore.getState();
      const effectiveMs = state.currentTimeMs + state.syncOffsetMs;

      // Only re-compute if time has moved by at least 16ms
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

  const activeWordIndex = syncState.activeWordIndex;
  const activeWord = syncState.activeWord?.text;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#080808] text-[#E8E5DC] flex flex-col items-center justify-center select-none font-mono pt-16 pb-20 sm:pt-20 sm:pb-24 px-4 sm:px-8 ${className}`}
    >
      {/* 2. Heavy Underground Gig Flyer Wallpaper Collage (Wall of Anarchy) */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0">
        {/* Layer 0: Burning Anarchy Embers & Fiery Heat Haze */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom,rgba(255,48,40,0.18)_0%,rgba(255,120,0,0.08)_40%,transparent_75%)] pointer-events-none" />

        {/* Ambient Flickering Fire Flares */}
        <motion.div
          animate={{
            opacity: [0.15, 0.35, 0.2, 0.45, 0.25],
            scale: [1, 1.05, 0.98, 1.08, 1],
          }}
          transition={{ repeat: Infinity, duration: 4.5, ease: 'easeInOut' }}
          className="absolute -bottom-10 inset-x-0 h-64 bg-gradient-to-t from-[#FF3028]/25 via-amber-600/15 to-transparent blur-3xl pointer-events-none"
        />

        {/* Dynamic Floating Fiery Ash & Cinder Particles */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {[...Array(12)].map((_, i) => (
            <motion.div
              key={`cinder-${i}`}
              animate={{
                y: ['105vh', '-10vh'],
                x: [
                  `${(i * 8.5) % 95}vw`,
                  `${((i * 8.5) % 95) + ((i % 2 === 0 ? 1 : -1) * 6)}vw`,
                ],
                opacity: [0, 0.9, 0.6, 0],
                scale: [0.6, 1.4, 0.8],
              }}
              transition={{
                duration: 5 + (i % 4) * 2,
                repeat: Infinity,
                delay: (i * 0.45) % 4,
                ease: 'linear',
              }}
              className="absolute w-1.5 h-1.5 rounded-full bg-gradient-to-t from-[#FF3028] to-[#FFDE38] shadow-[0_0_8px_#FF3028]"
            />
          ))}
        </div>

        {/* Layer 1: Grungy Halftone & Noise Screen */}
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage: `
              radial-gradient(circle at 2px 2px, rgba(232,229,220,0.35) 1px, transparent 0),
              repeating-linear-gradient(45deg, rgba(0,0,0,0.7) 0px, rgba(0,0,0,0.7) 2px, transparent 2px, transparent 8px)
            `,
            backgroundSize: '4px 4px, 12px 12px',
          }}
        />

        {/* Layer 2: Ripped Concert Posters & Anarchy Flyer Fragments */}
        <div className="absolute top-28 sm:top-32 -left-12 w-64 sm:w-72 h-72 sm:h-80 bg-[#161616] border-4 border-black rotate-[-8deg] opacity-35 shadow-2xl p-4 flex flex-col justify-between pointer-events-none">
          <div className="text-4xl font-black text-[#FF3028] tracking-tighter leading-none">CBGB / NYC<br/>LIVE '97</div>
          <div className="text-[10px] text-neutral-400 font-bold uppercase tracking-widest border-t-2 border-dashed border-[#FF3028] pt-2">DOORS 8PM // $5 ADMISSION</div>
        </div>

        <div className="absolute -bottom-16 -right-12 w-80 h-96 bg-[#111111] border-4 border-black rotate-[6deg] opacity-35 shadow-2xl p-4 flex flex-col justify-between pointer-events-none">
          <div className="text-5xl font-black text-[#E8E5DC] tracking-tighter opacity-80">HARDCORE<br/><span className="text-[#FF3028]">PUNK ZINE</span></div>
          <div className="text-xs text-neutral-500 font-mono tracking-widest border-b-2 border-white/20 pb-1">VOL. 04 // NO RULES</div>
        </div>

        {/* Layer 3: Massive Distressed Spraypaint Anarchy Watermark */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none select-none opacity-[0.07] text-[35vw] font-black text-[#FF3028] leading-none tracking-tighter -rotate-12">
          Ⓐ
        </div>

        {/* Distressed Screenprint Frame Edges */}
        <div className="absolute inset-0 border-[10px] sm:border-[16px] border-[#060606] shadow-[inset_0_0_120px_rgba(0,0,0,0.95)]" />
      </div>

      {/* 3. Micro-Annotations & Zine Details */}
      <div className="absolute top-24 sm:top-28 left-6 sm:left-12 opacity-80 text-[10px] uppercase tracking-[0.25em] font-mono text-[#E8E5DC] font-black z-10 flex items-center gap-2 pointer-events-none">
        <span className="w-2.5 h-2.5 bg-[#FF3028] inline-block shadow-[2px_2px_0px_#000]" />
        <span>RIOT ZONE // ZINE • ISSUE NO. 001</span>
      </div>

      <div className="absolute top-24 sm:top-28 right-6 sm:right-12 opacity-80 text-[10px] uppercase tracking-[0.2em] font-mono text-[#FF3028] font-black z-10 hidden sm:flex items-center gap-2 pointer-events-none">
        <span className="bg-black text-[#FF3028] px-2 py-0.5 border border-[#FF3028] shadow-[2px_2px_0px_#000]">
          NO PERMISSION / NO RULES
        </span>
      </div>

      <div className="absolute bottom-20 right-6 sm:right-12 opacity-60 text-[9px] uppercase tracking-[0.2em] font-mono text-[#777777] z-10 hidden sm:block">
        SIDE A // 33⅓ RPM STEREO // HIGH GAIN
      </div>

      {/* 4. Layered Punk Gig Poster Collage: Masking Taped Album Artwork with Red Duotone Ink */}
      <AnimatePresence mode="wait">
        {Boolean(activeTrack?.albumArt) && (
          <motion.div
            key={activeTrack.albumArt}
            initial={{ scale: 1.45, rotate: -12, opacity: 0, y: 30 }}
            animate={{ scale: 1, rotate: -4, opacity: 1, y: 0 }}
            exit={{
              x: [0, -6, 6, -5, 5, 0],
              y: 40,
              opacity: 0,
              clipPath: 'polygon(0 0, 100% 0, 100% 45%, 0 100%)',
              transition: { duration: 0.28, ease: 'easeIn' },
            }}
            transition={{ type: 'spring', stiffness: 550, damping: 22 }}
            className="absolute left-4 bottom-20 sm:left-10 sm:bottom-24 w-32 sm:w-48 p-2 bg-[#121212] border-4 border-black pointer-events-none z-10 shadow-[6px_6px_0px_#000]"
          >
            {/* Masking tape top strip */}
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 w-16 sm:w-20 h-4 bg-[#F4E6BD]/90 border border-amber-300/40 transform rotate-2 shadow-sm" />

            <div className="relative w-full aspect-square overflow-hidden bg-black border-2 border-black">
              <img
                src={activeTrack.albumArt}
                alt=""
                crossOrigin="anonymous"
                className="w-full h-full object-cover filter contrast-[280%] grayscale brightness-90"
              />
              <div className="absolute inset-0 bg-[#FF3028] mix-blend-color-burn opacity-45" />
              {/* Flash burst impact on enter */}
              <motion.div
                initial={{ opacity: 0.8 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.22 }}
                className="absolute inset-0 bg-red-600 mix-blend-screen pointer-events-none"
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-[9px] font-black tracking-widest text-[#E8E5DC] uppercase bg-black px-1.5 py-0.5 border-t border-white/20">
              <span className="truncate max-w-[105px]">{activeTrack.title}</span>
              <span className="text-[#FF3028] font-black">FIG. 01</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 5. Central High-Voltage Kinetic Typography Stage */}
      <div className="relative z-20 max-w-5xl px-4 flex flex-col items-center justify-center text-center my-auto">
        
        {/* Previous Line (Faded Photocopied Impression with Red Underline) */}
        {prevLine && (
          <div
            onClick={() => {
              if (onLineClick && localActiveIndex > 0) {
                onLineClick(visibleLyrics[localActiveIndex - 1].timeMs);
              }
            }}
            className="mb-6 opacity-50 hover:opacity-90 transition-opacity cursor-pointer select-none pointer-events-auto transform -rotate-1"
          >
            <span className="bg-black/95 text-neutral-300 px-3.5 py-1 text-xs sm:text-sm uppercase tracking-wider border-b-2 border-[#FF3028] shadow-[3px_3px_0px_#000]">
              {prevLine}
            </span>
          </div>
        )}

        {/* Current Line: Physical Slapped Paper Cutout Badges with Sequential 1-on-1 Fight Chain */}
        <AnimatePresence mode="popLayout">
          {currentLine && currentLine.words.length > 0 ? (
            <div
              key={`riot-${activeLineIndex}`}
              className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 md:gap-5"
            >
              {currentLine.words.map((w: TokenizedWord, wIdx: number) => {
                const isPunch = w.isPunch;
                const isWordActive =
                  (activeWordIndex >= 0 && wIdx === activeWordIndex) ||
                  Boolean(activeWord && w.raw.toLowerCase().includes(activeWord.toLowerCase()));
                
                // Real Sequential Word Riot Chain:
                // Word N arrives to fight Word N-1 for the spotlight.
                // Has this word entered the fight yet?
                const hasEntered = activeWordIndex === -1 ? true : wIdx <= Math.max(activeWordIndex, 0);

                // Is this the immediate previous word that just got dethroned by the active word?
                const wasJustDefeated = activeWordIndex >= 0 && wIdx === activeWordIndex - 1;

                // Is this a future word awaiting its turn to attack?
                const isWaitingInWings = activeWordIndex >= 0 && wIdx > activeWordIndex;

                // Word Combat Positional Calculations:
                // When Word 2 arrives, it charges into Word 1. Word 1 gets knocked back and recoils.
                // When Word 3 arrives, it charges into Word 2, knocking Word 2 back, and so on.
                const baseRot = ((wIdx % 5) - 2) * 2.8;
                let dynamicRot = baseRot;
                let dynamicY = 0;
                let dynamicX = 0;
                let dynamicScale = 1.0;

                if (isWordActive) {
                  // Active challenger charging in to steal spotlight:
                  // Violent physical impact, jagged tilt, heavy stomping displacement
                  dynamicRot = wIdx % 2 === 0 ? -9 : 9;
                  dynamicY = -12;
                  dynamicX = wIdx > 0 ? -8 : 0;
                  dynamicScale = 1.15;
                } else if (wasJustDefeated) {
                  // The word that was just in spotlight, knocked back by the incoming word:
                  // Rattled recoil, damaged bruised rotation (-11 deg), shoved backward
                  dynamicRot = wIdx % 2 === 0 ? 12 : -12;
                  dynamicY = 8;
                  dynamicX = -12; // Knocked away hard
                  dynamicScale = 0.92;
                } else if (isWaitingInWings) {
                  // Word waiting to attack
                  dynamicScale = 0.85;
                  dynamicY = 6;
                }

                // Dynamic Z-Index determines who stomps on top of who in the brawl
                const zIndex = isWordActive ? 40 : wasJustDefeated ? 25 : isPunch ? 20 : 10;

                // Flying Entrance: Dropping from ceiling / slapped onto wall
                const entryX = (wIdx % 2 === 0 ? -70 : 70) * ((wIdx % 3) + 1);
                const entryY = -90 - (wIdx % 4) * 25;
                const entryRot = (wIdx % 2 === 0 ? -20 : 20);

                return (
                  <motion.div
                    key={w.id}
                    layout="position"
                    initial={{
                      opacity: 0,
                      scale: 1.3,
                      y: entryY,
                      rotate: entryRot,
                    }}
                    animate={{
                      opacity: hasEntered ? 1 : 0,
                      x: dynamicX,
                      y: dynamicY,
                      scale: dynamicScale,
                      rotate: dynamicRot,
                    }}
                    transition={{
                      type: 'spring',
                      stiffness: 420,
                      damping: 26,
                      mass: 0.6,
                      delay: activeWordIndex === -1 ? wIdx * 0.05 : 0,
                    }}
                    onClick={() => {
                      if (onLineClick && localActiveIndex >= 0) {
                        onLineClick(visibleLyrics[localActiveIndex].timeMs);
                      }
                    }}
                    className={`cursor-pointer pointer-events-auto transform transition-shadow relative will-change-transform ${
                      isWordActive
                        ? 'z-40'
                        : wasJustDefeated
                        ? 'z-25'
                        : zIndex === 20
                        ? 'z-20'
                        : 'z-10'
                    }`}
                    style={{
                      transform: `rotate(${dynamicRot}deg)`,
                      display: hasEntered ? 'inline-block' : 'none',
                    }}
                  >
                    {isWordActive ? (
                      /* Active Champion Word: Aggressive Jagged Red Riot Stamp, Distressed Punk Cutout */
                      <motion.span
                        initial={{ x: 18, rotate: -8 }}
                        animate={{ x: 0, rotate: 0 }}
                        transition={{ type: 'spring', stiffness: 700, damping: 14 }}
                        className="inline-block bg-[#FF2A20] text-black px-4 sm:px-6 py-1.5 text-3xl sm:text-5xl md:text-7xl font-bowlby uppercase tracking-tighter shadow-[7px_7px_0px_#000] border-4 border-black ring-4 ring-[#FF3028]/60 [clip-path:polygon(0%_4%,100%_0%,98%_96%,2%_100%)]"
                      >
                        <MultilingualText text={w.raw} mode="riot-zone" />
                      </motion.span>
                    ) : wasJustDefeated ? (
                      /* Just-Defeated Word (Damaged / Bruised Jagged Paper Cutout Shoved Back) */
                      <span className="inline-block bg-[#FFDE38] text-black px-3.5 sm:px-5 py-1 text-2xl sm:text-4xl md:text-6xl font-bowlby uppercase tracking-tight shadow-[4px_4px_0px_#000] border-2 border-black opacity-85 [clip-path:polygon(2%_0%,100%_6%,96%_100%,0%_92%)]">
                        <MultilingualText text={w.raw} mode="riot-zone" />
                      </span>
                    ) : isPunch ? (
                      /* Heavy Punch Word: Hot Photocopier Yellow */
                      <span className="inline-block bg-[#FFDE38] text-black px-3.5 sm:px-5 py-1 text-2xl sm:text-4xl md:text-6xl font-bowlby uppercase tracking-tight shadow-[4px_4px_0px_#000] border-2 border-black hover:scale-105 transition-transform [clip-path:polygon(0%_2%,98%_0%,100%_98%,2%_96%)]">
                        <MultilingualText text={w.raw} mode="riot-zone" />
                      </span>
                    ) : wIdx % 2 === 0 ? (
                      /* High-Contrast Newspaper Cutout White with Torn Rough Edges */
                      <span className="inline-block bg-[#E8E5DC] text-black px-3.5 sm:px-4 py-1 text-2xl sm:text-4xl md:text-6xl font-bowlby uppercase tracking-tight shadow-[4px_4px_0px_#000] border-2 border-black hover:scale-105 transition-transform [clip-path:polygon(1%_0%,99%_3%,97%_98%,0%_97%)]">
                        <MultilingualText text={w.raw} mode="riot-zone" />
                      </span>
                    ) : (
                      /* Raw Inverted Black Ink Badge with Torn Clipped Edges */
                      <span className="inline-block bg-black text-[#E8E5DC] px-3.5 sm:px-4 py-1 border-3 border-white text-2xl sm:text-4xl md:text-6xl font-bowlby uppercase tracking-tight shadow-[4px_4px_0px_#000] hover:scale-105 transition-transform [clip-path:polygon(0%_3%,100%_0%,98%_97%,2%_100%)]">
                        <MultilingualText text={w.raw} mode="riot-zone" />
                      </span>
                    )}
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <div className="font-special-elite text-xs uppercase tracking-[0.3em] bg-[#FF3028] text-black font-black px-5 py-2.5 shadow-[4px_4px_0px_#000]">
              [ FANZINE AMPLIFIED ]
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default RiotZone;
