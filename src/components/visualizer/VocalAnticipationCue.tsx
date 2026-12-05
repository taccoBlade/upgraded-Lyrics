'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Music } from 'lucide-react';
import { getSharedFrameBus } from '@/engine/runtime';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';

const THEME_ACCENTS: Record<VisualizerMode, string> = {
  constellation: '#FCD34D',
  'js-terminal': '#00FF66',
  'thermal-flir': '#FF8A1E',
  'swiss-editorial': '#FF3B30',
  void: '#E5E7EB',
  'riot-zone': '#FF392A',
  'spotify-card-3d': '#38BDF8',
  'xerox-89': '#E7E5E4',
  overworld: '#FFBC00',
  'abyssal-trench': '#00F0FF',
  'type-garden': '#FF1400',
  'depth-flow': '#E2E8F0',
  unsent: '#2B7FFF',
};

const BAR_COUNT = 16;

interface VocalAnticipationCueProps {
  mode: VisualizerMode;
  hasLyrics: boolean;
  activeLineIndex: number;
  firstLineTimeMs?: number;
  trackTitle?: string;
}

export function resolveVocalCueMode(
  hasLyrics: boolean,
  activeLineIndex: number,
  trackTitle?: string
): 'instrumental' | 'waiting' | 'none' {
  if (!hasLyrics && Boolean(trackTitle)) return 'instrumental';
  if (hasLyrics && activeLineIndex === -1) return 'waiting';
  return 'none';
}

/**
 * Displays a 60fps audio-reactive anticipation music icon before vocal entry
 * across all themes, and a responsive harmonic resonance visualizer for pure
 * instrumental tracks (piano, classical, ambient, beats) without lyrics.
 */
export function VocalAnticipationCue({
  mode,
  hasLyrics,
  activeLineIndex,
  firstLineTimeMs,
  trackTitle,
}: VocalAnticipationCueProps) {
  const prefersReducedMotion = useReducedMotion();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isHiddenWorldsEnabled = usePlayerStore((s) => s.isHiddenWorldsEnabled);
  const canUseHiddenWorlds = useAccountFeatureAccess('hiddenWorlds');
  const isOverworldIntro = usePlayerStore(
    (s) => mode === 'overworld' && hasLyrics && activeLineIndex === -1 && s.currentTimeMs < 3500
  );

  // When Hidden Worlds is active for an entitled account, every theme presents its own bespoke
  // instrumental scene instead of a shared generic "VOCALS INCOMING" or equalizer overlay.
  const cueKind = resolveVocalCueMode(hasLyrics, activeLineIndex, trackTitle);
  const isInstrumental = cueKind === 'instrumental';
  const isWaitingForVocals = cueKind === 'waiting';
  const visible =
    !(isHiddenWorldsEnabled && canUseHiddenWorlds) && cueKind !== 'none' && !isOverworldIntro;

  const accent = THEME_ACCENTS[mode] || '#E5E7EB';
  const iconWrapRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const progressRef = useRef<HTMLDivElement | null>(null);

  const barProfile = useMemo(
    () =>
      Array.from({ length: BAR_COUNT }, (_, i) => {
        // Symmetric bell profile resembling piano hammers / orchestral envelope
        const norm = Math.abs(i - (BAR_COUNT - 1) / 2) / ((BAR_COUNT - 1) / 2);
        return 0.35 + (1 - norm * norm) * 0.65;
      }),
    []
  );

  useEffect(() => {
    if (!visible) return;
    let phase = 0;

    return getSharedFrameBus().subscribe((snap) => {
      if (prefersReducedMotion) return;
      phase += 0.045;
      const bass = snap.pulse?.bass ?? 0;
      const mid = snap.pulse?.mid ?? 0;
      const treble = snap.pulse?.treble ?? 0;
      const overall = snap.pulse?.overall ?? 0;
      const energy = snap.isPlaying ? Math.max(0.08, overall) : 0.04;

      if (iconWrapRef.current) {
        const beatScale = 1 + Math.sin(phase * 1.4) * 0.04 + bass * 0.14;
        iconWrapRef.current.style.transform = `scale(${beatScale.toFixed(3)})`;
      }
      if (ringRef.current) {
        const ringScale = 1 + Math.sin(phase * 0.9) * 0.08 + energy * 0.32;
        const ringOpacity = Math.min(0.7, 0.18 + energy * 0.45);
        ringRef.current.style.transform = `scale(${ringScale.toFixed(3)})`;
        ringRef.current.style.opacity = ringOpacity.toFixed(3);
      }

      if (isInstrumental) {
        for (let i = 0; i < BAR_COUNT; i++) {
          const el = barRefs.current[i];
          if (!el) continue;
          const band = i < 5 ? bass : i < 11 ? mid : treble;
          const wave = Math.sin(phase * 1.8 + i * 0.55) * 0.5 + 0.5;
          const amp = (snap.isPlaying ? band * 0.85 + wave * 0.35 : wave * 0.22) * barProfile[i];
          const hScale = Math.max(0.14, Math.min(1.0, amp));
          el.style.transform = `scaleY(${hScale.toFixed(3)})`;
          el.style.opacity = (0.35 + hScale * 0.65).toFixed(2);
        }
      }

      if (progressRef.current && isWaitingForVocals && firstLineTimeMs && firstLineTimeMs > 0) {
        const pct = Math.max(0, Math.min(100, (snap.timeMs / firstLineTimeMs) * 100));
        progressRef.current.style.width = `${pct.toFixed(1)}%`;
      }
    });
  }, [visible, isInstrumental, isWaitingForVocals, firstLineTimeMs, barProfile, prefersReducedMotion]);

  if (!visible) return null;

  const isSplitRight = mode === 'spotify-card-3d';

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-20 flex items-center justify-center select-none ${
        isSplitRight ? 'md:pl-[38%]' : ''
      }`}
      aria-live="off"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col items-center justify-center gap-4 px-6 text-center"
      >
        {/* Breathing Music Icon Orb */}
        <div className="relative flex items-center justify-center w-16 h-16">
          <div
            ref={ringRef}
            className="absolute inset-0 rounded-full border"
            style={{
              borderColor: `${accent}55`,
              boxShadow: `0 0 28px ${accent}33`,
            }}
          />
          <motion.div
            animate={
              prefersReducedMotion
                ? undefined
                : { scale: [1, 1.32, 1], opacity: [0.35, 0, 0.35] }
            }
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-1 rounded-full border"
            style={{ borderColor: `${accent}44` }}
          />
          <div
            ref={iconWrapRef}
            className="relative flex items-center justify-center w-11 h-11 rounded-full bg-black/70 border backdrop-blur-md"
            style={{
              borderColor: `${accent}40`,
              boxShadow: `0 0 20px ${accent}25`,
            }}
          >
            <Music size={18} style={{ color: accent }} className={isPlaying ? 'animate-pulse' : ''} />
          </div>
        </div>

        {isInstrumental ? (
          <>
            {/* Symmetric Harmonic / Piano Resonance Spectrum */}
            <div className="flex items-end justify-center gap-1 h-9 px-3 py-1.5 rounded-full bg-black/70 border border-white/10 backdrop-blur-md">
              {barProfile.map((_, idx) => (
                <span
                  key={idx}
                  ref={(el) => {
                    barRefs.current[idx] = el;
                  }}
                  className="w-1 h-6 rounded-full origin-bottom"
                  style={{
                    backgroundColor: accent,
                    transform: 'scaleY(0.25)',
                    opacity: 0.5,
                  }}
                />
              ))}
            </div>
            <p className="font-theme-meta text-[10px] tracking-[0.28em] uppercase text-white/60">
              Instrumental Resonance
            </p>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center gap-1.5">
              {[0, 1, 2].map((dot) => (
                <motion.span
                  key={dot}
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : { opacity: [0.25, 1, 0.25], y: [0, -2, 0] }
                  }
                  transition={{
                    duration: 1.4,
                    delay: dot * 0.22,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: accent }}
                />
              ))}
            </div>
            <span className="font-theme-meta text-[10px] tracking-[0.26em] uppercase text-white/55">
              Vocals Incoming
            </span>
            {Boolean(firstLineTimeMs && firstLineTimeMs > 0) && (
              <div className="w-28 h-[2px] rounded-full bg-white/10 overflow-hidden">
                <div
                  ref={progressRef}
                  className="h-full rounded-full transition-[width] duration-150"
                  style={{ width: '0%', backgroundColor: accent }}
                />
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
