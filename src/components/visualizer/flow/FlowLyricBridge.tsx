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

const FOUR_CORE_MODES = new Set<VisualizerMode>([
  'constellation',
  'type-garden',
  'void',
  'unsent',
]);

/**
 * Theme-Native Transition Lyric Layer for STELLAR, FLORA, VOID, and UNSENT.
 * Evaluates incoming synced lines independently without altering SyncCore or inventing text,
 * rendering bare editorial theme typography (or native message bubble strictly in UNSENT).
 */
export function FlowLyricBridge({ mode, outgoingLyrics }: FlowLyricBridgeProps) {
  const { flowVisual, incomingLyrics } = useThemeTransition();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const spec = getThemeFlowDirector(mode);
  const [arb, setArb] = useState<FlowLyricArbitration | null>(null);
  const isCore = FOUR_CORE_MODES.has(mode);

  useEffect(() => {
    if (!isCore) return;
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
  }, [incomingLyrics, isCore, outgoingLyrics]);

  if (!isCore) return null;

  const phase = flowVisual.phase;
  if (phase !== 'departing' && phase !== 'blending') {
    return null;
  }

  const incomingLineToShow =
    phase === 'blending' && arb
      ? arb.primarySource === 'incoming'
        ? arb.primaryLine
        : arb.secondarySource === 'incoming'
          ? arb.secondaryLine
          : null
      : null;

  const isPrimaryTakeover = arb?.primarySource === 'incoming';
  if (!incomingLineToShow) {
    return null;
  }

  // Native per-theme typography with zero pill-chrome outside UNSENT's message motif
  if (mode === 'unsent') {
    return (
      <div
        aria-live="off"
        className="pointer-events-none fixed inset-x-4 sm:inset-x-10 bottom-32 sm:bottom-36 z-20 flex justify-center"
      >
        <div
          className={`max-w-lg px-4 py-2 rounded-2xl bg-[#0B63F6]/20 border border-[#2B7FFF]/35 backdrop-blur-md text-white/95 text-sm sm:text-base transition-all ${
            prefersReducedMotion ? 'duration-150' : 'duration-500'
          }`}
        >
          <MultilingualText text={incomingLineToShow.text} />
        </div>
      </div>
    );
  }

  const typoClass =
    mode === 'type-garden'
      ? 'font-serif italic text-[#F5F2EE]'
      : mode === 'void'
        ? 'font-serif uppercase tracking-[0.26em] text-neutral-100'
        : 'font-sans tracking-wide text-[#FFF8E7]';

  return (
    <div
      aria-live="off"
      className="pointer-events-none fixed inset-x-6 sm:inset-x-14 bottom-28 sm:bottom-36 z-20 flex flex-col items-center justify-end text-center"
    >
      <p
        className={`max-w-3xl transition-all ${
          prefersReducedMotion ? 'duration-150' : 'duration-700'
        } ${typoClass} ${
          isPrimaryTakeover
            ? 'text-xl sm:text-3xl opacity-95'
            : 'text-sm sm:text-lg opacity-70'
        }`}
        style={{
          textShadow:
            mode === 'constellation'
              ? `0 0 24px ${spec.accentColor}66, 0 2px 12px rgba(0,0,0,0.9)`
              : mode === 'type-garden'
                ? '0 2px 16px rgba(133,9,16,0.5), 0 2px 10px rgba(0,0,0,0.95)'
                : '0 2px 12px rgba(0,0,0,0.95)',
        }}
      >
        <MultilingualText text={incomingLineToShow.text} />
      </p>
    </div>
  );
}

export default FlowLyricBridge;
