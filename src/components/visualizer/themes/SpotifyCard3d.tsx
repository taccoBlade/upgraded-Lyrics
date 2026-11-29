'use client';
import { useCoverDissolve } from '@/components/visualizer/useCoverDissolve';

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
import { useHiddenWorld } from '@/hooks/useHiddenWorld';
import { clamp01, easeInOutSine, smoothstep } from '@/engine/hiddenWorlds';

export function SpotifyCard3d({ lyrics: supplied, className = '' }: VisualizerThemeProps) {
  const stored = usePlayerStore((s) => s.lyrics);
  const index = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const { displayedTrack } = useThemeTransition();
  const track = displayedTrack || currentTrack;
  const cover = useCoverDissolve(track.albumArt);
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
  const { scene: hwScene, isHiddenWorldActive } = useHiddenWorld('spotify-card-3d', lyrics, roomRef);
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

  // Observational camera depth & soft foil reflection across "The Space After a Thought"
  const euphonicaObs = useMemo(() => {
    if (!isHiddenWorldActive) return null;
    const sec = hwScene.elapsedMs / 1000;
    const handoff = hwScene.phase === 'handoff' ? easeInOutSine(hwScene.handoffProgress) : 0;
    const isReduced = hwScene.reducedMotion;

    // Gentle interrupted-thought fade on entry (0..1.7s)
    const entryThoughtOpacity =
      hwScene.hasPrecedingLyric && sec < 1.8 ? (1 - smoothstep(0.15, 1.65, sec)) * 0.55 * (1 - handoff) : 0;

    // Quiet observational shots: hold on sleeve, subtle zoom into grooves, widen room, return
    let targetScale = 1.0;
    let targetTx = 0;
    let targetTy = 0;
    if (!isReduced) {
      if (hwScene.mode === 'GAP') {
        const devT = smoothstep(1.2, 6.5, sec) * (1 - smoothstep(6.5, 11.5, sec) * 0.35);
        targetScale = 1.0 + devT * 0.045;
        targetTx = devT * 1.4;
      } else {
        if (hwScene.chapter === 1) {
          targetScale = 1.05;
          targetTx = 1.8;
          targetTy = -0.8;
        } else if (hwScene.chapter === 2) {
          targetScale = 0.96;
          targetTx = -1.2;
          targetTy = 0.8;
        }
      }
      targetScale = targetScale + (1.0 - targetScale) * handoff;
      targetTx = targetTx * (1 - handoff);
      targetTy = targetTy * (1 - handoff);
    }

    // Soft reflected highlight sweeping quietly across the sleeve surface
    const sheenX = -65 + ((sec * 18) % 165);
    const sheenOpacity = (1 - handoff) * 0.34;
    const spotlightTilt = isReduced ? 0 : Math.sin(sec * 0.28) * 4.5 * (1 - handoff);

    return {
      entryThoughtOpacity,
      sleeveTransform: `translate3d(${targetTx.toFixed(2)}%, ${targetTy.toFixed(2)}%, 0) scale(${targetScale.toFixed(4)})`,
      sheenX,
      sheenOpacity,
      spotlightTilt,
    };
  }, [isHiddenWorldActive, hwScene]);

  return <div ref={roomRef} className={`${styles.room} fixed inset-0 overflow-hidden text-white ${className}`} data-playing={playing} style={{
    '--foil': accent,
    '--pearl': light,
    '--art-base': base,
    '--art-accent': accent,
    '--art-light': light,
    '--spotlight-angle': `${(daily.spotlightAngleDeg + (euphonicaObs?.spotlightTilt ?? 0)).toFixed(2)}deg`,
  } as React.CSSProperties}>
    <div aria-hidden="true" className={styles.spotlight} />
    <div
      className="absolute inset-x-5 bottom-28 top-20 mx-auto flex max-w-7xl flex-col items-center justify-center gap-6 md:inset-x-12 md:bottom-32 md:top-24 md:flex-row md:gap-[11%] transition-transform duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]"
      style={{
        perspective: '1200px',
        transform: euphonicaObs?.sleeveTransform ?? 'none',
      }}
    >
      <div className="relative aspect-square w-[min(48vw,26vh,230px)] shrink-0 md:w-[min(31vw,52vh,410px)]">
        <div aria-hidden="true" className={styles.pool} />
        <div
          aria-hidden="true"
          className={`${styles.record} transition-transform duration-700 ease-out`}
          style={
            isHiddenWorldActive
              ? { transform: 'translateX(calc(12% + var(--hw-osc, 0.5) * 10%))' }
              : undefined
          }
        >
          <div className={styles.grooves} />
        </div>
        <div aria-hidden="true" className={`${amber.light} ${styles.sleeveHalo}`} />
        <div aria-hidden="true" className={`${amber.light} ${styles.sleeveRim}`} />
        <AnimatePresence mode="wait"><motion.div key={cover.key || 'empty'} initial={{ opacity: 0, rotateY: reduced ? 0 : -20 }} animate={{ opacity: 1, rotateY: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0.1 : 0.55 }} className="absolute inset-0 overflow-hidden rounded-md border border-white/25 bg-[#171820] shadow-[0_30px_80px_rgba(0,0,0,.7)]" style={{ transformStyle: 'preserve-3d' }}>
          {track.albumArt && <><img src={cover.source} alt={track.album || track.title} className="h-full w-full object-cover" />
          {cover.overlay("h-full w-full object-cover")}</>}
          <div aria-hidden="true" className={styles.edge} />
          {isHiddenWorldActive && euphonicaObs && !reduced && (
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none mix-blend-screen"
              style={{
                opacity: Math.max(0.28, euphonicaObs.sheenOpacity),
                background: 'linear-gradient(112deg, transparent 34%, rgba(255,255,255,0.52) 48%, transparent 62%)',
                transform: 'translateX(var(--hw-sheen-pct, -60%))',
              }}
            />
          )}
          {!isHiddenWorldActive && line && <div aria-hidden="true" key={line.timeMs} className={styles.glint} />}
        </motion.div></AnimatePresence>
      </div>
      <div className="relative min-w-0 max-w-2xl text-center md:flex-1 md:text-left">
        {isHiddenWorldActive && euphonicaObs ? (
          <div className="flex flex-col items-center md:items-start gap-3">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.26em] text-white/65">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
              <span>EUPHONIA · {hwScene.mode === 'GAP' ? 'INSTRUMENTAL BREAK' : 'LISTENING ROOM'}</span>
            </div>

            {hwScene.previousLyric && euphonicaObs.entryThoughtOpacity > 0.01 ? (
              <p
                className="text-balance text-[clamp(1.25rem,3vw,2.6rem)] font-semibold leading-[1.24] tracking-tight text-white/65 transition-opacity duration-300"
                style={{ opacity: euphonicaObs.entryThoughtOpacity }}
              >
                (<MultilingualText text={hwScene.previousLyric.text} mode="spotify-card-3d" />)
              </p>
            ) : (
              <p className="text-balance text-[clamp(1.15rem,2.4vw,2rem)] font-medium tracking-tight text-white/75">
                {track.title || 'Instrumental'}
              </p>
            )}

            <div className="w-40 md:w-56 h-[1.5px] bg-white/12 overflow-hidden rounded-full mt-1">
              <div
                className="h-full rounded-full"
                style={{
                  backgroundColor: accent,
                  width: 'calc(var(--hw-progress, 0) * 100%)',
                }}
              />
            </div>
          </div>
        ) : (
          <>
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
          </>
        )}
      </div>
    </div>
  </div>;
}
export default SpotifyCard3d;
