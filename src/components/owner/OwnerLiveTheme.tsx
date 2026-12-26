'use client';

import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useLiteMode } from '@/lib/lightGraphics';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { useThemeTransition } from '@/components/visualizer/ThemeTransitionOrchestrator';
import { isCurrentOwner, loadOwnerModule } from './creativeAccess';

// Type-only link. Renderer code and imagery must never enter the client build.
type LiveModule = typeof import('@/owner/incursion/stage');

export function OwnerLiveTheme({ owner, theme, onUnavailable }: {
  owner: string;
  theme: { id: string; name: string };
  onUnavailable: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const foreground = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<LiveModule['createStage']>>(null);
  const reduced = useReducedMotion() ?? false;
  const lean = useLiteMode();
  const { incomingLyrics, flowVisual } = useThemeTransition();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadOwnerModule<LiveModule>(owner, 'live', signal).then(renderer => {
      if (signal.aborted || !host.current || !foreground.current || !isCurrentOwner(owner)) return;
      stage.current = renderer.createStage(host.current, foreground.current);
      if (!stage.current) onUnavailable();
    }).catch(() => {
      if (!signal.aborted && isCurrentOwner(owner)) onUnavailable();
    });
    return () => {
      controller.abort();
      stage.current?.dispose();
      stage.current = null;
    };
  }, [owner, theme.id, onUnavailable]);

  useThemeLifecycle({
    onFrame(snap) {
      if (!stage.current || document.hidden) return;
      const state = usePlayerStore.getState();
      const match = flowVisual.incomingTrackId === state.flowLiveTelemetry.plan?.incomingTrackId;
      stage.current.draw(snap, state, state.lyrics, match ? incomingLyrics : [], reduced, lean);
    },
  });

  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none bg-[#050911]" data-theme={theme.id}>
      <div className="absolute inset-0" ref={host} aria-hidden="true" />
      <canvas ref={foreground} className="absolute inset-0 h-full w-full" role="img" aria-label={theme.name} />
    </div>
  );
}

