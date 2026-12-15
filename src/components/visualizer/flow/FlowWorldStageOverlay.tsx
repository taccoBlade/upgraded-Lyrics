'use client';

import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { VisualizerMode } from '@/stores/usePlayerStore';
import { subscribeFlowVisualFrame } from '../ThemeTransitionOrchestrator';

export interface FlowWorldStageOverlayProps {
  mode: VisualizerMode;
}

const CORE_CINEMATIC_MODES = new Set<VisualizerMode>([
  'constellation',
  'type-garden',
  'void',
  'unsent',
]);

/**
 * Environmental ACT I–III Transition Layer dedicated to the 4 core cinematic worlds:
 * STELLAR, FLORA, VOID, and UNSENT (leaving remaining themes visually unaltered).
 */
export function FlowWorldStageOverlay({ mode }: FlowWorldStageOverlayProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const accentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!CORE_CINEMATIC_MODES.has(mode)) return;
    return subscribeFlowVisualFrame((frame) => {
      const root = containerRef.current;
      const accent = accentRef.current;
      if (!root) return;

      if (!frame.isActive || prefersReducedMotion) {
        root.style.opacity = '0';
        return;
      }

      const d = frame.depart;
      const b = frame.phase === 'arriving' ? 1 - frame.arrive : frame.blend;
      const peakBell = Math.sin(Math.max(0, Math.min(1, b)) * Math.PI);

      if (mode === 'void') {
        root.style.opacity = (d * 0.25 + peakBell * 0.78).toFixed(4);
        if (accent) {
          accent.style.opacity = peakBell.toFixed(4);
          accent.style.transform = `scaleX(${(0.15 + peakBell * 0.85).toFixed(3)})`;
        }
        return;
      }

      if (mode === 'type-garden') {
        // Rose Noir velvet shadow warmth without hard stencil edges
        root.style.opacity = Math.min(0.82, d * 0.34 + peakBell * 0.62).toFixed(4);
        if (accent) {
          accent.style.transform = `scale(${(1 + peakBell * 0.08).toFixed(4)})`;
        }
        return;
      }

      if (mode === 'constellation') {
        // Deep sidereal luminance wash synced cleanly with ConstellationCanvas particle warp
        root.style.opacity = Math.min(0.68, d * 0.18 + peakBell * 0.56).toFixed(4);
        return;
      }

      // unsent: Gentle 2 AM midnight cobalt mood depth
      root.style.opacity = Math.min(0.62, d * 0.24 + peakBell * 0.45).toFixed(4);
    });
  }, [mode, prefersReducedMotion]);

  if (prefersReducedMotion || !CORE_CINEMATIC_MODES.has(mode)) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[15] overflow-hidden"
      style={{ opacity: 0 }}
    >
      {mode === 'void' && (
        <div
          ref={accentRef}
          className="absolute inset-x-10 sm:inset-x-24 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent"
          style={{ opacity: 0 }}
        />
      )}

      {mode === 'type-garden' && (
        <div
          ref={accentRef}
          className="absolute inset-0 will-change-transform"
          style={{
            background:
              'radial-gradient(ellipse 80% 72% at 50% 48%, rgba(133,9,16,0.12) 0%, rgba(25,2,6,0.34) 54%, rgba(3,3,4,0.88) 100%)',
          }}
        />
      )}

      {mode === 'constellation' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(226,184,87,0.08) 0%, rgba(3,4,12,0.22) 55%, rgba(2,3,8,0.65) 100%)',
          }}
        />
      )}

      {mode === 'unsent' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 52% at 50% 52%, rgba(43,127,255,0.14) 0%, rgba(4,5,10,0.48) 72%, transparent 100%)',
          }}
        />
      )}
    </div>
  );
}

export default FlowWorldStageOverlay;
