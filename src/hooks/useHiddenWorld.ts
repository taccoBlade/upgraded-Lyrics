'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import { getDailyVariation } from '@/engine/director';
import {
  resolveHiddenWorldScene,
  type HiddenWorldSceneState,
} from '@/engine/hiddenWorlds';
import {
  useAccountFeatureAccess,
  isFeatureEntitledForCurrentIdentity,
} from '@/lib/account/entitlements';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import type { LyricLine } from '@/lib/lrclib';

/**
 * Coarse Hidden Worlds React state + zero-churn 60 FPS FrameBus CSS variable projection.
 * Canvas/WebGL themes can read `sceneRef.current` inside `onFrame` for 60 FPS deterministic
 * positioning without causing React re-renders, while DOM/SVG themes read `--hw-*` CSS vars
 * directly on `containerRef` plus coarse chapter/phase transitions.
 */
export function useHiddenWorld(
  themeId: VisualizerMode,
  customLyrics?: LyricLine[],
  containerRef?: React.RefObject<HTMLElement | null>
) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const lyricsStatus = usePlayerStore((s) => s.lyricsStatus);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isHiddenWorldsEnabled = usePlayerStore((s) => s.isHiddenWorldsEnabled);
  const hasHiddenWorldAccess = useAccountFeatureAccess('hiddenWorlds');
  const effectiveHiddenWorldsEnabled = isHiddenWorldsEnabled && hasHiddenWorldAccess;
  const reducedMotion = useReducedMotion() ?? false;

  const lyrics = customLyrics || storeLyrics;
  const daily = useMemo(
    () => getDailyVariation(themeId, currentTrack?.id || 'default'),
    [themeId, currentTrack?.id]
  );

  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
    isMobile: typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      setViewport((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height, isMobile: width < 640 }
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const envMeta = useMemo(() => {
    if (typeof navigator === 'undefined') {
      return { hardwareConcurrency: 8, saveData: false };
    }
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    return {
      hardwareConcurrency: nav.hardwareConcurrency ?? 8,
      saveData: Boolean(nav.connection?.saveData),
    };
  }, []);

  const buildScene = (timeMs: number): HiddenWorldSceneState =>
    resolveHiddenWorldScene({
      trackKey: currentTrack?.id || currentTrack?.title || 'unselected',
      playbackPositionMs: timeMs,
      durationMs,
      syncOffsetMs,
      lyrics,
      lyricsStatus,
      viewport,
      reducedMotion,
      hardwareConcurrency: envMeta.hardwareConcurrency,
      saveData: envMeta.saveData,
      isPlaying,
      dailySeedOffset: daily.seed,
    });

  const [coarseScene, setCoarseScene] = useState<HiddenWorldSceneState>(() =>
    buildScene(currentTimeMs)
  );
  const sceneRef = useRef<HiddenWorldSceneState>(coarseScene);
  const coarseKeyRef = useRef<string>('');

  const projectToDom = (scene: HiddenWorldSceneState) => {
    const el = containerRef?.current;
    if (!el) return;
    const style = el.style;
    const sec = scene.elapsedMs / 1000;
    const osc = 0.5 + 0.5 * Math.sin(sec * 0.72);
    const sheenPct = -65 + ((sec * 22) % 180);
    style.setProperty('--hw-progress', scene.normalizedProgress.toFixed(4));
    style.setProperty('--hw-track-progress', scene.trackProgress.toFixed(4));
    style.setProperty('--hw-elapsed-s', sec.toFixed(3));
    style.setProperty('--hw-osc', osc.toFixed(4));
    style.setProperty('--hw-sheen-pct', `${sheenPct.toFixed(2)}%`);
    style.setProperty('--hw-handoff', scene.handoffProgress.toFixed(4));
    style.setProperty('--hw-chapter', String(scene.chapter));
    style.setProperty('--hw-is-gap', scene.mode === 'LYRICS_ACTIVE' ? '0' : '1');
  };

  // Immediate deterministic update when dependencies or seeked position change (even when paused)
  useEffect(() => {
    const next = buildScene(currentTimeMs);
    sceneRef.current = next;
    projectToDom(next);

    const key = [
      next.mode,
      next.intervalId,
      next.phase,
      next.chapter,
      next.shotTier,
      next.qualityTier,
      next.previousLyric?.text ?? '',
      next.nextLyric?.text ?? '',
      effectiveHiddenWorldsEnabled ? '1' : '0',
    ].join('|');

    if (key !== coarseKeyRef.current) {
      coarseKeyRef.current = key;
      setCoarseScene(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentTrack?.id,
    currentTrack?.title,
    durationMs,
    syncOffsetMs,
    lyrics,
    lyricsStatus,
    viewport.width,
    viewport.height,
    reducedMotion,
    isPlaying,
    effectiveHiddenWorldsEnabled,
    daily.seed,
    currentTimeMs,
  ]);

  // High-frequency 60 FPS updates bypassing React unless coarse phase/chapter/mode flips
  useThemeLifecycle({
    onFrame: (snap) => {
      if (!effectiveHiddenWorldsEnabled || !isFeatureEntitledForCurrentIdentity('hiddenWorlds')) return;
      const next = resolveHiddenWorldScene({
        trackKey: currentTrack?.id || currentTrack?.title || 'unselected',
        playbackPositionMs: snap.timeMs,
        durationMs,
        syncOffsetMs,
        lyrics,
        lyricsStatus,
        viewport,
        reducedMotion,
        hardwareConcurrency: envMeta.hardwareConcurrency,
        saveData: envMeta.saveData,
        isPlaying: snap.isPlaying,
        dailySeedOffset: daily.seed,
      });
      sceneRef.current = next;
      projectToDom(next);

      const key = [
        next.mode,
        next.intervalId,
        next.phase,
        next.chapter,
        next.shotTier,
        next.qualityTier,
        next.previousLyric?.text ?? '',
        next.nextLyric?.text ?? '',
        '1',
      ].join('|');

      if (key !== coarseKeyRef.current) {
        coarseKeyRef.current = key;
        setCoarseScene(next);
      }
    },
  });

  return {
    scene: coarseScene,
    sceneRef,
    isHiddenWorldActive:
      effectiveHiddenWorldsEnabled &&
      coarseScene.mode !== 'LYRICS_ACTIVE' &&
      Boolean(currentTrack?.title || currentTrack?.id),
    isHiddenWorldsEnabled: effectiveHiddenWorldsEnabled,
    daily,
  };
}
