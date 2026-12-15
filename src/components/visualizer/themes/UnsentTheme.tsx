'use client';

import { lightGraphics } from '@/lib/lightGraphics';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { getCurrentFlowVisualFrame, useThemeTransition } from '../ThemeTransitionOrchestrator';
import { FlowArtworkMorph } from '../flow/FlowArtworkMorph';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { MultilingualText } from '@/lib/typographyEngine';
import type { VisualizerThemeProps } from './ThemeRegistry';
import styles from './UnsentTheme.module.css';
import {
  buildUnsentConversation,
  resolveUnsentEntranceTiming,
  resolveUnsentTimelineState,
  type UnsentSide,
  type UnsentTimelineState,
} from './unsentConversation';

const BUBBLE_FONT =
  '"SF Pro", -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", var(--font-sans), "Inter", "Noto Sans Devanagari", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Sans Gurmukhi", "Noto Sans Arabic", "Noto Sans JP", "Noto Sans KR", "Noto Sans SC", "Noto Sans TC", "Noto Sans Thai", sans-serif';

const ANALOG_GRAIN_DATA_URI =
  'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 160 160\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'g\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.82\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23g)\' opacity=\'0.9\'/%3E%3C/svg%3E")';

const EMPTY_STATE: UnsentTimelineState = {
  activeIndex: -1,
  visibleStartIndex: 0,
  visibleMessages: [],
  typingSide: null,
  activeReceipt: null,
};

function formatClock(msEpoch: number): string {
  try {
    return new Date(msEpoch).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function lerpexp(current: number, target: number, speed: number, dtSec: number): number {
  const alpha = 1 - Math.exp(-speed * dtSec);
  return current + (target - current) * alpha;
}

function resolveCornerClass(
  side: UnsentSide,
  isGroupStart: boolean,
  isGroupEnd: boolean
): string {
  if (side === 'outgoing') {
    if (isGroupStart && isGroupEnd) return styles.cornerOutSolo;
    if (isGroupStart) return styles.cornerOutStart;
    if (isGroupEnd) return styles.cornerOutEnd;
    return styles.cornerOutMid;
  }
  if (isGroupStart && isGroupEnd) return styles.cornerInSolo;
  if (isGroupStart) return styles.cornerInStart;
  if (isGroupEnd) return styles.cornerInEnd;
  return styles.cornerInMid;
}

function BubbleTail({ side, color }: { side: UnsentSide; color: string }) {
  return (
    <svg
      width="11"
      height="14"
      viewBox="0 0 11 14"
      aria-hidden="true"
      className={`pointer-events-none absolute bottom-0 ${
        side === 'outgoing' ? '-right-[5px]' : '-left-[5px] -scale-x-100'
      }`}
    >
      <path d="M1 0 C1 6.5 4.8 11 11 13.2 C5.2 14 1 12.2 0 8.5 L0 0 Z" fill={color} />
    </svg>
  );
}

/**
 * UNSENT. — Intimate late-night conversational visualizer.
 * Transforms synced lyrics into asymmetric grouped messages set against an
 * atmospheric 2 AM midnight canvas with pacing-aware arrivals, typing bubbles,
 * and effortless desktop/portrait compositions.
 */
export function UnsentTheme({
  lyrics: propLyrics,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const light = lightGraphics();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const lyrics = propLyrics || storeLyrics;

  const trackKey = `${activeTrack.id}|${lyrics.length}|${lyrics[0]?.timeMs ?? -1}`;
  const conversation = useMemo(
    () => buildUnsentConversation(lyrics, durationMs, activeTrack.id || activeTrack.title || 'unsent'),
    [lyrics, durationMs, activeTrack.id, activeTrack.title]
  );

  const [songStartEpochMs, setSongStartEpochMs] = useState<number | null>(null);
  useEffect(() => {
    setSongStartEpochMs(Date.now());
  }, [trackKey]);

  const [timelineState, setTimelineState] = useState<UnsentTimelineState>(() =>
    resolveUnsentTimelineState(conversation, usePlayerStore.getState().currentTimeMs, durationMs)
  );
  const [isPaused, setIsPaused] = useState(() => !usePlayerStore.getState().isPlaying);
  const skipEntranceRef = useRef(false);

  useEffect(() => {
    const pos = usePlayerStore.getState().currentTimeMs;
    skipEntranceRef.current = true;
    setTimelineState(resolveUnsentTimelineState(conversation, pos, durationMs));
  }, [conversation, durationMs]);

  const activeMsg =
    timelineState.activeIndex >= 0 ? conversation[timelineState.activeIndex] : undefined;
  const activeNextMsg =
    timelineState.activeIndex >= 0 && timelineState.activeIndex + 1 < conversation.length
      ? conversation[timelineState.activeIndex + 1]
      : undefined;

  const activeWords = useMemo(() => {
    if (!activeMsg || !activeMsg.hasWordTimings || prefersReducedMotion) return [];
    const srcLine = lyrics[activeMsg.lineIndex];
    if (!srcLine) return [];
    return computeLineWordTimings(srcLine, activeNextMsg?.timeMs, durationMs);
  }, [activeMsg, activeNextMsg, lyrics, durationMs, prefersReducedMotion]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const ambientGlowRef = useRef<HTMLDivElement | null>(null);
  const activeWordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const scrollYRef = useRef(0);
  const prevThreadHeightRef = useRef(0);
  const lastTimeMsRef = useRef(Number.NaN);
  const lastTrackKeyRef = useRef('');
  const stateKeyRef = useRef('');
  const pausedRef = useRef(isPaused);

  useEffect(() => {
    skipEntranceRef.current = false;
  }, [timelineState]);

  const palette = activeTrack.palette || ['#05060B', '#172554', '#0B63F6', '#E4E4E7'];

  useThemeLifecycle({
    onFrame: (snap) => {
      const trackChanged = lastTrackKeyRef.current !== trackKey;
      const scrubbed =
        Number.isFinite(lastTimeMsRef.current) &&
        Math.abs(snap.timeMs - lastTimeMsRef.current) > 450;
      const shouldSnap = trackChanged || scrubbed || !Number.isFinite(lastTimeMsRef.current);

      if (trackChanged) {
        lastTrackKeyRef.current = trackKey;
        scrollYRef.current = 0;
        prevThreadHeightRef.current = 0;
        stateKeyRef.current = '';
      }
      lastTimeMsRef.current = snap.timeMs;

      const nextPaused = !snap.isPlaying;
      if (pausedRef.current !== nextPaused) {
        pausedRef.current = nextPaused;
        setIsPaused(nextPaused);
      }

      const dtSec = Math.min(0.05, Math.max(0.001, (snap.deltaTimeMs || 16.67) / 1000));
      const pulse = (snap.pulse?.overall ?? 0) * 0.5 + (snap.pulse?.bass ?? 0) * 0.5;

      // 1. Reconcile discrete message/typing/receipt transitions cleanly
      const next = resolveUnsentTimelineState(conversation, snap.timeMs, durationMs);
      const nextKey = `${next.activeIndex}|${next.typingSide ?? 'none'}|${next.activeReceipt?.lineIndex ?? -1}:${next.activeReceipt?.label ?? 'none'}`;
      if (stateKeyRef.current !== nextKey) {
        stateKeyRef.current = nextKey;
        skipEntranceRef.current = shouldSnap;
        setTimelineState(next);
      }

      // 2. Smooth bottom-anchored entrance glide (never shifts container by -overflow so latest stays fixed)
      const inner = threadRef.current;
      if (inner) {
        const curH = inner.scrollHeight;
        if (shouldSnap || prefersReducedMotion) {
          scrollYRef.current = 0;
        } else if (prevThreadHeightRef.current > 0 && curH > prevThreadHeightRef.current) {
          const deltaH = Math.min(140, curH - prevThreadHeightRef.current);
          scrollYRef.current = Math.min(140, scrollYRef.current + deltaH);
        } else if (!nextPaused && scrollYRef.current > 0.25) {
          scrollYRef.current = lerpexp(scrollYRef.current, 0, 12, dtSec);
        } else if (!nextPaused && scrollYRef.current <= 0.25) {
          scrollYRef.current = 0;
        }
        prevThreadHeightRef.current = curH;
        inner.style.transform =
          scrollYRef.current > 0.25 ? `translate3d(0, ${scrollYRef.current.toFixed(2)}px, 0)` : 'translate3d(0, 0, 0)';
      }

      // 3. Natural word-by-word illumination (subtle crisp focus without half-blank karaoke look)
      if (activeWords.length > 0 && activeWordRefs.current.length > 0) {
        const wordState = resolveWordSyncState(activeWords, snap.timeMs);
        for (let i = 0; i < activeWords.length; i++) {
          const span = activeWordRefs.current[i];
          if (!span) continue;
          const isReached = wordState.activeWordIndex >= i;
          const current = String(wordState.activeWordIndex === i);
          if (span.dataset.lyricWord !== current) span.dataset.lyricWord = current;
          span.style.opacity = isReached ? '1' : '0.74';
        }
      }

      // 4. Restrained atmospheric room glow & ACT I-III thread chapter handoff
      if (!light && ambientGlowRef.current && !prefersReducedMotion && !nextPaused) {
        ambientGlowRef.current.style.opacity = (0.22 + pulse * 0.08).toFixed(3);
      }
      const flowFrame = getCurrentFlowVisualFrame();
      if (viewportRef.current && flowFrame.activeThemeId === 'unsent') {
        if (flowFrame.isActive) {
          const midDip = flowFrame.phase === 'blending' ? Math.sin(flowFrame.blend * Math.PI) * 0.68 : 0;
          const fadeOp = Math.max(0.18, 1 - flowFrame.depart * 0.16 - midDip + flowFrame.arrive * 0.16);
          viewportRef.current.style.opacity = fadeOp.toFixed(3);
          viewportRef.current.style.transform = `translate3d(0, ${(-flowFrame.depart * 6 - (flowFrame.phase === 'blending' ? flowFrame.blend * 16 : 0)).toFixed(1)}px, 0)`;
        } else {
          viewportRef.current.style.opacity = '1';
          viewportRef.current.style.transform = '';
        }
      }
    },
  });

  const { visibleMessages, activeIndex, typingSide, activeReceipt } =
    timelineState ?? EMPTY_STATE;
  const effectiveTypingSide =
    typingSide ??
    (transition.flowVisual.phase === 'departing' ||
    (transition.flowVisual.phase === 'blending' && transition.flowVisual.blendProgress < 0.55)
      ? 'incoming'
      : null);

  const startClockLabel = songStartEpochMs !== null ? formatClock(songStartEpochMs) : '';

  return (
    <div
      className={`${styles.root} ${isPaused ? styles.paused : ''} ${className}`}
      style={{ fontFamily: BUBBLE_FONT }}
    >
      {/* Restrained midnight atmosphere + fine analog grain + gentle edge vignette */}
      <div
        ref={ambientGlowRef}
        aria-hidden="true"
        className={styles.ambient}
        style={{
          opacity: 0.22,
          background: `radial-gradient(ellipse 68% 54% at 50% 54%, rgba(18, 42, 92, 0.34) 0%, ${palette[1]}18 46%, transparent 78%)`,
        }}
      />
      {!light && <div aria-hidden="true" className={styles.grain} style={{ backgroundImage: ANALOG_GRAIN_DATA_URI }} />}
      <div aria-hidden="true" className={styles.vignette} />

      {/* Responsive Desktop Column / Dedicated Portrait Stage */}
      <div className={styles.stage}>
        {/* Pinned Conversational Track Identity Header */}
        {(Boolean(activeTrack?.albumArt) || Boolean(activeTrack?.title)) && (
          <div className={styles.headerCard} style={{ fontFamily: BUBBLE_FONT }}>
            {(Boolean(activeTrack?.albumArt) || Boolean(transition.flowVisual.incomingAlbumArt)) && (
              <div className={styles.avatarWrap}>
                <FlowArtworkMorph
                  mode="unsent"
                  className="w-full h-full"
                  imgClassName={styles.avatarImg}
                  alt={activeTrack.title || 'Album cover'}
                />
              </div>
            )}
            {Boolean(activeTrack?.title) && (
              <div className={styles.songTitle}>
                <MultilingualText text={activeTrack.title} />
              </div>
            )}
            {Boolean(activeTrack?.artist) && (
              <div className={styles.songArtist}>
                <MultilingualText text={activeTrack.artist} />
              </div>
            )}
            <div className={styles.songSubtitle}>
              {transition.flowVisual.phase === 'departing' || transition.flowVisual.phase === 'blending'
                ? 'Next chapter arriving'
                : 'A conversation through music'}
            </div>
          </div>
        )}

        <div ref={viewportRef} className={styles.viewport}>
          <div ref={threadRef} className={styles.thread}>
            {Boolean(startClockLabel) && (
              <div className={styles.timestampRow}>
                <span className={styles.timestampText}>{startClockLabel}</span>
              </div>
            )}

            <AnimatePresence initial={false}>
              {visibleMessages.map((msg) => {
                const age = Math.max(0, activeIndex - msg.lineIndex);
                const isActive = age === 0;
                const isOutgoing = msg.side === 'outgoing';
                const isChorus = isActive && msg.emotionalIntensity >= 0.45;

                // Readable visual hierarchy: recent messages preserve 82–96% visibility; older history softens smoothly
                const targetOpacity =
                  age === 0
                    ? 1
                    : age <= 2
                      ? 0.94 - (age - 1) * 0.04
                      : age <= 5
                        ? 0.88 - (age - 3) * 0.03
                        : Math.max(0.46, 0.78 - (age - 6) * 0.05);

                const cornerClass = resolveCornerClass(msg.side, msg.isGroupStart, msg.isGroupEnd);
                const tailColor = isOutgoing
                  ? isChorus
                    ? '#1672ff'
                    : '#0b63f6'
                  : '#21242c';

                const timing = resolveUnsentEntranceTiming(msg.paceMs);
                const immediate = prefersReducedMotion || skipEntranceRef.current;
                const showReceiptHere =
                  activeReceipt && activeReceipt.lineIndex === msg.lineIndex;
                const sectionClockLabel =
                  msg.isTimeSeparatorBefore && songStartEpochMs !== null
                    ? formatClock(songStartEpochMs + msg.timeMs)
                    : '';

                return (
                  <React.Fragment key={msg.id}>
                    {Boolean(sectionClockLabel) && (
                      <div className={styles.timestampRow}>
                        <span className={styles.timestampText}>{sectionClockLabel}</span>
                      </div>
                    )}

                    <motion.div
                      initial={immediate ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: targetOpacity, y: 0 }}
                      exit={{ opacity: 0, transition: { duration: 0.14 } }}
                      transition={
                        immediate
                          ? { duration: 0.06 }
                          : {
                              type: 'spring',
                              stiffness: timing.stiffness,
                              damping: timing.damping,
                              mass: timing.mass,
                            }
                      }
                      className={`${styles.row} ${
                        isOutgoing ? styles.rowOutgoing : styles.rowIncoming
                      } ${msg.isGroupStart ? styles.groupGap : styles.burstGap}`}
                    >
                      <div
                        className={`${styles.bubble} ${
                          isOutgoing
                            ? isChorus
                              ? `${styles.bubbleOutgoing} ${styles.bubbleOutgoingChorus}`
                              : styles.bubbleOutgoing
                            : styles.bubbleIncoming
                        } ${cornerClass}`}
                        style={{
                          fontFamily: BUBBLE_FONT,
                          boxShadow: isActive
                            ? '0 2px 14px rgba(0, 0, 0, 0.36)'
                            : 'none',
                        }}
                      >
                        {msg.isGroupEnd && (
                          <BubbleTail side={msg.side} color={tailColor} />
                        )}

                        {isActive && activeWords.length > 0 ? (
                          <p className={styles.messageText}>
                            {activeWords.map((w, idx) => (
                              <span
                                key={w.id || idx}
                                ref={(node) => {
                                  activeWordRefs.current[idx] = node;
                                }}
                                className="inline-block transition-opacity duration-100"
                                style={{ opacity: idx === 0 ? 1 : 0.74 }}
                              >
                                <MultilingualText text={w.text} />
                                {idx < activeWords.length - 1 ? '\u00A0' : ''}
                              </span>
                            ))}
                          </p>
                        ) : (
                          <p className={styles.messageText}>
                            <MultilingualText text={msg.text} />
                          </p>
                        )}
                      </div>

                      {showReceiptHere && (
                        <motion.span
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 0.78 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className={styles.receipt}
                        >
                          {activeReceipt.label}
                        </motion.span>
                      )}
                    </motion.div>
                  </React.Fragment>
                );
              })}

              {/* Pre-lyric or late-night chapter-turn typing indicator driven by playback/FLOW state */}
              {effectiveTypingSide && (
                <motion.div
                  key={`typing-${effectiveTypingSide}`}
                  initial={
                    prefersReducedMotion || skipEntranceRef.current
                      ? false
                      : { opacity: 0, y: 6 }
                  }
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.16 } }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className={`${styles.row} ${styles.groupGap} ${
                    effectiveTypingSide === 'outgoing' ? styles.rowOutgoing : styles.rowIncoming
                  }`}
                >
                  <div
                    className={`${styles.typingBubble} ${
                      effectiveTypingSide === 'outgoing'
                        ? `${styles.typingOutgoing} ${styles.cornerOutSolo}`
                        : `${styles.typingIncoming} ${styles.cornerInSolo}`
                    }`}
                  >
                    <BubbleTail
                      side={effectiveTypingSide}
                      color={
                        effectiveTypingSide === 'outgoing' ? 'rgba(11, 99, 246, 0.52)' : '#21242c'
                      }
                    />
                    <span className={styles.dot} />
                    <span className={`${styles.dot} ${styles.dotDelay1}`} />
                    <span className={`${styles.dot} ${styles.dotDelay2}`} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
