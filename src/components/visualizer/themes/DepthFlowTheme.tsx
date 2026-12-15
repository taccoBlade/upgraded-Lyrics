'use client';

import { lightGraphics } from '@/lib/lightGraphics';
import React, { useMemo, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { FlowArtworkMorph } from '../flow/FlowArtworkMorph';
import type { VisualizerThemeProps } from './ThemeRegistry';
import {
  buildDepthFlowWordTimeline,
  computeDepthFlowWordTargets,
} from './depthFlowMath';

const FONT_STACK =
  '"Archivo", "Plus Jakarta Sans", var(--font-sans), "Noto Sans Devanagari", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Sans Gurmukhi", "Noto Sans Arabic", "Noto Sans JP", "Noto Sans KR", "Noto Sans SC", "Noto Sans TC", "Noto Sans Thai", -apple-system, BlinkMacSystemFont, sans-serif';

const WORD_POOL_SIZE = 10;

interface SlotMotionState {
  wordId: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  opacity: number;
  blur: number;
}

function createEmptySlot(): SlotMotionState {
  return { wordId: '', x: 0, y: -226, z: -430, scale: 0.21, opacity: 0, blur: 7 };
}

function lerpexp(current: number, target: number, speed: number, dtSec: number): number {
  const alpha = 1 - Math.exp(-speed * dtSec);
  return current + (target - current) * alpha;
}

function fitWordScale(text: string): number {
  const len = text.trim().length;
  if (len <= 8) return 1;
  return Math.max(0.56, 8.4 / len);
}

/**
 * DEPTH — Serene 60 FPS 3D depth-layered lyrics over progressively blurred cover art.
 * Upcoming words descend gently from upper-depth haze into calm centered focus,
 * dissolve softly when finished, and emphasize keywords with clean pure-white italic typography.
 */
export function DepthFlowTheme({
  lyrics: propLyrics,
  className = '',
}: VisualizerThemeProps) {
  const light = lightGraphics();
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const prefersReducedMotion = useReducedMotion() ?? false;
  const lyrics = propLyrics || storeLyrics;

  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const poolStatesRef = useRef<SlotMotionState[]>(
    Array.from({ length: WORD_POOL_SIZE }, createEmptySlot)
  );
  const lastTimeMsRef = useRef<number>(Number.NaN);
  const lastTrackKeyRef = useRef<string>('');

  const trackKey = `${activeTrack.id}|${lyrics.length}|${lyrics[0]?.timeMs ?? -1}`;
  const timeline = useMemo(
    () => buildDepthFlowWordTimeline(lyrics, durationMs),
    [lyrics, durationMs]
  );

  const palette = activeTrack.palette || ['#05050A', '#27272A', '#3F3F46', '#F8FAFC'];
  const coverSrc = activeTrack.albumArt || '';

  useThemeLifecycle({
    onFrame: (snap) => {
      if (light) {
        const state = usePlayerStore.getState();
        if (document.hidden || state.isQueueDrawerOpen || state.isSearchDrawerOpen) return;
      }
      const trackChanged = lastTrackKeyRef.current !== trackKey;
      const scrubbed =
        Number.isFinite(lastTimeMsRef.current) &&
        Math.abs(snap.timeMs - lastTimeMsRef.current) > 450;
      const shouldSnap = trackChanged || scrubbed || !Number.isFinite(lastTimeMsRef.current);

      if (trackChanged) {
        lastTrackKeyRef.current = trackKey;
      }
      lastTimeMsRef.current = snap.timeMs;

      const dtSec = Math.min(0.05, Math.max(0.001, (snap.deltaTimeMs || 16.67) / 1000));
      const vh = typeof window !== 'undefined' ? window.innerHeight : 820;

      const allTargets = computeDepthFlowWordTargets(
        timeline,
        snap.timeMs,
        vh,
        prefersReducedMotion
      );

      // Don't stack fading words over a new syllable when the GPU misses frames.
      const targets = light ? allTargets.filter(t => t.role !== 'despawning').slice(0, 3) : allTargets;
      const states = poolStatesRef.current;
      const usedSlots = new Set<number>();
      const matchedTargetIdx = new Set<number>();

      // Pass A: keep stable DOM slot identity for words already in pool
      for (let tIdx = 0; tIdx < targets.length; tIdx++) {
        const wId = targets[tIdx].word.id;
        for (let sIdx = 0; sIdx < WORD_POOL_SIZE; sIdx++) {
          if (!usedSlots.has(sIdx) && states[sIdx].wordId === wId) {
            usedSlots.add(sIdx);
            matchedTargetIdx.add(tIdx);
            applySlot(sIdx, targets[tIdx], dtSec, shouldSnap, prefersReducedMotion);
            break;
          }
        }
      }

      // Pass B: assign newly entering words to free pool slots
      for (let tIdx = 0; tIdx < targets.length; tIdx++) {
        if (matchedTargetIdx.has(tIdx)) continue;
        let freeSlot = -1;
        for (let sIdx = 0; sIdx < WORD_POOL_SIZE; sIdx++) {
          if (!usedSlots.has(sIdx) && !states[sIdx].wordId) {
            freeSlot = sIdx;
            break;
          }
        }
        if (freeSlot === -1) {
          for (let sIdx = 0; sIdx < WORD_POOL_SIZE; sIdx++) {
            if (!usedSlots.has(sIdx)) {
              freeSlot = sIdx;
              break;
            }
          }
        }
        if (freeSlot !== -1) {
          usedSlots.add(freeSlot);
          applySlot(freeSlot, targets[tIdx], dtSec, true, prefersReducedMotion);
        }
      }

      // Pass C: gently dissolve unused slots in place without abrupt zoom
      for (let sIdx = 0; sIdx < WORD_POOL_SIZE; sIdx++) {
        if (usedSlots.has(sIdx)) continue;
        const st = states[sIdx];
        const el = wordRefs.current[sIdx];
        if (!st.wordId) continue;
        if (el?.dataset.lyricWord === 'true') delete el.dataset.lyricWord;

        if (light || shouldSnap || st.opacity < 0.02) {
          st.wordId = '';
          st.opacity = 0;
          if (el) {
            el.style.opacity = '0';
            el.style.visibility = 'hidden';
          }
        } else {
          st.opacity = lerpexp(st.opacity, 0, 9, dtSec);
          st.blur = lerpexp(st.blur, 5, 8, dtSec);
          if (el) {
            el.style.opacity = st.opacity.toFixed(3);
            el.style.filter = prefersReducedMotion ? 'none' : `blur(${st.blur.toFixed(2)}px)`;
            el.style.transform = `translate3d(calc(-50% + ${st.x.toFixed(1)}px), calc(-50% + ${st.y.toFixed(1)}px), ${st.z.toFixed(1)}px) scale(${st.scale.toFixed(4)})`;
          }
        }
      }
    },
  });

  function applySlot(
    slotIndex: number,
    target: ReturnType<typeof computeDepthFlowWordTargets>[number],
    dtSec: number,
    snapNow: boolean,
    reduced: boolean
  ) {
    const el = wordRefs.current[slotIndex];
    const st = poolStatesRef.current[slotIndex];
    if (!el) return;

    const isNewWord = st.wordId !== target.word.id;
    if (isNewWord || snapNow || (light && target.role === 'active' && st.z !== 0)) {
      st.wordId = target.word.id;
      st.x = target.xPx;
      st.y = target.yPx;
      st.z = target.zPx;
      st.scale = target.scale;
      st.opacity = target.opacity;
      st.blur = target.blurPx;
      el.textContent = target.word.text;
    } else {
      // Calm, silky glide speeds (~7.5-9.5) with zero jerky lunging
      const speed = target.role === 'active' ? 9.5 : 7.5;
      st.x = lerpexp(st.x, target.xPx, speed, dtSec);
      st.y = lerpexp(st.y, target.yPx, speed, dtSec);
      st.z = lerpexp(st.z, target.zPx, speed, dtSec);
      st.scale = lerpexp(st.scale, target.scale, speed, dtSec);
      st.opacity = lerpexp(st.opacity, target.opacity, speed + 2, dtSec);
      st.blur = lerpexp(st.blur, target.blurPx, speed, dtSec);
    }

    const isHero = target.role === 'active';
    if (el.dataset.lyricWord !== String(isHero)) el.dataset.lyricWord = String(isHero);
    const isKeyword = target.word.isKeyword;
    const lenFit = fitWordScale(target.word.text);
    const finalScale = st.scale * lenFit;

    el.style.visibility = st.opacity > 0.01 ? 'visible' : 'hidden';
    el.style.opacity = st.opacity.toFixed(3);
    el.style.zIndex = isHero ? '30' : target.role === 'despawning' ? '25' : '15';
    el.style.fontWeight = isHero ? (isKeyword ? '900' : '800') : '700';
    el.style.fontStyle = isKeyword ? 'italic' : 'normal';
    el.style.letterSpacing = isKeyword && isHero ? '-0.042em' : '-0.032em';

    // Pure luminous white without foreign colored/purple glow highlights
    el.style.color = isHero ? '#FFFFFF' : 'rgba(248, 250, 252, 0.92)';
    el.style.textShadow = light ? '0 2px 4px #0009' : isHero
      ? isKeyword
        ? '0 2px 26px rgba(255, 255, 255, 0.52), 0 10px 36px rgba(0, 0, 0, 0.45)'
        : '0 2px 18px rgba(255, 255, 255, 0.34), 0 8px 28px rgba(0, 0, 0, 0.44)'
      : '0 4px 16px rgba(0, 0, 0, 0.42)';

    el.style.filter = light || reduced || st.blur < 0.15 ? 'none' : `blur(${st.blur.toFixed(2)}px)`;
    el.style.transform = `translate3d(calc(-50% + ${st.x.toFixed(1)}px), calc(-50% + ${st.y.toFixed(1)}px), ${st.z.toFixed(1)}px) scale(${finalScale.toFixed(4)})`;
  }

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden select-none pointer-events-none bg-[#050508] ${className}`}
    >
      {/* Layer 1: Calm steady blurred album canvas */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          transform: 'translate3d(0, 0, 0) scale(1.12)',
          background: coverSrc
            ? '#050508'
            : `radial-gradient(ellipse at 40% 34%, ${palette[1]} 0%, ${palette[2]} 45%, #050508 100%)`,
        }}
      >
        {(coverSrc || transition.flowVisual.incomingAlbumArt) && (
          <FlowArtworkMorph
            mode="depth-flow"
            className="w-full h-full"
            imgClassName="w-full h-full object-cover object-[center_26%]"
            imgStyle={{
              filter: light ? 'none' : 'blur(44px) saturate(135%) brightness(0.76)',
              opacity: light ? 0.42 : 1,
            }}
          />
        )}
      </div>

      {/* Layer 2: Upper-center portrait clarity window fading smoothly into frosted lower depth */}
      {!light && (coverSrc || transition.flowVisual.incomingAlbumArt) && (
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            transform: 'translate3d(0, 0, 0) scale(1.04)',
            maskImage:
              'radial-gradient(ellipse 72% 56% at 50% 24%, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.5) 44%, rgba(0,0,0,0) 76%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 72% 56% at 50% 24%, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.5) 44%, rgba(0,0,0,0) 76%)',
          }}
        >
          <FlowArtworkMorph
            mode="depth-flow"
            className="w-full h-full"
            imgClassName="w-full h-full object-cover object-[center_24%]"
            imgStyle={{
              filter: 'blur(2.5px) saturate(128%) contrast(1.04) brightness(0.9)',
            }}
          />
        </div>
      )}

      {/* Subtle atmospheric vignette for comfortable white-text legibility */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 94% 86% at 50% 44%, rgba(0,0,0,0.08) 0%, rgba(4,4,8,0.44) 68%, rgba(2,2,5,0.78) 100%)',
        }}
      />

      {/* Layer 3: Serene 60 FPS 3D Depth Stage */}
      <div
        className="absolute inset-0 flex items-center justify-center pointer-events-none"
        style={{
          perspective: '960px',
          perspectiveOrigin: '50% 56%',
          transformStyle: 'preserve-3d',
        }}
      >
        <div
          className="relative w-full h-full"
          style={{
            transformStyle: 'preserve-3d',
          }}
        >
          {Array.from({ length: WORD_POOL_SIZE }).map((_, idx) => (
            <span
              key={idx}
              ref={(node) => {
                wordRefs.current[idx] = node;
              }}
              className="absolute left-1/2 top-[56%] max-w-[90vw] whitespace-nowrap text-center leading-none tracking-[-0.035em] will-change-transform"
              style={{
                fontFamily: FONT_STACK,
                fontSize: 'clamp(2.25rem, min(9.6vw, 12vh), 7.6rem)',
                opacity: 0,
                visibility: 'hidden',
                transform: 'translate3d(-50%, -50%, -430px) scale(0.21)',
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
