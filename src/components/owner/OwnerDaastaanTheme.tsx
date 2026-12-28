'use client';

import React, { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { create } from 'zustand';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useLiteMode } from '@/lib/lightGraphics';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { subscribeFlowVisualFrame, useThemeTransition } from '@/components/visualizer/ThemeTransitionOrchestrator';
import { runTrackMomentAnalysis } from '@/engine/moments';
import { resolveHiddenWorldScene } from '@/engine/hiddenWorlds';
import { isCurrentOwner, loadOwnerModule } from './creativeAccess';

// Type-only import. Zero DAASTAAN code or imagery may enter public client chunks.
type DaastaanModule = typeof import('@/owner/daastaan/entry');

export function OwnerDaastaanTheme({ owner, theme, onUnavailable }: {
  owner: string;
  theme: { id: string; name: string };
  onUnavailable: () => void;
}) {
  const [Stage, setStage] = useState<React.ComponentType | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    const api = {
      React,
      usePlayerStore,
      useLiteMode,
      useReducedMotion,
      useThemeLifecycle,
      computeLineWordTimings,
      resolveWordSyncState,
      subscribeFlowVisualFrame,
      useThemeTransition,
      runTrackMomentAnalysis,
      resolveHiddenWorldScene,
      createZustand: create,
    };
    // Initialize host bridge before evaluating private daastaan.mjs.
    (globalThis as { __gkOwnerDaastaan?: typeof api }).__gkOwnerDaastaan = api;

    // Render DaastaanStage inside the host React tree so live TransitionContext propagates.
    void loadOwnerModule<DaastaanModule>(owner, 'daastaan', signal).then((mod) => {
      if (signal.aborted || !isCurrentOwner(owner)) return;
      setStage(() => mod.DaastaanStage);
    }).catch(() => {
      if (!signal.aborted && isCurrentOwner(owner)) onUnavailable();
    });

    return () => {
      controller.abort();
      setStage(null);
    };
  }, [owner, theme.id, onUnavailable]);

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-[#0b1020]"
      data-owner-theme={theme.id}
      aria-label={theme.name}
    >
      {Stage ? <Stage /> : null}
    </div>
  );
}
