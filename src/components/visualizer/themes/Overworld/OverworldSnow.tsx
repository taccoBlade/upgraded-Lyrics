'use client';

import React, { useEffect, useRef } from 'react';

interface Snowflake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  layer: 'foreground' | 'background';
  wobbleSpeed: number;
  wobbleAmp: number;
  wobblePhase: number;
}

interface OverworldSnowProps {
  layer: 'foreground' | 'background';
  particleCount?: number;
  className?: string;
}

/**
 * High-performance 60fps cinematic falling snow particle system for Overworld
 * Renders depth-separated foreground and background snow flakes.
 * Features smooth continuous drifting, gentle air currents, and depth blur.
 */
export const OverworldSnow: React.FC<OverworldSnowProps> = ({
  layer,
  particleCount = layer === 'foreground' ? 38 : 65,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const isForeground = layer === 'foreground';

    // Spawn initial pool distributed naturally across the whole viewport
    const flakes: Snowflake[] = [];
    for (let i = 0; i < particleCount; i++) {
      const size = isForeground
        ? Math.random() * 3.2 + 2.0 // Foreground: crisp, 2.0 - 5.2px
        : Math.random() * 1.8 + 1.0; // Background: softer, 1.0 - 2.8px

      const vy = isForeground
        ? Math.random() * 0.9 + 0.65 // Foreground falls slightly faster
        : Math.random() * 0.6 + 0.35; // Background drifts gently

      const alpha = isForeground
        ? Math.random() * 0.45 + 0.45 // 0.45 - 0.90
        : Math.random() * 0.28 + 0.18; // 0.18 - 0.46

      flakes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: Math.random() * 0.4 - 0.1, // Slight natural wind drift towards right
        vy,
        size,
        alpha,
        layer,
        wobbleSpeed: Math.random() * 0.025 + 0.015,
        wobbleAmp: Math.random() * 1.2 + 0.4,
        wobblePhase: Math.random() * Math.PI * 2,
      });
    }

    let time = 0;

    const render = () => {
      time += 1;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i++) {
        const flake = flakes[i];

        // Organic trigonometric sway
        const sway = Math.sin(time * flake.wobbleSpeed + flake.wobblePhase) * flake.wobbleAmp;
        flake.x += flake.vx + sway * 0.35;
        flake.y += flake.vy;

        // Wrap around seamlessly without abrupt resetting
        if (flake.y > height + 10) {
          flake.y = -10;
          flake.x = Math.random() * width;
        }
        if (flake.x > width + 15) {
          flake.x = -10;
        } else if (flake.x < -15) {
          flake.x = width + 10;
        }

        // Draw pixel-clean Minecraft snowflake (square voxel or rounded diamond)
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = flake.alpha;

        if (isForeground) {
          // Foreground: warm twilight-tinted soft glow around voxel
          ctx.shadowColor = 'rgba(255, 230, 180, 0.45)';
          ctx.shadowBlur = 4;
          // Minecraft voxel aesthetic: small 2x2 or 3x3 pixel square
          const s = Math.round(flake.size);
          ctx.fillRect(Math.round(flake.x), Math.round(flake.y), s, s);
        } else {
          // Background: subtle depth-of-field soft particle
          ctx.shadowBlur = 0;
          const s = Math.max(1, Math.round(flake.size));
          ctx.fillRect(Math.round(flake.x), Math.round(flake.y), s, s);
        }
      }

      ctx.globalAlpha = 1.0;
      ctx.shadowBlur = 0;
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
    };
  }, [layer, particleCount]);

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full pointer-events-none select-none ${className}`}
      style={{
        zIndex: layer === 'foreground' ? 30 : 10,
        filter: layer === 'background' ? 'blur(0.8px)' : 'none',
      }}
    />
  );
};

export default OverworldSnow;
