'use client';

import React, { useEffect, useRef } from 'react';
import { BiomeConfig } from './types';

interface OverworldParticlesProps {
  biome: BiomeConfig;
  isPlaying: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  maxLife: number;
  life: number;
  color: string;
}

export const OverworldParticles: React.FC<OverworldParticlesProps> = ({ biome, isPlaying }) => {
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

    const particles: Particle[] = [];
    const maxParticles = 36;

    const spawnParticle = (isCampfire = false): Particle => {
      if (isCampfire) {
        // Campfire smoke rising from lower left (around ~25% X, ~70% Y)
        const baseX = width * 0.17 + (Math.random() * 20 - 10);
        const baseY = height * 0.72 + (Math.random() * 10 - 5);
        return {
          x: baseX,
          y: baseY,
          vx: (Math.random() - 0.3) * 0.5,
          vy: -(Math.random() * 1.2 + 0.8),
          size: Math.random() * 6 + 4,
          alpha: 0.6,
          maxLife: 160 + Math.random() * 60,
          life: 0,
          color: Math.random() > 0.4 ? '#cccccc' : '#ffaa33', // Smoke or ember
        };
      }

      // Biome-specific ambient floating particles
      let color = '#55ff55';
      let vy = (Math.random() - 0.5) * 0.4;
      let vx = (Math.random() - 0.5) * 0.6;
      let size = Math.random() * 4 + 2;

      if (biome.id === 'cherry_grove') {
        color = Math.random() > 0.5 ? '#ffb7d5' : '#ffa0c4';
        vy = Math.random() * 0.8 + 0.4; // Falling petals
        vx = Math.random() * 0.7 + 0.2;
        size = Math.random() * 5 + 3;
      } else if (biome.id === 'nether') {
        color = Math.random() > 0.3 ? '#ff5500' : '#ffcc00'; // Floating ash / ember
        vy = -(Math.random() * 1.2 + 0.5);
        vx = (Math.random() - 0.5) * 0.8;
      } else if (biome.id === 'deep_dark') {
        color = '#00ffd5'; // Sculk soul sparks
        vy = -(Math.random() * 0.8 + 0.2);
        size = Math.random() * 3 + 2;
      } else if (biome.id === 'the_end') {
        color = Math.random() > 0.4 ? '#c765ff' : '#9933ff'; // Ender particles
        vy = (Math.random() - 0.5) * 0.8;
        vx = (Math.random() - 0.5) * 0.8;
      } else {
        // Overworld Plains / Forest fireflies
        color = Math.random() > 0.5 ? '#fff380' : '#b8ff70';
      }

      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx,
        vy,
        size,
        alpha: Math.random() * 0.6 + 0.2,
        maxLife: 200 + Math.random() * 100,
        life: Math.random() * 150,
        color,
      };
    };

    // Pre-populate particles
    for (let i = 0; i < maxParticles; i++) {
      particles.push(spawnParticle(i % 3 === 0));
    }

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Render pixelated square particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life++;

        const lifeRatio = p.life / p.maxLife;
        const currentAlpha = p.alpha * (1 - lifeRatio);

        if (lifeRatio >= 1 || p.y < -20 || p.y > height + 20 || p.x < -20 || p.x > width + 20) {
          // Respawn
          particles[i] = spawnParticle(i % 3 === 0);
          continue;
        }

        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, currentAlpha);
        // Pure crisp square pixels (Minecraft particle style)
        ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(p.size), Math.round(p.size));
      }
      ctx.globalAlpha = 1.0;

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animId);
    };
  }, [biome, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none select-none z-10"
      style={{ imageRendering: 'pixelated' }}
    />
  );
};
