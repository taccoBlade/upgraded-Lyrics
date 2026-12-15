'use client';

import React, { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import type { LyricLine } from '@/lib/lrclib';
import { MultilingualText } from '@/lib/typographyEngine';
import {
  getThemeFlowDirector,
  resolveFlowLyricArbitration,
  type FlowLyricArbitration,
} from '@/engine/flow';
import { subscribeFlowVisualFrame, useThemeTransition } from '../ThemeTransitionOrchestrator';

export interface FlowLyricBridgeProps {
  mode: VisualizerMode;
  outgoingLyrics: LyricLine[];
}

/**
 * Transition-Aware Dual-Track Lyric Layer (ACT I–III).
 * Evaluates incoming track synced timestamps independently without mutating SyncCore or fabricating text,
 * preventing heavy colliding text walls while giving each theme's incoming vocal phrase its native signature.
 */
export function FlowLyricBridge({ mode, outgoingLyrics }: FlowLyricBridgeProps) {
  const { flowVisual, incomingLyrics } = useThemeTransition();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const spec = getThemeFlowDirector(mode);
  const [arb, setArb] = useState<FlowLyricArbitration | null>(null);

  useEffect(() => {
    let lastKey = '';
    return subscribeFlowVisualFrame((frame) => {
      if (frame.phase !== 'blending' && frame.phase !== 'departing') {
        if (lastKey !== '') {
          lastKey = '';
          setArb(null);
        }
        return;
      }

      const syncOffsetMs = usePlayerStore.getState().syncOffsetMs;
      const resolved = resolveFlowLyricArbitration({
        phase: frame.phase,
        blendProgress: frame.blend,
        outgoingGain: frame.outgoingGain,
        incomingGain: frame.incomingGain,
        outgoingPositionMs: frame.outgoingPositionMs + syncOffsetMs,
        incomingPositionMs: frame.incomingPositionMs + syncOffsetMs,
        outgoingLyrics,
        incomingLyrics,
      });

      const nextKey = `${resolved.mode}|${resolved.primarySource}|${resolved.primaryLine?.text ?? ''}|${resolved.secondaryLine?.text ?? ''}`;
      if (nextKey !== lastKey) {
        lastKey = nextKey;
        setArb(resolved);
      }
    });
  }, [incomingLyrics, outgoingLyrics]);

  const phase = flowVisual.phase;
  if (phase !== 'departing' && phase !== 'blending') {
    return null;
  }

  // Only render secondary/incoming bridge layer during active transition when incoming lyrics are genuinely due
  const incomingLineToShow =
    phase === 'blending' && arb
      ? arb.primarySource === 'incoming'
        ? arb.primaryLine
        : arb.secondarySource === 'incoming'
          ? arb.secondaryLine
          : null
      : null;

  const isPrimaryTakeover = arb?.primarySource === 'incoming';
  const showIncomingTitleWhisper =
    phase === 'blending' && !incomingLineToShow && Boolean(flowVisual.incomingTitle) && flowVisual.blendProgress >= 0.42;

  if (!incomingLineToShow && !showIncomingTitleWhisper) {
    return null;
  }

  const accent = spec.accentColor;
  const fontClass =
    mode === 'type-garden'
      ? 'font-serif italic'
      : mode === 'void'
        ? 'font-serif uppercase tracking-[0.2em]'
        : mode === 'js-terminal'
          ? 'font-mono'
          : mode === 'swiss-editorial'
            ? 'font-sans uppercase tracking-tight'
            : mode === 'xerox-89'
              ? 'font-mono tracking-wide'
              : 'font-sans';

  return (
    <div
      aria-live="off"
      className="pointer-events-none fixed inset-x-4 sm:inset-x-10 bottom-32 sm:bottom-36 z-20 flex flex-col items-center justify-end text-center"
    >
      {incomingLineToShow ? (
        <div
          className={`max-w-2xl px-4 py-2 rounded-full backdrop-blur-md border border-white/10 shadow-2xl transition-all ${
            prefersReducedMotion ? 'duration-150' : 'duration-500'
          } ${fontClass} ${
            isPrimaryTakeover ? 'bg-black/75 text-white text-base sm:text-xl' : 'bg-black/55 text-white/80 text-xs sm:text-sm'
          }`}
          style={{
            borderColor: `${accent}40`,
            boxShadow: mode === 'void' ? 'none' : `0 8px 32px ${accent}20`,
          }}
        >
          <span
            className="inline-block w-1.5 h-1.5 rounded-full mr-2 align-middle"
            style={{ backgroundColor: accent }}
          />
          <MultilingualText text={incomingLineToShow.text} />
        </div>
      ) : showIncomingTitleWhisper ? (
        <div
          className={`px-3 py-1 rounded-full bg-black/50 backdrop-blur-sm border border-white/10 text-[10px] sm:text-xs text-white/75 tracking-wider transition-opacity ${
            prefersReducedMotion ? 'duration-150' : 'duration-500'
          } ${fontClass}`}
          style={{ borderColor: `${accent}30` }}
        >
          <span className="opacity-65 mr-1.5">{spec.displayName}</span>
          <span className="font-medium text-white/90">{flowVisual.incomingTitle}</span>
          {flowVisual.incomingArtist && <span className="opacity-60"> · {flowVisual.incomingArtist}</span>}
        </div>
      ) : null}
    </div>
  );
}

export default FlowLyricBridge;
