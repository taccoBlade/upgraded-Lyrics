'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface Particle {
  x: number;
  y: number;
  speed: number;
  wind: number;
  radius: number;
  opacity: number;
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

interface ParticleConfig {
  color: string;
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
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    speed,
    wind,
    radius,
    opacity,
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
 * Framer Snowfall ParticleField Engine
 * Source: https://framer.com/m/Snowfall-prod-bAbI.js
 */
function ParticleField({
  color,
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

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const { width, height, dpr } = sizeRef.current;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = configRef.current.color;

    for (const particle of particlesRef.current) {
      const r = particle.radius;
      const alpha = particle.opacity;
      if (!(r > 0) || !(alpha > 0)) continue;
      context.globalAlpha = alpha > 1 ? 1 : alpha;
      context.beginPath();
      context.arc(particle.x, particle.y, r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  };

  const resize = () => {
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
  };

  const step = (time: number) => {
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
  };

  useIsomorphicLayoutEffect(() => {
    resize();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const nextConfig: ParticleConfig = {
      color,
      snowflakeCount: Math.max(0, Math.round(snowflakeCount)),
      speed,
      wind,
      radius,
      opacity,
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
  }, [color, snowflakeCount, speed[0], speed[1], wind[0], wind[1], radius[0], radius[1], opacity[0], opacity[1], transitionTime]);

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
  }, [paused]);

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full pointer-events-none ${className}`}
      aria-hidden="true"
    />
  );
}

export interface OverworldSnowProps {
  layer: 'foreground' | 'background';
  particleCount?: number;
  wind?: [number, number];
  paused?: boolean;
  className?: string;
}

export const OverworldSnow: React.FC<OverworldSnowProps> = ({
  layer,
  particleCount,
  wind,
  paused = false,
  className = '',
}) => {
  const isForeground = layer === 'foreground';
  const [isPageVisible, setIsPageVisible] = useState(true);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVis = () => setIsPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', handleVis);
    return () => document.removeEventListener('visibilitychange', handleVis);
  }, []);

  const config: ParticleConfig = useMemo(() => {
    if (isForeground) {
      return {
        color: '#FFFFFF',
        snowflakeCount: particleCount ?? 18,
        speed: [1.2, 2.5],
        wind: wind ?? [-0.3, 0.7],
        radius: [1.6, 3.2],
        opacity: [0.55, 0.95],
        transitionTime: 400,
      };
    }
    return {
      color: 'rgba(230, 238, 255, 0.85)',
      snowflakeCount: particleCount ?? 45,
      speed: [0.5, 1.3],
      wind: wind ?? [-0.2, 0.4],
      radius: [0.7, 1.8],
      opacity: [0.2, 0.5],
      transitionTime: 400,
    };
  }, [isForeground, particleCount, wind]);

  const zIndexClass = isForeground ? 'z-30' : 'z-10';

  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 w-full h-full pointer-events-none overflow-hidden ${zIndexClass} ${className}`}
    >
      <ParticleField
        {...config}
        paused={paused || !isPageVisible}
      />
    </div>
  );
};

export default OverworldSnow;
