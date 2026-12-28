import React, { useLayoutEffect } from 'react';
import { DaastaanTheme } from './DaastaanTheme';

export interface OwnerDaastaanHostApi {
  React: typeof import('react');
  createRoot?: typeof import('react-dom/client').createRoot;
  usePlayerStore: typeof import('@/stores/usePlayerStore').usePlayerStore;
  useLiteMode: typeof import('@/lib/lightGraphics').useLiteMode;
  useReducedMotion: typeof import('framer-motion').useReducedMotion;
  useThemeLifecycle: typeof import('@/hooks/useThemeLifecycle').useThemeLifecycle;
  computeLineWordTimings: typeof import('@/lib/wordSyncEngine').computeLineWordTimings;
  resolveWordSyncState: typeof import('@/lib/wordSyncEngine').resolveWordSyncState;
  subscribeFlowVisualFrame: typeof import('@/components/visualizer/ThemeTransitionOrchestrator').subscribeFlowVisualFrame;
  useThemeTransition: typeof import('@/components/visualizer/ThemeTransitionOrchestrator').useThemeTransition;
  runTrackMomentAnalysis: typeof import('@/engine/moments').runTrackMomentAnalysis;
  resolveHiddenWorldScene: typeof import('@/engine/hiddenWorlds').resolveHiddenWorldScene;
  createZustand: typeof import('zustand').create;
}

declare global {
  var __gkOwnerDaastaan: OwnerDaastaanHostApi | undefined;
  var __gkOwnerDaastaanStyles: string[] | undefined;
}

// Owner-only chrome styling injected strictly while DAASTAAN is mounted and removed on unmount.
const DAASTAAN_CHROME_CSS = `
html[data-owner-theme='daastaan'] [data-testid='interactive-seek-scrubber'] > div:first-child {
  height: 1.5px;
  overflow: visible;
  background: rgba(107, 80, 43, 0.44);
  box-shadow: 0 0 8px rgba(200, 155, 84, 0.24);
}
html[data-owner-theme='daastaan'] [data-testid='interactive-seek-scrubber']:hover > div:first-child {
  height: 2.5px;
  background: rgba(145, 110, 56, 0.58);
}
html[data-owner-theme='daastaan'] .cover-progress {
  border-radius: 999px;
  background: linear-gradient(90deg, #8b6633 0%, #c89b54 55%, #f0d7a2 100%);
  box-shadow: 0 0 10px rgba(226, 190, 126, 0.55);
}
html[data-owner-theme='daastaan'] [aria-label='Playback dock'] > div {
  border-color: rgba(200, 155, 84, 0.28);
}
html[data-owner-theme='daastaan'] [aria-label='Playback dock'] .tabular-nums {
  font-family: "Cormorant Garamond", "Playfair Display", Georgia, serif;
  letter-spacing: 0.08em;
  color: rgba(237, 228, 211, 0.86);
}
html[data-owner-theme='daastaan'] .cover-play {
  background: linear-gradient(145deg, #e7c990 0%, #c89b54 62%, #8e6830 100%);
  color: #16100a;
  box-shadow: 0 0 16px rgba(200, 155, 84, 0.28);
}
`;

function attachDaastaanAssets(): () => void {
  const styleEl = document.createElement('style');
  styleEl.dataset.ownerDaastaan = '1';
  styleEl.textContent = [...(globalThis.__gkOwnerDaastaanStyles ?? []), DAASTAAN_CHROME_CSS].join('\n');
  document.head.appendChild(styleEl);

  document.documentElement.dataset.ownerTheme = 'daastaan';

  return () => {
    delete document.documentElement.dataset.ownerTheme;
    styleEl.remove();
  };
}

export function DaastaanStage() {
  useLayoutEffect(attachDaastaanAssets, []);
  return React.createElement(DaastaanTheme);
}

export function mountDaastaan(host: HTMLElement, api: OwnerDaastaanHostApi): () => void {
  globalThis.__gkOwnerDaastaan = api;
  const detach = attachDaastaanAssets();
  if (!api.createRoot) return detach;

  const root = api.createRoot(host);
  root.render(React.createElement(DaastaanTheme));

  return () => {
    root.unmount();
    detach();
  };
}
