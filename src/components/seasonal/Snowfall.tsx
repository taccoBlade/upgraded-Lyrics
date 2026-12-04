'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface Particle {
  x: number;
  y: number;
  speed: number;
  wind: number;
  radius: number;
  opacity: number;
  isAccent: boolean;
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
  snowflakeCount: number;
  speed: [number, number];
  wind: [number, number];
  radius: [number, number];
  opacity: [number, number];
  transitionTime: number;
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

/**
 * Shared Framer Snowfall ParticleField Canvas Engine.
 * Consolidated for both Overworld biome weather and global seasonal snowfall.
 */
export function ParticleField({
  color,
  accentColor,
  accentRatio = 0,
  snowflakeCount,
  speed,
  wind,
  radius,
  opacity,
  transitionTime = 0,
  paused = false,
  className = '',
}: ParticleConfig & { paused?: boolean; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const configRef = useRef<ParticleConfig>({
    color,
    accentColor,
    accentRatio,
    snowflakeCount: Math.max(0, Math.round(snowflakeCount)),
    speed,
    wind,
    radius,
    opacity,
    transitionTime: Math.max(0, transitionTime),
  });
  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });
  const frameRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);
  const pausedRef = useRef(paused);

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
    let activeFill = '';

    for (const particle of particlesRef.current) {
      const r = particle.radius;
      const alpha = particle.opacity;
      if (!(r > 0) || !(alpha > 0)) continue;
      const nextFill = particle.isAccent ? warmColor : baseColor;
      if (nextFill !== activeFill) {
        context.fillStyle = nextFill;
        activeFill = nextFill;
      }
      context.globalAlpha = alpha > 1 ? 1 : alpha;
      context.beginPath();
      context.arc(particle.x, particle.y, r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }, []);

  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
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
    draw();
  }, [draw]);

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
    const delta = Math.min(3, Math.max(0.25, (time - lastTimeRef.current) / (1000 / 60)));
    lastTimeRef.current = time;
    const transition = configRef.current.transitionTime;

    for (const particle of particlesRef.current) {
      const progress = transition <= 0 ? 1 : clamp((time - particle.transitionStarted) / transition, 0, 1);
      particle.speed = lerp(particle.fromSpeed, particle.targetSpeed, progress);
      particle.wind = lerp(particle.fromWind, particle.targetWind, progress);
      particle.radius = lerp(particle.fromRadius, particle.targetRadius, progress);
      particle.opacity = lerp(particle.fromOpacity, particle.targetOpacity, progress);

      particle.x += particle.wind * delta;
      particle.y += particle.speed * delta;

      const margin = particle.radius;
      if (particle.x < -margin) particle.x = width + margin;
      if (particle.x > width + margin) particle.x = -margin;
      if (particle.y < -margin) particle.y = height + margin;
      if (particle.y > height + margin) particle.y = -margin;
    }
    draw();
    frameRef.current = requestAnimationFrame(step);
  }, [draw]);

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
      snowflakeCount: Math.max(0, Math.round(snowflakeCount)),
      speed: [speedMin, speedMax],
      wind: [windMin, windMax],
      radius: [radiusMin, radiusMax],
      opacity: [opacityMin, opacityMax],
      transitionTime: Math.max(0, transitionTime),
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
    draw();
  }, [
    color,
    accentColor,
    accentRatio,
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
    draw,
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
 * Subtle cinematic winter/holiday snowfall overlay across GATEKEEP.
 * Automatically yields to Overworld's native two-layer weather, OLED mode, and Moments Studio.
 */
export function SeasonalSnow({ standalone = false }: { standalone?: boolean }) {
  const isSnowVisible = usePlayerStore((s) => s.isSnowVisible);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const isMomentsDrawerOpen = usePlayerStore((s) => s.isMomentsDrawerOpen);
  const isOledProtocol = usePlayerStore((s) => s.isOledProtocol);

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

  const enabled = standalone
    ? !prefersReducedMotion
    : isSnowVisible &&
      visualizerMode !== 'overworld' &&
      !isMomentsDrawerOpen &&
      !isOledProtocol &&
      !prefersReducedMotion;

  const config: ParticleConfig = useMemo(
    () => ({
      color: '#EEF5FF',
      // Subtle warm champagne-gold starlight flecks (~12%) for a gentle holiday night warmth
      accentColor: '#FFE8BA',
      accentRatio: 0.12,
      snowflakeCount: isCompactViewport ? 24 : 42,
      speed: [0.35, 0.92],
      wind: [-0.18, 0.28],
      radius: [0.7, 1.9],
      opacity: [0.16, 0.62],
      transitionTime: 400,
    }),
    [isCompactViewport]
  );

  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[12] pointer-events-none overflow-hidden"
    >
      <ParticleField {...config} paused={!isPageVisible} />
    </div>
  );
}
