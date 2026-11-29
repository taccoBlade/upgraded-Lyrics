'use client';
import { useCoverDissolve } from '@/components/visualizer/useCoverDissolve';

import React, { useMemo, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';
import { useHiddenWorld } from '@/hooks/useHiddenWorld';
import { clamp01, smoothstep } from '@/engine/hiddenWorlds';

export function SwissEditorial({
  lyrics: propLyrics,
  onLineClick,
  className = '',
  isStoryMode = false,
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const cover = useCoverDissolve(activeTrack.albumArt);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const rawLyrics = propLyrics || storeLyrics;
  const axiomRootRef = useRef<HTMLDivElement | null>(null);
  const { scene: hwScene, isHiddenWorldActive } = useHiddenWorld('swiss-editorial', rawLyrics, axiomRootRef);
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 5);

  const currentLine = localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length ? visibleLyrics[localActiveIndex] : null;
  const prevLine = localActiveIndex > 0 ? visibleLyrics[localActiveIndex - 1]?.text : null;
  const nextLine = localActiveIndex + 1 < visibleLyrics.length ? visibleLyrics[localActiveIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(currentLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentLine, nextLine, currentTrack.durationMs]);

  // Milestone 10: 60 FPS FrameBus subscription for selective word sync
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  useThemeLifecycle({
    onFrame: (snap) => {
      const nextIdx = resolveWordSyncState(lineWords, snap.timeMs + usePlayerStore.getState().syncOffsetMs).activeWordIndex;
      setActiveWordIndex((prev) => (prev !== nextIdx ? nextIdx : prev));
    },
  });

  const sectionNumber = String(Math.max(1, activeLineIndex + 1)).padStart(2, '0');

  // Dynamic layout classification based on lyric length
  const wordCount = lineWords.length;
  const isSingleWord = wordCount === 1;
  const isShortStatement = wordCount >= 2 && wordCount <= 4;
  const isMediumPoetic = wordCount > 4 && wordCount <= 8;

  // Deterministic AXIOM Editorial Framing Study during Hidden World gaps / instrumentals
  const editorialStudy = useMemo(() => {
    if (!isHiddenWorldActive) return null;
    const sec = hwScene.elapsedMs / 1000;
    const isExtended = hwScene.shotTier === 'extended' || hwScene.mode !== 'GAP';
    const studies = [
      { leftPct: 8.333, widthPct: 66.666, topPct: 22, heightPct: 54 }, // 8-col wide golden crop
      { leftPct: 25.0, widthPct: 33.333, topPct: 14, heightPct: 70 },  // 4-col tall structural study
      { leftPct: 16.666, widthPct: 58.333, topPct: 30, heightPct: 38 }, // Horizontal plate
      { leftPct: 16.666, widthPct: 66.666, topPct: 26, heightPct: 46 }, // Balanced finished empty plate
    ];
    const studyIdx = isExtended ? hwScene.chapter : sec < 4.5 ? 0 : sec < 8.5 ? 1 : 2;
    const activeBox = studies[studyIdx % studies.length];
    const collapseT = hwScene.hasPrecedingLyric ? clamp01(sec / 1.4) : 1;
    const entryImpressionOpacity =
      hwScene.hasPrecedingLyric && sec < 1.8 ? (1 - smoothstep(0.2, 1.6, sec)) * 0.65 : 0;
    const handoffFade = hwScene.phase === 'handoff' ? 1 - hwScene.handoffProgress : 1;

    return {
      studyIdx,
      activeBox: hwScene.phase === 'handoff' ? studies[3] : activeBox,
      collapseT,
      entryImpressionOpacity,
      guideOpacity: Math.max(0, Math.min(1, handoffFade)),
    };
  }, [isHiddenWorldActive, hwScene]);

  return (
    <div
      ref={axiomRootRef}
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#060606] text-white flex flex-col justify-between select-none font-sans pt-14 pb-20 sm:pt-16 sm:pb-24 px-4 sm:px-8 md:px-14 ${className}`}
      style={{
        backgroundImage: `
          linear-gradient(to right, rgba(255, 255, 255, 0.04) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(255, 255, 255, 0.04) 1px, transparent 1px)
        `,
        backgroundSize: '8.333% 80px',
      }}
    >
      {/* 1. Controlled Background Monumental Swiss Numerals (Cropped strictly inside container) */}
      <div className="absolute right-4 bottom-20 pointer-events-none select-none z-0 opacity-10 font-black text-[clamp(6rem,18vw,16rem)] leading-none text-white tracking-tighter">
        {sectionNumber}
      </div>

      {/* 2. Top Swiss Architectural 12-Column Rules Header */}
      <header className="w-full max-w-7xl mx-auto flex items-center justify-between border-b-2 border-white/20 pb-3 text-xs font-ibm-plex-mono tracking-widest text-neutral-400 z-10 shrink-0">
        <div className="flex items-center gap-3 sm:gap-4">
          <span className="w-3.5 h-3.5 bg-[#FF3B30] inline-block shadow-sm ring-2 ring-[#FF3B30]/40 shrink-0" />
          <span className="font-black text-white uppercase tracking-[0.2em] text-xs sm:text-sm font-archivo">
            SWISS GRAPHIC TYPOGRAPHY
          </span>
          <span className="hidden sm:inline text-[#FF3B30] font-black">{'//'} § {sectionNumber}</span>
        </div>
        <div className="flex items-center gap-4 sm:gap-6 text-[10px] uppercase font-ibm-plex-mono">
          <span className="hidden md:inline text-neutral-400 font-bold">✚ ZÜRICH • BASEL • 1957</span>
          <span className="text-white font-black bg-white/10 px-2.5 py-0.5 max-w-[160px] sm:max-w-[260px] truncate border border-white/10">
            {currentTrack.title || 'EDITION 01'}
          </span>
        </div>
      </header>

      {/* 3. True 12-Column Modernist Asymmetric Layout Stage */}
      <main className="my-auto w-full max-w-7xl mx-auto grid grid-cols-12 gap-6 sm:gap-8 items-center relative z-10 py-2 sm:py-6 flex-1">
        
        {/* Dynamic Kinetic Typography Column OR Editorial Composition Aperture */}
        <div className="col-span-12 lg:col-span-9 flex flex-col items-center text-center justify-center max-w-full font-archivo relative min-h-[42vh]">
          {isHiddenWorldActive && editorialStudy ? (
            <div
              className="relative w-full h-[46vh] max-h-[440px] pointer-events-none select-none overflow-hidden"
              style={{ opacity: editorialStudy.guideOpacity }}
            >
              {/* Grid intersection origin hairline when opening without prior line */}
              {!hwScene.hasPrecedingLyric && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-px h-24 bg-white/25" />
                  <div className="h-px w-24 bg-white/25 absolute" />
                </div>
              )}

              {/* Previous lyric collapsing into horizontal editorial composition rule */}
              {hwScene.previousLyric && editorialStudy.entryImpressionOpacity > 0.02 && (
                <div
                  className="absolute inset-x-[12%] top-1/2 -translate-y-1/2 border-y border-white/25 py-2 transition-all duration-500"
                  style={{
                    opacity: editorialStudy.entryImpressionOpacity,
                    transform: `translateY(-50%) scaleY(${(1 - editorialStudy.collapseT * 0.72).toFixed(3)})`,
                  }}
                >
                  <p className="text-lg sm:text-2xl font-black uppercase tracking-tight text-white/80 truncate">
                    <MultilingualText text={hwScene.previousLyric.text} mode="swiss-editorial" />
                  </p>
                </div>
              )}

              {/* Sliding 12-Column Aligned Aperture Plate with Clean Corner Crop Marks & 60 FPS Vernier */}
              <div
                className="absolute border border-white/40 bg-white/[0.045] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[inset_0_0_40px_rgba(255,255,255,0.03)]"
                style={{
                  left: `${editorialStudy.activeBox.leftPct}%`,
                  width: `${editorialStudy.activeBox.widthPct}%`,
                  top: `${editorialStudy.activeBox.topPct}%`,
                  height: `${editorialStudy.activeBox.heightPct}%`,
                }}
              >
                {/* Clean Swiss crop marks */}
                <span className="absolute -top-1.5 -left-1.5 w-3.5 h-3.5 border-t-2 border-l-2 border-[#FF3B30]" />
                <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 border-t-2 border-r-2 border-white/80" />
                <span className="absolute -bottom-1.5 -left-1.5 w-3.5 h-3.5 border-b-2 border-l-2 border-white/80" />
                <span className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 border-b-2 border-r-2 border-[#FF3B30]" />

                {/* 60 FPS GPU-composited vernier measurement rule driven by --hw-osc */}
                <div
                  className="absolute inset-y-0 w-px bg-[#FF3B30]/75"
                  style={{
                    left: 'calc(10% + var(--hw-osc, 0.5) * 80%)',
                  }}
                />
                <div
                  className="absolute inset-x-0 h-px bg-white/25"
                  style={{
                    top: 'calc(20% + (1 - var(--hw-osc, 0.5)) * 60%)',
                  }}
                />

                {/* Top plate label & progress bar */}
                <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between text-[10px] font-ibm-plex-mono tracking-[0.2em] uppercase text-white/85">
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 bg-[#FF3B30] inline-block" />
                    PLATE § 0{hwScene.chapter + 1} · {hwScene.mode === 'GAP' ? 'REST' : 'INSTRUMENTAL'}
                  </span>
                  <span className="text-white/50">12-COL STUDY</span>
                </div>

                {/* Fine progress hairline along bottom plate rule */}
                <div className="absolute inset-x-3.5 bottom-3 h-px bg-white/15">
                  <div
                    className="h-full bg-[#FF3B30]"
                    style={{ width: 'calc(var(--hw-progress, 0) * 100%)' }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Secondary Preceding Lyric Column */}
              {prevLine && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 0.65, y: 0 }}
                  onClick={() => {
                    if (onLineClick && localActiveIndex > 0) {
                      onLineClick(visibleLyrics[localActiveIndex - 1].timeMs);
                    }
                  }}
                  className="mb-4 px-3 py-1 bg-white/[0.04] border-l-2 sm:border-l-4 border-[#FF3B30] text-xs sm:text-sm font-ibm-plex-mono uppercase tracking-widest text-neutral-400 max-w-full truncate cursor-pointer hover:opacity-100 transition-opacity text-center"
                >
                  <span className="text-[#FF3B30] font-black mr-2.5">[VERSETZUNG]</span>
                  <span className="text-neutral-300 font-semibold">
                    <MultilingualText text={prevLine} mode="swiss-editorial" />
                  </span>
                </motion.div>
              )}

              {/* Primary Fluid Headline Typography with Content-Aware Sizing */}
              <AnimatePresence mode="popLayout">
                {lineWords.length > 0 ? (
                  <motion.div
                    key={`swiss-${activeLineIndex}`}
                    initial={{ opacity: 0, y: 12, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -12, scale: 1.01 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className={`flex flex-wrap items-baseline justify-center gap-x-3 sm:gap-x-5 gap-y-2 sm:gap-y-3 max-w-full break-words ${
                      isSingleWord ? 'py-4' : ''
                    }`}
                  >
                    {lineWords.map((w, wIdx) => {
                      const isCurrent = wIdx === activeWordIndex;
                      const isPast = activeWordIndex >= 0 && wIdx < activeWordIndex;

                      return (
                        <motion.span
                          key={w.id}
                          onClick={() => {
                            if (onLineClick && activeLineIndex >= 0) {
                              onLineClick(w.startMs);
                            }
                          }}
                          className={`cursor-pointer pointer-events-auto uppercase transition-all duration-150 leading-[0.92] select-none break-words ${
                            isCurrent
                              ? 'font-black tracking-tighter bg-[#FF3B30] text-black px-3.5 sm:px-6 py-1 sm:py-1.5 shadow-2xl inline-block ring-4 ring-[#FF3B30]/30 z-10'
                              : isPast
                              ? 'font-black tracking-tighter text-white opacity-95 hover:text-[#FF3B30]'
                              : 'font-extrabold tracking-tight text-neutral-400 opacity-40 hover:opacity-85'
                          } ${
                            isSingleWord
                              ? isCurrent
                                ? 'text-[clamp(3.5rem,11vw,9.5rem)]'
                                : 'text-[clamp(3rem,9vw,8rem)]'
                              : isShortStatement
                              ? isCurrent
                                ? 'text-[clamp(2.8rem,7.5vw,6.5rem)]'
                                : 'text-[clamp(2.4rem,6vw,5.5rem)]'
                              : isMediumPoetic
                              ? isCurrent
                                ? 'text-[clamp(2.2rem,5.5vw,4.8rem)]'
                                : 'text-[clamp(1.9rem,4.5vw,4rem)]'
                              : isCurrent
                              ? 'text-[clamp(1.8rem,4vw,3.6rem)]'
                              : 'text-[clamp(1.5rem,3.2vw,2.8rem)]'
                          }`}
                        >
                          <MultilingualText text={w.text} mode="swiss-editorial" />
                        </motion.span>
                      );
                    })}
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </>
          )}
        </div>

        {/* Right Architectural Asymmetric Photo Column: High-contrast B&W Print with Figure Caption */}
        {Boolean(activeTrack?.albumArt) && (
          <div className="hidden lg:flex lg:col-span-3 flex-col items-end justify-center pointer-events-none select-none">
            <AnimatePresence mode="wait">
              <motion.div
                key={cover.key}
                initial={{ x: 60, opacity: 0, scale: 0.96 }}
                animate={{ x: 0, opacity: 1, scale: 1 }}
                exit={{
                  x: -50,
                  opacity: 0,
                  transition: { duration: 0.24, ease: 'easeIn' },
                }}
                transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                className="w-44 xl:w-52 border-2 border-white/20 p-2 bg-black/95 backdrop-blur-md shadow-2xl relative"
              >
                <div className="relative w-full aspect-square overflow-hidden bg-neutral-900 border border-white/10">
                  <img
                    src={cover.source}
                    alt={activeTrack.album || activeTrack.title}
                    crossOrigin="anonymous"
                    className="w-full h-full object-cover filter grayscale contrast-[220%] brightness-90"
                  />
                  {cover.overlay("w-full h-full object-cover filter grayscale contrast-[220%] brightness-90")}
                  {/* Vermillion Stamp Flash on Print Impact */}
                  <motion.div
                    initial={{ opacity: 1 }}
                    animate={{ opacity: 0 }}
                    transition={{ duration: 0.28, ease: 'easeOut' }}
                    className="absolute inset-0 bg-[#FF3B30] mix-blend-color pointer-events-none"
                  />
                </div>
                <div className="mt-2 text-[9px] font-mono uppercase tracking-wider text-neutral-400 flex items-center justify-between">
                  <span>FIG. {sectionNumber}</span>
                  <span className="text-[#FF3B30] font-bold">ED. PRINT</span>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </main>

      {/* 4. Swiss Grid Bottom Metadata Rule (Aligned with Grid) */}
      <footer className="w-full max-w-7xl mx-auto flex items-center justify-between border-t-2 border-white/20 pt-3 text-[10px] font-ibm-plex-mono tracking-widest text-neutral-400 z-10 shrink-0">
        <span className="font-bold">GRID: 12-COL ASYMMETRIC MÜLLER-BROCKMANN</span>
        <div className="flex items-center gap-4 sm:gap-6">
          <span className="hidden sm:inline font-bold">TYPEFACE: ARCHIVO // IBM PLEX MONO</span>
          <span className="bg-[#FF3B30] text-black font-black px-2 py-0.5">MASSSTAB: 1:1</span>
        </div>
      </footer>
    </div>
  );
}

export default SwissEditorial;
