import React from 'react';
import { EgyptTheme } from './EgyptTheme';

export interface OwnerWorldsHostApi {
  React: typeof import('react');
  createRoot: typeof import('react-dom/client').createRoot;
  usePlayerStore: typeof import('@/stores/usePlayerStore').usePlayerStore;
  useLiteMode: typeof import('@/lib/lightGraphics').useLiteMode;
  useReducedMotion: typeof import('framer-motion').useReducedMotion;
  useThemeLifecycle: typeof import('@/hooks/useThemeLifecycle').useThemeLifecycle;
  computeLineWordTimings: typeof import('@/lib/wordSyncEngine').computeLineWordTimings;
  resolveWordSyncState: typeof import('@/lib/wordSyncEngine').resolveWordSyncState;
  subscribeFlowVisualFrame: typeof import('@/components/visualizer/ThemeTransitionOrchestrator').subscribeFlowVisualFrame;
  useThemeTransition: typeof import('@/components/visualizer/ThemeTransitionOrchestrator').useThemeTransition;
  createZustand: typeof import('zustand').create;
}

declare global {
  var __gkOwnerWorlds: OwnerWorldsHostApi | undefined;
  var __gkOwnerWorldsStyles: string[] | undefined;
}

export function mountWorlds(host: HTMLElement, api: OwnerWorldsHostApi): () => void {
  globalThis.__gkOwnerWorlds = api;

  // Inject scoped CSS collected by esbuild plugin
  const styleEl = document.createElement('style');
  styleEl.dataset.ownerWorlds = '1';
  styleEl.textContent = (globalThis.__gkOwnerWorldsStyles ?? []).join('\n');
  document.head.appendChild(styleEl);

  document.documentElement.dataset.ownerWorld = 'egypt';

  const root = api.createRoot(host);
  root.render(React.createElement(EgyptTheme));

  return () => {
    delete document.documentElement.dataset.ownerWorld;
    root.unmount();
    styleEl.remove();
  };
}
