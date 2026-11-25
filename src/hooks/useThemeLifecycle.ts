'use client';

import { useEffect, useRef } from 'react';
import { getSharedFrameBus } from '@/engine/runtime';
import type { FrameSnapshot, IThemeLifecycle } from '@/engine/types/runtime';

export interface UseThemeLifecycleOptions {
  readonly onFrame?: (snapshot: FrameSnapshot) => void;
  readonly onDispose?: () => void;
}

/**
 * Universal Theme Lifecycle Hook (IThemeLifecycle Contract).
 * Connects visualizer themes to the decoupled 60 FPS FrameBus,
 * completely bypassing React state reconciliation, and enforces
 * clean context disposal (WEBGL_lose_context) on theme unmount.
 */
export function useThemeLifecycle(options?: UseThemeLifecycleOptions) {
  const latestSnapshotRef = useRef<FrameSnapshot | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const frameBus = getSharedFrameBus();
    const unsubscribe = frameBus.subscribe((snapshot) => {
      latestSnapshotRef.current = snapshot;
      if (optionsRef.current?.onFrame) {
        optionsRef.current.onFrame(snapshot);
      }
    });

    return () => {
      unsubscribe();
      if (optionsRef.current?.onDispose) {
        optionsRef.current.onDispose();
      }
    };
  }, []);

  return latestSnapshotRef;
}
