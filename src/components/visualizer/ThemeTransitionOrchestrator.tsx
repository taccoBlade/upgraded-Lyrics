'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react';
import { usePlayerStore, CurrentTrack, VisualizerMode } from '@/stores/usePlayerStore';
import {
  TransitionPhase,
  ThemeCoverTransitionConfig,
  THEME_COVER_TRANSITIONS,
} from '@/lib/themeTransitions';

export interface TransitionContextValue {
  phase: TransitionPhase;
  displayedTrack: CurrentTrack;
  incomingTrack: CurrentTrack;
  displayedMode: VisualizerMode;
  incomingMode: VisualizerMode;
  previousMode: VisualizerMode | null;
  isTransitioning: boolean;
  isThemeSwitching: boolean;
  transitionKey: string;
  config: ThemeCoverTransitionConfig;
}

const defaultTrack = usePlayerStore.getState().currentTrack;
const defaultMode = usePlayerStore.getState().visualizerMode;

const TransitionContext = createContext<TransitionContextValue>({
  phase: 'idle',
  displayedTrack: defaultTrack,
  incomingTrack: defaultTrack,
  displayedMode: defaultMode,
  incomingMode: defaultMode,
  previousMode: null,
  isTransitioning: false,
  isThemeSwitching: false,
  transitionKey: `${defaultTrack.id}-${defaultMode}-0`,
  config: THEME_COVER_TRANSITIONS[defaultMode] || THEME_COVER_TRANSITIONS['void'],
});

export function useThemeTransition() {
  return useContext(TransitionContext);
}

interface ThemeTransitionOrchestratorProps {
  children: React.ReactNode;
}

export function ThemeTransitionOrchestrator({ children }: ThemeTransitionOrchestratorProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);

  const [displayedTrack, setDisplayedTrack] = useState<CurrentTrack>(currentTrack);
  const [displayedMode, setDisplayedMode] = useState<VisualizerMode>(visualizerMode);
  const [previousMode, setPreviousMode] = useState<VisualizerMode | null>(null);
  const [phase, setPhase] = useState<TransitionPhase>('idle');
  const [isThemeSwitching, setIsThemeSwitching] = useState(false);
  const [transitionCounter, setTransitionCounter] = useState(0);

  const incomingTrackRef = useRef<CurrentTrack>(currentTrack);
  const incomingModeRef = useRef<VisualizerMode>(visualizerMode);
  const activeTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Keep track of initialized status
  const isInitializedRef = useRef(false);

  useEffect(() => {
    incomingTrackRef.current = currentTrack;
    incomingModeRef.current = visualizerMode;

    if (!isInitializedRef.current) {
      isInitializedRef.current = true;
      setDisplayedTrack(currentTrack);
      setDisplayedMode(visualizerMode);
      return;
    }

    // Check if anything actually changed
    const trackChanged = currentTrack.id !== displayedTrack.id || currentTrack.albumArt !== displayedTrack.albumArt;
    const modeChanged = visualizerMode !== displayedMode;

    if (!trackChanged && !modeChanged) {
      return;
    }

    // Clear any pending timeout
    if (activeTimerRef.current) {
      clearTimeout(activeTimerRef.current);
      activeTimerRef.current = null;
    }

    // Handle instant, clean theme switching
    if (modeChanged) {
      setDisplayedMode(visualizerMode);
      setPhase('idle');
      setTransitionCounter((c) => c + 1);
      return;
    }

    // Handle track changes within same theme (song cover transitions)
    if (trackChanged) {
      if (usePlayerStore.getState().crossfadeOwner === currentTrack.id) {
        setDisplayedTrack(currentTrack);
        setPhase('idle');
        return;
      }
      const currentConfig = THEME_COVER_TRANSITIONS[displayedMode] || THEME_COVER_TRANSITIONS['void'];
      const exitMs = displayedMode === 'constellation' ? 100 : currentConfig.exitDurationMs;
      const enterMs = displayedMode === 'constellation' ? 100 : currentConfig.enterDurationMs;

      setPhase('exit');
      setIsThemeSwitching(false);
      setTransitionCounter((c) => c + 1);

      activeTimerRef.current = setTimeout(() => {
        setDisplayedTrack(incomingTrackRef.current);
        setPhase('enter');

        activeTimerRef.current = setTimeout(() => {
          setPhase('idle');
          activeTimerRef.current = null;
        }, enterMs);
      }, exitMs);
    }

    return () => {
      if (activeTimerRef.current) {
        clearTimeout(activeTimerRef.current);
      }
    };
  }, [currentTrack.id, currentTrack.albumArt, visualizerMode, displayedTrack.id, displayedTrack.albumArt, displayedMode]);

  const activeConfig = useMemo(() => {
    return THEME_COVER_TRANSITIONS[displayedMode] || THEME_COVER_TRANSITIONS['void'];
  }, [displayedMode]);

  const value: TransitionContextValue = useMemo(() => {
    return {
      phase,
      displayedTrack,
      incomingTrack: incomingTrackRef.current,
      displayedMode,
      incomingMode: incomingModeRef.current,
      previousMode,
      isTransitioning: phase !== 'idle',
      isThemeSwitching,
      transitionKey: `${displayedTrack.id}-${displayedMode}-${transitionCounter}`,
      config: activeConfig,
    };
  }, [phase, displayedTrack, displayedMode, previousMode, isThemeSwitching, transitionCounter, activeConfig]);

  return <TransitionContext.Provider value={value}>{children}</TransitionContext.Provider>;
}

export default ThemeTransitionOrchestrator;
