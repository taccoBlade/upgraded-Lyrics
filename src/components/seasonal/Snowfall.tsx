'use client';

import { lightGraphics } from '@/lib/lightGraphics';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface Particle {
  x: number;
  y: number;
  speed: number;
  wind: number;
  radius: number;
  opacity: number;
  isAccent: boolean;
  swayPhase: number;
  swayFreq: number;
  fromSpeed: number;
  fromWind: number;
  fromRadius: number;
  fromOpacity: number;
  targetSpeed: number;
  targetWind: number;
  targetRadius: number;
  targetOpacity: number;
  transitionStarted: number;
}

export interface ParticleConfig {
  color: string;
  accentColor?: string;
  accentRatio?: number;
  shape?: 'circle' | 'square';
  snowflakeCount: number;
  speed: [number, number];
  wind: [number, number];
  radius: [number, number];
  opacity: [number, number];
  transitionTime: number;
  accumulateOnUi?: boolean;
  cozy?: boolean;
}

export interface SnowShelf {
  left: number;
  top: number;
  right: number;
  width: number;
  cornerPad: number;
  binWidth: number;
  maxDepth: number;
  bins: Float32Array;
  totalMass: number;
  el?: Element;
}

const SHELF_BIN_WIDTH = 5;

export function createSnowShelf(params: {
  left: number;
  top: number;
  width: number;
  cornerPad?: number;
  maxDepth?: number;
  previousBins?: Float32Array;
}): SnowShelf {
  const width = Math.max(24, params.width);
  const count = Math.max(4, Math.ceil(width / SHELF_BIN_WIDTH));
  const bins = new Float32Array(count);
  let totalMass = 0;

  if (params.previousBins && params.previousBins.length > 0) {
    const prevLen = params.previousBins.length;
    for (let i = 0; i < count; i++) {
      const srcIdx = Math.min(prevLen - 1, Math.floor((i / count) * prevLen));
      const v = params.previousBins[srcIdx];
      bins[i] = v;
      totalMass += v;
    }
  }

  return {
    left: params.left,
    top: params.top,
    right: params.left + width,
    width,
    cornerPad: Math.min(width * 0.25, Math.max(6, params.cornerPad ?? 12)),
    binWidth: SHELF_BIN_WIDTH,
    maxDepth: params.maxDepth ?? 11,
    bins,
    totalMass,
  };
}

export function depositSnowOnShelf(shelf: SnowShelf, worldX: number, amount: number): boolean {
  const localX = worldX - shelf.left;
  if (localX < shelf.cornerPad || localX > shelf.width - shelf.cornerPad) return false;

  const idx = Math.max(0, Math.min(shelf.bins.length - 1, Math.floor(localX / shelf.binWidth)));
  const edgeFrac = Math.min(1, Math.min(localX - shelf.cornerPad, shelf.width - shelf.cornerPad - localX) / 22);
  const localCap = shelf.maxDepth * (0.45 + 0.55 * Math.sin(edgeFrac * Math.PI * 0.5));
  if (shelf.bins[idx] >= localCap) return false;

  const spread = [
    [0, 0.58],
    [-1, 0.21],
    [1, 0.21],
  ] as const;

  for (const [offset, weight] of spread) {
    const j = idx + offset;
    if (j < 0 || j >= shelf.bins.length) continue;
    const prev = shelf.bins[j];
    const next = Math.min(localCap, prev + amount * weight);
    if (next > prev) {
      shelf.bins[j] = next;
      shelf.totalMass += next - prev;
    }
  }
  return true;
}

export function relaxAndDecaySnowShelf(shelf: SnowShelf, deltaSec: number): void {
  if (shelf.totalMass <= 0.01) {
    shelf.totalMass = 0;
    return;
  }
  const len = shelf.bins.length;
  const melt = Math.min(0.05, deltaSec * 0.045);
  let sum = 0;

  for (let i = 0; i < len; i++) {
    let h = Math.max(0, shelf.bins[i] - melt * (0.4 + 0.6 * (shelf.bins[i] / shelf.maxDepth)));
    if (i > 0 && h - shelf.bins[i - 1] > 1.8) {
      const flow = (h - shelf.bins[i - 1]) * 0.22;
      h -= flow;
      shelf.bins[i - 1] += flow;
    }
    if (i < len - 1 && h - shelf.bins[i + 1] > 1.8) {
      const flow = (h - shelf.bins[i + 1]) * 0.22;
      h -= flow;
      shelf.bins[i + 1] += flow;
    }
    shelf.bins[i] = h;
    sum += h;
  }
  shelf.totalMass = sum;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randomBetween([min, max]: [number, number]): number {
  return min + Math.random() * (max - min);
}

function lerp(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

function createParticle(
  width: number,
  height: number,
  config: ParticleConfig,
  now: number
): Particle {
  const speed = randomBetween(config.speed);
  const wind = randomBetween(config.wind);
  const radius = randomBetween(config.radius);
  const opacity = randomBetween(config.opacity);
  const isAccent = Boolean(config.accentColor && config.accentRatio && Math.random() < config.accentRatio);
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    speed,
    wind,
    radius,
    opacity,
    isAccent,
    swayPhase: Math.random() * Math.PI * 2,
    swayFreq: 0.7 + Math.random() * 0.9,
    fromSpeed: speed,
    fromWind: wind,
    fromRadius: radius,
    fromOpacity: opacity,
    targetSpeed: speed,
    targetWind: wind,
    targetRadius: radius,
    targetOpacity: opacity,
    transitionStarted: now,
  };
}

function retargetParticle(particle: Particle, config: ParticleConfig, now: number): void {
  particle.fromSpeed = particle.speed;
  particle.fromWind = particle.wind;
  particle.fromRadius = particle.radius;
  particle.fromOpacity = particle.opacity;
  particle.targetSpeed = randomBetween(config.speed);
  particle.targetWind = randomBetween(config.wind);
  particle.targetRadius = randomBetween(config.radius);
  particle.targetOpacity = randomBetween(config.opacity);
  particle.transitionStarted = now;
}

function isElementVisiblyRendered(el: Element): boolean {
  if (typeof window === 'undefined') return false;
  let cur: Element | null = el;
  while (cur && cur !== document.documentElement) {
    const cs = window.getComputedStyle(cur);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.25) {
      return false;
    }
    cur = cur.parentElement;
  }
  return true;
}

/**
 * Shared Framer Snowfall ParticleField Canvas Engine.
 * Supports smooth 60fps winter drift + optional cozy snow accumulation on frosted UI shelves.
 */
export function ParticleField({
  color,
  accentColor,
  accentRatio = 0,
  shape = 'circle',
  snowflakeCount,
  speed,
  wind,
  radius,
  opacity,
  transitionTime = 0,
  accumulateOnUi = false,
  cozy = false,
  paused = false,
  className = '',
}: ParticleConfig & { paused?: boolean; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const shelvesRef = useRef<SnowShelf[]>([]);
  const shelfMemoryRef = useRef<WeakMap<Element, Float32Array>>(new WeakMap());
  const lastShelfScanRef = useRef(0);
  const configRef = useRef<ParticleConfig>({
    color,
    accentColor,
    accentRatio,
    shape,
    snowflakeCount: Math.max(0, Math.round(snowflakeCount)),
    speed,
    wind,
    radius,
    opacity,
    transitionTime: Math.max(0, transitionTime),
    accumulateOnUi,
    cozy,
  });
  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });
  const frameRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);
  const pausedRef = useRef(paused);

  const scanUiShelves = useCallback((now: number) => {
    if (typeof document === 'undefined' || !configRef.current.accumulateOnUi) {
      shelvesRef.current = [];
      return;
    }
    lastShelfScanRef.current = now;
    const { width: vw, height: vh } = sizeRef.current;
    if (vw <= 0 || vh <= 0) return;

    const candidates = document.querySelectorAll('.winter-frost, .winter-frost-subtle');
    const nextShelves: SnowShelf[] = [];
    for (const el of candidates) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 32 || rect.height < 16) continue;
      if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;
      if (!isElementVisiblyRendered(el)) continue;

      const isSubtle = el.classList.contains('winter-frost-subtle') && !el.classList.contains('winter-frost');
      const prevBins = shelfMemoryRef.current.get(el);
      const shelf = createSnowShelf({
        left: rect.left,
        top: rect.top,
        width: rect.width,
        cornerPad: isSubtle ? 8 : 14,
        maxDepth: isSubtle ? 6.5 : 11.5,
        previousBins: prevBins,
      });
      shelf.el = el;
      shelfMemoryRef.current.set(el, shelf.bins);
      nextShelves.push(shelf);
    }
    shelvesRef.current = nextShelves;
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const { width, height, dpr } = sizeRef.current;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);

    const baseColor = configRef.current.color;
    const warmColor = configRef.current.accentColor || baseColor;
    const isSquare = configRef.current.shape === 'square';
    const isCozy = Boolean(configRef.current.cozy);
    let activeFill = '';

    // 1. Cozy accumulated snowdrifts resting on top ledges of frosted UI surfaces
    if (configRef.current.accumulateOnUi && shelvesRef.current.length > 0) {
      for (const shelf of shelvesRef.current) {
        if (shelf.totalMass <= 0.08) continue;
        const n = shelf.bins.length;
        const startX = shelf.left + shelf.cornerPad * 0.55;
        const endX = shelf.right - shelf.cornerPad * 0.55;
        const span = Math.max(8, endX - startX);
        const stepX = span / Math.max(1, n - 1);

        context.beginPath();
        context.moveTo(startX, shelf.top + 1.5);
        for (let i = 0; i < n; i++) {
          const px = startX + i * stepX;
          const py = shelf.top - shelf.bins[i];
          if (i === 0) {
            context.lineTo(px, py);
          } else {
            const prevX = startX + (i - 1) * stepX;
            const prevY = shelf.top - shelf.bins[i - 1];
            context.quadraticCurveTo(prevX, prevY, (prevX + px) * 0.5, (prevY + py) * 0.5);
          }
        }
        const lastY = shelf.top - shelf.bins[n - 1];
        context.lineTo(endX, lastY);
        context.lineTo(endX, shelf.top + 1.5);
        // Gentle rounded cushion hugging the card's top border bezel
        context.quadraticCurveTo(shelf.left + shelf.width * 0.5, shelf.top + 2.8, startX, shelf.top + 1.5);
        context.closePath();

        const driftGrad = context.createLinearGradient(0, shelf.top - shelf.maxDepth, 0, shelf.top + 3);
        driftGrad.addColorStop(0, 'rgba(255, 250, 238, 0.96)');
        driftGrad.addColorStop(0.55, 'rgba(232, 243, 255, 0.90)');
        driftGrad.addColorStop(1, 'rgba(182, 214, 248, 0.70)');
        context.fillStyle = driftGrad;
        context.globalAlpha = 0.92;
        context.fill();

        // Warm cozy hearth-candlelight highlight tracing the upper snow crest
        context.strokeStyle = 'rgba(255, 236, 188, 0.62)';
        context.lineWidth = 1;
        context.beginPath();
        for (let i = 0; i < n; i++) {
          const px = startX + i * stepX;
          const py = shelf.top - shelf.bins[i];
          if (i === 0) context.moveTo(px, py);
          else context.lineTo(px, py);
        }
        context.stroke();
        activeFill = '';
      }
    }

    // 2. Falling cozy winter flakes
    for (const particle of particlesRef.current) {
      const r = particle.radius;
      const alpha = particle.opacity;
      if (!(r > 0) || !(alpha > 0)) continue;
      const nextFill = particle.isAccent ? warmColor : baseColor;
      if (nextFill !== activeFill) {
        context.fillStyle = nextFill;
        activeFill = nextFill;
      }
      if (isSquare) {
        context.globalAlpha = alpha > 1 ? 1 : alpha;
        const size = Math.max(2, Math.round(r * 2));
        context.fillRect(Math.round(particle.x - r), Math.round(particle.y - r), size, size);
      } else {
        if (isCozy && r >= 1.55) {
          context.globalAlpha = Math.min(1, alpha * 0.28);
          context.beginPath();
          context.arc(particle.x, particle.y, r * 1.9, 0, Math.PI * 2);
          context.fill();
        }
        context.globalAlpha = alpha > 1 ? 1 : alpha;
        context.beginPath();
        context.arc(particle.x, particle.y, r, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }, []);

  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(lightGraphics() ? 0.65 : 1.5, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const prev = sizeRef.current;
    const now = performance.now();
    const count = configRef.current.snowflakeCount;

    if (particlesRef.current.length > count) {
      particlesRef.current.length = count;
    }
    while (particlesRef.current.length < count) {
      particlesRef.current.push(createParticle(width, height, configRef.current, now));
    }

    if (prev.width <= 0 || prev.height <= 0) {
      for (const particle of particlesRef.current) {
        particle.x = Math.random() * width;
        particle.y = Math.random() * height;
      }
    } else if (prev.width !== width || prev.height !== height) {
      const scaleX = width / prev.width;
      const scaleY = height / prev.height;
      for (const particle of particlesRef.current) {
        particle.x *= scaleX;
        particle.y *= scaleY;
      }
    }
    sizeRef.current = { width, height, dpr };
    scanUiShelves(now);
    draw();
  }, [draw, scanUiShelves]);

  const step = useCallback((time: number) => {
    if (pausedRef.current) {
      frameRef.current = null;
      return;
    }
    const { width, height } = sizeRef.current;
    if (width <= 0 || height <= 0) {
      frameRef.current = requestAnimationFrame(step);
      return;
    }
    if (lightGraphics() && time - lastTimeRef.current < 80) {
      frameRef.current = requestAnimationFrame(step);
      return;
    }
    const delta = Math.min(3, Math.max(0.25, (time - lastTimeRef.current) / (1000 / 60)));
    const deltaSec = delta / 60;
    lastTimeRef.current = time;
    const cfg = configRef.current;
    const transition = cfg.transitionTime;

    if (cfg.accumulateOnUi && time - lastShelfScanRef.current > 750) {
      scanUiShelves(time);
    }

    const shelves = shelvesRef.current;
    if (cfg.accumulateOnUi && shelves.length > 0) {
      for (const shelf of shelves) {
        relaxAndDecaySnowShelf(shelf, deltaSec);
      }
    }

    for (const particle of particlesRef.current) {
      const progress = transition <= 0 ? 1 : clamp((time - particle.transitionStarted) / transition, 0, 1);
      particle.speed = lerp(particle.fromSpeed, particle.targetSpeed, progress);
      particle.wind = lerp(particle.fromWind, particle.targetWind, progress);
      particle.radius = lerp(particle.fromRadius, particle.targetRadius, progress);
      particle.opacity = lerp(particle.fromOpacity, particle.targetOpacity, progress);

      const flutter = cfg.cozy ? Math.sin(time * 0.0014 * particle.swayFreq + particle.swayPhase) * 0.32 : 0;
      const prevY = particle.y;
      particle.x += (particle.wind + flutter) * delta;
      particle.y += particle.speed * delta;

      let deposited = false;
      if (cfg.accumulateOnUi && shelves.length > 0 && particle.y > 0) {
        for (const shelf of shelves) {
          if (particle.x < shelf.left + shelf.cornerPad || particle.x > shelf.right - shelf.cornerPad) continue;
          if (particle.y >= shelf.top - shelf.maxDepth && prevY <= shelf.top + 4) {
            const idx = Math.max(0, Math.min(shelf.bins.length - 1, Math.floor((particle.x - shelf.left) / shelf.binWidth)));
            const surfaceY = shelf.top - shelf.bins[idx] * 0.88;
            if (particle.y >= surfaceY) {
              if (depositSnowOnShelf(shelf, particle.x, 0.5 + particle.radius * 0.65)) {
                particle.y = -particle.radius - Math.random() * 14;
                particle.x = Math.random() * width;
                deposited = true;
                break;
              }
            }
          }
        }
      }

      if (!deposited) {
        const margin = particle.radius;
        if (particle.x < -margin) particle.x = width + margin;
        if (particle.x > width + margin) particle.x = -margin;
        if (particle.y < -margin - 18) particle.y = height + margin;
        if (particle.y > height + margin) particle.y = -margin;
      }
    }
    draw();
    frameRef.current = requestAnimationFrame(step);
  }, [draw, scanUiShelves]);

  const [speedMin, speedMax] = speed;
  const [windMin, windMax] = wind;
  const [radiusMin, radiusMax] = radius;
  const [opacityMin, opacityMax] = opacity;

  useIsomorphicLayoutEffect(() => {
    resize();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [resize]);

  useEffect(() => {
    const nextConfig: ParticleConfig = {
      color,
      accentColor,
      accentRatio,
      shape,
      snowflakeCount: Math.max(0, Math.round(snowflakeCount)),
      speed: [speedMin, speedMax],
      wind: [windMin, windMax],
      radius: [radiusMin, radiusMax],
      opacity: [opacityMin, opacityMax],
      transitionTime: Math.max(0, transitionTime),
      accumulateOnUi,
      cozy,
    };
    configRef.current = nextConfig;
    const { width, height } = sizeRef.current;
    const now = performance.now();

    if (particlesRef.current.length > nextConfig.snowflakeCount) {
      particlesRef.current.length = nextConfig.snowflakeCount;
    }
    while (particlesRef.current.length < nextConfig.snowflakeCount) {
      particlesRef.current.push(createParticle(width, height, nextConfig, now));
    }
    for (const particle of particlesRef.current) {
      retargetParticle(particle, nextConfig, now);
    }
    scanUiShelves(now);
    draw();
  }, [
    color,
    accentColor,
    accentRatio,
    shape,
    snowflakeCount,
    speedMin,
    speedMax,
    windMin,
    windMax,
    radiusMin,
    radiusMax,
    opacityMin,
    opacityMax,
    transitionTime,
    accumulateOnUi,
    cozy,
    draw,
    scanUiShelves,
  ]);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      draw();
      return;
    }
    if (frameRef.current === null) {
      lastTimeRef.current = performance.now();
      frameRef.current = requestAnimationFrame(step);
    }
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [paused, draw, step]);

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full pointer-events-none ${className}`}
      aria-hidden="true"
    />
  );
}

/**
 * Cozy cinematic winter/holiday snowfall overlay across GATEKEEP.
 * Flakes fall softly with warm candlelight glints and physically stack on frosted UI shelves.
 * Automatically respects Overworld's native pixel-snow style and Moments Studio.
 */
export function SeasonalSnow({ standalone = false }: { standalone?: boolean }) {
  const light = lightGraphics();
  const pauseDecorations = usePlayerStore(s => !s.isPlaying || s.isSearchDrawerOpen || s.isQueueDrawerOpen || s.isFlowDrawerOpen);
  const isSnowVisible = usePlayerStore((s) => s.isSnowVisible);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const isMomentsDrawerOpen = usePlayerStore((s) => s.isMomentsDrawerOpen);

  const [isPageVisible, setIsPageVisible] = useState(true);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleVis = () => setIsPageVisible(document.visibilityState === 'visible');
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const viewportMq = window.matchMedia('(max-width: 639px)');
    const handleMotion = () => setPrefersReducedMotion(motionMq.matches);
    const handleViewport = () => setIsCompactViewport(viewportMq.matches);

    handleVis();
    handleMotion();
    handleViewport();

    document.addEventListener('visibilitychange', handleVis);
    motionMq.addEventListener('change', handleMotion);
    viewportMq.addEventListener('change', handleViewport);
    return () => {
      document.removeEventListener('visibilitychange', handleVis);
      motionMq.removeEventListener('change', handleMotion);
      viewportMq.removeEventListener('change', handleViewport);
    };
  }, []);

  const isAmbientMode = visualizerMode !== 'overworld';
  const enabled = standalone
    ? !prefersReducedMotion
    : isSnowVisible &&
      !isMomentsDrawerOpen &&
      !prefersReducedMotion;

  const config: ParticleConfig = useMemo(
    () =>
      isAmbientMode
        ? {
            color: '#F4F8FF',
            accentColor: '#FFE4A3',
            accentRatio: 0.16,
            shape: 'circle',
            snowflakeCount: light ? 16 : isCompactViewport ? 42 : 76,
            speed: [0.42, 1.05],
            wind: [-0.22, 0.34],
            radius: [0.9, 2.55],
            opacity: [0.22, 0.72],
            transitionTime: 400,
            accumulateOnUi: !standalone && !light,
            cozy: true,
          }
        : {
            color: '#FFFFFF',
            accentColor: '#FDE68A',
            accentRatio: 0.18,
            shape: 'square',
            snowflakeCount: light ? 12 : isCompactViewport ? 18 : 34,
            speed: [1.05, 2.2],
            wind: [-0.25, 0.55],
            radius: [1.3, 2.6],
            opacity: [0.55, 0.9],
            transitionTime: 400,
            accumulateOnUi: !light,
            cozy: true,
          },
    [isCompactViewport, isAmbientMode, standalone, light]
  );

  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[35] pointer-events-none overflow-hidden"
    >
      <ParticleField {...config} paused={!isPageVisible || (light && (pauseDecorations || visualizerMode === 'spotify-card-3d'))} />
    </div>
  );
}
