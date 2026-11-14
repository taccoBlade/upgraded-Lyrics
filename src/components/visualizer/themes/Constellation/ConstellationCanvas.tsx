'use client';

import React, { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricWord, findActiveWordIndex } from './wordTimingEngine';
import {
  StarNode,
  drawCelestialStar,
  drawShootingStar,
} from './constellationGeometry';
import { ConstellationPalette } from './paletteExtractor';
import {
  getConstellationForSeed,
  projectCelestialCoordinates,
  drawCelestialGrid,
  CelestialConstellation,
} from './celestialCatalog';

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

interface ConstellationCanvasProps {
  nodes?: StarNode[];
  words: LyricWord[];
  palette: ConstellationPalette;
  seed?: number;
  prefersReducedMotion?: boolean;
}

export const ConstellationCanvas: React.FC<ConstellationCanvasProps> = ({
  words,
  palette,
  seed = 0,
  prefersReducedMotion = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const wordsRef = useRef<LyricWord[]>(words);
  const paletteRef = useRef<ConstellationPalette>(palette);
  const seedRef = useRef<number>(seed);
  const reducedMotionRef = useRef<boolean>(prefersReducedMotion);

  wordsRef.current = words;
  paletteRef.current = palette;
  seedRef.current = seed;
  reducedMotionRef.current = prefersReducedMotion;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animationFrameId: number;
    let isTabVisible = !document.hidden;

    // Ambient deep cosmos starfield with slow organic drift & gentle twinkling
    const starCount = typeof window !== 'undefined' && window.innerWidth < 768 ? 55 : 120;
    const stars: BackgroundStar[] = Array.from({ length: starCount }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.000035,
      vy: (Math.random() - 0.5) * 0.000035,
      size: 0.6 + Math.random() * 1.8,
      baseOpacity: 0.12 + Math.random() * 0.45,
      twinkleSpeed: 0.8 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
    }));

    // Occasional delicate background meteors
    let activeMeteor: BackgroundMeteor | null = null;
    let nextMeteorTime = performance.now() + 3500 + Math.random() * 4500;
    let lastTime = performance.now();

    const handleVisibilityChange = () => {
      isTabVisible = !document.hidden;
      lastTime = performance.now();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleResize = () => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    };

    handleResize();
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(canvas);

    // 60fps Authoritative Celestial Render Loop
    const render = (now: number) => {
      if (!isTabVisible) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      const dt = Math.min(0.1, (now - lastTime) * 0.001);
      lastTime = now;

      // Authoritative playback clock directly from player store
      const { currentTimeMs, syncOffsetMs } = usePlayerStore.getState();
      const effectiveTimeMs = currentTimeMs + syncOffsetMs;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const currentPalette = paletteRef.current;
      const currentWords = wordsRef.current;
      const currentSeed = seedRef.current;
      const isReduced = reducedMotionRef.current;

      const activeConstellation = getConstellationForSeed(currentSeed);
      const tSec = now * 0.001;
      const celestialDriftAngle = isReduced ? 0 : Math.sin(tSec * 0.02) * 0.02;

      // 1. Draw Ambient Deep Space Twinkling Starfield
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!isReduced) {
          s.x = (s.x + s.vx * dt * 1000 + 1) % 1;
          s.y = (s.y + s.vy * dt * 1000 + 1) % 1;
        }
        const px = s.x * width;
        const py = s.y * height;
        const twinkle = isReduced ? 1.0 : 0.6 + 0.4 * Math.sin(now * 0.0012 * s.twinkleSpeed + s.phase);
        ctx.fillStyle = currentPalette.starInactive;
        ctx.globalAlpha = s.baseOpacity * twinkle;
        ctx.beginPath();
        ctx.arc(px, py, s.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sizing & Stereographic Center (Positioned in Upper-Center Field of View)
      const baseDim = Math.min(width * 0.75, height * 0.58);
      const celestialScale = width < 600 ? baseDim * 1.85 : baseDim * 2.30;

      // 2. Fine Astronomical Coordinate Graticule (RA Meridians & Dec Parallels)
      drawCelestialGrid(ctx, width, height, activeConstellation, celestialScale, celestialDriftAngle, 0.14);

      // 3. Crisp Cartographic Header (Top-Left)
      ctx.save();
      ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(
        `✦ CONSTELLATION: ${activeConstellation.name.toUpperCase()} (${activeConstellation.latinName.toUpperCase()})`,
        24,
        38
      );
      ctx.font = '10px monospace';
      ctx.fillStyle = '#93C5FD';
      ctx.globalAlpha = 0.85;
      ctx.fillText(
        `ASTRONOMICAL CHART // RA ${activeConstellation.centerRa.toFixed(1)}h  DEC ${activeConstellation.centerDec > 0 ? '+' : ''}${activeConstellation.centerDec.toFixed(1)}°`,
        24,
        52
      );
      ctx.restore();

      // Project Celestial Coordinates for all stars in this authentic constellation
      const projectedStarsMap = new Map<string, { x: number; y: number }>();
      for (const s of activeConstellation.stars) {
        const pt = projectCelestialCoordinates(
          s.raHours,
          s.decDeg,
          activeConstellation.centerRa,
          activeConstellation.centerDec,
          celestialScale,
          width,
          height,
          celestialDriftAngle
        );
        projectedStarsMap.set(s.id, pt);
      }

      // 4. Inactive Constellation Blueprint Skeleton (Authentic Astronomical Lines)
      ctx.save();
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.22)';
      ctx.lineWidth = 1.0;
      ctx.setLineDash([3, 5]);

      for (const line of activeConstellation.lines) {
        const pt1 = projectedStarsMap.get(line[0]);
        const pt2 = projectedStarsMap.get(line[1]);
        if (pt1 && pt2) {
          ctx.beginPath();
          ctx.moveTo(pt1.x, pt1.y);
          ctx.lineTo(pt2.x, pt2.y);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 5. Background Meteors / Falling Stars
      if (!isReduced) {
        if (!activeMeteor && now > nextMeteorTime) {
          const angle = Math.PI * 0.25 + (Math.random() - 0.5) * (Math.PI * 0.35);
          const speed = 360 + Math.random() * 240;
          activeMeteor = {
            x: Math.random() * width * 0.8,
            y: Math.random() * height * 0.30,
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
            meteorGrad.addColorStop(0.3, `${currentPalette.starActive}88`);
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

      // Real-Life Constellation Accumulation & Dissolution Engine:
      // Authentic constellation stick-figure lines illuminate progressively as the verse unfolds.
      // After the verse completes, the completed constellation smoothly dissolves out into the cosmos.
      let dissolveAlpha = 1.0;
      const lastWord = currentWords && currentWords.length > 0 ? currentWords[currentWords.length - 1] : null;
      if (lastWord && effectiveTimeMs > lastWord.endMs) {
        const elapsedAfterEnd = effectiveTimeMs - lastWord.endMs;
        if (elapsedAfterEnd > 800) {
          dissolveAlpha = Math.max(0.0, 1.0 - (elapsedAfterEnd - 800) / 800);
        }
      }

      const maxCompletedIdx = activeIdx >= 0 ? activeIdx : 0;

      // 6. Progressive Constellation Illumination (Real Astronomical Lines Glow in Sync with Lyrics)
      if (dissolveAlpha > 0.01 && (activeIdx >= 0 || currentWords.length === 0)) {
        const linesToIlluminate = Math.min(
          activeConstellation.lines.length,
          activeIdx >= 0 ? Math.floor(((activeIdx + 1) / Math.max(1, currentWords.length)) * activeConstellation.lines.length) : activeConstellation.lines.length
        );

        ctx.save();
        // Wide outer starlight laser glow
        ctx.strokeStyle = currentPalette.starActive;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = 0.85 * dissolveAlpha;

        for (let li = 0; li < linesToIlluminate; li++) {
          const line = activeConstellation.lines[li];
          const pt1 = projectedStarsMap.get(line[0]);
          const pt2 = projectedStarsMap.get(line[1]);
          if (pt1 && pt2) {
            ctx.beginPath();
            ctx.moveTo(pt1.x, pt1.y);
            ctx.lineTo(pt2.x, pt2.y);
            ctx.stroke();
          }
        }

        // Intense core white celestial ray
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = 1.0 * dissolveAlpha;

        for (let li = 0; li < linesToIlluminate; li++) {
          const line = activeConstellation.lines[li];
          const pt1 = projectedStarsMap.get(line[0]);
          const pt2 = projectedStarsMap.get(line[1]);
          if (pt1 && pt2) {
            ctx.beginPath();
            ctx.moveTo(pt1.x, pt1.y);
            ctx.lineTo(pt2.x, pt2.y);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 7. Draw Authentic Stars with Apparent Magnitude, Spectral Colors & Labels
      for (let si = 0; si < activeConstellation.stars.length; si++) {
        const cStar = activeConstellation.stars[si];
        const pt = projectedStarsMap.get(cStar.id);
        if (!pt) continue;

        const isStarActive = activeIdx >= 0 && (si === (activeIdx % activeConstellation.stars.length));
        const isStarVisited = activeIdx >= 0 && (si <= (activeIdx % activeConstellation.stars.length) || maxCompletedIdx >= activeConstellation.stars.length);
        const r = Math.max(3.2, Math.min(7.0, 7.5 - cStar.mag * 1.0));

        ctx.save();
        if (isStarActive) {
          // Radiant Supernova Starburst
          const pulse = 24 + Math.sin(now * 0.003) * 6;
          drawCelestialStar(ctx, pt.x, pt.y, pulse, '#FFE484', true, 1.45 * dissolveAlpha, now * 0.0004);
        } else if (isStarVisited) {
          // Luminous active star flare
          drawCelestialStar(ctx, pt.x, pt.y, r * 2.8, cStar.color, false, 0.95 * dissolveAlpha, 0);
        } else {
          // Soft ambient blueprint star
          drawCelestialStar(ctx, pt.x, pt.y, r * 1.8, cStar.color, false, 0.40 * dissolveAlpha, 0);
        }

        // Brilliant pure white star disc
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isStarActive ? r * 1.1 : r * 0.75, 0, Math.PI * 2);
        ctx.fill();

        // Star name & Bayer Greek designation in crisp monospace
        ctx.font = isStarActive ? 'bold 10px monospace' : '9px monospace';
        ctx.fillStyle = isStarActive ? '#FFFFFF' : '#CBD5E1';
        ctx.fillText(cStar.name.toUpperCase(), pt.x + r + 5, pt.y + 2);
        ctx.font = '8px monospace';
        ctx.fillStyle = isStarActive ? '#93C5FD' : '#64748B';
        ctx.fillText(cStar.bayer, pt.x + r + 5, pt.y + 11);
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
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none select-none z-10"
      style={{ width: '100%', height: '100%' }}
    />
  );
};
