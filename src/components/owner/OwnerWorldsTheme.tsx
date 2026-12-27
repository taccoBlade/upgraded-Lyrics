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
import { isCurrentOwner, loadOwnerModule } from './creativeAccess';

// Type-only import. Zero WORLDS code or imagery may enter public client chunks.
type WorldsModule = typeof import('@/owner/worlds/entry');

export function OwnerWorldsTheme({ owner, theme, onUnavailable }: {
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
      createZustand: create,
    };
    // Private worlds.mjs calls create() at module evaluation time, before mountWorlds runs.
    (globalThis as { __gkOwnerWorlds?: typeof api }).__gkOwnerWorlds = api;

    void loadOwnerModule<WorldsModule>(owner, 'worlds', signal).then((mod) => {
      if (signal.aborted || !host.current || !isCurrentOwner(owner)) return;
      dispose = mod.mountWorlds(host.current, api);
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
      className="fixed inset-0 overflow-hidden bg-[#060708]"
      data-owner-theme={theme.id}
      aria-label={theme.name}
    />
  );
}
