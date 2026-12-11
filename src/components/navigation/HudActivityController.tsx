'use client';

import { youtubeVideoId } from '@/lib/youtubeMusic';
import { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';

export const HUD_IDLE_DIM_MS = 3200;

export interface HudDimSuppressContext {
  isPlaying: boolean;
  hasSelectedTrack: boolean;
  isHudVisible: boolean;
  isSearchDrawerOpen: boolean;
  isQueueDrawerOpen: boolean;
  isMomentsDrawerOpen: boolean;
  isSetupModalOpen: boolean;
  hasPlaybackError: boolean;
  hasOpenDialog?: boolean;
}

/**
 * Determines whether cinematic chrome dimming must be paused so focused, paused,
 * error, idle, or overlay states remain fully legible and effortless to use.
 */
export function shouldSuppressHudDim(ctx: HudDimSuppressContext): boolean {
  if (!ctx.isHudVisible) return true;
  if (!ctx.isPlaying || !ctx.hasSelectedTrack) return true;
  if (ctx.hasPlaybackError) return true;
  if (
    ctx.isSearchDrawerOpen ||
    ctx.isQueueDrawerOpen ||
    ctx.isMomentsDrawerOpen ||
    ctx.isSetupModalOpen ||
    ctx.hasOpenDialog
  ) {
    return true;
  }
  return false;
}

export function HudActivityController() {
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const mode = usePlayerStore((s) => s.mode);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const isSearchDrawerOpen = usePlayerStore((s) => s.isSearchDrawerOpen);
  const isQueueDrawerOpen = usePlayerStore((s) => s.isQueueDrawerOpen);
  const isMomentsDrawerOpen = usePlayerStore((s) => s.isMomentsDrawerOpen);
  const playbackError = usePlayerStore((s) => s.playbackError);
  const setIsHudDimmed = usePlayerStore((s) => s.setIsHudDimmed);
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);

  const hasSelectedTrack = Boolean(
    currentTrack?.title && (mode === 'demo' ? (currentTrack.audioSrc || youtubeVideoId(currentTrack.id)) : currentTrack.spotifyUri)
  );
  const suppress = shouldSuppressHudDim({
    isPlaying,
    hasSelectedTrack,
    isHudVisible,
    isSearchDrawerOpen,
    isQueueDrawerOpen,
    isMomentsDrawerOpen,
    isSetupModalOpen,
    hasPlaybackError: Boolean(playbackError),
  });

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActivityRef = useRef<number>(0);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    if (suppress) {
      clearTimer();
      setIsHudDimmed(false);
      return;
    }

    const scheduleDim = () => {
      clearTimer();
      timerRef.current = setTimeout(() => {
        const hasOpenDialog = Boolean(document.querySelector('dialog[open]'));
        const activeEl = document.activeElement;
        const isInteractiveFocused =
          activeEl instanceof HTMLElement &&
          activeEl !== document.body &&
          activeEl.closest('[data-flora-hud], footer, aside, header') !== null;
        if (hasOpenDialog || isInteractiveFocused) {
          scheduleDim();
          return;
        }
        setIsHudDimmed(true);
      }, HUD_IDLE_DIM_MS);
    };

    const wakeHud = () => {
      const now = Date.now();
      if (usePlayerStore.getState().isHudDimmed) {
        setIsHudDimmed(false);
      }
      if (now - lastActivityRef.current < 150) return;
      lastActivityRef.current = now;
      scheduleDim();
    };

    scheduleDim();

    window.addEventListener('pointermove', wakeHud, { passive: true });
    window.addEventListener('pointerdown', wakeHud, { passive: true });
    window.addEventListener('touchstart', wakeHud, { passive: true });
    window.addEventListener('keydown', wakeHud);
    window.addEventListener('wheel', wakeHud, { passive: true });
    window.addEventListener('focusin', wakeHud);
    window.addEventListener('focusout', scheduleDim);

    return () => {
      clearTimer();
      window.removeEventListener('pointermove', wakeHud);
      window.removeEventListener('pointerdown', wakeHud);
      window.removeEventListener('touchstart', wakeHud);
      window.removeEventListener('keydown', wakeHud);
      window.removeEventListener('wheel', wakeHud);
      window.removeEventListener('focusin', wakeHud);
      window.removeEventListener('focusout', scheduleDim);
    };
  }, [suppress, setIsHudDimmed]);

  return null;
}
