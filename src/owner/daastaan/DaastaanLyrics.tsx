'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import type { LyricLine } from '@/lib/lrclib';
import { resolveDaastaanScriptMetrics, splitSafeLyricWords } from './daastaanModel';
import styles from './DaastaanTheme.module.css';

export interface DaastaanLyricsProps {
  lyrics: readonly LyricLine[];
  activeLineIndex: number;
  durationMs: number;
  outgoingDissolveText: string;
  outgoingDissolveRef?: React.RefObject<HTMLDivElement | null>;
  isInstrumentalHidden: boolean;
  isMehfil: boolean;
}

/**
 * Editorial high-contrast serif & shaped Devanagari / Gurmukhi / Nastaliq Urdu renderer.
 * Never alters lyric timestamps, never splits complex grapheme clusters, and animates
 * word-by-word gold-ink absorption directly via CSS custom properties on FrameBus ticks.
 */
export const DaastaanLyrics = React.memo(function DaastaanLyrics({
  lyrics,
  activeLineIndex,
  durationMs,
  outgoingDissolveText,
  outgoingDissolveRef,
  isInstrumentalHidden,
  isMehfil,
}: DaastaanLyricsProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const safeIdx = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? activeLineIndex : -1;
  const activeLine = safeIdx >= 0 ? lyrics[safeIdx] : null;
  const nextLine = safeIdx >= 0 && safeIdx + 1 < lyrics.length ? lyrics[safeIdx + 1] : null;
  const prevLine = safeIdx > 0 ? lyrics[safeIdx - 1] : null;

  const activeText = activeLine?.text?.trim() || '';
  const scriptMetrics = useMemo(() => resolveDaastaanScriptMetrics(activeText), [activeText]);
  const prevMetrics = useMemo(() => resolveDaastaanScriptMetrics(prevLine?.text || ''), [prevLine?.text]);
  const nextMetrics = useMemo(() => resolveDaastaanScriptMetrics(nextLine?.text || ''), [nextLine?.text]);
  const outMetrics = useMemo(() => resolveDaastaanScriptMetrics(outgoingDissolveText), [outgoingDissolveText]);

  const wordTimings = useMemo(() => {
    if (!activeLine) return [];
    return computeLineWordTimings(activeLine, nextLine?.timeMs, durationMs);
  }, [activeLine, nextLine?.timeMs, durationMs]);

  const displayWords = useMemo(() => {
    if (wordTimings.length > 0) return wordTimings.map((w) => w.text);
    return splitSafeLyricWords(activeText);
  }, [wordTimings, activeText]);

  // Trim stale detached DOM refs whenever line length shrinks
  wordRefs.current.length = displayWords.length;

  // Reset cached word DOM states if reduced-motion toggles mid-song
  useEffect(() => {
    for (let i = 0; i < wordRefs.current.length; i++) {
      const el = wordRefs.current[i];
      if (!el) continue;
      delete el.dataset.state;
      el.style.backgroundImage = '';
      el.style.color = '';
      el.style.opacity = '';
    }
  }, [prefersReducedMotion, safeIdx]);

  // 60 FPS word-level gold-ink absorption synced directly to authoritative playback clock
  useThemeLifecycle({
    onFrame: (snap) => {
      if (!activeLine || displayWords.length === 0 || wordTimings.length === 0) return;

      const syncOffsetMs = usePlayerStore.getState().syncOffsetMs || 0;
      const sync = resolveWordSyncState(wordTimings, snap.timeMs + syncOffsetMs);

      for (let i = 0; i < displayWords.length; i++) {
        const el = wordRefs.current[i];
        if (!el) continue;

        if (prefersReducedMotion) {
          const isLit = i <= sync.activeWordIndex;
          delete el.dataset.state;
          el.style.setProperty('--daastaan-ink', isLit ? '100%' : '0%');
          el.style.setProperty('--daastaan-wy', '0px');
          el.style.color = isLit ? '#E2BE7E' : 'rgba(237,228,211,0.62)';
          el.style.backgroundImage = 'none';
          el.style.opacity = isLit ? '1' : '0.88';
          continue;
        }

        if (i < sync.activeWordIndex) {
          if (el.dataset.state !== 'past') {
            el.dataset.state = 'past';
            el.style.setProperty('--daastaan-ink', '100%');
            el.style.setProperty('--daastaan-wy', '0px');
            el.style.backgroundImage = '';
            el.style.color = '#EDE4D3';
            el.style.opacity = '0.96';
          }
        } else if (i === sync.activeWordIndex) {
          const pct = Math.max(0, Math.min(100, sync.wordProgress * 100));
          const lift = -Math.sin(Math.min(1, sync.wordProgress) * Math.PI) * 1.6;
          el.dataset.state = 'active';
          el.style.color = 'transparent';
          el.style.opacity = '1';
          el.style.setProperty('--daastaan-ink', `${pct.toFixed(1)}%`);
          el.style.setProperty('--daastaan-wy', `${lift.toFixed(2)}px`);
          el.style.backgroundImage = '';
        } else if (el.dataset.state !== 'future') {
          el.dataset.state = 'future';
          el.style.setProperty('--daastaan-ink', '0%');
          el.style.setProperty('--daastaan-wy', '0px');
          el.style.backgroundImage = 'none';
          el.style.color = sync.activeWordIndex === -1
            ? 'rgba(237,228,211,0.78)'
            : 'rgba(237,228,211,0.62)';
          el.style.opacity = '0.90';
        }
      }
    },
  });

  const hideIncoming = isInstrumentalHidden || isMehfil || !activeLine;
  const lineClass = [
    styles.activeLine,
    scriptMetrics.isRTL ? styles.activeLineRtl : '',
    scriptMetrics.isIndic ? styles.activeLineIndic : '',
  ]
    .filter(Boolean)
    .join(' ');
  const wordClass = [
    styles.word,
    scriptMetrics.isRTL ? styles.wordRtl : '',
    scriptMetrics.isIndic ? styles.wordIndic : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={`${styles.lyricsStage} ${isMehfil ? styles.lyricsStageHidden : ''}`}
      aria-live="polite"
      aria-atomic="true"
    >
      {/* Active song lyrics fade independently so outgoing FLOW dissolves stay visible through intro gaps */}
      <div className={`${styles.incomingGroup} ${hideIncoming ? styles.incomingGroupHidden : ''}`}>
        {/* Previous softly dissolving line (yields cleanly to outgoing FLOW ghost dissolve so lines never collide) */}
        {prevLine?.text && (
          <p
            key={`prev-${safeIdx - 1}`}
            className={`${styles.prevLine} ${outgoingDissolveText ? styles.prevLineHidden : ''}`}
            dir={prevMetrics.isRTL ? 'rtl' : 'ltr'}
            style={{
              fontFamily: prevMetrics.fontFamily,
              lineHeight: prevMetrics.lineHeight,
              letterSpacing: prevMetrics.letterSpacing,
            }}
          >
            {prevLine.text}
          </p>
        )}

        {/* Active gold-ink illuminated line */}
        {activeLine && activeText && (
          <div key={`active-${safeIdx}`} className={styles.activeLineWrap}>
            <p
              className={lineClass}
              dir={scriptMetrics.isRTL ? 'rtl' : 'ltr'}
              style={{
                fontFamily: scriptMetrics.fontFamily,
                lineHeight: scriptMetrics.lineHeight,
                letterSpacing: scriptMetrics.letterSpacing,
              }}
            >
              {displayWords.map((word, idx) => (
                <span
                  key={`${safeIdx}-${idx}-${word}`}
                  ref={(el) => {
                    wordRefs.current[idx] = el;
                  }}
                  className={wordClass}
                >
                  {word}
                </span>
              ))}
            </p>

            {/* Subtle engraved brass ornamental hairline flourish */}
            <svg
              viewBox="0 0 220 14"
              className={styles.flourish}
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M8 7 L86 7 M134 7 L212 7"
                stroke="url(#daastaan-flourish-grad)"
                strokeWidth="0.9"
                strokeLinecap="round"
              />
              <path
                d="M110 2 L117 7 L110 12 L103 7 Z"
                stroke="rgba(226,190,126,0.72)"
                strokeWidth="0.9"
                fill="rgba(200,155,84,0.18)"
              />
              <circle cx="93" cy="7" r="1.4" fill="rgba(226,190,126,0.65)" />
              <circle cx="127" cy="7" r="1.4" fill="rgba(226,190,126,0.65)" />
              <defs>
                <linearGradient id="daastaan-flourish-grad" x1="0" y1="0" x2="220" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#C89B54" stopOpacity="0" />
                  <stop offset="35%" stopColor="#C89B54" stopOpacity="0.65" />
                  <stop offset="50%" stopColor="#F2D396" stopOpacity="0.9" />
                  <stop offset="65%" stopColor="#C89B54" stopOpacity="0.65" />
                  <stop offset="100%" stopColor="#C89B54" stopOpacity="0" />
                </linearGradient>
              </defs>
            </svg>
          </div>
        )}

        {/* Restrained upcoming line */}
        {nextLine?.text && (
          <p
            key={`next-${safeIdx + 1}`}
            className={styles.nextLine}
            dir={nextMetrics.isRTL ? 'rtl' : 'ltr'}
            style={{
              fontFamily: nextMetrics.fontFamily,
              lineHeight: nextMetrics.lineHeight,
              letterSpacing: nextMetrics.letterSpacing,
            }}
          >
            {nextLine.text}
          </p>
        )}
      </div>

      {/* Outgoing FLOW lyric dissolving smoothly into fine ink (full script shaping + RTL support) */}
      {outgoingDissolveText && (
        <div
          ref={outgoingDissolveRef}
          aria-hidden="true"
          dir={outMetrics.isRTL ? 'rtl' : 'ltr'}
          className={`${styles.outgoingDissolve} ${activeLine ? styles.outgoingDissolveOffset : ''}`}
          style={{
            fontFamily: outMetrics.fontFamily,
            lineHeight: outMetrics.lineHeight,
            letterSpacing: outMetrics.letterSpacing,
          }}
        >
          {outgoingDissolveText}
        </div>
      )}
    </div>
  );
});

export default DaastaanLyrics;
