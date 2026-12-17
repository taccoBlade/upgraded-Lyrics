'use client';

import React, { useEffect, useRef } from 'react';
import { subscribeFlowVisualFrame, useThemeTransition } from '../visualizer/ThemeTransitionOrchestrator';

export interface FlowTimelineLayerProps {
  durationMs: number;
}

/**
 * Contextual FLOW Scrubber Layer rendered strictly inside the existing timeline bar.
 * Preserves pointer/touch seeking and keyboard accessibility while visualizing upcoming cue-out markers
 * (before blend) and dual-track progress (during ACT II blending) at 60 FPS with zero React churn.
 */
export const FlowTimelineLayer = React.memo(function FlowTimelineLayer({
  durationMs,
}: FlowTimelineLayerProps) {
  const { flowVisual, directorSpec } = useThemeTransition();
  const incomingBarRef = useRef<HTMLDivElement | null>(null);
  const accentColor = directorSpec.accentColor;

  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const bar = incomingBarRef.current;
      if (!bar) return;
      if (frame.phase === 'blending') {
        const pct = Math.max(4, Math.min(100, frame.progress * 100));
        bar.style.opacity = '1';
        bar.style.width = `${pct.toFixed(2)}%`;
      } else {
        bar.style.opacity = '0';
        bar.style.width = '0%';
      }
    });
  }, []);

  const showCueMarker =
    (flowVisual.phase === 'preparing' || flowVisual.phase === 'departing') &&
    durationMs > 0 &&
    flowVisual.cueOutMs > 0 &&
    flowVisual.cueOutMs < durationMs;

  const cuePct = showCueMarker
    ? Math.max(2, Math.min(98, (flowVisual.cueOutMs / durationMs) * 100))
    : 0;

  return (
    <>
      {/* Pre-transition cue-out horizon hairline marker (never looks like error/spinner) */}
      {showCueMarker && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 w-[2px] h-2.5 rounded-full transition-opacity duration-300"
          style={{
            left: `${cuePct.toFixed(2)}%`,
            backgroundColor: accentColor,
            boxShadow: `0 0 8px ${accentColor}`,
            opacity: flowVisual.phase === 'departing' ? 0.95 : 0.45,
          }}
        />
      )}

      {/* Dual-track incoming wave fill emerging during ACT II blending */}
      <div
        ref={incomingBarRef}
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-0 bottom-0 rounded-full"
        style={{
          width: '0%',
          opacity: 0,
          background: `linear-gradient(270deg, ${accentColor}, ${accentColor}88)`,
          boxShadow: `0 0 10px ${accentColor}88`,
        }}
      />
    </>
  );
});

export default FlowTimelineLayer;
