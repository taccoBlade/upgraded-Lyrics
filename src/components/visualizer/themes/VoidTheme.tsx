'use client';

import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import React, { useEffect, useMemo, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { subscribeFlowVisualFrame, useThemeTransition } from '../ThemeTransitionOrchestrator';
import { FlowArtworkMorph } from '../flow/FlowArtworkMorph';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';
import { useHiddenWorld } from '@/hooks/useHiddenWorld';
import { smoothstep } from '@/engine/hiddenWorlds';

export function VoidTheme({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const phase = transition.phase;
  const rawLyrics = propLyrics || storeLyrics;
  const voidRootRef = useRef<HTMLDivElement | null>(null);
  const voidTypeStageRef = useRef<HTMLDivElement | null>(null);
  const { scene: hwScene, isHiddenWorldActive } = useHiddenWorld('void', rawLyrics, voidRootRef);
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 5);

  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const stage = voidTypeStageRef.current;
      if (!stage || frame.activeThemeId !== 'void') return;
      if (!frame.isActive) {
        stage.style.opacity = '1';
        stage.style.letterSpacing = '';
        return;
      }
      // VOID restrained typographic farewell & deliberate negative-space pause at midpoint
      const outFade = 1 - frame.depart * 0.25 - Math.min(1, frame.blend * 1.45);
      const inReveal = Math.max(0, (frame.blend - 0.52) / 0.48) * (1 - frame.arrive) + frame.arrive;
      stage.style.opacity = Math.max(0.02, Math.max(outFade, inReveal)).toFixed(3);
      stage.style.letterSpacing = `${((frame.depart * 0.08 + Math.sin(frame.blend * Math.PI) * 0.14) * frame.intensityScalar).toFixed(3)}em`;
    });
  }, []);

  const currentLine = useMemo(() => {
    if (localActiveIndex < 0 || localActiveIndex >= visibleLyrics.length) return null;
    return analyzeLyricLine(visibleLyrics[localActiveIndex].text);
  }, [visibleLyrics, localActiveIndex]);

  const timings = useMemo(() => {
    const line = visibleLyrics[localActiveIndex];
    return line ? computeLineWordTimings(line, visibleLyrics[localActiveIndex + 1]?.timeMs, currentTrack.durationMs) : [];
  }, [visibleLyrics, localActiveIndex, currentTrack.durationMs]);
  const currentWord = usePlayerStore(s => resolveWordSyncState(timings, s.currentTimeMs + s.syncOffsetMs).activeWordIndex);

  // Vanishing-point single minimal geometry / remnant calculations
  const voidRemnant = useMemo(() => {
    if (!isHiddenWorldActive) return null;
    const sec = hwScene.elapsedMs / 1000;
    const handoffFade = hwScene.phase === 'handoff' ? 1 - hwScene.handoffProgress : 1;

    // 1. Hold actual final lyric briefly, then widen tracking & soften opacity to zero
    const prevVisible = Boolean(hwScene.previousLyric) && sec < 2.2;
    const widenProgress = hwScene.hasPrecedingLyric ? smoothstep(0.55, 2.05, sec) : 1;
    const prevOpacity = prevVisible ? (1 - widenProgress) * handoffFade : 0;

    // 2. Deliberate periods of stillness punctuated by one barely visible mark / hairline
    let markOpacity = 0;
    if (hwScene.mode === 'GAP') {
      markOpacity = smoothstep(1.3, 2.8, sec) * 0.48 * handoffFade;
      // Hold stillness or fade quietly before return
      if (sec > 9 && sec < 12) markOpacity *= 0.65;
    } else {
      // Instrumental / No Timed Lyrics chapters: absence -> faint mark -> slow migration -> disappearance
      if (hwScene.chapter === 0) {
        markOpacity = smoothstep(0.25, 0.95, hwScene.trackProgress / 0.2) * 0.36;
      } else if (hwScene.chapter === 1 || hwScene.chapter === 2) {
        markOpacity = 0.42;
      } else {
        markOpacity = (1 - smoothstep(0.8, 0.96, hwScene.trackProgress)) * 0.42;
      }
      markOpacity *= handoffFade;
    }

    // Subtle migration (only a few pixels, static when reducedMotion)
    const driftPx = hwScene.reducedMotion ? 0 : Math.sin(sec * 0.18) * 6;
    return {
      prevVisible,
      prevOpacity,
      prevTrackingEm: 0.26 + widenProgress * 0.36,
      markOpacity,
      driftPx,
      planetoidOpacity: hwScene.chapter === 3 && hwScene.mode !== 'GAP' ? 0.17 : 0.29,
    };
  }, [isHiddenWorldActive, hwScene]);

  return (
    <div
      ref={voidRootRef}
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#000000] text-white flex flex-col items-center justify-center select-none pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
    >
      {/* 1. Ethereal Dim Monochrome Artwork Planetoid with Negative-Space Eclipse Flow */}
      {(Boolean(activeTrack?.albumArt) || Boolean(transition.flowVisual.incomingAlbumArt)) && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
          <div
            style={{
              opacity: isHiddenWorldActive ? (voidRemnant?.planetoidOpacity ?? 0.26) : 0.48,
            }}
            className="relative w-80 h-80 sm:w-[500px] sm:h-[500px] md:w-[540px] md:h-[540px] rounded-3xl overflow-hidden border border-white/10 shadow-[0_0_80px_rgba(0,0,0,0.95)] transition-opacity duration-700"
          >
            <FlowArtworkMorph
              mode="void"
              className="w-full h-full"
              imgClassName="w-full h-full object-cover filter grayscale blur-[1.5px]"
              alt={activeTrack.album || activeTrack.title}
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at center, rgba(0,0,0,0.04) 28%, rgba(0,0,0,0.48) 66%, #000000 95%)',
              }}
            />
          </div>
        </div>
      )}

      {/* 2. Weightless Distant Starlight Points */}
      <div className="absolute inset-0 pointer-events-none opacity-20 z-0">
        <div className="absolute top-[20%] left-[18%] w-1 h-1 rounded-full bg-white/70 shadow-[0_0_4px_#fff]" />
        <div className="absolute top-[68%] left-[22%] w-1 h-1 rounded-full bg-white/50 shadow-[0_0_3px_#fff]" />
        <div className="absolute top-[32%] right-[16%] w-1.5 h-1.5 rounded-full bg-white/80 shadow-[0_0_5px_#fff]" />
        <div className="absolute bottom-[24%] right-[28%] w-1 h-1 rounded-full bg-white/60 shadow-[0_0_4px_#fff]" />
      </div>

      {/* 3. Static Celestial Typography Stage OR Minimal Vanishing Point */}
      <div
        ref={voidTypeStageRef}
        className="relative z-20 max-w-5xl px-4 flex flex-col items-center justify-center text-center transition-[letter-spacing] duration-300"
        style={{ fontFamily: "'Grenze', serif" }}
      >
        {isHiddenWorldActive && voidRemnant ? (
          <div className="relative flex flex-col items-center justify-center min-h-[4rem]">
            {voidRemnant.prevVisible && hwScene.previousLyric && voidRemnant.prevOpacity > 0.01 && (
              <p
                className="uppercase text-2xl sm:text-4xl text-neutral-200/90 transition-opacity duration-200"
                style={{
                  fontFamily: "'Grenze', serif",
                  opacity: voidRemnant.prevOpacity,
                  letterSpacing: `${voidRemnant.prevTrackingEm.toFixed(3)}em`,
                }}
              >
                <MultilingualText text={hwScene.previousLyric.text} mode="void" />
              </p>
            )}
            {voidRemnant.markOpacity > 0.01 && (
              <div
                aria-hidden="true"
                className="flex items-center justify-center gap-2 transition-opacity duration-700"
                style={{
                  opacity: voidRemnant.markOpacity,
                  transform: `translateX(${voidRemnant.driftPx.toFixed(2)}px)`,
                }}
              >
                <span className="block w-7 sm:w-8 h-[1px] bg-white/55" />
                <span className="block w-[2.5px] h-[2.5px] rounded-full bg-white/90" />
              </div>
            )}
          </div>
        ) : currentLine && currentLine.words.length > 0 ? (
          <div
            onClick={() => {
              if (onLineClick && localActiveIndex >= 0) {
                onLineClick(visibleLyrics[localActiveIndex].timeMs);
              }
            }}
            className={`cursor-pointer pointer-events-auto flex flex-wrap items-center justify-center max-w-full break-words ${
              currentLine.words.length <= 4
                ? 'gap-x-5 sm:gap-x-8 gap-y-4'
                : currentLine.words.length <= 8
                ? 'gap-x-4 sm:gap-x-6 gap-y-3'
                : 'gap-x-2.5 sm:gap-x-4 gap-y-2'
            }`}
          >
            {currentLine.words.map((w: TokenizedWord, index) => {
              const isPunch = w.isPunch;
              const totalWords = currentLine.words.length;

              // Intelligent lyric presentation: scale typography gracefully to avoid broken lines
              const fontSizeClasses =
                totalWords <= 3
                  ? isPunch
                    ? 'text-4xl sm:text-6xl md:text-7xl font-bold'
                    : 'text-3xl sm:text-5xl md:text-6xl font-normal'
                  : totalWords <= 6
                  ? isPunch
                    ? 'text-3xl sm:text-5xl md:text-6xl font-bold'
                    : 'text-2xl sm:text-4xl md:text-5xl font-normal'
                  : totalWords <= 10
                  ? isPunch
                    ? 'text-2xl sm:text-4xl md:text-5xl font-bold'
                    : 'text-xl sm:text-3xl md:text-4xl font-normal'
                  : isPunch
                  ? 'text-xl sm:text-2xl md:text-3xl font-bold'
                  : 'text-base sm:text-xl md:text-2xl font-normal';

              const trackingClass =
                totalWords <= 4
                  ? 'tracking-[0.35em]'
                  : totalWords <= 8
                  ? 'tracking-[0.25em]'
                  : 'tracking-[0.15em]';

              return (
                <span
                  data-lyric-word={index === currentWord} key={w.id}
                  className={`uppercase ${trackingClass} transition-all duration-300 ${fontSizeClasses} ${
                    isPunch
                      ? 'text-white drop-shadow-[0_0_14px_rgba(255,255,255,0.45)]'
                      : 'text-neutral-200/90'
                  }`}
                  style={{
                    fontFamily: "'Grenze', serif",
                    // Clean, sharp high-contrast typography
                    textShadow: isPunch
                      ? '0 0 10px rgba(255, 255, 255, 0.45), 0 0 25px rgba(255, 255, 255, 0.2)'
                      : '0 2px 8px rgba(0,0,0,0.8)',
                  }}
                >
                  <MultilingualText text={w.raw} mode="void" />
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default VoidTheme;
