'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useLiteMode } from '@/lib/lightGraphics';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useThemeTransition } from '@/components/visualizer/ThemeTransitionOrchestrator';
import wallPlate from './plates/egypt-wall.jpg';
import floorPlate from './plates/egypt-floor.jpg';
import { toEgyptianHieroglyphs } from './egyptGlyphs';
import styles from './EgyptTheme.module.css';

const WALL_SRC = typeof wallPlate === 'string' ? wallPlate : wallPlate.src;
const FLOOR_SRC = typeof floorPlate === 'string' ? floorPlate : floorPlate.src;

interface DustSpec {
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
  opacity: number;
}

const DUST_MOTES: readonly DustSpec[] = [
  { left: '14%', top: '34%', size: 2, delay: '0s', duration: '17s', opacity: 0.42 },
  { left: '22%', top: '58%', size: 1.5, delay: '-4s', duration: '21s', opacity: 0.34 },
  { left: '29%', top: '26%', size: 2.5, delay: '-9s', duration: '19s', opacity: 0.5 },
  { left: '36%', top: '46%', size: 1.5, delay: '-2s', duration: '16s', opacity: 0.36 },
  { left: '41%', top: '68%', size: 2, delay: '-11s', duration: '23s', opacity: 0.4 },
  { left: '47%', top: '31%', size: 1.5, delay: '-6s', duration: '18s', opacity: 0.46 },
  { left: '53%', top: '52%', size: 2.5, delay: '-13s', duration: '20s', opacity: 0.38 },
  { left: '58%', top: '23%', size: 1.5, delay: '-3s', duration: '22s', opacity: 0.32 },
  { left: '63%', top: '62%', size: 2, delay: '-8s', duration: '17s', opacity: 0.44 },
  { left: '69%', top: '39%', size: 1.5, delay: '-14s', duration: '24s', opacity: 0.35 },
  { left: '74%', top: '55%', size: 2, delay: '-5s', duration: '19s', opacity: 0.42 },
  { left: '79%', top: '28%', size: 1.5, delay: '-10s', duration: '21s', opacity: 0.3 },
  { left: '33%', top: '76%', size: 2, delay: '-7s', duration: '22s', opacity: 0.28 },
  { left: '66%', top: '73%', size: 1.5, delay: '-1s', duration: '18s', opacity: 0.3 },
];

function computeLineFontSize(text: string, wordCount: number): string {
  const len = text.length;
  if (len >= 56 || wordCount >= 12) return 'clamp(1.35rem, 3.1vw, 2.55rem)';
  if (len >= 38 || wordCount >= 8) return 'clamp(1.6rem, 3.9vw, 3.25rem)';
  if (len >= 22 || wordCount >= 5) return 'clamp(1.9rem, 4.9vw, 4.1rem)';
  return 'clamp(2.3rem, 6.2vw, 5.1rem)';
}

export function EgyptTheme() {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const transition = useThemeTransition();

  const track = transition.displayedTrack || currentTrack;
  const coverUrl = track.albumArt || currentTrack.albumArt || '';

  const [brokenCover, setBrokenCover] = useState(false);
  useEffect(() => {
    setBrokenCover(false);
  }, [coverUrl]);
  const showCover = Boolean(coverUrl) && !brokenCover;

  const prefersReducedMotion = useReducedMotion() ?? false;
  const lite = useLiteMode();
  const calm = prefersReducedMotion || lite;

  const activeLine =
    activeLineIndex >= 0 && activeLineIndex < storeLyrics.length ? storeLyrics[activeLineIndex] : null;

  const activeText = useMemo(() => {
    if (activeLine?.text?.trim()) return activeLine.text.trim();
    return (track.title || 'GATEKEEP.').trim();
  }, [activeLine, track.title]);

  const wordTimings = useMemo(() => {
    if (!activeLine) return [];
    const nextTime = storeLyrics[activeLineIndex + 1]?.timeMs;
    return computeLineWordTimings(activeLine, nextTime, durationMs);
  }, [activeLine, activeLineIndex, storeLyrics, durationMs]);

  const displayWords = useMemo(() => {
    if (wordTimings.length > 0) return wordTimings.map((w) => w.text);
    return activeText.split(/\s+/).filter(Boolean);
  }, [wordTimings, activeText]);

  const glyphSubtext = useMemo(() => toEgyptianHieroglyphs(activeText, 12), [activeText]);
  const lineFontSize = useMemo(
    () => computeLineFontSize(activeText, displayWords.length),
    [activeText, displayWords.length]
  );

  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const ruleRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const timingsRef = useRef(wordTimings);
  timingsRef.current = wordTimings;

  // Reset per-word highlight classes cleanly when the active line changes.
  useEffect(() => {
    const count = displayWords.length;
    wordRefs.current.length = count;
    ruleRefs.current.length = count;
    for (let i = 0; i < count; i++) {
      const w = wordRefs.current[i];
      const r = ruleRefs.current[i];
      if (w) {
        w.classList.remove(styles.wordActive, styles.wordPast);
      }
      if (r) {
        r.style.opacity = '0';
        r.style.transform = 'scaleX(0)';
      }
    }
  }, [activeLineIndex, activeText, displayWords.length]);

  // 60 FPS FrameBus word-rule progression with zero React re-renders.
  useThemeLifecycle({
    onFrame: (snapshot) => {
      const timings = timingsRef.current;
      if (!timings.length) return;
      const sync = resolveWordSyncState(timings, snapshot.timeMs);

      for (let i = 0; i < timings.length; i++) {
        const w = wordRefs.current[i];
        const r = ruleRefs.current[i];
        const isPast = !sync.isWaitingForVocal && i < sync.activeWordIndex;
        const isActive = !sync.isWaitingForVocal && i === sync.activeWordIndex;

        if (w) {
          w.classList.toggle(styles.wordPast, isPast);
          w.classList.toggle(styles.wordActive, isActive);
        }
        if (r) {
          if (isActive) {
            const p = Math.max(0.06, Math.min(1, sync.wordProgress));
            r.style.opacity = '1';
            r.style.transform = `scaleX(${p.toFixed(4)})`;
          } else if (isPast) {
            r.style.opacity = '0.28';
            r.style.transform = 'scaleX(1)';
          } else {
            r.style.opacity = '0';
            r.style.transform = 'scaleX(0)';
          }
        }
      }
    },
  });

  const metaParts = [track.title, track.artist].filter(Boolean);

  return (
    <div className={styles.stage} data-owner-theme="egypt">
      <div
        className={styles.wallLayer}
        style={{
          backgroundImage: `url(${WALL_SRC})`,
          animation: calm ? 'none' : undefined,
        }}
        aria-hidden="true"
      />

      {showCover ? (
        <div className={styles.coverFresco} aria-hidden="true">
          <img
            src={coverUrl}
            alt=""
            className={styles.coverFrescoImg}
            decoding="async"
            onError={() => setBrokenCover(true)}
          />
        </div>
      ) : null}

      <div
        className={styles.floorLayer}
        style={{ backgroundImage: `url(${FLOOR_SRC})` }}
        aria-hidden="true"
      />

      <div
        className={styles.sunShaft}
        style={calm ? { animation: 'none', opacity: 0.72 } : undefined}
        aria-hidden="true"
      />

      <div className={styles.vignette} aria-hidden="true" />

      {!calm ? (
        <div className={styles.dustLayer} aria-hidden="true">
          {DUST_MOTES.map((mote, i) => (
            <span
              key={i}
              className={styles.dustMote}
              style={{
                left: mote.left,
                top: mote.top,
                width: `${mote.size}px`,
                height: `${mote.size}px`,
                animationDelay: mote.delay,
                animationDuration: mote.duration,
                opacity: mote.opacity,
              }}
            />
          ))}
        </div>
      ) : null}

      {!isHudVisible ? (
        <div className={styles.monogram} aria-hidden="true">
          GATEKEEP.
        </div>
      ) : null}

      <main className={styles.centerStack}>
        {showCover ? (
          <div className={styles.coverRelic}>
            <img
              src={coverUrl}
              alt={track.title ? `${track.title} cover art` : ''}
              className={styles.coverRelicImg}
              decoding="async"
              onError={() => setBrokenCover(true)}
            />
            <span className={styles.coverRelicSheen} aria-hidden="true" />
          </div>
        ) : null}

        <p
          key={`${track.id}:${activeLineIndex}`}
          className={styles.lyricLine}
          dir="auto"
          style={{ fontSize: lineFontSize }}
        >
          {displayWords.map((word, idx) => (
            <span
              key={`${idx}-${word}`}
              ref={(el) => {
                wordRefs.current[idx] = el;
              }}
              className={styles.wordWrap}
            >
              {word}
              <span
                ref={(el) => {
                  ruleRefs.current[idx] = el;
                }}
                className={styles.wordRule}
                aria-hidden="true"
              />
            </span>
          ))}
        </p>

        <p
          key={`glyph:${track.id}:${activeLineIndex}`}
          className={styles.glyphSubtext}
          aria-hidden="true"
        >
          {glyphSubtext}
        </p>
      </main>

      {!isHudVisible && metaParts.length > 0 ? (
        <div className={styles.metaCaption} aria-hidden="true">
          {metaParts.join(' · ')}
        </div>
      ) : null}
    </div>
  );
}
