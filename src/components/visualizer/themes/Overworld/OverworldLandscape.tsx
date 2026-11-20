'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BiomeConfig, TimeOfDay } from './types';

interface OverworldLandscapeProps {
  biome: BiomeConfig;
  timeOfDay: TimeOfDay;
  progress: number; // 0 to 1
  isPlaying: boolean;
  mousePos: { x: number; y: number };
}

interface SmokeParticle {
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

interface EmberParticle {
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

interface TwilightMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  baseAlpha: number;
  phase: number;
  color: string;
}

export const OverworldLandscape: React.FC<OverworldLandscapeProps> = ({
  isPlaying,
  mousePos,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Smooth lerped camera offsets for cinematic 3D perspective
  const cameraRef = useRef({
    rotX: 0,
    rotY: 0,
    panX: 0,
    panY: 0,
  });

  const [cameraStyle, setCameraStyle] = useState({
    transform: 'perspective(1200px) rotateX(0deg) rotateY(0deg) translate3d(0px, 0px, 0) scale(1.06)',
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let width = 0;
    let height = 0;

    const resize = () => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      width = canvas.width = rect.width || window.innerWidth;
      height = canvas.height = rect.height || window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    // Particle pools (Zero glitch lines, purely natural atmospheric particles)
    const smokeParticles: SmokeParticle[] = [];
    const emberParticles: EmberParticle[] = [];
    const motes: TwilightMote[] = [];

    // Seed gentle twilight motes across the meadow
    for (let i = 0; i < 28; i++) {
      motes.push({
        x: Math.random() * (width || 1920),
        y: (height || 1080) * (0.5 + Math.random() * 0.45),
        vx: (Math.random() - 0.5) * 0.2,
        vy: -0.1 - Math.random() * 0.2,
        size: Math.random() < 0.7 ? 2 : 3,
        baseAlpha: 0.25 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2,
        color: Math.random() > 0.4 ? '#FFF59D' : '#FFE082',
      });
    }

    let time = 0;

    const render = () => {
      time += 0.016;

      // 1. Smooth 3D camera parallax with dampening
      const targetRotX = -mousePos.y * 3.0;
      const targetRotY = mousePos.x * 4.5;
      const targetPanX = -mousePos.x * 20.0;
      const targetPanY = -mousePos.y * 12.0;

      // Idle organic breathing float
      const idleFloatX = Math.sin(time * 0.4) * 3.5;
      const idleFloatY = Math.cos(time * 0.3) * 2.5;

      const cam = cameraRef.current;
      cam.rotX += (targetRotX - cam.rotX) * 0.06;
      cam.rotY += (targetRotY - cam.rotY) * 0.06;
      cam.panX += (targetPanX + idleFloatX - cam.panX) * 0.06;
      cam.panY += (targetPanY + idleFloatY - cam.panY) * 0.06;

      setCameraStyle({
        transform: `perspective(1200px) rotateX(${cam.rotX.toFixed(3)}deg) rotateY(${cam.rotY.toFixed(3)}deg) translate3d(${cam.panX.toFixed(2)}px, ${cam.panY.toFixed(2)}px, 0) scale(1.06)`,
      });

      // Clear canvas
      ctx.clearRect(0, 0, width, height);

      // --- A. COZY CAMPFIRE & FOREGROUND ELEMENTS ---
      // 1. COZY CAMPFIRE: Dynamic warm flame flicker & rising square pixel smoke particles
      // 2. FAITHFUL TAMED WOLF: Loyal companion sitting beside campfire
      // 3. MINECRAFT CRAFTING TABLE: 3x3 grid crafting station in foreground
      // Campfire coordinate in the reference artwork: ~16.5% width, ~73.8% height
      const fireX = width * 0.165;
      const fireY = height * 0.738;

      // Campfire warm flame flicker glow (subtle, natural light cast)
      const flicker = Math.sin(time * 11) * 0.12 + Math.cos(time * 7.3) * 0.08 + (Math.random() - 0.5) * 0.05;
      const beatPulse = isPlaying ? Math.sin(time * 4) * 0.08 : 0;
      const fireIntensity = Math.max(0.2, 0.4 + flicker + beatPulse);
      const fireRadius = Math.max(25, width * 0.05 + Math.sin(time * 9) * 6);

      const fireGlow = ctx.createRadialGradient(fireX, fireY - 4, 0, fireX, fireY - 4, fireRadius);
      fireGlow.addColorStop(0, `rgba(255, 175, 45, ${(fireIntensity * 0.55).toFixed(3)})`);
      fireGlow.addColorStop(0.4, `rgba(255, 95, 10, ${(fireIntensity * 0.25).toFixed(3)})`);
      fireGlow.addColorStop(0.75, `rgba(200, 45, 0, ${(fireIntensity * 0.08).toFixed(3)})`);
      fireGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = fireGlow;
      ctx.beginPath();
      ctx.arc(fireX, fireY - 4, fireRadius, 0, Math.PI * 2);
      ctx.fill();

      // Rising square voxel smoke particles
      if (Math.random() < 0.3) {
        smokeParticles.push({
          x: fireX + (Math.random() - 0.5) * 6,
          y: fireY - 6,
          vx: 0.22 + Math.random() * 0.25, // Gentle drift with wind
          vy: -(0.75 + Math.random() * 0.65), // Soft ascent
          size: 3 + Math.random() * 2.5,
          alpha: 0.55,
          maxLife: 140 + Math.random() * 40,
          life: 0,
          color: Math.random() > 0.4 ? '230, 220, 225' : '185, 170, 180',
        });
      }

      for (let i = smokeParticles.length - 1; i >= 0; i--) {
        const p = smokeParticles[i];
        p.life++;
        p.x += p.vx;
        p.y += p.vy;
        p.size += 0.05;

        const lifeRatio = p.life / p.maxLife;
        const currentAlpha = Math.max(0, p.alpha * (1 - lifeRatio));

        if (lifeRatio >= 1 || p.y < 0) {
          smokeParticles.splice(i, 1);
          continue;
        }

        ctx.fillStyle = `rgba(${p.color}, ${currentAlpha.toFixed(3)})`;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(p.size), Math.round(p.size));
      }

      // Campfire tiny pixel embers
      if (Math.random() < 0.2) {
        emberParticles.push({
          x: fireX + (Math.random() - 0.5) * 8,
          y: fireY - 4,
          vx: (Math.random() - 0.3) * 0.6,
          vy: -(1.2 + Math.random() * 1.4),
          size: Math.random() < 0.6 ? 2 : 2.5,
          alpha: 0.9,
          maxLife: 40 + Math.random() * 25,
          life: 0,
          color: Math.random() > 0.5 ? '#FFD700' : '#FF7043',
        });
      }

      for (let i = emberParticles.length - 1; i >= 0; i--) {
        const e = emberParticles[i];
        e.life++;
        e.x += e.vx;
        e.y += e.vy;
        e.vx += (Math.random() - 0.5) * 0.08;

        const lifeRatio = e.life / e.maxLife;
        const currentAlpha = Math.max(0, e.alpha * (1 - lifeRatio));

        if (lifeRatio >= 1 || e.y < 0) {
          emberParticles.splice(i, 1);
          continue;
        }

        ctx.fillStyle = e.color;
        ctx.globalAlpha = currentAlpha;
        ctx.fillRect(Math.round(e.x), Math.round(e.y), e.size, e.size);
        ctx.globalAlpha = 1.0;
      }

      // --- B. SQUARE SUN ATMOSPHERIC BREATHING GLOW ---
      // Sun coordinate: ~64.8% width, ~60.2% height
      const sunX = width * 0.648;
      const sunY = height * 0.602;
      const sunRadius = Math.max(70, width * 0.14);

      const sunPulse = isPlaying ? 0.06 * Math.sin(time * 2.8) : 0;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunRadius);
      sunGlow.addColorStop(0, `rgba(255, 245, 180, ${(0.32 + sunPulse).toFixed(3)})`);
      sunGlow.addColorStop(0.35, `rgba(255, 160, 45, ${(0.16 + sunPulse * 0.5).toFixed(3)})`);
      sunGlow.addColorStop(0.7, 'rgba(255, 90, 20, 0.04)');
      sunGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
      ctx.fill();

      // --- C. TWILIGHT AMBIENT FIREFLIES / MOTES ---
      for (const m of motes) {
        m.x += m.vx;
        m.y += m.vy;
        m.phase += 0.035;

        // Wrap around boundaries
        if (m.y < height * 0.4) m.y = height * 0.95;
        if (m.x < 0) m.x = width;
        if (m.x > width) m.x = 0;

        const currentAlpha = Math.max(0, m.baseAlpha + Math.sin(m.phase) * 0.22);
        ctx.fillStyle = m.color;
        ctx.globalAlpha = currentAlpha;
        ctx.fillRect(Math.round(m.x), Math.round(m.y), m.size, m.size);
        ctx.globalAlpha = 1.0;
      }

      // --- D. LOG CABIN ON THE RIGHT CLIFF ---
      // Distant cozy illuminated wooden cabin with warm window hearth
      // Cabin window location: ~92.5% width, ~64.8% height
      const cabinX = width * 0.925;
      const cabinY = height * 0.648;
      const cabinFlicker = 0.35 + Math.sin(time * 5.0) * 0.1 + (Math.random() - 0.5) * 0.04;

      const cabinGlow = ctx.createRadialGradient(cabinX, cabinY, 0, cabinX, cabinY, Math.max(10, width * 0.018));
      cabinGlow.addColorStop(0, `rgba(255, 205, 75, ${cabinFlicker.toFixed(3)})`);
      cabinGlow.addColorStop(0.5, `rgba(255, 120, 20, ${(cabinFlicker * 0.35).toFixed(3)})`);
      cabinGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = cabinGlow;
      ctx.beginPath();
      ctx.arc(cabinX, cabinY, Math.max(10, width * 0.018), 0, Math.PI * 2);
      ctx.fill();

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(animId);
    };
  }, [isPlaying, mousePos]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none select-none bg-[#0a050f]"
    >
      {/* 3D-TRANSFORMED STAGE (Image + Overlay Canvas move in lockstep parallax) */}
      <div
        className="absolute inset-[-4%] w-[108%] h-[108%] will-change-transform transition-transform duration-75 ease-out"
        style={cameraStyle}
      >
        {/* 1. HIGH-FIDELITY SHADER-RENDERED MINECRAFT SUNSET BACKDROP */}
        <img
          src="/themes/overworld/minecraft-cinematic-sunset.jpg"
          alt="Minecraft Overworld Sunset"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
          style={{
            imageRendering: 'auto',
            filter: 'contrast(105%) saturate(106%) brightness(99%)',
          }}
          draggable={false}
        />

        {/* 2. LIVING ATMOSPHERIC DYNAMICS CANVAS (Campfire, Embers, Warm Hearth, Fireflies) */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* 3. CINEMATIC GRADIENT VIGNETTE */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 65% 60%, rgba(255, 140, 50, 0.06) 0%, rgba(20, 10, 30, 0.2) 65%, rgba(5, 2, 10, 0.55) 100%)',
            mixBlendMode: 'multiply',
          }}
        />

        {/* 4. SOFT HORIZON HAZE */}
        <div
          className="absolute inset-x-0 bottom-0 h-[32%] pointer-events-none"
          style={{
            background: 'linear-gradient(to top, rgba(10, 4, 15, 0.4) 0%, transparent 100%)',
          }}
        />
      </div>
    </div>
  );
};

export default OverworldLandscape;
