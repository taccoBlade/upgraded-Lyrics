'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore, CurrentTrack, VisualizerMode } from '@/stores/usePlayerStore';
import { fetchLyrics, type LyricLine } from '@/lib/lrclib';
import { getSharedFrameBus } from '@/engine/runtime';
import {
  TransitionPhase,
  ThemeCoverTransitionConfig,
  THEME_COVER_TRANSITIONS,
} from '@/lib/themeTransitions';
import {
  createIdleFlowFrameSnapshot,
  evaluateVisualEnvelope,
  getThemeFlowDirector,
  resolveFlowIntensity,
  selectNextThemeVariant,
  type FlowTransitionIntensity,
  type FlowTransitionKind,
  type FlowVisualFrameSnapshot,
  type FlowVisualPhase,
  type FlowVisualState,
  type ThemeFlowDirectorSpec,
} from '@/engine/flow';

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
  flowVisual: FlowVisualState;
  incomingLyrics: LyricLine[];
  outgoingLastLyric: string;
  directorSpec: ThemeFlowDirectorSpec;
}

type FrameListener = (frame: FlowVisualFrameSnapshot) => void;
const frameListeners = new Set<FrameListener>();
let currentFlowVisualFrame: FlowVisualFrameSnapshot = createIdleFlowFrameSnapshot('constellation');

export function getCurrentFlowVisualFrame(): FlowVisualFrameSnapshot {
  return currentFlowVisualFrame;
}

export function subscribeFlowVisualFrame(listener: FrameListener): () => void {
  frameListeners.add(listener);
  listener(currentFlowVisualFrame);
  return () => {
    frameListeners.delete(listener);
  };
}

function broadcastFlowFrame(frame: FlowVisualFrameSnapshot) {
  currentFlowVisualFrame = frame;
  if (typeof document !== 'undefined') {
    const rootStyle = document.documentElement.style;
    if (frame.isActive) {
      rootStyle.setProperty('--flow-phase', frame.phase);
      rootStyle.setProperty('--flow-depart', frame.depart.toFixed(4));
      rootStyle.setProperty('--flow-blend', frame.blend.toFixed(4));
      rootStyle.setProperty('--flow-arrive', frame.arrive.toFixed(4));
      rootStyle.setProperty('--flow-progress', frame.progress.toFixed(4));
      rootStyle.setProperty('--flow-out-gain', frame.outgoingGain.toFixed(4));
      rootStyle.setProperty('--flow-in-gain', frame.incomingGain.toFixed(4));
      rootStyle.setProperty('--flow-intensity', frame.intensityScalar.toFixed(3));
      rootStyle.setProperty('--flow-variant', String(frame.variantIndex));
      document.documentElement.dataset.flowPhase = frame.phase;
    } else if (document.documentElement.dataset.flowPhase && document.documentElement.dataset.flowPhase !== 'idle') {
      rootStyle.setProperty('--flow-phase', 'idle');
      rootStyle.setProperty('--flow-depart', '0');
      rootStyle.setProperty('--flow-blend', '0');
      rootStyle.setProperty('--flow-arrive', '0');
      rootStyle.setProperty('--flow-progress', '0');
      rootStyle.setProperty('--flow-out-gain', '1');
      rootStyle.setProperty('--flow-in-gain', '0');
      rootStyle.setProperty('--flow-intensity', '0.9');
      document.documentElement.dataset.flowPhase = 'idle';
    }
  }
  frameListeners.forEach((cb) => cb(frame));
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

const defaultTrack = usePlayerStore.getState().currentTrack;
const defaultMode = usePlayerStore.getState().visualizerMode;
const defaultDirector = getThemeFlowDirector(defaultMode);

const INITIAL_FLOW_VISUAL_STATE: FlowVisualState = {
  phase: 'idle',
  kind: 'flow_mix',
  intensity: 'cinematic',
  variantIndex: 0,
  variantId: defaultDirector.variants[0].id,
  outgoingTrackId: defaultTrack.id || null,
  incomingTrackId: null,
  outgoingTitle: defaultTrack.title || '',
  incomingTitle: '',
  outgoingArtist: defaultTrack.artist || '',
  incomingArtist: '',
  outgoingAlbumArt: defaultTrack.albumArt || '',
  incomingAlbumArt: '',
  incomingAlbumArtReady: false,
  outgoingPositionMs: 0,
  incomingPositionMs: 0,
  outgoingDurationMs: defaultTrack.durationMs || 0,
  incomingDurationMs: 0,
  transitionProgress: 0,
  departProgress: 0,
  blendProgress: 0,
  arriveProgress: 0,
  outgoingGain: 1,
  incomingGain: 0,
  gainDerived: true,
  cueOutMs: 0,
  cueInMs: 0,
  transitionDurationMs: 0,
  activeThemeId: defaultMode,
  strategy: null,
  confidence: 0.5,
  prefersReducedMotion: false,
  isMobile: false,
};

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
  flowVisual: INITIAL_FLOW_VISUAL_STATE,
  incomingLyrics: [],
  outgoingLastLyric: '',
  directorSpec: defaultDirector,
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
  const flowLiveTelemetry = usePlayerStore((s) => s.flowLiveTelemetry);
  const lastTransitionKind = usePlayerStore((s) => s.lastTransitionKind);
  const lastTransitionSeq = usePlayerStore((s) => s.lastTransitionSeq);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const prefersReducedMotion = useReducedMotion() ?? false;

  const [displayedTrack, setDisplayedTrack] = useState<CurrentTrack>(currentTrack);
  const [displayedMode, setDisplayedMode] = useState<VisualizerMode>(visualizerMode);
  const [previousMode, setPreviousMode] = useState<VisualizerMode | null>(null);
  const [phase, setPhase] = useState<TransitionPhase>('idle');
  const [isThemeSwitching, setIsThemeSwitching] = useState(false);
  const [transitionCounter, setTransitionCounter] = useState(0);

  const [flowPhase, setFlowPhase] = useState<FlowVisualPhase>('idle');
  const [flowKind, setFlowKind] = useState<FlowTransitionKind>('flow_mix');
  const [flowIntensity, setFlowIntensity] = useState<FlowTransitionIntensity>('cinematic');
  const [flowIntensityScalar, setFlowIntensityScalar] = useState<number>(0.9);
  const [variantState, setVariantState] = useState<{ index: number; id: string }>({
    index: 0,
    id: getThemeFlowDirector(visualizerMode).variants[0].id,
  });
  const [incomingLyrics, setIncomingLyrics] = useState<LyricLine[]>([]);
  const [outgoingLastLyric, setOutgoingLastLyric] = useState<string>('');
  const [incomingArtReady, setIncomingArtReady] = useState<boolean>(false);
  const lastSpokenRef = useRef<{ trackId: string; text: string }>({ trackId: '', text: '' });
  const pinnedOutgoingArtRef = useRef<string>('');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  const incomingTrackRef = useRef<CurrentTrack>(currentTrack);
  const incomingModeRef = useRef<VisualizerMode>(visualizerMode);
  const activeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInitializedRef = useRef(false);
  const lastVariantByThemeRef = useRef<Record<string, number>>({});
  const preloadedArtRef = useRef<string>('');
  const preloadedLyricsIdRef = useRef<string>('');
  const activeSkipRef = useRef<{
    kind: FlowTransitionKind;
    active: boolean;
    stage: 'blending' | 'arriving';
    elapsedMs: number;
    blendDurMs: number;
    arriveDurMs: number;
    outgoingTrack: CurrentTrack;
    incomingTrack: CurrentTrack;
  } | null>(null);
  const smoothBlendRef = useRef<{ value: number; lastTelemetryMs: number; incomingId: string }>({
    value: 0,
    lastTelemetryMs: 0,
    incomingId: '',
  });
  const arrivalStateRef = useRef<{ active: boolean; elapsedMs: number; durMs: number }>({
    active: false,
    elapsedMs: 0,
    durMs: 1_400,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Capture closing spoken lyric of the active track so Song A melts seamlessly into Song B
  useEffect(() => {
    return usePlayerStore.subscribe((s) => {
      if (s.flowLiveTelemetry.status === 'EXECUTING') return;
      const line = s.activeLineIndex >= 0 ? s.lyrics[s.activeLineIndex]?.text?.trim() : '';
      if (line && s.currentTrack.id) {
        lastSpokenRef.current = { trackId: s.currentTrack.id, text: line };
      }
    });
  }, []);

  const directorSpec = useMemo(() => getThemeFlowDirector(displayedMode), [displayedMode]);

  const pickNextVariant = (mode: VisualizerMode, trackSeed: string) => {
    const prev = lastVariantByThemeRef.current[mode] ?? null;
    let hash = 0;
    for (let i = 0; i < trackSeed.length; i++) {
      hash = (Math.imul(hash, 31) + trackSeed.charCodeAt(i)) | 0;
    }
    const picked = selectNextThemeVariant(mode, prev, hash + transitionCounter + 1);
    lastVariantByThemeRef.current[mode] = picked.index;
    setVariantState({ index: picked.index, id: picked.variant.id });
    return picked;
  };

  // Preload incoming artwork + non-destructive lyrics whenever FLOW arms a next track
  const telemetryPlan = flowLiveTelemetry.plan;
  const upcomingArtUrl = telemetryPlan?.incomingAlbumArt || '';
  const upcomingTrackId = telemetryPlan?.incomingTrackId || '';
  const upcomingTitle = telemetryPlan?.incomingTitle || '';
  const upcomingArtist = telemetryPlan?.incomingArtist || '';

  useEffect(() => {
    if (!upcomingArtUrl || typeof Image === 'undefined') {
      setIncomingArtReady(false);
      return;
    }
    if (preloadedArtRef.current === upcomingArtUrl) {
      return;
    }
    let cancelled = false;
    setIncomingArtReady(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        preloadedArtRef.current = upcomingArtUrl;
        setIncomingArtReady(true);
      }
    };
    img.onerror = () => {
      if (!cancelled) setIncomingArtReady(false);
    };
    img.src = upcomingArtUrl;
    return () => {
      cancelled = true;
    };
  }, [upcomingArtUrl]);

  useEffect(() => {
    if (!upcomingTrackId || !upcomingTitle || preloadedLyricsIdRef.current === upcomingTrackId) {
      return;
    }
    let cancelled = false;
    preloadedLyricsIdRef.current = upcomingTrackId;
    const queue = usePlayerStore.getState().queue;
    const queuedTrack = queue.find((q) => q.id === upcomingTrackId);
    const durSec = queuedTrack?.durationMs ? queuedTrack.durationMs / 1000 : undefined;

    fetchLyrics(upcomingTitle, upcomingArtist, durSec)
      .then((res) => {
        if (cancelled) return;
        setIncomingLyrics(res?.synced ?? []);
      })
      .catch(() => {
        if (!cancelled) setIncomingLyrics([]);
      });

    return () => {
      cancelled = true;
    };
  }, [upcomingTrackId, upcomingTitle, upcomingArtist]);

  // React to authoritative FLOW telemetry (`ARMED` / `EXECUTING` / `IDLE`)
  useEffect(() => {
    if (flowLiveTelemetry.status === 'EXECUTING' && flowLiveTelemetry.plan) {
      const p = flowLiveTelemetry.plan;
      activeSkipRef.current = null;
      arrivalStateRef.current.active = false;
      if (smoothBlendRef.current.incomingId !== p.incomingTrackId) {
        smoothBlendRef.current = {
          value: flowLiveTelemetry.progress,
          lastTelemetryMs: performance.now(),
          incomingId: p.incomingTrackId,
        };
        pickNextVariant(displayedMode, p.incomingTrackId);
      } else {
        smoothBlendRef.current.value = Math.max(smoothBlendRef.current.value, flowLiveTelemetry.progress);
        smoothBlendRef.current.lastTelemetryMs = performance.now();
      }

      const resolvedInt = resolveFlowIntensity({
        durationMs: p.durationMs,
        harmonicScore: p.harmonicScore,
        confidence: p.confidence,
        tempoLocked: p.tempoLocked,
        bpmOut: p.outgoingBpm,
        bpmIn: p.incomingBpm,
      });
      setFlowIntensity(resolvedInt.intensity);
      setFlowIntensityScalar(resolvedInt.scalar);
      setFlowKind('flow_mix');
      setFlowPhase('blending');
      setPhase('exit');
      return;
    }

    if (flowLiveTelemetry.status === 'ARMED' && flowLiveTelemetry.plan) {
      const p = flowLiveTelemetry.plan;
      const nowMs = usePlayerStore.getState().currentTimeMs;
      const distMs = p.cueOutMs - nowMs;
      const nextPhase: FlowVisualPhase = distMs <= directorSpec.departureWindowMs ? 'departing' : 'preparing';

      if (flowPhase === 'idle' || flowPhase === 'cancelled' || flowPhase === 'complete') {
        pickNextVariant(displayedMode, p.incomingTrackId);
      }
      const resolvedInt = resolveFlowIntensity({
        durationMs: p.durationMs,
        harmonicScore: p.harmonicScore,
        confidence: p.confidence,
        tempoLocked: p.tempoLocked,
        bpmOut: p.outgoingBpm,
        bpmIn: p.incomingBpm,
      });
      setFlowIntensity(resolvedInt.intensity);
      setFlowIntensityScalar(resolvedInt.scalar);
      setFlowKind('flow_mix');
      setFlowPhase(nextPhase);
      return;
    }

    // Telemetry returned to IDLE without track swap -> cancelled/reset cleanly
    if (
      flowLiveTelemetry.status === 'IDLE' &&
      (flowPhase === 'preparing' || flowPhase === 'departing' || flowPhase === 'blending') &&
      !activeSkipRef.current
    ) {
      setFlowPhase('idle');
      setPhase('idle');
      setIncomingLyrics([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowLiveTelemetry.status, flowLiveTelemetry.progress, flowLiveTelemetry.plan?.incomingTrackId, displayedMode]);

  // Handle track changes + theme switching
  useEffect(() => {
    const prevDisplayed = displayedTrack;
    incomingTrackRef.current = currentTrack;
    incomingModeRef.current = visualizerMode;

    if (!isInitializedRef.current) {
      isInitializedRef.current = true;
      setDisplayedTrack(currentTrack);
      setDisplayedMode(visualizerMode);
      return;
    }

    const trackChanged = currentTrack.id !== displayedTrack.id || currentTrack.albumArt !== displayedTrack.albumArt;
    const modeChanged = visualizerMode !== displayedMode;

    if (!trackChanged && !modeChanged) {
      return;
    }

    if (activeTimerRef.current) {
      clearTimeout(activeTimerRef.current);
      activeTimerRef.current = null;
    }

    // Immediate clean theme switch: never leave mid-transition artifacts across incompatible worlds
    if (modeChanged) {
      activeSkipRef.current = null;
      arrivalStateRef.current.active = false;
      setPreviousMode(displayedMode);
      setDisplayedMode(visualizerMode);
      setDisplayedTrack(currentTrack);
      setPhase('idle');
      setFlowPhase('idle');
      setIsThemeSwitching(false);
      setTransitionCounter((c) => c + 1);
      return;
    }

    // Track change inside active theme
    if (trackChanged) {
      const currentSpec = getThemeFlowDirector(displayedMode);
      const isSeamlessFlow = lastTransitionKind === 'flow_mix' || flowPhase === 'blending';

      if (isSeamlessFlow) {
        // ACT II -> ACT III settle cleanly onto incoming track while holding Song A art/lyric memory through settle
        pinnedOutgoingArtRef.current = prevDisplayed.albumArt || '';
        const stNow = usePlayerStore.getState();
        const fallbackPrevText =
          lastSpokenRef.current.trackId === prevDisplayed.id
            ? lastSpokenRef.current.text
            : stNow.activeLineIndex >= 0 && prevDisplayed.id === stNow.currentTrack.id
              ? stNow.lyrics[stNow.activeLineIndex]?.text || ''
              : '';
        setOutgoingLastLyric(fallbackPrevText);
        activeSkipRef.current = null;
        arrivalStateRef.current = {
          active: true,
          elapsedMs: 0,
          durMs: prefersReducedMotion ? 280 : currentSpec.arrivalWindowMs,
        };
        setDisplayedTrack(currentTrack);
        setFlowKind('flow_mix');
        setFlowPhase('arriving');
        setPhase('enter');
        setTransitionCounter((c) => c + 1);
        setIncomingLyrics([]);
        return;
      }

      // Manual Skip or Direct Select -> fluid multi-layer overlap (never an abrupt instant cut)
      const kind: FlowTransitionKind = lastTransitionKind === 'manual_skip' ? 'manual_skip' : 'flow_mix';
      const totalMs = prefersReducedMotion ? 260 : currentSpec.manualSkipMs;
      const blendDurMs = Math.round(totalMs * 0.56);
      const arriveDurMs = Math.max(420, totalMs - blendDurMs);
      const stNow = usePlayerStore.getState();
      setOutgoingLastLyric(
        lastSpokenRef.current.trackId === prevDisplayed.id ? lastSpokenRef.current.text : ''
      );
      pinnedOutgoingArtRef.current = prevDisplayed.albumArt || '';

      pickNextVariant(displayedMode, currentTrack.id);
      activeSkipRef.current = {
        kind,
        active: true,
        stage: 'blending',
        elapsedMs: 0,
        blendDurMs,
        arriveDurMs,
        outgoingTrack: prevDisplayed,
        incomingTrack: currentTrack,
      };
      setFlowKind(kind);
      setFlowIntensity('cinematic');
      setFlowIntensityScalar(0.92);
      setFlowPhase('blending');
      setPhase('exit');
      setTransitionCounter((c) => c + 1);

      activeTimerRef.current = setTimeout(() => {
        setDisplayedTrack(incomingTrackRef.current);
        setPhase('enter');
        setFlowPhase('arriving');
        if (activeSkipRef.current) {
          activeSkipRef.current.stage = 'arriving';
          activeSkipRef.current.elapsedMs = 0;
        }
        activeTimerRef.current = setTimeout(() => {
          activeSkipRef.current = null;
          pinnedOutgoingArtRef.current = '';
          setOutgoingLastLyric('');
          setPhase('idle');
          setFlowPhase('idle');
          activeTimerRef.current = null;
        }, arriveDurMs);
      }, blendDurMs);
    }

    return () => {
      if (activeTimerRef.current) {
        clearTimeout(activeTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack.id, currentTrack.albumArt, visualizerMode, lastTransitionSeq]);

  // Single 60 FPS FrameBus bridge driving CSS custom properties + imperative theme listeners
  useEffect(() => {
    const unsub = getSharedFrameBus().subscribe((snap) => {
      const store = usePlayerStore.getState();
      const telemetry = store.flowLiveTelemetry;
      const plan = telemetry.plan;
      const dtMs = snap.isPlaying ? snap.deltaTimeMs : 0;

      let outPhase: FlowVisualPhase = flowPhase;
      let rawDepart = 0;
      let rawBlend = 0;
      let rawArrive = 0;
      let inPosMs = 0;
      let durMs = plan?.durationMs ?? 0;
      let outArt = displayedTrack.albumArt || '';
      let inArt = plan?.incomingAlbumArt || incomingTrackRef.current.albumArt || '';
      let inTitle = plan?.incomingTitle || incomingTrackRef.current.title || '';
      let inArtist = plan?.incomingArtist || incomingTrackRef.current.artist || '';

      if (activeSkipRef.current?.active) {
        const sk = activeSkipRef.current;
        if (dtMs > 0) sk.elapsedMs += dtMs;
        outPhase = sk.stage;
        if (sk.stage === 'blending') {
          rawBlend = clamp01(sk.elapsedMs / Math.max(1, sk.blendDurMs));
          rawDepart = 1;
        } else {
          rawArrive = clamp01(sk.elapsedMs / Math.max(1, sk.arriveDurMs));
          rawBlend = 1;
        }
        durMs = sk.blendDurMs + sk.arriveDurMs;
        outArt = sk.outgoingTrack.albumArt || outArt;
        inArt = sk.incomingTrack.albumArt || inArt;
        inTitle = sk.incomingTrack.title || inTitle;
        inArtist = sk.incomingTrack.artist || inArtist;
      } else if (arrivalStateRef.current.active) {
        const arr = arrivalStateRef.current;
        if (dtMs > 0) arr.elapsedMs += dtMs;
        rawArrive = clamp01(arr.elapsedMs / Math.max(1, arr.durMs));
        rawBlend = 1;
        outArt = pinnedOutgoingArtRef.current || outArt;
        outPhase = rawArrive >= 1 ? 'idle' : 'arriving';
        if (rawArrive >= 1) {
          arr.active = false;
          pinnedOutgoingArtRef.current = '';
          setOutgoingLastLyric('');
          setPhase('idle');
          setFlowPhase('idle');
        }
      } else if (telemetry.status === 'EXECUTING' && plan) {
        outPhase = 'blending';
        rawDepart = 1;
        if (dtMs > 0) {
          smoothBlendRef.current.value = clamp01(
            Math.max(telemetry.progress, smoothBlendRef.current.value + dtMs / Math.max(800, plan.durationMs))
          );
        }
        rawBlend = clamp01(Math.max(telemetry.progress, smoothBlendRef.current.value));
        inPosMs = Math.max(0, (plan.cueInMs || 0) + rawBlend * plan.durationMs);
      } else if (telemetry.status === 'ARMED' && plan) {
        const distMs = plan.cueOutMs - snap.timeMs;
        const winMs = directorSpec.departureWindowMs;
        if (distMs <= winMs) {
          outPhase = 'departing';
          rawDepart = clamp01(1 - distMs / Math.max(1, winMs));
          if (flowPhase !== 'departing') setFlowPhase('departing');
        } else {
          outPhase = 'preparing';
          rawDepart = 0;
          if (flowPhase !== 'preparing') setFlowPhase('preparing');
        }
      } else {
        outPhase = 'idle';
      }

      const env = evaluateVisualEnvelope({
        phase: outPhase,
        depart: rawDepart,
        blend: rawBlend,
        arrive: rawArrive,
        intensityScalar: flowIntensityScalar,
        prefersReducedMotion,
      });

      broadcastFlowFrame({
        phase: outPhase,
        kind: flowKind,
        intensity: flowIntensity,
        intensityScalar: flowIntensityScalar,
        variantIndex: variantState.index,
        variantId: variantState.id,
        depart: env.depart,
        blend: env.blend,
        arrive: env.arrive,
        progress: env.progress,
        outgoingGain: env.outgoingGain,
        incomingGain: env.incomingGain,
        incomingPositionMs: inPosMs,
        outgoingPositionMs: snap.timeMs,
        transitionDurationMs: durMs,
        activeThemeId: displayedMode,
        incomingAlbumArt: inArt,
        outgoingAlbumArt: outArt,
        incomingTitle: inTitle,
        incomingArtist: inArtist,
        strategy: plan?.strategy ?? null,
        isActive: outPhase !== 'idle',
        isPaused: !snap.isPlaying,
      });
    });
    return unsub;
  }, [
    displayedMode,
    displayedTrack.albumArt,
    directorSpec.departureWindowMs,
    flowIntensity,
    flowIntensityScalar,
    flowKind,
    flowPhase,
    prefersReducedMotion,
    variantState.id,
    variantState.index,
  ]);

  const activeConfig = useMemo(() => {
    return THEME_COVER_TRANSITIONS[displayedMode] || THEME_COVER_TRANSITIONS['void'];
  }, [displayedMode]);

  const flowVisual: FlowVisualState = useMemo(() => {
    const plan = flowLiveTelemetry.plan;
    const durMs = plan?.durationMs ?? (activeSkipRef.current ? activeSkipRef.current.blendDurMs + activeSkipRef.current.arriveDurMs : 0);
    const blend = flowPhase === 'blending' ? clamp01(flowLiveTelemetry.progress) : flowPhase === 'arriving' ? 1 : 0;
    const depart = flowPhase === 'departing' ? 0.5 : flowPhase === 'blending' ? 1 : 0;
    const arrive = flowPhase === 'arriving' ? 0.5 : flowPhase === 'complete' ? 1 : 0;
    const env = evaluateVisualEnvelope({
      phase: flowPhase,
      depart,
      blend,
      arrive,
      intensityScalar: flowIntensityScalar,
      prefersReducedMotion,
    });
    return {
      phase: flowPhase,
      kind: flowKind,
      intensity: flowIntensity,
      variantIndex: variantState.index,
      variantId: variantState.id,
      outgoingTrackId: displayedTrack.id || null,
      incomingTrackId: plan?.incomingTrackId ?? (incomingTrackRef.current.id !== displayedTrack.id ? incomingTrackRef.current.id : null),
      outgoingTitle: displayedTrack.title || '',
      incomingTitle: plan?.incomingTitle ?? incomingTrackRef.current.title ?? '',
      outgoingArtist: displayedTrack.artist || '',
      incomingArtist: plan?.incomingArtist ?? incomingTrackRef.current.artist ?? '',
      outgoingAlbumArt: displayedTrack.albumArt || '',
      incomingAlbumArt: plan?.incomingAlbumArt ?? incomingTrackRef.current.albumArt ?? '',
      incomingAlbumArtReady: incomingArtReady,
      outgoingPositionMs: usePlayerStore.getState().currentTimeMs,
      incomingPositionMs: plan ? Math.max(0, plan.cueInMs + blend * plan.durationMs) : 0,
      outgoingDurationMs: displayedTrack.durationMs || usePlayerStore.getState().durationMs || 0,
      incomingDurationMs: 0,
      transitionProgress: env.progress,
      departProgress: env.depart,
      blendProgress: env.blend,
      arriveProgress: env.arrive,
      outgoingGain: env.outgoingGain,
      incomingGain: env.incomingGain,
      gainDerived: !isPlaying || flowLiveTelemetry.status !== 'EXECUTING',
      cueOutMs: plan?.cueOutMs ?? 0,
      cueInMs: plan?.cueInMs ?? 0,
      transitionDurationMs: durMs,
      activeThemeId: displayedMode,
      strategy: plan?.strategy ?? null,
      confidence: plan?.confidence ?? 0.5,
      prefersReducedMotion,
      isMobile,
    };
  }, [
    displayedMode,
    displayedTrack,
    flowIntensity,
    flowIntensityScalar,
    flowKind,
    flowLiveTelemetry.plan,
    flowLiveTelemetry.progress,
    flowLiveTelemetry.status,
    flowPhase,
    incomingArtReady,
    isMobile,
    isPlaying,
    prefersReducedMotion,
    variantState.id,
    variantState.index,
  ]);

  const value: TransitionContextValue = useMemo(() => {
    return {
      phase,
      displayedTrack,
      incomingTrack: incomingTrackRef.current,
      displayedMode,
      incomingMode: incomingModeRef.current,
      previousMode,
      isTransitioning: phase !== 'idle' || (flowPhase !== 'idle' && flowPhase !== 'preparing'),
      isThemeSwitching,
      transitionKey: `${displayedTrack.id}-${displayedMode}-${transitionCounter}`,
      config: activeConfig,
      flowVisual,
      incomingLyrics,
      outgoingLastLyric,
      directorSpec,
    };
  }, [
    phase,
    flowPhase,
    displayedTrack,
    displayedMode,
    previousMode,
    isThemeSwitching,
    transitionCounter,
    activeConfig,
    flowVisual,
    incomingLyrics,
    outgoingLastLyric,
    directorSpec,
  ]);

  return <TransitionContext.Provider value={value}>{children}</TransitionContext.Provider>;
}

export default ThemeTransitionOrchestrator;
