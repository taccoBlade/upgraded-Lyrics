'use client';

import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { VisualizerMode } from '@/stores/usePlayerStore';
import { getThemeFlowDirector } from '@/engine/flow';
import { subscribeFlowVisualFrame } from '../ThemeTransitionOrchestrator';

export interface FlowWorldStageOverlayProps {
  mode: VisualizerMode;
}

/**
 * Theme-Native Environmental FLOW Passage Layer across ALL 11 active worlds.
 * Runs exclusively via GPU opacity/transforms driven by FrameBus CSS updates (zero extra React churn).
 */
export function FlowWorldStageOverlay({ mode }: FlowWorldStageOverlayProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const spec = getThemeFlowDirector(mode);
  const envStyle = spec.environmentStyle;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const sweepRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const root = containerRef.current;
      const sweep = sweepRef.current;
      if (!root) return;

      if (prefersReducedMotion || (frame.phase !== 'blending' && frame.phase !== 'departing')) {
        if (root.style.opacity !== '0') root.style.opacity = '0';
        return;
      }

      // Follow the actual handoff once. Reversing the sweep during arrival
      // would create a second visual impact over the incoming song.
      const b = frame.blend;
      const d = frame.depart * (1 - b);
      const peakBell = frame.accent * Math.min(1, frame.intensityScalar);
      const variant = frame.variantIndex;

      if (envStyle === 'hairline-stillness') {
        root.style.opacity = (d * 0.25 + peakBell * 0.78).toFixed(4);
        if (sweep) {
          sweep.style.opacity = peakBell.toFixed(4);
          sweep.style.transform = `scaleX(${(0.15 + peakBell * 0.85).toFixed(3)})`;
        }
        return;
      }

      if (envStyle === 'nocturnal-canopy' || envStyle === 'starfield-convergence' || envStyle === 'midnight-pulse') {
        root.style.opacity = Math.min(0.8, d * 0.26 + peakBell * 0.56).toFixed(4);
        if (sweep) sweep.style.transform = `scale(${(1 + peakBell * 0.06).toFixed(4)})`;
        return;
      }

      if (envStyle === 'vermillion-grid') {
        root.style.opacity = (peakBell * 0.52).toFixed(4);
        if (sweep) {
          sweep.style.transform =
            variant % 2 === 0
              ? `translate3d(${((b - 0.5) * 180).toFixed(1)}%, 0, 0)`
              : `translate3d(0, ${((b - 0.5) * 180).toFixed(1)}%, 0)`;
        }
        return;
      }

      if (envStyle === 'phosphor-trace' || envStyle === 'tungsten-sweep') {
        root.style.opacity = (d * 0.16 + peakBell * 0.78).toFixed(4);
        if (sweep) {
          sweep.style.transform = `translate3d(0, ${(b * 100).toFixed(1)}vh, 0)`;
          sweep.style.opacity = peakBell.toFixed(4);
        }
        return;
      }

      root.style.opacity = (d * 0.22 + peakBell * 0.54).toFixed(4);
      if (sweep) {
        sweep.style.transform = `translate3d(${(((b - 0.5) * (variant % 2 === 0 ? 1 : -1)) * 22).toFixed(1)}px, 0, 0)`;
        sweep.style.opacity = peakBell.toFixed(4);
      }
    });
  }, [envStyle, prefersReducedMotion]);

  if (prefersReducedMotion) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[15] overflow-hidden"
      style={{ opacity: 0 }}
    >
      {envStyle === 'hairline-stillness' && (
        <div
          ref={sweepRef}
          className="absolute inset-x-10 sm:inset-x-24 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent"
          style={{ opacity: 0 }}
        />
      )}

      {envStyle === 'nocturnal-canopy' && (
        <div
          ref={sweepRef}
          className="absolute inset-0 will-change-transform"
          style={{
            background:
              'radial-gradient(ellipse 80% 72% at 50% 48%, rgba(133,9,16,0.12) 0%, rgba(25,2,6,0.34) 54%, rgba(3,3,4,0.88) 100%)',
          }}
        />
      )}

      {envStyle === 'starfield-convergence' && (
        <div
          ref={sweepRef}
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(226,184,87,0.08) 0%, rgba(3,4,12,0.22) 55%, rgba(2,3,8,0.65) 100%)',
          }}
        />
      )}

      {envStyle === 'midnight-pulse' && (
        <div
          ref={sweepRef}
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 52% at 50% 52%, rgba(43,127,255,0.14) 0%, rgba(4,5,10,0.48) 72%, transparent 100%)',
          }}
        />
      )}

      {envStyle === 'vermillion-grid' && (
        <div
          ref={sweepRef}
          className="absolute inset-y-0 left-1/2 w-[36vw] bg-gradient-to-r from-transparent via-[#FF3B30]/30 to-transparent"
        />
      )}

      {envStyle === 'phosphor-trace' && (
        <div
          ref={sweepRef}
          className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-transparent via-[#00FF66] to-transparent shadow-[0_0_20px_#00FF66]"
        />
      )}

      {envStyle === 'tungsten-sweep' && (
        <div
          ref={sweepRef}
          className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-transparent via-white/40 to-transparent"
        />
      )}

      {envStyle === 'spray-vandal-tear' && (
        <div
          ref={sweepRef}
          className="absolute inset-y-0 left-1/2 w-[44vw] -skew-x-12"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(255,30,138,0.42) 32%, rgba(255,230,0,0.28) 54%, rgba(140,255,0,0.28) 72%, transparent 100%)',
          }}
        />
      )}

      {envStyle === 'atlas-shutter-wipe' && (
        <div
          ref={sweepRef}
          className="absolute inset-y-0 left-1/2 w-[38vw] -skew-x-6"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(255,59,47,0.34) 40%, rgba(242,234,216,0.24) 60%, transparent 100%)',
          }}
        />
      )}

      {(envStyle === 'dusk-mist' ||
        envStyle === 'optical-haze' ||
        envStyle === 'amber-spotlight' ||
        envStyle === 'ironbow-convection') && (
        <div
          ref={sweepRef}
          className="absolute inset-0"
          style={{
            background:
              envStyle === 'amber-spotlight'
                ? 'radial-gradient(circle at 50% 42%, rgba(29,185,84,0.12) 0%, rgba(255,190,90,0.08) 45%, transparent 78%)'
                : envStyle === 'ironbow-convection'
                  ? 'radial-gradient(circle at 50% 50%, rgba(255,120,0,0.16) 0%, rgba(56,0,76,0.28) 55%, transparent 88%)'
                  : envStyle === 'dusk-mist'
                    ? 'linear-gradient(180deg, rgba(8,14,30,0.45) 0%, rgba(85,255,85,0.06) 52%, rgba(6,12,24,0.5) 100%)'
                    : 'radial-gradient(ellipse 75% 60% at 50% 35%, rgba(226,232,240,0.12) 0%, rgba(5,5,8,0.52) 72%, transparent 100%)',
          }}
        />
      )}
    </div>
  );
}

export default FlowWorldStageOverlay;
