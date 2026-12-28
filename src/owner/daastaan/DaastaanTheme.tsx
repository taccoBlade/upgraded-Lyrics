'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useLiteMode } from '@/lib/lightGraphics';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { runTrackMomentAnalysis, type PredictedMoment } from '@/engine/moments';
import { resolveHiddenWorldScene } from '@/engine/hiddenWorlds';
import {
  subscribeFlowVisualFrame,
  useThemeTransition,
} from '@/components/visualizer/ThemeTransitionOrchestrator';
import type { VisualizerThemeProps } from '@/components/visualizer/themes/ThemeRegistry';
import heroPlate from './plates/courtyard-hero.webp';
import portraitPlate from './plates/courtyard-portrait.webp';
import mehfilPlate from './plates/mehfil-lake.webp';

const plateSrc = (p: string | { src: string }) => (typeof p === 'string' ? p : p.src);
const HERO_FALLBACK_URL = plateSrc(heroPlate);
const PORTRAIT_FALLBACK_URL = plateSrc(portraitPlate);
const MEHFIL_FALLBACK_URL = plateSrc(mehfilPlate);
import {
  DAASTAAN_ATMOSPHERES,
  DAASTAAN_CAMERAS,
  DAASTAAN_TRANSITIONS,
  cloneAtmosphere,
  createMehfilState,
  evaluateDaastaanEnvelope,
  lerpAtmosphere,
  recordMehfilTrackTransition,
  resolveDaastaanAtmosphere,
  resolveDaastaanMomentTrigger,
  resolveDaastaanQualityTier,
  selectDaastaanTransition,
  shouldTriggerMehfilScene,
  type DaastaanCameraId,
  type DaastaanCameraPose,
  type DaastaanMomentKind,
  type DaastaanTransitionId,
} from './daastaanModel';
import { DaastaanCanvas, type DaastaanCanvasUniformState } from './DaastaanCanvas';
import { DaastaanArtworkFrame } from './DaastaanArtworkFrame';
import { DaastaanLyrics } from './DaastaanLyrics';
import styles from './DaastaanTheme.module.css';

const DAASTAAN_FONT_LINK_ID = 'daastaan-editorial-fonts';
const DAASTAAN_FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Noto+Serif+Devanagari:wght@400;500;600;700&family=Noto+Nastaliq+Urdu:wght@400;600&display=swap';

function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

function lerpCamera(cur: { panX: number; panY: number; zoom: number; parallax: number; vignette: number; focusBlur: number }, target: DaastaanCameraPose, dtSec: number, tau = 2.6) {
  const k = 1 - Math.exp(-Math.max(0, dtSec) / Math.max(0.2, tau));
  cur.panX = lerp(cur.panX, target.panX, k);
  cur.panY = lerp(cur.panY, target.panY, k);
  cur.zoom = lerp(cur.zoom, target.zoom, k);
  cur.parallax = lerp(cur.parallax, target.parallax, k);
  cur.vignette = lerp(cur.vignette, target.vignette, k);
  cur.focusBlur = lerp(cur.focusBlur, target.focusBlur, k);
}

/**
 * DAASTAAN — Flagship Cinematic Indian Palace Courtyard Theme.
 *
 * Orchestrates:
 * - Lazy-loaded editorial fonts & Blender-rendered 3D courtyard plates (desktop & dedicated portrait)
 * - Real-time WebGL2/ogl shader world with Z-depth parallax, jaali shafts, reflective pool & maroon silk
 * - 7 authored FLOW transitions synced strictly to authoritative audio telemetry
 * - Dynamic atmosphere grading across 7 restrained nocturnal moods
 * - Antique engraved brass miniature painting artwork frame
 * - Script-aware editorial serif / Devanagari / Gurmukhi / Nastaliq Urdu ink-absorption lyrics
 * - Instrumental storytelling scenes, THE MOMENT rare events (45s cooldown) & secret MEHFIL lake vista
 */
export function DaastaanTheme({
  lyrics: propLyrics,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const lyricsStatus = usePlayerStore((s) => s.lyricsStatus);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const lastTransitionKind = usePlayerStore((s) => s.lastTransitionKind);
  const lastTransitionSeq = usePlayerStore((s) => s.lastTransitionSeq);
  const flowPlan = usePlayerStore((s) => s.flowLiveTelemetry.plan);

  const transition = useThemeTransition();
  const track = transition.displayedTrack?.id ? transition.displayedTrack : currentTrack;
  const lyrics = propLyrics || storeLyrics;

  const prefersReducedMotion = useReducedMotion() ?? false;
  const lite = useLiteMode();

  const [webglFailed, setWebglFailed] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  // Coarsened UI-level states (kept minimal — 60fps shader/camera/ink stays off React!)
  const [flowUi, setFlowUi] = useState<{
    active: boolean;
    type: DaastaanTransitionId;
    swapProgress: number;
    handoverMask: number;
    incomingArt: string;
  }>({
    active: false,
    type: 'reflection',
    swapProgress: 0,
    handoverMask: 0,
    incomingArt: '',
  });
  const [isInstrumentalScene, setIsInstrumentalScene] = useState(false);
  const [isMehfilActive, setIsMehfilActive] = useState(false);

  const isPortrait = viewport.height > viewport.width * 1.02;

  const quality = useMemo(() => {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { connection?: { saveData?: boolean } }) : undefined;
    return resolveDaastaanQualityTier({
      width: viewport.width,
      height: viewport.height,
      hardwareConcurrency: nav?.hardwareConcurrency ?? 8,
      saveData: Boolean(nav?.connection?.saveData),
      reducedMotion: prefersReducedMotion,
      liteMode: lite,
      webglAvailable: !webglFailed,
    });
  }, [viewport.width, viewport.height, prefersReducedMotion, lite, webglFailed]);

  const handleWebGLFailed = useCallback(() => {
    setWebglFailed(true);
  }, []);

  // Lazy-load high-contrast literary serif + Devanagari serif + Nastaliq Urdu ONLY when DAASTAAN mounts
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!document.getElementById(DAASTAAN_FONT_LINK_ID)) {
      const link = document.createElement('link');
      link.id = DAASTAAN_FONT_LINK_ID;
      link.rel = 'stylesheet';
      link.href = DAASTAAN_FONT_HREF;
      document.head.appendChild(link);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setViewport((prev) =>
        prev.width === window.innerWidth && prev.height === window.innerHeight
          ? prev
          : { width: window.innerWidth, height: window.innerHeight }
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Mutable high-frequency animation refs (zero React churn!)
  const transitionHistoryRef = useRef<DaastaanTransitionId[]>([]);
  const activeTransitionRef = useRef<DaastaanTransitionId>('reflection');
  const curtainDirRef = useRef<number>(1);
  const lastPickedPairRef = useRef<string>('');
  const manuscriptOverlayRef = useRef<HTMLDivElement | null>(null);
  const outgoingDissolveRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const maxPlayedRatioRef = useRef<number>(0);
  const cachedFlowMetaRef = useRef<{ queueRef: unknown; trackId: string; energy?: number; bpm?: number; musicalKey?: string }>({
    queueRef: null,
    trackId: '',
  });

  const momentsRef = useRef<readonly PredictedMoment[]>([]);
  const momentStateRef = useRef<{
    lastTriggeredAtMs: number;
    lastMomentId: string | null;
    activeKind: DaastaanMomentKind | null;
    startedAtMs: number;
    durationMs: number;
  }>({
    lastTriggeredAtMs: 0,
    lastMomentId: null,
    activeKind: null,
    startedAtMs: 0,
    durationMs: 4_800,
  });

  const mehfilRef = useRef(createMehfilState());
  const prevTrackIdRef = useRef(track.id);
  const lastFlowUiKeyRef = useRef('');
  const lastFrameClockRef = useRef(0);

  const camStateRef = useRef({ ...DAASTAAN_CAMERAS['courtyard-wide'].desktop });
  const atmStateRef = useRef(cloneAtmosphere(DAASTAAN_ATMOSPHERES.moonlit));

  const uniformStateRef = useRef<DaastaanCanvasUniformState>({
    timeSec: 0,
    atmosphere: atmStateRef.current,
    camera: camStateRef.current,
    isPortrait,
    transitionActive: false,
    transitionType: 'reflection',
    handoverMask: 0,
    swapProgress: 0,
    movement: 0,
    sweepProgress: 0,
    curtainDir: 1,
    mehfilMix: 0,
    momentCloudPart: 0,
    momentLampSwell: 0,
    momentShadowShift: 0,
    momentPetalProgress: 0,
    momentReflectionBoost: 0,
    instrumentalReflection: 0,
    bassEnergy: 0,
    isPlaying,
    useMehfilAsset: false,
    outgoingArtUrl: track.albumArt || '',
    incomingArtUrl: '',
  });

  // Track uninterrupted listens for the silent rare MEHFIL reveal
  // Never count arbitrary direct queue clicks unless the previous track genuinely finished (>= 75% played)
  useEffect(() => {
    if (prevTrackIdRef.current === track.id) return;
    const prevId = prevTrackIdRef.current;
    const playedRatio = maxPlayedRatioRef.current;
    prevTrackIdRef.current = track.id;
    maxPlayedRatioRef.current = 0;
    if (!prevId) return;

    if (lastTransitionKind === 'manual_skip') {
      mehfilRef.current = recordMehfilTrackTransition(mehfilRef.current, {
        kind: 'manual_skip',
        trackId: prevId,
        nowMs: Date.now(),
      });
    } else if (lastTransitionKind === 'flow_mix') {
      mehfilRef.current = recordMehfilTrackTransition(mehfilRef.current, {
        kind: 'flow_mix',
        trackId: prevId,
        nowMs: Date.now(),
      });
    } else if (playedRatio >= 0.75) {
      mehfilRef.current = recordMehfilTrackTransition(mehfilRef.current, {
        kind: 'completed',
        trackId: prevId,
        nowMs: Date.now(),
      });
    }

    if (mehfilRef.current.uninterruptedSongs >= 2) {
      uniformStateRef.current.useMehfilAsset = true;
    }
    setIsMehfilActive(false);
  }, [track.id, lastTransitionKind, lastTransitionSeq]);

  // Analyze track highlights for THE MOMENT rare visual events
  useEffect(() => {
    momentsRef.current = [];
    if (!track.id || durationMs < 15_000) return;
    const controller = new AbortController();
    runTrackMomentAnalysis(track.id, lyrics, durationMs, track.audioSrc, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          momentsRef.current = res.moments;
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [track.id, track.audioSrc, durationMs, lyrics]);

  // Choose one of the 7 authored FLOW transitions synchronously from authoritative store state
  // (never stale React closure track.id, which would double-pick and self-penalize in transitionHistoryRef)
  const syncTransitionSelection = useCallback((incomingIdHint?: string) => {
    const storeState = usePlayerStore.getState();
    const livePlan = storeState.flowLiveTelemetry.plan;
    const outgoingId = livePlan?.outgoingTrackId || track.id || storeState.currentTrack.id;
    const incomingId = livePlan?.incomingTrackId || incomingIdHint || '';
    const pairKey = `${outgoingId}->${incomingId}`;
    if (!incomingId || incomingId === outgoingId || pairKey === lastPickedPairRef.current) return;
    lastPickedPairRef.current = pairKey;

    const queue = storeState.queue;
    const outAnalysis = queue.find((q) => q.id === outgoingId)?.flowAnalysis;
    const inAnalysis = queue.find((q) => q.id === incomingId)?.flowAnalysis;

    const picked = selectDaastaanTransition(
      {
        outgoingTrackId: outgoingId,
        incomingTrackId: incomingId,
        durationMs: livePlan?.durationMs,
        strategy: livePlan?.strategy,
        choreographyStyle: livePlan?.choreographyStyle,
        bpmOut: livePlan?.outgoingBpm ?? outAnalysis?.bpm,
        bpmIn: livePlan?.incomingBpm ?? inAnalysis?.bpm,
        energyOut: outAnalysis?.energy,
        energyIn: inAnalysis?.energy,
        tempoLocked: livePlan?.tempoLocked,
        harmonicScore: livePlan?.harmonicScore,
        outgoingCamelot: livePlan?.outgoingCamelot,
        incomingCamelot: livePlan?.incomingCamelot,
        vocalProtected: livePlan?.vocalProtected,
        lyricLineCount: storeState.lyrics.length || lyrics.length,
        incomingIntroMs: livePlan?.incomingHoldMs,
        confidence: livePlan?.confidence,
      },
      transitionHistoryRef.current
    );
    activeTransitionRef.current = picked;
    curtainDirRef.current *= -1;
    uniformStateRef.current.curtainDir = curtainDirRef.current;
    transitionHistoryRef.current = [...transitionHistoryRef.current.slice(-4), picked];
  }, [track.id, lyrics.length]);

  useEffect(() => {
    syncTransitionSelection(transition.incomingTrack?.id);
  }, [syncTransitionSelection, flowPlan, transition.incomingTrack?.id]);

  // Subscribe to authoritative 60 FPS FLOW telemetry (zero audio side effects!)
  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const u = uniformStateRef.current;
      // DaastaanTheme only mounts while selected by the owner; the underlying public
      // visualizerMode stays unchanged, so do not gate FLOW on frame.activeThemeId.
      const isDaastaanFlow =
        frame.phase === 'departing' || frame.phase === 'blending' || frame.phase === 'arriving';

      if (!isDaastaanFlow) {
        u.transitionActive = false;
        u.handoverMask = 0;
        u.swapProgress = 0;
        u.movement = 0;
        u.sweepProgress = 0;
        u.incomingArtUrl = '';
        if (manuscriptOverlayRef.current) manuscriptOverlayRef.current.style.opacity = '0';
        if (outgoingDissolveRef.current) outgoingDissolveRef.current.style.opacity = '0';
        if (lastFlowUiKeyRef.current !== 'idle') {
          lastFlowUiKeyRef.current = 'idle';
          setFlowUi({ active: false, type: activeTransitionRef.current, swapProgress: 0, handoverMask: 0, incomingArt: '' });
        }
        return;
      }

      // Ensure transition variant is resolved synchronously on the first frame of a new pair
      syncTransitionSelection(transition.incomingTrack?.id);

      // Compute continuous normalized 0..1 progress across ACT I/II/III
      let normProgress = 0.5;
      if (frame.phase === 'departing') {
        normProgress = frame.depart * 0.15;
      } else if (frame.phase === 'blending') {
        normProgress = 0.15 + frame.blend * 0.55;
      } else if (frame.phase === 'arriving') {
        normProgress = 0.70 + frame.arrive * 0.30;
      }

      const env = evaluateDaastaanEnvelope(normProgress);
      const tType = activeTransitionRef.current;

      u.transitionActive = !prefersReducedMotion;
      u.transitionType = tType;
      u.handoverMask = prefersReducedMotion ? 0 : env.handoverMask;
      u.swapProgress = env.swapProgress;
      u.movement = prefersReducedMotion ? 0 : env.movement;
      u.sweepProgress = prefersReducedMotion ? 0 : Math.max(0, Math.min(1, (normProgress - 0.08) / 0.84));
      u.curtainDir = curtainDirRef.current;
      u.outgoingArtUrl = frame.outgoingAlbumArt || track.albumArt || '';
      u.incomingArtUrl = frame.incomingAlbumArt || '';

      if (manuscriptOverlayRef.current) {
        manuscriptOverlayRef.current.style.opacity =
          tType === 'manuscript' && !prefersReducedMotion ? (env.handoverMask * 0.62).toFixed(3) : '0';
      }

      if (outgoingDissolveRef.current) {
        // Fade outgoing lyric cleanly before incoming midpoint so competing sharp lines never collide
        const dissolveAlpha =
          frame.phase === 'arriving'
            ? Math.max(0, (1 - frame.arrive * 2.2) * 0.58)
            : frame.phase === 'blending'
              ? Math.max(0, (1 - env.swapProgress * 1.45) * 0.82)
              : 0;
        const driftY = -12 - env.swapProgress * 28;
        const blur = 0.8 + env.swapProgress * 6.0;
        outgoingDissolveRef.current.style.opacity = dissolveAlpha.toFixed(3);
        outgoingDissolveRef.current.style.transform = `translate3d(0, ${driftY.toFixed(1)}px, 0)`;
        outgoingDissolveRef.current.style.filter =
          !prefersReducedMotion && blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : 'none';
      }

      const quantizedSwap = Math.round(env.swapProgress * 20);
      const quantizedMask = Math.round(env.handoverMask * 20);
      const nextKey = `${tType}|${quantizedSwap}|${quantizedMask}|${frame.incomingAlbumArt}`;
      if (nextKey !== lastFlowUiKeyRef.current) {
        lastFlowUiKeyRef.current = nextKey;
        setFlowUi({
          active: true,
          type: tType,
          swapProgress: env.swapProgress,
          handoverMask: env.handoverMask,
          incomingArt: frame.incomingAlbumArt || '',
        });
      }
    });
  }, [prefersReducedMotion, track.albumArt, syncTransitionSelection, transition.incomingTrack?.id]);

  // Master 60 FPS cinematic loop driven by existing shared FrameBus
  useThemeLifecycle({
    onFrame: (snap) => {
      const u = uniformStateRef.current;
      const nowClock = snap.clockTimeMs;
      const dtSec = lastFrameClockRef.current > 0
        ? Math.min(0.1, Math.max(0.008, (nowClock - lastFrameClockRef.current) / 1000))
        : 0.0167;
      lastFrameClockRef.current = nowClock;

      u.timeSec = nowClock / 1000;
      u.isPlaying = snap.isPlaying;
      u.isPortrait = isPortrait;
      u.bassEnergy = snap.pulse?.bass ?? 0;
      if (!u.transitionActive) u.outgoingArtUrl = track.albumArt || '';
      if (snap.isPlaying && durationMs > 0) {
        const ratio = Math.max(0, Math.min(1, snap.timeMs / durationMs));
        if (ratio > maxPlayedRatioRef.current) maxPlayedRatioRef.current = ratio;
      }

      // Subtle warm specular sweep across antique brass artwork frame
      if (sheenRef.current && !prefersReducedMotion) {
        const sweep = -35 + Math.sin(u.timeSec * 0.28) * 32;
        sheenRef.current.style.setProperty('--daastaan-sheen-x', `${sweep.toFixed(1)}%`);
      }

      // Evaluate instrumental / gap state via existing Hidden Worlds pure resolver
      const hw = resolveHiddenWorldScene({
        trackKey: track.id || 'daastaan',
        playbackPositionMs: snap.timeMs,
        durationMs,
        syncOffsetMs,
        lyrics,
        lyricsStatus,
        viewport: { width: viewport.width, height: viewport.height, isMobile: isPortrait },
        reducedMotion: prefersReducedMotion,
        isPlaying: snap.isPlaying,
      });

      const isLongGap =
        hw.mode === 'INSTRUMENTAL' ||
        (hw.mode === 'GAP' && (hw.gapDurationMs === null || hw.gapDurationMs >= 4_500) && (hw.remainingMs === null || hw.remainingMs > 1_800));
      const nextInstr = isLongGap && !u.transitionActive && Boolean(track.id);
      setIsInstrumentalScene((prev) => (prev === nextInstr ? prev : nextInstr));

      // Silent rare MEHFIL vista trigger during extended instrumental break after >= 3 uninterrupted songs
      const wantMehfil = shouldTriggerMehfilScene({
        state: mehfilRef.current,
        isInstrumentalGap: hw.mode === 'INSTRUMENTAL' || (hw.mode === 'GAP' && (hw.gapDurationMs ?? 0) >= 10_000),
        gapDurationMs: hw.gapDurationMs,
        remainingMs: hw.remainingMs,
        isFlowTransitionActive: u.transitionActive,
        isReducedMotion: prefersReducedMotion,
      });

      if (wantMehfil && !mehfilRef.current.active) {
        mehfilRef.current.active = true;
        mehfilRef.current.lastTriggeredSongCount = mehfilRef.current.uninterruptedSongs;
        u.useMehfilAsset = true;
        setIsMehfilActive(true);
      } else if (!wantMehfil && mehfilRef.current.active && !nextInstr) {
        mehfilRef.current.active = false;
        setIsMehfilActive(false);
      } else if (mehfilRef.current.active && hw.remainingMs !== null && hw.remainingMs <= 3_500) {
        mehfilRef.current.active = false;
        setIsMehfilActive(false);
      }

      const targetMehfil = mehfilRef.current.active ? 1 : 0;
      const nextMehfilMix = lerp(u.mehfilMix, targetMehfil, 1 - Math.exp(-dtSec / 0.90));
      u.mehfilMix =
        targetMehfil === 1 && nextMehfilMix > 0.992
          ? 1
          : targetMehfil === 0 && nextMehfilMix < 0.004
            ? 0
            : nextMehfilMix;
      u.instrumentalReflection = lerp(
        u.instrumentalReflection,
        nextInstr && !mehfilRef.current.active && (hw.chapter === 1 || hw.chapter === 3) ? 0.58 : 0,
        1 - Math.exp(-dtSec / 1.6)
      );

      // THE MOMENT integration (strict 45s cooldown, blocked during FLOW transitions)
      const ms = momentStateRef.current;
      const nowWall = Date.now();
      if (snap.isPlaying && !u.transitionActive && !mehfilRef.current.active && momentsRef.current.length > 0) {
        const hit = momentsRef.current.find((m) => snap.timeMs >= m.startMs && snap.timeMs <= m.endMs);
        if (hit) {
          const decision = resolveDaastaanMomentTrigger({
            momentId: hit.id,
            nowMs: nowWall,
            lastTriggeredAtMs: ms.lastTriggeredAtMs,
            lastMomentId: ms.lastMomentId,
            isFlowTransitionActive: u.transitionActive,
            seedHint: Math.round(hit.startMs / 1000) + track.id.length,
          });
          if (decision.fire && decision.kind) {
            ms.activeKind = decision.kind;
            ms.startedAtMs = nowWall;
            ms.lastTriggeredAtMs = nowWall;
            ms.lastMomentId = hit.id;
          }
        }
      }

      // Evaluate active Moment envelope cleanly (smooth bell, zero flashing!)
      let mCloud = 0;
      let mLamp = 0;
      let mShadow = 0;
      let mPetal = 0;
      let mRefl = 0;
      let mCamExpand = false;
      if (ms.activeKind) {
        const p = (nowWall - ms.startedAtMs) / ms.durationMs;
        if (p >= 1 || u.transitionActive) {
          ms.activeKind = null;
        } else {
          const bell = Math.sin(p * Math.PI);
          if (ms.activeKind === 'cloud-parting') mCloud = bell;
          if (ms.activeKind === 'lamp-swell') mLamp = bell;
          if (ms.activeKind === 'shadow-shift') mShadow = bell;
          if (ms.activeKind === 'flower-petal') mPetal = p;
          if (ms.activeKind === 'reflection-reveal') mRefl = bell;
          if (ms.activeKind === 'camera-expansion') mCamExpand = bell > 0.1;
        }
      }
      u.momentCloudPart = mCloud;
      u.momentLampSwell = mLamp;
      u.momentShadowShift = mShadow;
      u.momentPetalProgress = mPetal;
      u.momentReflectionBoost = mRefl;

      // Dynamic Atmosphere grading (cached queue metadata lookup; smooth slow lerp ~3.2s)
      const currentQueue = usePlayerStore.getState().queue;
      const metaCache = cachedFlowMetaRef.current;
      if (metaCache.queueRef !== currentQueue || metaCache.trackId !== track.id) {
        const found = currentQueue.find((q) => q.id === track.id)?.flowAnalysis;
        metaCache.queueRef = currentQueue;
        metaCache.trackId = track.id;
        metaCache.energy = found?.energy;
        metaCache.bpm = found?.bpm;
        metaCache.musicalKey = found?.musicalKey;
      }
      const baseMood = resolveDaastaanAtmosphere({
        trackId: track.id,
        energy: metaCache.energy,
        bpm: flowPlan?.outgoingBpm ?? metaCache.bpm,
        musicalKey: metaCache.musicalKey,
        camelot: flowPlan?.outgoingCamelot,
        trackProgress: durationMs > 0 ? snap.timeMs / durationMs : 0,
      });
      const targetMoodId = u.transitionActive
        ? DAASTAAN_TRANSITIONS[u.transitionType].moodBias
        : mehfilRef.current.active
          ? 'moonlit'
          : baseMood;
      lerpAtmosphere(atmStateRef.current, DAASTAAN_ATMOSPHERES[targetMoodId], dtSec, u.transitionActive ? 1.4 : 3.2);

      // Select authored cinema camera composition (restrained during normal vocals!)
      let targetCamId: DaastaanCameraId = 'courtyard-wide';
      if (mehfilRef.current.active) {
        targetCamId = 'mehfil-lake';
      } else if (u.transitionActive) {
        targetCamId = DAASTAAN_TRANSITIONS[u.transitionType].preferredCamera;
      } else if (mCamExpand) {
        targetCamId = 'instrumental-panoramic';
      } else if (nextInstr) {
        const idx = Math.floor(hw.elapsedMs / 9_000) % 3;
        targetCamId = idx === 0 ? 'instrumental-panoramic' : idx === 1 ? 'water-reflection' : 'jharokha-window';
      } else if (targetMoodId === 'monsoon') {
        targetCamId = 'monsoon-courtyard';
      }

      const camSpec = DAASTAAN_CAMERAS[targetCamId][isPortrait ? 'portrait' : 'desktop'];
      const camTau = u.transitionActive ? 0.95 : 2.8;
      lerpCamera(camStateRef.current, camSpec, dtSec, camTau);
      if (u.transitionActive && !prefersReducedMotion) {
        // Gentle restrained dolly impulse synced to handover movement
        camStateRef.current.zoom = Math.max(1.04, camStateRef.current.zoom + u.movement * 0.024);
      }

      // Gentle frame depth motion during FLOW reflection/passage
      if (frameRef.current && !prefersReducedMotion) {
        const fScale = u.transitionActive && u.transitionType === 'passage' ? 1 - u.handoverMask * 0.06 : 1;
        const fY = u.transitionActive && u.transitionType === 'reflection' ? u.movement * 10 : 0;
        frameRef.current.style.transform = `translate3d(0, ${fY.toFixed(1)}px, 0) scale(${fScale.toFixed(3)})`;
      }
    },
  });

  const fallbackImg = isPortrait ? PORTRAIT_FALLBACK_URL : HERO_FALLBACK_URL;

  return (
    <div
      className={`${styles.root} ${className}`}
      data-daastaan-quality={quality}
      data-daastaan-mehfil={isMehfilActive ? 'true' : undefined}
    >
      {/* Dual-layer CSS fallback so MEHFIL crossfades smoothly even in Lite Mode / WebGL loss */}
      <div
        className={styles.fallbackBackdrop}
        aria-hidden="true"
        style={{ backgroundImage: `url(${fallbackImg})` }}
      />
      <div
        className={`${styles.fallbackBackdrop} ${styles.fallbackBackdropMehfil} ${isMehfilActive ? styles.fallbackBackdropMehfilActive : ''}`}
        aria-hidden="true"
        style={{ backgroundImage: `url(${MEHFIL_FALLBACK_URL})` }}
      />

      {/* Primary real-time WebGL2 / ogl Palace Courtyard Engine */}
      {quality !== 'fallback' && (
        <div className={styles.canvasHost} aria-hidden="true">
          <DaastaanCanvas
            quality={quality}
            isPortrait={isPortrait}
            stateRef={uniformStateRef}
            onWebGLFailed={handleWebGLFailed}
          />
        </div>
      )}

      {/* Subtle translucent aged manuscript wash during TRANSITION 04 */}
      <div ref={manuscriptOverlayRef} className={styles.manuscriptWash} aria-hidden="true" />

      {/* Central serene readability veil keeping lyrics legible across every shot */}
      <div
        className={`${styles.readabilityVeil} ${isInstrumentalScene || isMehfilActive ? styles.readabilityVeilInstrumental : ''}`}
        aria-hidden="true"
      />

      {/* Restrained antique brass architectural corner ticks (desktop) */}
      {(['cornerTL', 'cornerTR', 'cornerBL', 'cornerBR'] as const).map((corner) => (
        <svg
          key={corner}
          viewBox="0 0 28 28"
          className={`${styles.cornerMark} ${styles[corner]} ${isMehfilActive ? styles.cornerMarkMehfil : ''}`}
          fill="none"
          aria-hidden="true"
        >
          <path d="M1 24 L1 6 Q1 1 6 1 L24 1" stroke="#C89B54" strokeWidth="0.9" />
          <path d="M5 18 L5 9 Q5 5 9 5 L18 5" stroke="#E2BE7E" strokeWidth="0.5" strokeOpacity="0.6" />
          <circle cx="5" cy="5" r="1.2" fill="#E2BE7E" />
        </svg>
      ))}

      {/* Core Visual Composition: Brass Miniature Frame + Editorial Lyrics */}
      <div className={styles.stageGrid}>
        <DaastaanArtworkFrame
          trackTitle={track.title || ''}
          trackArtist={track.artist || ''}
          outgoingArt={track.albumArt || ''}
          incomingArt={flowUi.incomingArt}
          isTransitionActive={flowUi.active}
          transitionType={flowUi.type}
          swapProgress={flowUi.swapProgress}
          handoverMask={flowUi.handoverMask}
          isInstrumental={isInstrumentalScene}
          isMehfil={isMehfilActive}
          sheenOffsetRef={sheenRef}
          frameRef={frameRef}
        />

        <DaastaanLyrics
          lyrics={lyrics}
          activeLineIndex={activeLineIndex}
          durationMs={durationMs}
          outgoingDissolveText={transition.outgoingLastLyric}
          outgoingDissolveRef={outgoingDissolveRef}
          isInstrumentalHidden={isInstrumentalScene}
          isMehfil={isMehfilActive}
        />
      </div>
    </div>
  );
}

export default DaastaanTheme;
