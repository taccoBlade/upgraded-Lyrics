'use client';

import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { getDailyVariation } from '@/engine/director';
import { MultilingualText } from '@/lib/typographyEngine';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import amber from '../../AmberLight.module.css';
import { useCoverColors } from '@/hooks/useCoverColors';
import styles from './SpotifyCard3d.module.css';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { VisualizerThemeProps } from './ThemeRegistry';

export function SpotifyCard3d({ lyrics: supplied, className = '' }: VisualizerThemeProps) {
  const stored = usePlayerStore((s) => s.lyrics);
  const index = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const { displayedTrack } = useThemeTransition();
  const track = displayedTrack || currentTrack;
  const reduced = useReducedMotion();
  const playing = usePlayerStore((s) => s.isPlaying);
  const { base, accent, light } = useCoverColors(track.albumArt);
  const lyrics = supplied || stored;
  const line = lyrics[index];
  const previous = lyrics[index - 1];
  const next = lyrics[index + 1];
  const words = useMemo(() => line ? computeLineWordTimings(line, next?.timeMs, track.durationMs) : [], [line, next, track.durationMs]);
  // Milestone 10: 60 FPS FrameBus subscription for selective word sync + Director outro/drop
  const roomRef = useRef<HTMLDivElement | null>(null);
  const daily = useMemo(() => getDailyVariation('spotify-card-3d', track.id || 'default'), [track.id]);
  const [activeWord, setActiveWord] = useState(-1);
  useThemeLifecycle({
    onFrame: (snap) => {
      const nextIdx = resolveWordSyncState(words, snap.timeMs + usePlayerStore.getState().syncOffsetMs).activeWordIndex;
      setActiveWord((prev) => (prev !== nextIdx ? nextIdx : prev));
      const el = roomRef.current;
      if (el && snap.director) {
        el.style.setProperty('--outro-progress', snap.director.outroProgress.toFixed(3));
        el.style.setProperty('--drop-tension', snap.director.dropTension.toFixed(3));
        el.style.setProperty('--drop-release', snap.director.dropRelease.toFixed(3));
      }
    },
  });

  return <div ref={roomRef} className={`${styles.room} fixed inset-0 overflow-hidden text-white ${className}`} data-playing={playing} style={{
    '--foil': accent,
    '--pearl': light,
    '--art-base': base,
    '--art-accent': accent,
    '--art-light': light,
    '--spotlight-angle': `${daily.spotlightAngleDeg}deg`,
  } as React.CSSProperties}>
    <div aria-hidden="true" className={styles.spotlight} />
    <div className="absolute inset-x-5 bottom-28 top-20 mx-auto flex max-w-7xl flex-col items-center justify-center gap-6 md:inset-x-12 md:bottom-32 md:top-24 md:flex-row md:gap-[11%]" style={{ perspective: '1200px' }}>
      <div className="relative aspect-square w-[min(48vw,26vh,230px)] shrink-0 md:w-[min(31vw,52vh,410px)]">
        <div aria-hidden="true" className={styles.pool} />
        <div aria-hidden="true" className={styles.record}><div className={styles.grooves} /></div>
        <div aria-hidden="true" className={`${amber.light} ${styles.sleeveHalo}`} />
        <div aria-hidden="true" className={`${amber.light} ${styles.sleeveRim}`} />
        <AnimatePresence mode="wait"><motion.div key={track.albumArt || 'empty'} initial={{ opacity: 0, rotateY: reduced ? 0 : -20 }} animate={{ opacity: 1, rotateY: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0.1 : 0.55 }} className="absolute inset-0 overflow-hidden rounded-md border border-white/25 bg-[#171820] shadow-[0_30px_80px_rgba(0,0,0,.7)]" style={{ transformStyle: 'preserve-3d' }}>
          {track.albumArt && <img src={track.albumArt} alt={track.album || track.title} className="h-full w-full object-cover" />}
          <div aria-hidden="true" className={styles.edge} />
          {line && <div aria-hidden="true" key={line.timeMs} className={styles.glint} />}
        </motion.div></AnimatePresence>
      </div>
      <div className="relative min-w-0 max-w-2xl text-center md:flex-1 md:text-left">
        <div className="mb-3 flex items-center justify-center gap-2 font-mono text-[9px] uppercase tracking-[.25em] text-white/55 md:justify-start"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />{track.artist || 'GATEKEEP.'}</div>
        {previous && <p className="mb-3 line-clamp-2 text-sm text-white/40 sm:text-lg"><MultilingualText text={previous.text} mode="spotify-card-3d" /></p>}
        {line && (
          <div key={line.timeMs} className={`${styles.phrase} flex flex-wrap justify-center gap-x-[.22em] gap-y-1 text-balance text-[clamp(1.5rem,4vw,3.8rem)] font-bold leading-[1.18] tracking-tight md:justify-start`}>
            {words.map((word, i) => (
              <span key={word.id} className={styles.word} data-active={i === activeWord}>
                <MultilingualText text={word.text} mode="spotify-card-3d" />
                {i === activeWord && <span aria-hidden="true" className={styles.echo}>{word.text}</span>}
              </span>
            ))}
          </div>
        )}
        {next && <p className="mt-3 line-clamp-2 text-sm text-white/35 sm:text-lg"><MultilingualText text={next.text} mode="spotify-card-3d" /></p>}
      </div>
    </div>
  </div>;
}
export default SpotifyCard3d;
