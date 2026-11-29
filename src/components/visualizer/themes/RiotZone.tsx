'use client';
import { useCoverDissolve } from '@/components/visualizer/useCoverDissolve';

import React, { useMemo, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import styles from './RiotZone.module.css';
import { MultilingualText } from '@/lib/typographyEngine';
import { useHiddenWorld } from '@/hooks/useHiddenWorld';
import { clamp01, smoothstep } from '@/engine/hiddenWorlds';

export function RiotZone({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const cover = useCoverDissolve(activeTrack.albumArt);
  const rawLyrics = propLyrics || storeLyrics;
  const riotRootRef = useRef<HTMLDivElement | null>(null);
  const { scene: hwScene, isHiddenWorldActive } = useHiddenWorld('riot-zone', rawLyrics, riotRootRef);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 2);

  const currentRawLine = localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length ? visibleLyrics[localActiveIndex] : null;
  const nextRawLine = localActiveIndex + 1 < visibleLyrics.length ? visibleLyrics[localActiveIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentRawLine) return [];
    return computeLineWordTimings(currentRawLine, nextRawLine ? nextRawLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentRawLine, nextRawLine, currentTrack.durationMs]);

  // Milestone 10: 60 FPS FrameBus subscription for selective word sync
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  useThemeLifecycle({
    onFrame: (snap) => {
      const nextIdx = resolveWordSyncState(lineWords, snap.timeMs + usePlayerStore.getState().syncOffsetMs).activeWordIndex;
      setActiveWordIndex((prev) => (prev !== nextIdx ? nextIdx : prev));
    },
  });

  const currentLine = useMemo(() => {
    if (localActiveIndex < 0 || localActiveIndex >= visibleLyrics.length) return null;
    return analyzeLyricLine(visibleLyrics[localActiveIndex].text);
  }, [visibleLyrics, localActiveIndex]);

  const prevLine = useMemo(() => {
    if (localActiveIndex <= 0 || localActiveIndex - 1 >= visibleLyrics.length) return null;
    return visibleLyrics[localActiveIndex - 1].text;
  }, [visibleLyrics, localActiveIndex]);

  // Bounded poster-wall composition state for Hidden World gaps / instrumentals (max 3-4 strips)
  const posterWall = useMemo(() => {
    if (!isHiddenWorldActive) return null;
    const sec = hwScene.elapsedMs / 1000;
    const cycleSec = hwScene.mode === 'GAP' ? sec : sec % 16;
    const handoffFade = hwScene.phase === 'handoff' ? 1 - hwScene.handoffProgress : 1;

    // 1. Entry: previous lyric peels off like a printed street strip
    const prevPeelT = hwScene.hasPrecedingLyric ? clamp01(sec / 1.5) : 1;
    const showPeelingLyric = Boolean(hwScene.previousLyric) && sec < 1.8;

    // 2. Bounded graphic strips overlapping then peeling back cleanly to reveal fresh wall patch
    const strip1Reveal = clamp01((cycleSec - 0.6) / 0.8);
    const strip2Reveal = clamp01((cycleSec - 2.6) / 0.9);
    const strip3Reveal = clamp01((cycleSec - 4.8) / 0.9);
    const clearWallT = hwScene.shotTier === 'micro'
      ? smoothstep(2.4, 3.6, cycleSec)
      : smoothstep(9.5, 13.5, cycleSec);

    return {
      handoffFade,
      showPeelingLyric,
      prevPeelT,
      strip1Opacity: strip1Reveal * (1 - clearWallT) * handoffFade,
      strip2Opacity: strip2Reveal * (1 - clearWallT) * handoffFade,
      strip3Opacity: strip3Reveal * (1 - clearWallT * 0.85) * handoffFade,
      wallCleared: clearWallT > 0.7 || hwScene.phase === 'handoff',
    };
  }, [isHiddenWorldActive, hwScene]);

  return (
    <div
      ref={riotRootRef}
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#080808] text-[#E8E5DC] flex flex-col items-center justify-center select-none font-mono pt-16 pb-20 sm:pt-20 sm:pb-24 px-4 sm:px-8 ${className}`}
    >
      {/* 2. Heavy Underground Gig Flyer Wallpaper Collage (Wall of Anarchy) */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0">
        {/* Layer 0: Burning Anarchy Embers & Fiery Heat Haze */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom,rgba(255,48,40,0.18)_0%,rgba(255,120,0,0.08)_40%,transparent_75%)] pointer-events-none" />

        {/* Ambient Flickering Fire Flares (restrained idle hold when paused or inside poster-wall Hidden World) */}
        <motion.div
          animate={
            isHiddenWorldActive || !isPlaying
              ? { opacity: 0.18, scale: 1 }
              : { opacity: [0.15, 0.35, 0.2, 0.45, 0.25], scale: [1, 1.05, 0.98, 1.08, 1] }
          }
          transition={{ repeat: isHiddenWorldActive || !isPlaying ? 0 : Infinity, duration: 4.5, ease: 'easeInOut' }}
          className="absolute -bottom-10 inset-x-0 h-64 bg-gradient-to-t from-[#FF3028]/25 via-amber-600/15 to-transparent blur-3xl pointer-events-none"
        />

        {/* Dynamic Cinder Particles (suppressed during Hidden World poster wall so focus stays on physical strips) */}
        {!isHiddenWorldActive && isPlaying && (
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
        )}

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
          <div className="text-4xl font-black text-[#FF3028] tracking-tighter leading-none">CBGB / NYC<br/>LIVE &apos;97</div>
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
        <span className="bg-black text-[#FF3028] px-2 py-0.5 border border-[#FF3028] shadow-[4px_4px_0px_#000]">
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
            key={cover.key}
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
                src={cover.source}
                alt=""
                crossOrigin="anonymous"
                className="w-full h-full object-cover filter contrast-[280%] grayscale brightness-90"
              />
              {cover.overlay("w-full h-full object-cover filter contrast-[280%] grayscale brightness-90")}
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

      {/* 5. Central High-Voltage Kinetic Typography Stage OR Wheatpaste Poster Wall Sequence */}
      <div className="relative z-20 max-w-5xl px-4 flex flex-col items-center justify-center text-center my-auto w-full">
        {isHiddenWorldActive && posterWall ? (
          <div className="relative w-full max-w-2xl h-56 sm:h-64 flex items-center justify-center pointer-events-none select-none">
            {/* Blank wheatpasted base sheet when cleared or no prior lyric */}
            <div
              className="absolute inset-x-10 inset-y-8 bg-[#131313]/85 border-2 border-black shadow-[5px_5px_0px_#000] transition-opacity duration-500"
              style={{
                opacity: posterWall.handoffFade * 0.72,
                clipPath: 'polygon(1% 2%, 99% 0%, 100% 97%, 2% 99%)',
              }}
            />

            {/* Previous lyric peeling downward off the poster wall on entry */}
            {posterWall.showPeelingLyric && hwScene.previousLyric && (
              <div
                className="relative z-30 bg-[#ede8d9] text-black px-5 py-2.5 border-2 border-black shadow-[4px_4px_0_#000] uppercase font-black text-xl sm:text-3xl tracking-tight max-w-full truncate"
                style={{
                  opacity: Math.max(0, 1 - posterWall.prevPeelT * 1.1),
                  transform: `translate(${(posterWall.prevPeelT * 24).toFixed(1)}px, ${(posterWall.prevPeelT * 42).toFixed(1)}px) rotate(${(-1.5 + posterWall.prevPeelT * 6).toFixed(2)}deg)`,
                  clipPath: `inset(${(posterWall.prevPeelT * 35).toFixed(1)}% 0 0 0)`,
                }}
              >
                <MultilingualText text={hwScene.previousLyric.text} mode="riot-zone" />
              </div>
            )}

            {/* Bounded Poster Layer 1: Torn kraft halftone cutout */}
            {posterWall.strip1Opacity > 0.02 && (
              <div
                className="absolute left-6 sm:left-14 top-6 w-56 sm:w-72 h-24 bg-[#ede8d9] border-[3px] border-black shadow-[6px_6px_0_#000] p-3 flex flex-col justify-between text-black transition-all duration-500"
                style={{
                  opacity: posterWall.strip1Opacity,
                  transform: 'rotate(-2.4deg)',
                  clipPath: 'polygon(0 3%, 98% 0, 100% 94%, 2% 100%)',
                }}
              >
                <div className="h-2.5 w-2/3 bg-black" />
                <div className="flex items-center justify-between text-[10px] font-black tracking-widest uppercase">
                  <span>{'// PRESS SHEET 01'}</span>
                  <span className="bg-[#ff392a] text-black px-1">RAW</span>
                </div>
              </div>
            )}

            {/* Bounded Poster Layer 2: Vermillion overprint stripe */}
            {posterWall.strip2Opacity > 0.02 && (
              <div
                className="absolute right-6 sm:right-12 top-16 w-52 sm:w-64 h-16 bg-[#ff392a] border-[3px] border-black shadow-[5px_5px_0_#000] px-4 flex items-center justify-between text-black transition-all duration-500"
                style={{
                  opacity: posterWall.strip2Opacity,
                  transform: 'rotate(2.2deg)',
                }}
              >
                <span className="text-xs sm:text-sm font-black tracking-wider uppercase">OVERPRINT // II</span>
                <span className="w-4 h-4 bg-black" />
              </div>
            )}

            {/* Bounded Poster Layer 3: Yellow stencil tag exposing fresh torn edge */}
            {posterWall.strip3Opacity > 0.02 && (
              <div
                className="absolute left-1/2 -translate-x-1/2 bottom-6 w-48 sm:w-60 h-14 bg-[#ffdc39] border-[3px] border-black shadow-[5px_5px_0_#000] px-3 flex items-center justify-center text-black font-black text-xs tracking-[0.2em] uppercase transition-all duration-500"
                style={{
                  opacity: posterWall.strip3Opacity,
                  transform: 'translateX(-50%) rotate(-1.2deg)',
                  clipPath: 'polygon(2% 0, 100% 4%, 97% 100%, 0 92%)',
                }}
              >
                <span>SIDE A // PRINT</span>
              </div>
            )}
          </div>
        ) : (
          <>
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
                  className="flex flex-wrap items-center justify-center gap-x-[.24em] gap-y-[.28em]"
                  style={{ fontSize: currentLine.words.length > 12 ? 'clamp(.95rem, min(3.1vw, 5vh), 2.55rem)' : 'clamp(1.15rem, min(4.7vw, 7vh), 3.6rem)' }}
                >
                  {currentLine.words.map((w: TokenizedWord, wIdx: number) => {
                    const active = wIdx === activeWordIndex;
                    const entered = activeWordIndex < 0 || wIdx <= activeWordIndex;
                    const paper = active ? 'bg-[#ff392a] text-black' : w.isPunch ? 'bg-[#ffdc39] text-black' : wIdx % 2 ? 'bg-black text-[#ede8d9]' : 'bg-[#ede8d9] text-black';
                    return (
                      <span key={w.id} data-strike={active} data-hand={wIdx % 2}
                        onClick={() => currentRawLine && onLineClick?.(currentRawLine.timeMs)}
                        className={`inline-block max-w-full break-words px-[.22em] py-[.06em] ${styles.cutout} uppercase leading-tight tracking-tight shadow-[2px_2px_0_#000] ${paper}`}
                        style={{ opacity: entered ? 1 : 0, transform: `rotate(${(wIdx % 3 - 1) * 1.3}deg)` }}>
                        <MultilingualText text={w.raw} mode="riot-zone" />
                      </span>
                    );
                  })}
                </div>
              ) : null}
            </AnimatePresence>
          </>
        )}
      </div>
    </div>
  );
}

export default RiotZone;
