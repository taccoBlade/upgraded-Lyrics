'use client';

import { useRemix } from '@/lib/useRemix';
import { useLiteMode } from '@/lib/lightGraphics';
import React, { useEffect, useMemo, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { cleanLyricText, cleanWordPunctuation } from '@/lib/lrclib';
import { getCanvasFontForWord } from '@/lib/typographyEngine';
import { LyricWord, findActiveWordIndex } from './wordTimingEngine';
import {
  StarNode,
  drawCelestialStar,
  buildConstellationEdges,
  colorWithAlpha,
} from './constellationGeometry';
import { ConstellationPalette } from './paletteExtractor';
import { isFeatureEntitledForCurrentIdentity } from '@/lib/account/entitlements';
import { getCurrentFlowVisualFrame } from '../../ThemeTransitionOrchestrator';
import {
  resolveHiddenWorldScene,
  createSeededRng,
  clamp01,
  easeOutCubic,
  easeInOutSine,
  smoothstep,
  type HiddenWorldSceneState,
} from '@/engine/hiddenWorlds';

interface BackgroundStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  baseOpacity: number;
  twinkleSpeed: number;
  phase: number;
}

interface BackgroundMeteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
  opacity: number;
}

interface StarMote {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  isGold: boolean;
}

interface ExitingConstellation {
  nodes: StarNode[];
  words: LyricWord[];
  edges: ReturnType<typeof buildConstellationEdges>;
  exitStartTime: number;
  motesSpawned?: boolean;
}

interface ConstellationCanvasProps {
  nodes?: StarNode[];
  words: LyricWord[];
  palette: ConstellationPalette;
  activeLineIndex?: number;
  prefersReducedMotion?: boolean;
  onWordClick?: (timeMs: number) => void;
}

export const ConstellationCanvas: React.FC<ConstellationCanvasProps> = ({
  nodes = [],
  words = [],
  palette,
  activeLineIndex = 0,
  prefersReducedMotion = false,
  onWordClick,
}) => {
  const light = useLiteMode();
  const remix = useRemix('constellation');
  const remixRef = useRef(remix);
  remixRef.current = remix;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestSnapshotRef = useThemeLifecycle();

  const nodesRef = useRef<StarNode[]>(nodes);
  const wordsRef = useRef<LyricWord[]>(words);
  const paletteRef = useRef<ConstellationPalette>(palette);
  const edges = useMemo(() => buildConstellationEdges(nodes), [nodes]);
  const edgesRef = useRef(edges);
  const reducedMotionRef = useRef<boolean>(prefersReducedMotion);

  nodesRef.current = nodes;
  wordsRef.current = words;
  paletteRef.current = remix.tint ? { ...palette, starActive: remix.tint } : palette;
  edgesRef.current = edges;
  reducedMotionRef.current = prefersReducedMotion;

  // Inter-constellation morphing / transition tracking with fast dissolution
  const exitingConstellationRef = useRef<ExitingConstellation | null>(null);
  const prevLineIndexRef = useRef<number>(activeLineIndex);
  const prevNodesRef = useRef<StarNode[]>(nodes);
  const prevWordsRef = useRef<LyricWord[]>(words);
  const enterStartTimeRef = useRef<number>(performance.now());
  const prevSceneModeRef = useRef<string>('LYRICS_ACTIVE');
  const hwAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const hwContractNodesRef = useRef<StarNode[]>([]);

  // Bounded deterministic chart cache (max 2 charts stored for crossfade without allocation churn)
  interface ChartPoint {
    x: number;
    y: number;
    size: number;
    tickAngle: number;
  }
  interface StellarChart {
    key: string;
    anchors: [ChartPoint, ChartPoint, ChartPoint];
    points: ChartPoint[];
    edges: [number, number][];
    arcSplitIndex: number;
  }
  const chartCacheRef = useRef<Map<string, StellarChart>>(new Map());

  // Detect line changes: hand-off between constellations
  useEffect(() => {
    if (activeLineIndex !== prevLineIndexRef.current) {
      if (prevNodesRef.current.length > 0) {
        exitingConstellationRef.current = {
          nodes: [...prevNodesRef.current],
          words: [...prevWordsRef.current],
          edges: buildConstellationEdges(prevNodesRef.current),
          exitStartTime: performance.now(),
        };
      }
      prevLineIndexRef.current = activeLineIndex;
      prevNodesRef.current = nodes;
      prevWordsRef.current = words;
      enterStartTimeRef.current = performance.now();
    } else {
      prevNodesRef.current = nodes;
      prevWordsRef.current = words;
    }
  }, [activeLineIndex, nodes, words]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animationFrameId: number;
    let isTabVisible = !document.hidden;

    // Ambient deep cosmos starfield with slow organic drift & gentle twinkling

    const starCount = light ? 36 : typeof window !== 'undefined' && window.innerWidth < 768 ? 60 : 130;
    const stars: BackgroundStar[] = Array.from({ length: Math.ceil(starCount * 1.75) }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.000035,
      vy: (Math.random() - 0.5) * 0.000035,
      size: 0.6 + Math.random() * 1.8,
      baseOpacity: 0.12 + Math.random() * 0.45,
      twinkleSpeed: 0.8 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
    }));

    // Pre-allocated zero-GC star-dissolution particle pool (lyric dispersion + FLOW cover dissolve)
    const starMotes: StarMote[] = Array.from({ length: light ? 48 : 220 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 1.5,
      life: 0,
      maxLife: 1,
      isGold: false,
    }));
    let moteCursor = 0;
    const spawnStarMote = (x: number, y: number, vx: number, vy: number, size: number, maxLife: number, isGold: boolean) => {
      const m = starMotes[moteCursor];
      moteCursor = (moteCursor + 1) % starMotes.length;
      m.active = true;
      m.x = x;
      m.y = y;
      m.vx = vx;
      m.vy = vy;
      m.size = size;
      m.life = 0;
      m.maxLife = maxLife;
      m.isGold = isGold;
    };

    // Occasional delicate background meteors & font/width memo cache
    let activeMeteor: BackgroundMeteor | null = null;
    let nextMeteorTime = performance.now() + 3500 + Math.random() * 4500;
    let lastTime = performance.now();
    let lastConfig = remixRef.current;
    let previousSample = -1;
    let sampleAt = lastTime;
    let lastStaticPaintKey = '';
    const fontMeasureCache = new Map<string, string>();
    const textWidthCache = new Map<string, number>();

    const getCachedFont = (text: string, size: number, weight: number): string => {
      const key = `${text}|${size}|${weight}`;
      let font = fontMeasureCache.get(key);
      if (!font) {
        if (fontMeasureCache.size > 400) {
          fontMeasureCache.clear();
          textWidthCache.clear();
        }
        font = getCanvasFontForWord(text, 'constellation', size, weight);
        fontMeasureCache.set(key, font);
      }
      return font;
    };

    const getCachedWidth = (text: string, font: string): number => {
      const key = `${text}|${font}`;
      let w = textWidthCache.get(key);
      if (w === undefined) {
        w = ctx.measureText(text).width;
        textWidthCache.set(key, w);
      }
      return w;
    };

    const handleVisibilityChange = () => {
      isTabVisible = !document.hidden;
      lastTime = performance.now();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleResize = () => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, light ? 1 : 1.5);
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
      lastStaticPaintKey = '';
    };

    handleResize();
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(canvas);

    const buildChart = (
      chartKey: string,
      seed: number,
      width: number,
      height: number,
      isReduced: boolean,
      anchorOrigin: { x: number; y: number } | null
    ): StellarChart => {
      const existing = chartCacheRef.current.get(chartKey);
      if (existing) return existing;

      const rng = createSeededRng(seed);
      const isMobile = width < 640;
      const safeLeft = width * (isMobile ? 0.12 : 0.15);
      const safeRight = width * (isMobile ? 0.88 : 0.85);
      const safeTop = height * (isMobile ? 0.16 : 0.18);
      const safeBottom = height * (isMobile ? 0.68 : 0.72);
      const spanW = Math.max(120, safeRight - safeLeft);
      const spanH = Math.max(120, safeBottom - safeTop);

      // Three quiet distant triangulation anchors when opening without preceding lyrics
      const anchors: [ChartPoint, ChartPoint, ChartPoint] = [
        {
          x: safeLeft + spanW * (0.14 + rng() * 0.18),
          y: safeTop + spanH * (0.18 + rng() * 0.25),
          size: isReduced ? 4 : 4.6,
          tickAngle: rng() * Math.PI * 2,
        },
        {
          x: safeLeft + spanW * (0.58 + rng() * 0.24),
          y: safeTop + spanH * (0.14 + rng() * 0.26),
          size: isReduced ? 4 : 4.2,
          tickAngle: rng() * Math.PI * 2,
        },
        {
          x: safeLeft + spanW * (0.32 + rng() * 0.3),
          y: safeTop + spanH * (0.64 + rng() * 0.2),
          size: isReduced ? 4 : 4.8,
          tickAngle: rng() * Math.PI * 2,
        },
      ];

      const pointCount = isReduced ? 5 : isMobile ? 6 : 8;
      const points: ChartPoint[] = [];
      const startPt = anchorOrigin
        ? {
            x: Math.max(safeLeft, Math.min(safeRight, anchorOrigin.x)),
            y: Math.max(safeTop, Math.min(safeBottom, anchorOrigin.y)),
            size: 5.2,
            tickAngle: rng() * Math.PI * 2,
          }
        : anchors[0];
      points.push(startPt);

      let cursorX = startPt.x;
      let cursorY = startPt.y;
      let heading = rng() * Math.PI * 2;
      for (let i = 1; i < pointCount; i++) {
        // Asymmetric celestial survey steps (restrained negative-space jumps)
        heading += (rng() < 0.5 ? -1 : 1) * (0.55 + rng() * 1.15);
        const step = Math.min(spanW, spanH) * (0.18 + rng() * 0.18);
        let nx = cursorX + Math.cos(heading) * step * 1.35;
        let ny = cursorY + Math.sin(heading) * step * 0.85;
        if (nx < safeLeft || nx > safeRight) {
          heading = Math.PI - heading;
          nx = Math.max(safeLeft, Math.min(safeRight, cursorX + Math.cos(heading) * step));
        }
        if (ny < safeTop || ny > safeBottom) {
          heading = -heading;
          ny = Math.max(safeTop, Math.min(safeBottom, cursorY + Math.sin(heading) * step));
        }
        points.push({
          x: nx,
          y: ny,
          size: isMobile ? 3.4 + rng() * 1.6 : 4.0 + rng() * 2.0,
          tickAngle: heading + Math.PI * 0.5,
        });
        cursorX = nx;
        cursorY = ny;
      }

      const edges: [number, number][] = [];
      for (let i = 1; i < points.length; i++) {
        edges.push([i - 1, i]);
      }
      // Subtle triangulation cross-chord in larger atlas phase
      if (points.length >= 6) {
        edges.push([1, 4]);
      }

      const chart: StellarChart = {
        key: chartKey,
        anchors,
        points,
        edges,
        arcSplitIndex: Math.max(2, Math.floor(points.length * 0.5)),
      };

      if (chartCacheRef.current.size > 6) {
        chartCacheRef.current.clear();
      }
      chartCacheRef.current.set(chartKey, chart);
      return chart;
    };

    const drawCartographyScene = (
      scene: HiddenWorldSceneState,
      width: number,
      height: number,
      now: number,
      currentPalette: ConstellationPalette,
      isMobile: boolean,
      isReduced: boolean
    ) => {
      const elapsedSec = scene.elapsedMs / 1000;
      const isFullTrack = scene.mode === 'INSTRUMENTAL' || scene.mode === 'NO_TIMED_LYRICS' || scene.mode === 'LOADING' || scene.mode === 'ERROR';

      // Multi-chart progression inside extended instrumental breaks (>16s) or full-track chapters
      const chartCycleMs = 16000;
      const chartStage = isFullTrack ? scene.chapter : Math.min(3, Math.floor(scene.elapsedMs / chartCycleMs));
      const stageLocalSec = isFullTrack
        ? (scene.elapsedMs % 24000) / 1000
        : (scene.elapsedMs % chartCycleMs) / 1000;

      const chartKey = `${scene.intervalId}:w${Math.round(width)}:h${Math.round(height)}:c${chartStage}`;
      const chartSeed = (scene.seed + chartStage * 7919) | 0;
      const chart = buildChart(
        chartKey,
        chartSeed,
        width,
        height,
        isReduced,
        scene.hasPrecedingLyric && chartStage === 0 ? hwAnchorRef.current : null
      );

      // Virtual camera pullback revealing larger structure without any spinning sphere
      const pullbackMax = isReduced ? 0 : 0.085;
      const pullProgress = isFullTrack
        ? smoothstep(0.05, 0.72, scene.trackProgress)
        : smoothstep(1.5, Math.min(11, Math.max(3.2, (scene.gapDurationMs ?? 10000) / 1000)), elapsedSec);
      const cameraScale = 1 - pullProgress * pullbackMax * (1 - scene.handoffProgress * 0.85);

      const handoffFade = scene.phase === 'handoff' ? 1 - easeOutCubic(scene.handoffProgress) : 1;

      // Full-track closing chapter (80–100%) gracefully folds toward single distant star
      const convergenceT =
        isFullTrack && scene.trackProgress > 0.82
          ? easeInOutSine((scene.trackProgress - 0.82) / 0.18)
          : 0;
      const finalStarX = chart.points[0]?.x ?? width * 0.5;
      const finalStarY = chart.points[0]?.y ?? height * 0.42;

      ctx.save();
      ctx.translate(width * 0.5, height * 0.44);
      ctx.scale(cameraScale, cameraScale);
      ctx.translate(-width * 0.5, -height * 0.44);

      // 1. Entry contraction from previous lyric stars OR three distant anchor stars
      const contractNodes = hwContractNodesRef.current;
      const anchor = hwAnchorRef.current;
      if (scene.hasPrecedingLyric && chartStage === 0 && contractNodes.length > 0 && anchor && elapsedSec < 2.4) {
        const contractT = easeOutCubic(elapsedSec / 1.45);
        const remnantAlpha = (1 - smoothstep(1.4, 2.3, elapsedSec)) * 0.55 * handoffFade;
        if (remnantAlpha > 0.01) {
          for (let i = 0; i < contractNodes.length; i++) {
            const cn = contractNodes[i];
            const px = cn.x + (anchor.x - cn.x) * contractT;
            const py = cn.y + (anchor.y - cn.y) * contractT;
            ctx.fillStyle = '#FFFFFF';
            ctx.globalAlpha = remnantAlpha * 0.85;
            ctx.beginPath();
            ctx.arc(px, py, 2.1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (!scene.hasPrecedingLyric || chartStage === 0) {
        // Three distant quiet anchors present in dark space
        const anchorIntro = smoothstep(0.0, 0.9, elapsedSec);
        const anchorAlpha = 0.42 * anchorIntro * (1 - convergenceT * 0.85) * handoffFade;
        if (anchorAlpha > 0.01) {
          for (let a = 0; a < chart.anchors.length; a++) {
            const ap = chart.anchors[a];
            drawCelestialStar(ctx, ap.x, ap.y, ap.size * 2.1, currentPalette.starActive, false, anchorAlpha, 0);
          }
        }
      }

      // 2. Discover stars sequentially and reveal celestial navigation lines via stroke-length progression
      const discoverWindowSec = scene.shotTier === 'micro' ? Math.max(1.4, ((scene.gapDurationMs ?? 3000) / 1000) * 0.7) : 9.0;
      const chartT = clamp01((elapsedSec < 2.2 && chartStage === 0 ? elapsedSec * 0.35 : stageLocalSec) / discoverWindowSec);
      const totalEdges = chart.edges.length;

      // Single guide line out from anchor during initial entry
      if (elapsedSec < 2.2 && chartStage === 0 && chart.points.length >= 2) {
        const guideT = easeOutCubic(elapsedSec / 1.8);
        const p0 = chart.points[0];
        const p1 = chart.points[1];
        const gx = p0.x + (p1.x - p0.x) * guideT;
        const gy = p0.y + (p1.y - p0.y) * guideT;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
        ctx.lineWidth = 1.05;
        ctx.globalAlpha = guideT * handoffFade;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(gx, gy);
        ctx.stroke();
      }

      // Edges with incomplete-arc -> atlas -> retire oldest segments behavior
      for (let eIdx = 0; eIdx < totalEdges; eIdx++) {
        const [fromIdx, toIdx] = chart.edges[eIdx];
        const p1 = chart.points[fromIdx];
        const p2 = chart.points[toIdx];
        if (!p1 || !p2) continue;

        const segStart = (eIdx / totalEdges) * 0.82;
        const segLen = Math.max(0.12, 1 / totalEdges);
        const rawProgress = clamp01((chartT - segStart) / segLen);
        if (rawProgress <= 0.005) continue;

        // Retire oldest connections gently once chart progresses past extended midpoint
        const retireFade =
          chartStage >= 2 && eIdx < 2
            ? 1 - smoothstep(0.45, 0.88, chartT) * 0.78
            : 1;

        const x1 = p1.x + (finalStarX - p1.x) * convergenceT;
        const y1 = p1.y + (finalStarY - p1.y) * convergenceT;
        const x2 = p2.x + (finalStarX - p2.x) * convergenceT;
        const y2 = p2.y + (finalStarY - p2.y) * convergenceT;
        const ex = x1 + (x2 - x1) * rawProgress;
        const ey = y1 + (y2 - y1) * rawProgress;

        const lineAlpha = 0.52 * retireFade * (1 - convergenceT * 0.9) * handoffFade;
        if (lineAlpha <= 0.01) continue;

        ctx.save();
        ctx.strokeStyle = eIdx >= chart.arcSplitIndex - 1 ? '#FFFFFF' : currentPalette.starActive;
        ctx.lineWidth = 1.1;
        ctx.lineCap = 'round';
        ctx.globalAlpha = lineAlpha;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Astronomical tick at segment midpoint
        if (rawProgress > 0.65 && !isMobile) {
          const mx = (x1 + x2) * 0.5;
          const my = (y1 + y2) * 0.5;
          const ang = Math.atan2(y2 - y1, x2 - x1) + Math.PI * 0.5;
          ctx.globalAlpha = lineAlpha * 0.55;
          ctx.beginPath();
          ctx.moveTo(mx - Math.cos(ang) * 3.5, my - Math.sin(ang) * 3.5);
          ctx.lineTo(mx + Math.cos(ang) * 3.5, my + Math.sin(ang) * 3.5);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Discovered star vertices
      for (let i = 0; i < chart.points.length; i++) {
        const pt = chart.points[i];
        const pointThreshold = (i / Math.max(1, chart.points.length - 1)) * 0.84;
        const ptReveal = clamp01((chartT - pointThreshold + 0.14) / 0.16);
        if (ptReveal <= 0.01) continue;

        const px = pt.x + (finalStarX - pt.x) * convergenceT;
        const py = pt.y + (finalStarY - pt.y) * convergenceT;
        const retireFade =
          chartStage >= 2 && i < 2
            ? 1 - smoothstep(0.5, 0.9, chartT) * 0.65
            : 1;
        const isFirst = i === 0;
        const isFinalSolitary = convergenceT > 0.02 && isFirst;
        const ptAlpha =
          (isFinalSolitary ? 0.9 : 0.78 * (1 - convergenceT * 0.92)) *
          ptReveal *
          retireFade *
          handoffFade;

        if (ptAlpha <= 0.01) continue;
        const rayLen = (isFirst ? pt.size * 3.4 : pt.size * 2.4) * (0.75 + 0.25 * ptReveal);
        drawCelestialStar(
          ctx,
          px,
          py,
          rayLen,
          i % 2 === 0 ? '#FFFFFF' : currentPalette.starActive,
          isFirst,
          ptAlpha,
          isReduced ? 0 : now * 0.00018 + pt.tickAngle * 0.2
        );
      }

      // Handoff bridge guide line pointing cleanly toward upcoming vocal zone
      if (scene.phase === 'handoff' && scene.nextLyric) {
        const bridgeOrigin = chart.points[chart.points.length - 1] || chart.anchors[0];
        const tx = width * 0.5;
        const ty = height * 0.44;
        const bT = easeInOutSine(scene.handoffProgress);
        const bx = bridgeOrigin.x + (tx - bridgeOrigin.x) * bT;
        const by = bridgeOrigin.y + (ty - bridgeOrigin.y) * bT;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.0;
        ctx.globalAlpha = Math.sin(bT * Math.PI) * 0.45;
        ctx.beginPath();
        ctx.moveTo(bridgeOrigin.x, bridgeOrigin.y);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }

      ctx.restore();
    };

    // 60fps Authoritative Celestial Render Loop
    const render = (now: number) => {
      if (!isTabVisible) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      const dt = Math.min(0.08, (now - lastTime) * 0.001);
      lastTime = now;

      // Authoritative playback clock directly from 60 FPS FrameBus snapshot
      const snap = latestSnapshotRef.current;
      const store = usePlayerStore.getState();
      const rawTimeMs = snap ? snap.timeMs : store.currentTimeMs;
      const config = remixRef.current;
      if (config !== lastConfig) {
        lastStaticPaintKey = '';
        lastConfig = config;
      }
      const motion = config.motion / 100;
      const drift = motion * config.drift / 100;
      const trail = config.trails / 100;
      const scale = config.scale / 100;
      // Fill gaps between coarse media samples without accumulating time across seeks.
      if (rawTimeMs !== previousSample || !snap?.isPlaying || store.isBuffering) {
        previousSample = rawTimeMs;
        sampleAt = now;
      }
      const effectiveTimeMs = rawTimeMs + store.syncOffsetMs + Math.min(100, now - sampleAt);

      const dpr = Math.min(window.devicePixelRatio || 1, light ? 1 : 1.5);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const director = snap?.director;
      const dropTension = director?.dropTension ?? 0;
      const dropRelease = director?.dropRelease ?? 0;
      const outroProgress = director?.outroProgress ?? 0;
      const isPlayingNow = snap ? snap.isPlaying : store.isPlaying;

      const currentPalette = paletteRef.current;
      const currentWords = wordsRef.current;
      const currentNodes = nodesRef.current;
      const isReduced = reducedMotionRef.current;
      const isMobile = width < 640;
      const nodeCount = currentNodes.length;

      const hwScene =
        store.isHiddenWorldsEnabled && isFeatureEntitledForCurrentIdentity('hiddenWorlds')
          ? resolveHiddenWorldScene({
            trackKey: store.currentTrack.id || store.currentTrack.title || 'unselected',
            playbackPositionMs: rawTimeMs,
            durationMs: store.durationMs || store.currentTrack.durationMs || 0,
            syncOffsetMs: store.syncOffsetMs,
            lyrics: store.lyrics,
            lyricsStatus: store.lyricsStatus,
            viewport: { width, height, isMobile },
            reducedMotion: isReduced,
            isPlaying: isPlayingNow,
          })
        : null;

      const currentMode = hwScene ? hwScene.mode : 'LYRICS_ACTIVE';
      const flowFrame = getCurrentFlowVisualFrame();
      const staticPaintKey = `${Math.round(effectiveTimeMs)}|${width}x${height}|${nodeCount}|${currentMode}|${currentPalette.starActive}|${flowFrame.phase}:${flowFrame.progress.toFixed(3)}`;
      if (
        !isPlayingNow &&
        !activeMeteor &&
        !exitingConstellationRef.current &&
        dropTension === 0 &&
        dropRelease === 0 &&
        outroProgress === 0 &&
        !flowFrame.isActive &&
        lastStaticPaintKey === staticPaintKey &&
        now - enterStartTimeRef.current > 350
      ) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }
      lastStaticPaintKey = staticPaintKey;

      if (prevSceneModeRef.current === 'LYRICS_ACTIVE' && currentMode === 'GAP') {
        const srcNodes = prevNodesRef.current.length > 0 ? prevNodesRef.current : nodesRef.current;
        if (srcNodes.length > 0) {
          hwContractNodesRef.current = [...srcNodes];
          const lastStar = srcNodes[srcNodes.length - 1];
          hwAnchorRef.current = { x: lastStar.x, y: lastStar.y };
        }
      } else if (currentMode === 'LYRICS_ACTIVE') {
        hwContractNodesRef.current = [];
      }
      prevSceneModeRef.current = currentMode;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Subtle inward pull on drop tension / FLOW vanishing convergence
      const flowWarp = flowFrame.isActive && !isReduced && flowFrame.phase === 'blending' ? Math.sin(flowFrame.blend * Math.PI) * 0.14 * flowFrame.intensityScalar : 0;
      const flowConverge = flowFrame.isActive && !isReduced ? flowFrame.depart * 0.035 : 0;
      if (dropTension > 0.01 || dropRelease > 0.01 || outroProgress > 0.01 || flowWarp > 0.005 || flowConverge > 0.002) {
        const zoom = 1 - outroProgress * 0.36 - dropTension * 0.04 + dropRelease * 0.035 - flowConverge + flowWarp;
        ctx.translate(width * 0.5, height * 0.5);
        ctx.scale(Math.max(0.4, zoom), Math.max(0.4, zoom));
        ctx.translate(-width * 0.5, -height * 0.5);
      }

      // 1. Ambient Deep Space Twinkling Starfield + Astronomical FLOW Sidereal Streaks
      const blendCurve = flowFrame.isActive && !isReduced && flowFrame.phase === 'blending' ? Math.sin(flowFrame.blend * Math.PI) : 0;
      const radialDrift = flowFrame.isActive && !isReduced && isPlayingNow ? flowFrame.depart * 0.0005 + blendCurve * 0.0026 : 0;
      ctx.fillStyle = currentPalette.starInactive;
      const visibleStars = Math.round(starCount * config.stars / 100);
      for (let i = 0; i < visibleStars; i++) {
        const s = stars[i];
        const dx = s.x - 0.5;
        const dy = s.y - 0.5;
        if (!isReduced && isPlayingNow) {
          if (radialDrift > 0.0001) {
            const sign = flowFrame.variantIndex === 2 ? -1 : 1;
            const mul = flowFrame.phase === 'departing' ? -0.45 : 1;
            s.x = (s.x + (s.vx * dt * 1000 * drift) + dx * radialDrift * sign * mul + 1) % 1;
            s.y = (s.y + (s.vy * dt * 1000 * drift) + dy * radialDrift * sign * mul + 1) % 1;
          } else {
            s.x = (s.x + s.vx * dt * 1000 * drift + 1) % 1;
            s.y = (s.y + s.vy * dt * 1000 * drift + 1) % 1;
          }
        }
        const px = s.x * width;
        const py = s.y * height;
        const twinkle = isReduced || !isPlayingNow ? 0.85 : 0.6 + 0.4 * Math.sin(now * 0.0012 * s.twinkleSpeed + s.phase);
        const d = s.size * 1.8 * (1 + blendCurve * 0.35);
        const alpha = Math.min(1, s.baseOpacity * twinkle * (1 - flowFrame.depart * 0.08 + blendCurve * 0.42));
        ctx.globalAlpha = alpha;
        if (blendCurve > 0.14 && !isReduced) {
          const streak = (4 + blendCurve * 16) * (0.4 + s.size * 0.5);
          const dist = Math.hypot(dx, dy) || 1;
          const sx = (dx / dist) * streak;
          const sy = (dy / dist) * streak;
          ctx.strokeStyle = i % 4 === 0 ? currentPalette.starActive : '#FFFFFF';
          ctx.lineWidth = Math.max(0.8, s.size * 0.85);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px - sx, py - sy);
          ctx.stroke();
        } else {
          ctx.fillRect(px - d * 0.5, py - d * 0.5, d, d);
        }
      }

      // Emit astronomical cover/lyrics starlight motes smoothly during ACT I-II FLOW blend
      if (!isReduced && isPlayingNow && flowFrame.isActive && (flowFrame.phase === 'departing' || flowFrame.phase === 'blending')) {
        const emitChance = flowFrame.phase === 'blending' ? 0.85 : 0.35;
        if (Math.random() < emitChance) {
          const spreadR = Math.min(width, height) * 0.28;
          const ang = Math.random() * Math.PI * 2;
          const rad = Math.sqrt(Math.random()) * spreadR;
          const mx = width * 0.5 + Math.cos(ang) * rad;
          const my = height * 0.5 + Math.sin(ang) * rad;
          const tangX = -Math.sin(ang) * 28 + Math.cos(ang) * 18;
          const tangY = Math.cos(ang) * 28 + Math.sin(ang) * 18 - 14;
          spawnStarMote(mx, my, tangX, tangY, 1.4 + Math.random() * 2.2, 1.1 + Math.random() * 1.1, Math.random() < 0.6);
        }
      }

      // Advance and draw dissolving starlight motes
      if (!isReduced) {
        for (let i = 0; i < starMotes.length; i++) {
          const m = starMotes[i];
          if (!m.active) continue;
          if (isPlayingNow) {
            m.life += dt;
            if (m.life >= m.maxLife) {
              m.active = false;
              continue;
            }
            m.x += m.vx * dt;
            m.y += m.vy * dt;
            m.vx *= 0.992;
            m.vy -= 4 * dt;
          }
          const t = m.life / m.maxLife;
          const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
          ctx.fillStyle = m.isGold ? currentPalette.starActive : '#FFFFFF';
          ctx.globalAlpha = Math.max(0, fade * 0.85);
          ctx.fillRect(m.x - m.size * 0.5, m.y - m.size * 0.5, m.size, m.size);
        }
      }

      // STELLAR Hidden World Cartography during gaps / instrumental / no timed lyrics
      if (hwScene && hwScene.mode !== 'LYRICS_ACTIVE' && Boolean(store.currentTrack.id || store.currentTrack.title)) {
        drawCartographyScene(hwScene, width, height, now, currentPalette, isMobile, isReduced);
        ctx.restore();
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      // Background Meteors
      if (!isReduced) {
        if (!light && motion > 0 && !activeMeteor && isPlayingNow && now > nextMeteorTime) {
          const angle = Math.PI * 0.25 + (Math.random() - 0.5) * (Math.PI * 0.35);
          const speed = 360 + Math.random() * 240;
          activeMeteor = {
            x: Math.random() * width * 0.8,
            y: Math.random() * height * 0.28,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            length: 45 + Math.random() * 55,
            life: 0,
            maxLife: 0.65 + Math.random() * 0.45,
            opacity: 0.35,
          };
          nextMeteorTime = now + 4500 + Math.random() * 6500;
        }

        if (activeMeteor) {
          activeMeteor.life += dt;
          const p = activeMeteor.life / activeMeteor.maxLife;
          if (p >= 1.0) {
            activeMeteor = null;
          } else {
            activeMeteor.x += activeMeteor.vx * dt;
            activeMeteor.y += activeMeteor.vy * dt;

            const speed = Math.hypot(activeMeteor.vx, activeMeteor.vy) || 1;
            const dirX = activeMeteor.vx / speed;
            const dirY = activeMeteor.vy / speed;
            const tailX = activeMeteor.x - dirX * activeMeteor.length;
            const tailY = activeMeteor.y - dirY * activeMeteor.length;

            const alpha = Math.sin(Math.PI * p) * activeMeteor.opacity;
            const meteorGrad = ctx.createLinearGradient(activeMeteor.x, activeMeteor.y, tailX, tailY);
            meteorGrad.addColorStop(0, '#FFFFFF');
            meteorGrad.addColorStop(0.3, colorWithAlpha(currentPalette.starActive, 0.53));
            meteorGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = meteorGrad;
            ctx.lineWidth = 1.3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(activeMeteor.x, activeMeteor.y);
            ctx.lineTo(tailX, tailY);
            ctx.stroke();

            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(activeMeteor.x, activeMeteor.y, 1.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // Authoritative Active Word Index directly from audio clock
      const activeIdx = findActiveWordIndex(currentWords, effectiveTimeMs);

      // Real-Life Constellation Accumulation & Dissolution Engine
      let dissolveAlpha = 1.0;
      const lastWord = currentWords && currentWords.length > 0 ? currentWords[currentWords.length - 1] : null;
      if (lastWord && effectiveTimeMs > lastWord.endMs) {
        const elapsedAfterEnd = effectiveTimeMs - lastWord.endMs;
        if (elapsedAfterEnd > 250) {
          dissolveAlpha = Math.max(0.0, 1.0 - (elapsedAfterEnd - 250) / 250);
        }
      }
      const maxCompletedIdx = activeIdx >= 0 ? activeIdx : 0;

      // Entrance Progress (smooth 280ms fade) & Outro collapse fade
      const enterElapsed = now - enterStartTimeRef.current;
      const enterAlpha = Math.min(1.0, enterElapsed / 280) * Math.max(0, 1 - outroProgress * 0.92);

      // 2. Render Exiting Constellation (780ms Particle Starlight Dispersion)
      const exiting = exitingConstellationRef.current;
      if (exiting) {
        const elapsedExit = now - exiting.exitStartTime;
        const exitProgress = Math.min(1.0, elapsedExit / 780);
        const exitAlpha = Math.max(0.0, 1.0 - exitProgress * exitProgress);

        // Emit glowing star motes directly along each exiting lyric word once at handover
        if (!exiting.motesSpawned && !isReduced) {
          exiting.motesSpawned = true;
          for (let i = 0; i < exiting.nodes.length; i++) {
            const en = exiting.nodes[i];
            const wordStr = cleanWordPunctuation(exiting.words[i]?.text || '');
            const motesPerWord = Math.min(10, Math.max(4, wordStr.length));
            for (let k = 0; k < motesPerWord; k++) {
              const spreadX = (k / Math.max(1, motesPerWord - 1) - 0.5) * Math.max(24, wordStr.length * 7);
              const ang = Math.atan2(en.y - height * 0.5, en.x - width * 0.5) + (Math.random() - 0.5) * 0.9;
              const spd = 16 + Math.random() * 44;
              spawnStarMote(
                en.x + spreadX,
                en.y + 18 + (Math.random() - 0.5) * 8,
                Math.cos(ang) * spd,
                Math.sin(ang) * spd - 14,
                1.4 + Math.random() * 2.1,
                0.85 + Math.random() * 0.75,
                Math.random() < 0.55
              );
            }
          }
        }

        if (exitAlpha > 0.01) {
          ctx.save();
          // Connect existing constellation lines fading cleanly into stardust
          for (const edge of exiting.edges) {
            const n1 = exiting.nodes[edge.fromIndex];
            const n2 = exiting.nodes[edge.toIndex];
            if (n1 && n2) {
              ctx.strokeStyle = currentPalette.starActive;
              ctx.lineWidth = 1.6 * (1 - exitProgress * 0.5);
              ctx.globalAlpha = 0.35 * exitAlpha;
              ctx.beginPath();
              ctx.moveTo(n1.x, n1.y);
              ctx.lineTo(n2.x, n2.y);
              ctx.stroke();
            }
          }

          // Stars & dissolving floating words releasing into starlight
          for (let i = 0; i < exiting.nodes.length; i++) {
            const en = exiting.nodes[i];
            const ew = exiting.words[i];
            const driftY = -14 * exitProgress * exitProgress;
            drawCelestialStar(ctx, en.x, en.y + driftY * 0.5, en.size * (1.3 - exitProgress * 0.4), currentPalette.starActive, false, 0.55 * exitAlpha, 0);

            if (ew && ew.text) {
              const ewText = cleanWordPunctuation(ew.text);
              ctx.font = getCachedFont(ewText, (isMobile ? 14 : 18) * scale, 500);
              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = 0.34 * exitAlpha;
              ctx.textAlign = 'center';
              ctx.fillText(ewText, en.x, en.y + 22 + driftY);
            }
          }
          ctx.restore();
        } else {
          exitingConstellationRef.current = null;
        }
      }

      // Constellation reveals progressively: future path is hidden until the starlight trail arrives

      // 4. Calculate Continuous Focal Travelling Star Position
      let focalStarX = currentNodes[0]?.x ?? 0;
      let focalStarY = currentNodes[0]?.y ?? 0;
      let travelProgress = 0;
      let isTravelling = false;

      if (nodeCount > 0) {
        if (activeIdx < 0) {
          // Resting at start node before vocal begins
          focalStarX = currentNodes[0].x;
          focalStarY = currentNodes[0].y;
        } else if (activeIdx >= nodeCount - 1) {
          // Resting at destination node after line ends
          focalStarX = currentNodes[nodeCount - 1].x;
          focalStarY = currentNodes[nodeCount - 1].y;
        } else {
          // Seamless Continuous Transit between activeIdx and activeIdx + 1
          const currWord = currentWords[activeIdx];
          const nextWord = currentWords[activeIdx + 1];
          const tStart = currWord.startMs;
          const tNext = nextWord ? nextWord.startMs : currWord.endMs;
          const span = Math.max(80, tNext - tStart);

          const rawT = Math.max(0, Math.min(1, (effectiveTimeMs - tStart) / span));
          // Cubic smoothstep easing: continuous derivative, no velocity discontinuities or jarring jumps
          const smoothT = rawT * rawT * (3 - 2 * rawT);
          travelProgress = smoothT;

          const n1 = currentNodes[activeIdx];
          const n2 = currentNodes[activeIdx + 1];
          focalStarX = n1.x + (n2.x - n1.x) * smoothT;
          focalStarY = n1.y + (n2.y - n1.y) * smoothT;
          isTravelling = rawT > 0.02 && rawT < 0.98;
        }
      }

      // 5. Draw Illuminated Continuous Constellation Laser Lines
      if (trail > 0 && nodeCount > 0 && activeIdx >= 0) {
        ctx.save();

        // 5a. Fully Traversed Completed Segments (0 to activeIdx - 1)
        for (let i = 0; i < Math.min(activeIdx, nodeCount - 1); i++) {
          const n1 = currentNodes[i];
          const n2 = currentNodes[i + 1];
          if (!n1 || !n2) continue;

          // Outer Glow
          ctx.strokeStyle = currentPalette.starActive;
          ctx.lineWidth = (isMobile ? 3.0 : 4.0) * trail;
          ctx.lineCap = 'round';
          ctx.globalAlpha = 0.85 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.moveTo(n1.x, n1.y);
          ctx.lineTo(n2.x, n2.y);
          ctx.stroke();

          // Intense Core
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6 * trail;
          ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.moveTo(n1.x, n1.y);
          ctx.lineTo(n2.x, n2.y);
          ctx.stroke();
        }

        // 5b. Active Continuous Segment: from currentNodes[activeIdx] to focalStar (focalStarX, focalStarY)
        if (activeIdx < nodeCount - 1) {
          const n1 = currentNodes[activeIdx];
          if (n1) {
            // Outer Starlight Halo
            ctx.strokeStyle = currentPalette.starActive;
            ctx.lineWidth = (isMobile ? 3.2 : 4.2) * trail;
            ctx.lineCap = 'round';
            ctx.globalAlpha = 0.9 * enterAlpha * dissolveAlpha;
            ctx.beginPath();
            ctx.moveTo(n1.x, n1.y);
            ctx.lineTo(focalStarX, focalStarY);
            ctx.stroke();

            // Pure White Laser Core
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.8 * trail;
            ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
            ctx.beginPath();
            ctx.moveTo(n1.x, n1.y);
            ctx.lineTo(focalStarX, focalStarY);
            ctx.stroke();
          }
        }

        ctx.restore();
      }

      // 6. Draw Stars & Words at Every Node with Birth "POP" on Word Articulation
      for (let i = 0; i < nodeCount; i++) {
        const node = currentNodes[i];
        const word = currentWords[i];
        if (!node) continue;

        const isVisited = activeIdx >= 0 && i < activeIdx;
        const isActive = i === activeIdx;
        const isFuture = activeIdx < 0 || i > activeIdx;

        const wordStart = word ? word.startMs : 0;
        const ageSinceOnset = effectiveTimeMs - wordStart;

        ctx.save();

        const wordEnd = word ? word.endMs : wordStart + 350;

        if (isActive) {
          // FLUID STAR POP & BLOOM: Smooth sinusoidal ease-in-out expansion
          const popDuration = 450;
          const popProgress = (ageSinceOnset >= 0 && ageSinceOnset < popDuration)
            ? ageSinceOnset / popDuration
            : 1.0;
          // Smooth bell curve expansion: 1.0 -> 1.42 -> 1.12 smoothly without sharp peaks
          const popExpansion = 0.42 * Math.sin(popProgress * Math.PI) * Math.exp(-popProgress * 1.6);
          const popScale = 1.0 + (isReduced ? 0 : motion * popExpansion);

          // Expanding Luminous Shockwave Ripple Ring on POP (double-pass halo without shadowBlur)
          if (popProgress < 1.0 && !isReduced && motion > 0) {
            const shockRadius = 6 + 28 * motion * Math.sin(popProgress * Math.PI * 0.5);
            const shockAlpha = (1 - popProgress * popProgress) * Math.min(1, 0.85 * config.bloom / 100) * enterAlpha * dissolveAlpha;
            ctx.strokeStyle = currentPalette.starActive;
            ctx.lineWidth = 4.2 * (1 - popProgress);
            ctx.globalAlpha = shockAlpha * 0.32;
            ctx.beginPath();
            ctx.arc(node.x, node.y, shockRadius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.5 * (1 - popProgress);
            ctx.globalAlpha = shockAlpha;
            ctx.beginPath();
            ctx.arc(node.x, node.y, shockRadius, 0, Math.PI * 2);
            ctx.stroke();

            // Celestial stardust sparks drifting outward smoothly
            ctx.fillStyle = '#FFFFFF';
            ctx.globalAlpha = (1 - popProgress) * 0.8 * enterAlpha * dissolveAlpha;
            const sparkSize = 2.4 * (1 - popProgress * 0.4);
            for (let s = 0; s < (light ? 2 : 6); s++) {
              const sAngle = (s / 6) * Math.PI * 2 + (node.x % 10);
              const sDist = 10 + 22 * popProgress;
              const sx = node.x + Math.cos(sAngle) * sDist;
              const sy = node.y + Math.sin(sAngle) * sDist;
              ctx.fillRect(sx - sparkSize * 0.5, sy - sparkSize * 0.5, sparkSize, sparkSize);
            }
          }

          // Active Star Radiant 8-Pointed Starburst (Smoothly breathing)
          const rayLen = (isMobile ? 24 : 34) * popScale;
          drawCelestialStar(
            ctx,
            node.x,
            node.y,
            rayLen,
            '#FFFFFF',
            true,
            1.35 * enterAlpha * dissolveAlpha,
            now * 0.0008
          );

          // Central white core disc
          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.arc(node.x, node.y, 3.8 * popScale, 0, Math.PI * 2);
          ctx.fill();
        } else if (isVisited) {
          // SMOOTH ORGANIC SETTLE: Star smoothly scales down and glides into its permanent crystal state over 380ms
          const settleDuration = 380;
          const timeSinceActive = Math.max(0, effectiveTimeMs - wordEnd);
          const settleProgress = Math.min(1.0, timeSinceActive / settleDuration);
          // Smooth cubic ease-out curve (zero frame jumping)
          const settleT = settleProgress * settleProgress * (3 - 2 * settleProgress);

          const activeRay = isMobile ? 24 : 34;
          const crystalRay = node.size * 2.2;
          const currentRayLen = activeRay + (crystalRay - activeRay) * settleT;

          // Interpolate a short arc. Multiplying unbounded page uptime by the
          // easing factor made retiring stars spin faster the longer playback ran.
          const angle = now * 0.0008;
          const difference = Math.PI / 4 - (angle - timeSinceActive * 0.0008);
          const currentRotation = angle + Math.atan2(Math.sin(difference), Math.cos(difference)) * settleT
            - timeSinceActive * 0.0008 * settleT;
          const currentBrightness = (1.35 - 0.3 * settleT) * enterAlpha * dissolveAlpha;
          const coreRadius = 3.8 - 1.0 * settleT;

          drawCelestialStar(
            ctx,
            node.x,
            node.y,
            currentRayLen,
            '#FFFFFF',
            true,
            currentBrightness,
            currentRotation
          );

          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.arc(node.x, node.y, coreRadius, 0, Math.PI * 2);
          ctx.fill();
        } else if (isFuture) {
          // Future stars remain completely hidden in deep cosmic space until the starlight trail arrives
        }

        // Lyrical Word Typography
        if (word && word.text) {
          const cleanText = cleanWordPunctuation(word.text);
          if (cleanText) {
            const isElevated = node.isElevated ?? (node.y < height * 0.45);

            if (isActive) {
              const baseFontSize = (isMobile ? 32 : 44) * scale;
              const activeFont = getCachedFont(cleanText, baseFontSize, 700);
              ctx.font = activeFont;
              ctx.textAlign = 'center';
              ctx.textBaseline = isElevated ? 'bottom' : 'top';
              const textOffsetY = isElevated ? -(isMobile ? 24 : 30) : (isMobile ? 24 : 30);

              const labelWidth = Math.min(getCachedWidth(cleanText, activeFont), width * 0.88);
              const labelX = Math.max(labelWidth / 2 + 8, Math.min(width - labelWidth / 2 - 8, node.x));
              // Dual-pass soft halo instead of expensive GPU shadowBlur
              ctx.strokeStyle = currentPalette.starActive;
              ctx.lineWidth = isMobile ? 5 : 7;
              ctx.lineJoin = 'round';
              ctx.globalAlpha = 0.24 * config.bloom / 100 * enterAlpha * dissolveAlpha;
              ctx.strokeText(cleanText, labelX, node.y + textOffsetY, width * 0.88);

              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
              ctx.fillText(cleanText, labelX, node.y + textOffsetY, width * 0.88);
            } else if (isVisited) {
              const settle = isReduced ? 1 : Math.min(1, Math.max(0, (effectiveTimeMs - (currentWords[i + 1]?.startMs ?? wordEnd)) / 200));
              const finalSize = isMobile ? 13 : 15;
              const fontSize = Math.round((finalSize + ((isMobile ? 32 : 44) - finalSize) * (1 - settle) ** 3) * scale);
              ctx.font = getCachedFont(cleanText, fontSize, 500);
              ctx.textAlign = 'center';
              ctx.textBaseline = isElevated ? 'bottom' : 'top';
              const textOffsetY = isElevated ? -(isMobile ? 12 : 16) : (isMobile ? 12 : 16);

              ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
              ctx.globalAlpha = 0.84 * enterAlpha * dissolveAlpha;
              ctx.fillText(cleanText, node.x, node.y + textOffsetY);
            } else if (isFuture) {
              // Future lyrics remain hidden until vocal onset arrival
            }
          }
        }

        ctx.restore();
      }

      // 7. Focal Guiding Starlight Head (The Continuous Moving Star)
      if (nodeCount > 1 && isTravelling) {
        ctx.save();
        // Needle ray rotating as it travels smoothly along the path
        drawCelestialStar(
          ctx,
          focalStarX,
          focalStarY,
          isMobile ? 16 : 22,
          '#FFFFFF',
          false,
          1.5 * enterAlpha * dissolveAlpha,
          now * 0.003
        );

        // Brilliant core spark
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
        ctx.beginPath();
        ctx.arc(focalStarX, focalStarY, 3.6, 0, Math.PI * 2);
        ctx.fill();

        // Stardust cometary trail following the moving star
        if (activeIdx < nodeCount - 1) {
          const n1 = currentNodes[activeIdx];
          const n2 = currentNodes[activeIdx + 1];
          if (n1 && n2) {
            for (let t = 1; trail > 0 && t <= (light ? 1 : 3); t++) {
              const trailP = Math.max(0, travelProgress - t * 0.04);
              const tx = n1.x + (n2.x - n1.x) * trailP;
              const ty = n1.y + (n2.y - n1.y) * trailP;
              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = (1 - t * 0.3) * 0.8 * enterAlpha * dissolveAlpha;
              ctx.beginPath();
              ctx.arc(tx, ty, 2.0 - t * 0.4, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        ctx.restore();
      }

      ctx.restore();

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resizeObserver.disconnect();
    };
  }, [light]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !onWordClick) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const currentNodes = nodesRef.current;
    const currentWords = wordsRef.current;
    if (!currentNodes || !currentWords) return;

    for (let i = 0; i < currentNodes.length; i++) {
      const node = currentNodes[i];
      const word = currentWords[i];
      if (!node || !word) continue;

      const distStar = Math.hypot(clickX - node.x, clickY - node.y);
      const distWord = Math.hypot(clickX - node.x, clickY - (node.y + 26));
      if (distStar < 50 || distWord < 45) {
        onWordClick(word.startMs);
        return;
      }
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleCanvasClick}
      className="absolute inset-0 w-full h-full pointer-events-auto cursor-pointer select-none z-10"
      style={{ width: '100%', height: '100%' }}
    />
  );
};
