'use client';

import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { VisualizerMode } from '@/stores/usePlayerStore';
import { MultilingualText } from '@/lib/typographyEngine';
import { getThemeFlowDirector } from '@/engine/flow';
import { subscribeFlowVisualFrame, useThemeTransition } from '../ThemeTransitionOrchestrator';

export interface FlowLyricBridgeProps {
  mode: VisualizerMode;
  outgoingLyrics: unknown[];
}

/**
 * Centered Movie-Grade Lyric Morph Dissolve across ALL 11 GATEKEEP themes.
 * Never previews upcoming song titles or lyrics at the bottom — instead holds
 * Song A's closing vocal phrase directly on center stage and dissolves it seamlessly
 * through theme-native typography, tracking, drift, and blur as Song B takes over.
 */
export function FlowLyricBridge({ mode }: FlowLyricBridgeProps) {
  const { flowVisual, outgoingLastLyric } = useThemeTransition();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const spec = getThemeFlowDirector(mode);
  const ghostRef = useRef<HTMLParagraphElement | null>(null);

  // Canvas-native themes already sustain continuous cross-track visual dissolution in Canvas
  const canvasSustainsSelf = mode === 'constellation' || mode === 'type-garden';
  const showGhost =
    !canvasSustainsSelf &&
    Boolean(outgoingLastLyric) &&
    (flowVisual.phase === 'blending' || flowVisual.phase === 'arriving');

  useEffect(() => {
    if (!showGhost) return;
    return subscribeFlowVisualFrame((frame) => {
      const el = ghostRef.current;
      if (!el) return;

      if (!frame.isActive || (frame.phase !== 'blending' && frame.phase !== 'arriving')) {
        el.style.opacity = '0';
        return;
      }

      if (prefersReducedMotion) {
        const op = frame.phase === 'blending' ? Math.max(0, 1 - frame.blend * 1.4) : 0;
        el.style.opacity = op.toFixed(3);
        el.style.transform = 'none';
        el.style.filter = 'none';
        return;
      }

      // Compute clean continuous fade progress across handover
      const p = frame.phase === 'arriving' ? Math.min(1, frame.arrive * 1.35) : Math.max(0, (frame.blend - 0.55) / 0.45) * 0.45;
      const ease = p * p * (3 - 2 * p);
      const opacity = Math.max(0, 1 - ease);
      const riseY = -ease * 22;
      const expandScale = 1 + ease * 0.04;
      const blurPx = ease * 7;

      el.style.opacity = opacity.toFixed(4);
      el.style.transform = `translate3d(0, ${riseY.toFixed(1)}px, 0) scale(${expandScale.toFixed(4)})`;
      el.style.filter = blurPx > 0.25 ? `blur(${blurPx.toFixed(1)}px)` : 'none';
      if (mode === 'void') {
        el.style.letterSpacing = `${(0.24 + ease * 0.34).toFixed(3)}em`;
      }
    });
  }, [mode, prefersReducedMotion, showGhost]);

  if (!showGhost) {
    return null;
  }

  const typoClass =
    mode === 'void'
      ? 'font-serif uppercase tracking-[0.24em] text-neutral-100'
      : mode === 'js-terminal'
        ? 'font-mono text-[#00FF66]'
        : mode === 'swiss-editorial'
          ? 'font-sans uppercase tracking-tight text-white font-black'
          : mode === 'xerox-89'
            ? 'font-mono tracking-wide text-neutral-100'
            : mode === 'thermal-flir'
              ? 'font-sans font-bold text-amber-100'
              : mode === 'overworld'
                ? 'font-mono tracking-wider text-emerald-100'
                : 'font-sans font-semibold text-white';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[18] flex items-center justify-center px-6 sm:px-14 text-center"
    >
      <p
        ref={ghostRef}
        className={`max-w-3xl text-2xl sm:text-4xl md:text-5xl will-change-transform ${typoClass}`}
        style={{
          opacity: 0,
          textShadow: `0 4px 24px ${spec.accentColor}33, 0 2px 16px rgba(0,0,0,0.9)`,
        }}
      >
        <MultilingualText text={outgoingLastLyric} />
      </p>
    </div>
  );
}

export default FlowLyricBridge;
