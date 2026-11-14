'use client';

import React, { useRef, useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { LyricLine } from '@/lib/lrclib';
import { RefreshCw, Compass } from 'lucide-react';
import { LYRIC_SPRING_CONFIG, getLyricVisualHierarchy } from '@/components/visualizer/KineticLyrics';

export function AppleSpatial({
  lyrics: propLyrics,
  onLineClick,
  className = '',
  isStoryMode = false,
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const prefersReducedMotion = useReducedMotion() ?? false;
  const lyrics = propLyrics || storeLyrics;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [isUserScrolling, setIsUserScrolling] = useState(false);

  // Auto-scroll active line to center
  useEffect(() => {
    if (isUserScrolling || activeLineIndex < 0) return;
    const activeEl = lineRefs.current[activeLineIndex];
    if (activeEl && containerRef.current) {
      activeEl.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [activeLineIndex, isUserScrolling, prefersReducedMotion]);

  const handleUserScroll = () => {
    setIsUserScrolling(true);
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      setIsUserScrolling(false);
    }, 2800);
  };

  const handleSyncToPlayhead = () => {
    setIsUserScrolling(false);
    const activeEl = lineRefs.current[activeLineIndex];
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#050811] text-white flex flex-col items-center justify-center select-none font-sans ${className} ${
        isStoryMode ? 'p-6' : 'p-4 sm:p-8 pt-24 pb-28 sm:pt-28 sm:pb-32'
      }`}
      style={{
        backgroundImage: `
          radial-gradient(circle at 50% 30%, rgba(56, 189, 248, 0.08) 0%, transparent 60%),
          radial-gradient(circle at 80% 80%, rgba(56, 189, 248, 0.04) 0%, transparent 50%)
        `,
      }}
    >
      {/* 1. VisionOS Ambient Glass Backdrop */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0">
          <div
            className="w-full h-full bg-cover bg-center filter contrast-125 brightness-[0.14] saturate-150 blur-3xl scale-125"
            style={{ backgroundImage: `url(${currentTrack.albumArt})` }}
          />
        </div>
      )}

      {/* 2. Floating Spatial Lyrics Container with Vertical Depth Gradient Mask */}
      <div
        ref={containerRef}
        onWheel={handleUserScroll}
        onTouchMove={handleUserScroll}
        className="w-full h-full max-w-4xl overflow-y-auto no-scrollbar px-6 py-[32vh] space-y-6 sm:space-y-10 select-none z-10"
        style={{
          maskImage: 'linear-gradient(to bottom, transparent 0%, black 20%, black 80%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 20%, black 80%, transparent 100%)',
        }}
      >
        {lyrics.map((line, idx) => {
          const visual = getLyricVisualHierarchy(idx, activeLineIndex, prefersReducedMotion);

          return (
            <motion.div
              key={`${line.timeMs}-${idx}`}
              ref={(el) => {
                lineRefs.current[idx] = el;
              }}
              onClick={() => onLineClick?.(line.timeMs)}
              initial={false}
              animate={{
                scale: visual.scale,
                opacity: visual.opacity,
                filter: visual.filter,
              }}
              transition={prefersReducedMotion ? { duration: 0.1 } : LYRIC_SPRING_CONFIG}
              className={`cursor-pointer transition-colors duration-300 px-6 py-4 rounded-2xl mx-auto max-w-3xl text-center break-words leading-relaxed ${
                visual.isActive
                  ? 'bg-white/[0.07] border border-sky-400/30 shadow-[0_0_40px_rgba(56,189,248,0.25)] backdrop-blur-xl'
                  : 'hover:opacity-80 hover:bg-white/[0.02]'
              }`}
            >
              <p
                className={`${visual.typographyClass} ${
                  visual.isActive ? 'text-white font-extrabold tracking-tight' : 'text-neutral-400'
                }`}
              >
                {line.text}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* Floating "Sync to Playhead" pill during manual user scroll */}
      <AnimatePresence>
        {isUserScrolling && (
          <motion.button
            initial={{ opacity: 0, y: 16, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.92 }}
            transition={{ duration: 0.2 }}
            onClick={handleSyncToPlayhead}
            className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center space-x-2 px-4 py-2 rounded-full bg-black/80 hover:bg-black/95 active:scale-95 backdrop-blur-xl border border-sky-400/40 text-white text-xs font-mono font-semibold shadow-2xl transition-all cursor-pointer"
          >
            <RefreshCw size={12} className="animate-spin text-sky-400" />
            <span>Sync to Spatial Anchor</span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

export default AppleSpatial;
