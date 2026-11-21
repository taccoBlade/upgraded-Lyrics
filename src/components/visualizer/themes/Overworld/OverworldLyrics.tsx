'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';

interface OverworldLyricsProps {
  lyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
  accentColor?: string;
}

export const OverworldLyrics: React.FC<OverworldLyricsProps> = ({
  lyrics: propLyrics,
  onLineClick,
}) => {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const rawLyrics = propLyrics || storeLyrics;
  // Window size = 1 gives exactly 1 previous line, 1 active line, and 1 upcoming line
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 1);

  const currentLine =
    localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length
      ? visibleLyrics[localActiveIndex]
      : null;
  const nextLine =
    localActiveIndex >= 0 && localActiveIndex + 1 < visibleLyrics.length
      ? visibleLyrics[localActiveIndex + 1]
      : null;

  // Calibrated word-level timings for active line
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(
      currentLine,
      nextLine ? nextLine.timeMs : undefined,
      currentTrack.durationMs
    );
  }, [currentLine, nextLine, currentTrack.durationMs]);

  // High-precision 60fps word synchronization
  const [syncState, setSyncState] = useState(() =>
    resolveWordSyncState(lineWords, currentTimeMs + syncOffsetMs)
  );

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

  const handleLineClick = (timeMs: number) => {
    if (onLineClick) {
      onLineClick(timeMs);
    } else {
      seekTo(timeMs);
    }
  };

  // Song intro splash before lyrics begin
  const isIntro = activeLineIndex === -1 && currentTimeMs < 3500;

  return (
    <div className="relative w-full max-w-4xl mx-auto flex flex-col items-center justify-center select-none px-4 z-20">
      {/* 1. CINEMATIC MINECRAFT TITLE INTRO (During initial track buffer) */}
      <AnimatePresence>
        {isIntro && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="flex flex-col items-center text-center my-6"
          >
            <h1
              className="font-minecraft text-xl sm:text-3xl md:text-4xl text-[#F9FAFB] tracking-wider mb-2"
              style={{
                textShadow: '2px 2px 0px #121212, 3px 3px 0px #000000, 0 2px 10px rgba(0,0,0,0.9)',
              }}
            >
              {currentTrack.title || 'MINECRAFT'}
            </h1>
            <p
              className="font-minecraft text-sm sm:text-lg md:text-xl text-[#9CA3AF]"
              style={{
                textShadow: '2px 2px 0px #0a0a0a, 0 1px 4px rgba(0,0,0,0.8)',
              }}
            >
              {currentTrack.artist || 'C418'}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. PURE FLOATING KINETIC MINECRAFT LYRICS STREAM (No containers, No subtitle cards) */}
      {!isIntro && (
        <div className="w-full flex flex-col items-center translate-y-[9vh]">
          {/* B. ACTIVE LYRIC (Dominant text, bright off-white, electric green word sync, NO container) */}
          <div className="min-h-[64px] sm:min-h-[80px] md:min-h-[96px] w-full grid grid-cols-1 grid-rows-1 items-center justify-items-center">
            <AnimatePresence mode="popLayout">
              {currentLine && (
                <motion.div
                  key={`active-${currentLine.timeMs}-${currentLine.text}`}
                  initial={{ opacity: 0, y: 8, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.99 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  onClick={() => handleLineClick(currentLine.timeMs)}
                  className="col-start-1 row-start-1 cursor-pointer max-w-4xl text-center select-none py-1 px-4"
                >
                  {lineWords.length > 0 ? (
                    <div className="flex flex-wrap items-center justify-center gap-x-[.38em] gap-y-1 sm:gap-y-1.5 text-center font-minecraft text-[clamp(1.1rem,2.45vw,2.35rem)] leading-tight sm:leading-snug">
                      {lineWords.map((word, wIdx) => {
                        const isWordActive = wIdx === syncState.activeWordIndex;
                        const isWordPast = wIdx < syncState.activeWordIndex;
                        // Use yellow sparingly for punctuation / secondary cadence
                        const isSecondary =
                          isWordActive &&
                          (word.text.includes(',') ||
                            word.text.includes('.') ||
                            word.text.includes('!') ||
                            word.text.includes('?'));

                        return (
                          <span
                            key={word.id}
                            className="relative inline-block transition-transform duration-150"
                            style={{
                              transform: isWordActive ? 'scale(1.03)' : 'scale(1.0)',
                            }}
                          >
                            <span
                              className={`transition-colors duration-150 font-bold tracking-wide ${
                                isWordActive
                                  ? isSecondary
                                    ? 'text-[#ff9100]'
                                    : 'text-[#ffbc00]'
                                  : isWordPast
                                  ? 'text-[#F3F4F6]'
                                  : 'text-[#FFFFFF]'
                              }`}
                              style={{
                                textShadow: isWordActive ? '0 2px 3px #361700, 0 0 12px #ff850099' : '0 2px 3px #100e14',
                              }}
                            >
                              <MultilingualText text={word.text} mode="overworld" />
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    // Line-level fallback
                    <p
                      className="font-minecraft text-[clamp(1.1rem,2.45vw,2.35rem)] text-[#F9FAFB] font-bold tracking-wide text-center leading-tight sm:leading-snug"
                      style={{
                        textShadow: '2px 2px 0px #121212, 3px 3px 0px #000000, 0 2px 10px rgba(0,0,0,0.85)',
                      }}
                    >
                      <MultilingualText text={currentLine.text} mode="overworld" />
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

        </div>
      )}
    </div>
  );
};

export default OverworldLyrics;
