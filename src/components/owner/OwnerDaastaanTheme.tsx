'use client';

import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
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
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let dispose: (() => void) | undefined;

    const api = {
      React,
      createRoot,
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

    void loadOwnerModule<DaastaanModule>(owner, 'daastaan', signal).then((mod) => {
      if (signal.aborted || !host.current || !isCurrentOwner(owner)) return;
      dispose = mod.mountDaastaan(host.current, api);
    }).catch(() => {
      if (!signal.aborted && isCurrentOwner(owner)) onUnavailable();
    });

    return () => {
      controller.abort();
      dispose?.();
    };
  }, [owner, theme.id, onUnavailable]);

  return (
    <div
      ref={host}
      className="fixed inset-0 overflow-hidden bg-[#0b1020]"
      data-owner-theme={theme.id}
      aria-label={theme.name}
    />
  );
}
