'use client';

import { useEffect, useRef } from 'react';
import { getSharedFrameBus } from '@/engine/runtime';
import { runTrackMomentAnalysis, type PredictedMoment } from '@/engine/moments';
import { usePlayerStore } from '@/stores/usePlayerStore';

/**
 * Selects the highest-scoring highlight window (chronological order in moments[]
 * does not guarantee highest rankScore).
 */
export function selectPeakMoment(moments: readonly PredictedMoment[]): PredictedMoment | null {
  if (!moments || moments.length === 0) return null;
  let peak = moments[0];
  for (let i = 1; i < moments.length; i++) {
    if (moments[i].rankScore > peak.rankScore) {
      peak = moments[i];
    }
  }
  return peak;
}

/**
 * Automatically eases HUD off when playback reaches the track's strongest predicted
 * moment, and eases HUD back on after exiting it (unless the user already toggled HUD).
 */
export function MomentHudController() {
  const trackId = usePlayerStore((s) => s.currentTrack.id);
  const audioSrc = usePlayerStore((s) => s.currentTrack.audioSrc);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);

  const peakRef = useRef<PredictedMoment | null>(null);
  const autoHiddenIdRef = useRef<string | null>(null);
  const dismissedIdRef = useRef<string | null>(null);

  useEffect(() => {
    // Track switched: restore HUD if we previously auto-hid it
    if (autoHiddenIdRef.current) {
      autoHiddenIdRef.current = null;
      usePlayerStore.getState().setIsHudVisible(true);
    }
    dismissedIdRef.current = null;
    peakRef.current = null;

    if (!trackId || durationMs < 10000) return;

    const controller = new AbortController();
    runTrackMomentAnalysis(trackId, lyrics, durationMs, audioSrc, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        peakRef.current = selectPeakMoment(res.moments);
      })
      .catch(() => {});

    return () => {
      controller.abort();
    };
  }, [trackId, audioSrc, lyrics, durationMs]);

  useEffect(() => {
    const syncHudWithMoment = (timeMs: number) => {
      const peak = peakRef.current;
      const state = usePlayerStore.getState();

      if (!peak) {
        if (autoHiddenIdRef.current) {
          autoHiddenIdRef.current = null;
          state.setIsHudVisible(true);
        }
        return;
      }

      const inPeak =
        state.isPlaying &&
        timeMs >= peak.startMs &&
        timeMs <= peak.endMs;

      const overlayBlocking =
        state.isMomentsDrawerOpen ||
        state.isSearchDrawerOpen ||
        state.isQueueDrawerOpen ||
        state.isSoundLabOpen ||
        (typeof document !== 'undefined' && Boolean(document.querySelector('dialog[open]')));

      if (autoHiddenIdRef.current === peak.id) {
        // User manually revealed HUD ('H' or clock tap) during this peak -> honor it
        if (state.isHudVisible) {
          dismissedIdRef.current = peak.id;
          autoHiddenIdRef.current = null;
          return;
        }
        // Left the moment or paused/opened an overlay -> ease HUD back in
        if (!inPeak || overlayBlocking) {
          autoHiddenIdRef.current = null;
          state.setIsHudVisible(true);
        }
        return;
      }

      if (
        inPeak &&
        !overlayBlocking &&
        state.isHudVisible &&
        dismissedIdRef.current !== peak.id
      ) {
        autoHiddenIdRef.current = peak.id;
        state.setIsHudVisible(false);
      } else if (!inPeak && dismissedIdRef.current === peak.id) {
        dismissedIdRef.current = null;
      }
    };

    const unsubBus = getSharedFrameBus().subscribe((snap) => {
      syncHudWithMoment(snap.timeMs);
    });

    const unsubStore = usePlayerStore.subscribe((state, prev) => {
      if (
        state.isHudVisible !== prev.isHudVisible ||
        state.isPlaying !== prev.isPlaying ||
        state.isMomentsDrawerOpen !== prev.isMomentsDrawerOpen ||
        state.isSearchDrawerOpen !== prev.isSearchDrawerOpen ||
        state.isQueueDrawerOpen !== prev.isQueueDrawerOpen ||
        state.isSoundLabOpen !== prev.isSoundLabOpen
      ) {
        syncHudWithMoment(state.currentTimeMs);
      }
    });

    return () => {
      unsubBus();
      unsubStore();
      if (autoHiddenIdRef.current) {
        autoHiddenIdRef.current = null;
        usePlayerStore.getState().setIsHudVisible(true);
      }
    };
  }, []);

  return null;
}
