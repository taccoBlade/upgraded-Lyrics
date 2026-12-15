'use client';

import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { VisualizerMode } from '@/stores/usePlayerStore';
import { getThemeFlowDirector, type EnvironmentTransitionStyle } from '@/engine/flow';
import { subscribeFlowVisualFrame } from '../ThemeTransitionOrchestrator';

export interface FlowWorldStageOverlayProps {
  mode: VisualizerMode;
}

/**
 * Theme-Native Environmental FLOW Passage Layer.
 * Enhances ACT I (Departure), ACT II (Passage), and ACT III (Arrival) per active GATEKEEP world
 * strictly via GPU transforms, clip masks, and opacity updated inside 60 FPS FrameBus callbacks.
 */
export function FlowWorldStageOverlay({ mode }: FlowWorldStageOverlayProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const spec = getThemeFlowDirector(mode);
  const envStyle: EnvironmentTransitionStyle = spec.environmentStyle;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const sweepRef = useRef<HTMLDivElement | null>(null);
  const canopyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const root = containerRef.current;
      const sweep = sweepRef.current;
      const canopy = canopyRef.current;
      if (!root) return;

      if (!frame.isActive || prefersReducedMotion) {
        root.style.opacity = '0';
        return;
      }

      const d = frame.depart;
      const b = frame.blend;
      const a = frame.arrive;
      const peakBell = Math.sin(b * Math.PI); // 0 -> 1 -> 0 peaking at musical midpoint
      const variant = frame.variantIndex;

      if (envStyle === 'hairline-stillness') {
        // VOID: Zero particles, subtle darkening + a single 1px hairline at midpoint
        root.style.opacity = (d * 0.25 + peakBell * 0.75).toFixed(4);
        if (sweep) {
          sweep.style.opacity = peakBell.toFixed(4);
          sweep.style.transform = `scaleX(${(0.2 + peakBell * 0.8).toFixed(3)})`;
        }
        return;
      }

      if (envStyle === 'nocturnal-canopy') {
        // FLORA: Obsidian crimson botanical canopy veil closing toward margins on depart, opening on arrival
        const op = d * 0.42 + Math.max(0, 1 - a) * (b * 0.68);
        root.style.opacity = Math.min(0.88, op).toFixed(4);
        if (canopy) {
          const iris = Math.max(18, 72 - d * 18 - b * 36 + a * 42);
          canopy.style.clipPath = `ellipse(${iris.toFixed(1)}% ${(iris * 0.88).toFixed(1)}% at 50% 48%)`;
        }
        return;
      }

      if (envStyle === 'starfield-convergence') {
        // STELLAR: Delicate radial starfield vignette & cosmic shimmer (heavy work handled in ConstellationCanvas)
        root.style.opacity = (d * 0.22 + peakBell * 0.45).toFixed(4);
        return;
      }

      if (envStyle === 'vermillion-grid') {
        // AXIOM: Crisp Swiss vermillion modular shutter
        root.style.opacity = (peakBell * 0.55).toFixed(4);
        if (sweep) {
          sweep.style.transform =
            variant % 2 === 0
              ? `translate3d(${((b - 0.5) * 200).toFixed(1)}%, 0, 0)`
              : `translate3d(0, ${((b - 0.5) * 200).toFixed(1)}%, 0)`;
        }
        return;
      }

      if (envStyle === 'phosphor-trace' || envStyle === 'tungsten-sweep') {
        // GHOST CRT scanbeam or ECHO tungsten photocopier exposure bar
        root.style.opacity = (d * 0.18 + Math.min(1, b * 1.4) * (1 - a)).toFixed(4);
        if (sweep) {
          const pct = b * 104 - 2;
          sweep.style.transform = `translate3d(0, ${pct.toFixed(1)}vh, 0)`;
          sweep.style.opacity = peakBell.toFixed(4);
        }
        return;
      }

      if (envStyle === 'midnight-pulse') {
        // UNSENT: Gentle 2 AM midnight cobalt mood shift
        root.style.opacity = (d * 0.28 + peakBell * 0.42).toFixed(4);
        return;
      }

      if (envStyle === 'dusk-mist' || envStyle === 'optical-haze' || envStyle === 'amber-spotlight' || envStyle === 'ironbow-convection') {
        root.style.opacity = (d * 0.25 + peakBell * 0.52).toFixed(4);
        if (sweep) {
          sweep.style.transform = `translate3d(${(((b - 0.5) * (variant % 2 === 0 ? 1 : -1)) * 28).toFixed(1)}px, 0, 0)`;
          sweep.style.opacity = peakBell.toFixed(4);
        }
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
          className="absolute inset-x-10 sm:inset-x-24 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-transparent via-white/55 to-transparent"
          style={{ opacity: 0 }}
        />
      )}

      {envStyle === 'nocturnal-canopy' && (
        <div
          ref={canopyRef}
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_25%,rgba(133,9,16,0.22)_65%,rgba(3,3,4,0.92)_100%)]"
        />
      )}

      {envStyle === 'starfield-convergence' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(226,184,87,0.10) 0%, rgba(3,3,8,0.35) 55%, rgba(2,3,8,0.85) 100%)',
          }}
        />
      )}

      {envStyle === 'vermillion-grid' && (
        <div
          ref={sweepRef}
          className="absolute inset-y-0 left-1/2 w-[38vw] bg-gradient-to-r from-transparent via-[#FF3B30]/35 to-transparent"
        />
      )}

      {envStyle === 'phosphor-trace' && (
        <div
          ref={sweepRef}
          className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-transparent via-[#00FF66] to-transparent shadow-[0_0_22px_#00FF66]"
        />
      )}

      {envStyle === 'tungsten-sweep' && (
        <div
          ref={sweepRef}
          className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-transparent via-white/45 to-transparent"
        />
      )}

      {envStyle === 'midnight-pulse' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 65% 48% at 50% 50%, rgba(43,127,255,0.14) 0%, rgba(4,5,10,0.45) 70%, transparent 100%)',
          }}
        />
      )}

      {(envStyle === 'dusk-mist' || envStyle === 'optical-haze' || envStyle === 'amber-spotlight' || envStyle === 'ironbow-convection') && (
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
