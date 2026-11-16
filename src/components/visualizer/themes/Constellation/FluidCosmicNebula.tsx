'use client';

import React, { useEffect, useRef } from 'react';

interface DownwardFluidStream {
  originXRatio: number; // 0 to 1 across the top width
  baseWidth: number;
  reachRatio: number;   // How far down the stream flows (0.4 to 0.85 of screen height)
  amp1: number;
  amp2: number;
  freq1: number;
  freq2: number;
  speed1: number;
  speed2: number;
  phase: number;
  colorTop: string;
  colorMid: string;
  opacity: number;
}

interface DownwardParticle {
  x: number;
  yRatio: number; // 0 (top) to 1 (reaches bottom of its stream)
  speed: number;
  streamIndex: number;
  size: number;
  alpha: number;
  swayFreq: number;
  swayAmp: number;
  phase: number;
}

/**
 * FluidCosmicNebula
 * 
 * Luminous, high-definition cosmic fluid motion streaming DOWN from the top of the viewport ("from up").
 * Transparent canvas overlay layered directly above the dark album cover art.
 * Features organic descending fluid streams (cyan, electric sapphire, deep cobalt, midnight indigo),
 * an undulating liquid light wash across the top horizon, and drifting starlight motes flowing downwards.
 */
export const FluidCosmicNebula: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animId: number;
    let isVisible = !document.hidden;

    // Organic fluid streams descending from the top of the screen
    const streams: DownwardFluidStream[] = [
      {
        originXRatio: 0.18,
        baseWidth: 160,
        reachRatio: 0.68,
        amp1: 45,
        amp2: 24,
        freq1: 0.0032,
        freq2: 0.0065,
        speed1: 0.55,
        speed2: -0.40,
        phase: 0.2,
        colorTop: 'rgba(0, 220, 255, 0.38)', // Vivid Cyan
        colorMid: 'rgba(15, 80, 240, 0.24)',
        opacity: 0.85,
      },
      {
        originXRatio: 0.38,
        baseWidth: 220,
        reachRatio: 0.82,
        amp1: 58,
        amp2: 32,
        freq1: 0.0026,
        freq2: 0.0052,
        speed1: -0.42,
        speed2: 0.35,
        phase: 1.8,
        colorTop: 'rgba(0, 140, 255, 0.44)', // Electric Sapphire
        colorMid: 'rgba(20, 45, 210, 0.28)',
        opacity: 0.90,
      },
      {
        originXRatio: 0.62,
        baseWidth: 240,
        reachRatio: 0.76,
        amp1: 62,
        amp2: 36,
        freq1: 0.0024,
        freq2: 0.0048,
        speed1: 0.38,
        speed2: -0.48,
        phase: 3.4,
        colorTop: 'rgba(25, 95, 255, 0.42)', // Royal Cobalt
        colorMid: 'rgba(10, 30, 180, 0.26)',
        opacity: 0.88,
      },
      {
        originXRatio: 0.84,
        baseWidth: 180,
        reachRatio: 0.64,
        amp1: 48,
        amp2: 28,
        freq1: 0.0030,
        freq2: 0.0058,
        speed1: -0.50,
        speed2: 0.32,
        phase: 4.9,
        colorTop: 'rgba(0, 195, 255, 0.36)', // Bright Azure
        colorMid: 'rgba(18, 55, 220, 0.22)',
        opacity: 0.82,
      },
      {
        originXRatio: 0.50,
        baseWidth: 280,
        reachRatio: 0.58,
        amp1: 70,
        amp2: 40,
        freq1: 0.0020,
        freq2: 0.0042,
        speed1: 0.28,
        speed2: -0.32,
        phase: 2.5,
        colorTop: 'rgba(35, 115, 255, 0.35)', // Central Deep Indigo Plume
        colorMid: 'rgba(8, 24, 150, 0.20)',
        opacity: 0.80,
      },
    ];

    // Flow particles that drift downwards from the top along the fluid currents
    const particleCount = 40;
    const particles: DownwardParticle[] = Array.from({ length: particleCount }, () => ({
      x: Math.random(),
      yRatio: Math.random(),
      speed: 0.0003 + Math.random() * 0.0006,
      streamIndex: Math.floor(Math.random() * streams.length),
      size: 1.2 + Math.random() * 2.2,
      alpha: 0.35 + Math.random() * 0.55,
      swayFreq: 2.0 + Math.random() * 3.0,
      swayAmp: 12 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
    }));

    const resize = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const onVisibilityChange = () => {
      isVisible = !document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const render = (now: number) => {
      if (!isVisible) {
        animId = requestAnimationFrame(render);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const t = now * 0.001;

      ctx.save();
      ctx.scale(dpr, dpr);
      // Transparent clear so the dark cover image is visible beneath
      ctx.clearRect(0, 0, width, height);

      // 1. Fluid Ambient Crest Wash across the top edge
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const topCrestGrad = ctx.createLinearGradient(0, 0, 0, height * 0.40);
      topCrestGrad.addColorStop(0, 'rgba(0, 160, 255, 0.28)');
      topCrestGrad.addColorStop(0.35, 'rgba(10, 60, 220, 0.15)');
      topCrestGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.beginPath();
      ctx.moveTo(0, 0);
      const crestStep = 20;
      const crestCount = Math.ceil(width / crestStep) + 1;
      for (let i = 0; i <= crestCount; i++) {
        const cx = i * crestStep;
        const cy = 25 + Math.sin(cx * 0.004 + t * 0.6) * 16 + Math.cos(cx * 0.008 - t * 0.4) * 10;
        ctx.lineTo(cx, cy);
      }
      ctx.lineTo(width, 0);
      ctx.closePath();
      ctx.fillStyle = topCrestGrad;
      ctx.fill();
      ctx.restore();

      // 2. High-Definition Fluid Columns Streaming DOWN from the Top
      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      const yStep = 14;

      for (let sIdx = 0; sIdx < streams.length; sIdx++) {
        const s = streams[sIdx];
        const originX = width * s.originXRatio;
        const maxReachY = height * s.reachRatio;
        const yPointsCount = Math.ceil(maxReachY / yStep) + 1;

        // Path bounds: right side going down, left side going up back to top
        const rightPoints: { x: number; y: number }[] = [];
        const leftPoints: { x: number; y: number }[] = [];

        for (let i = 0; i <= yPointsCount; i++) {
          const py = Math.min(maxReachY, i * yStep);
          const normY = py / maxReachY; // 0 to 1

          // Fluid horizontal drift sway
          const drift =
            Math.sin(py * s.freq1 + t * s.speed1 + s.phase) * s.amp1 +
            Math.cos(py * s.freq2 + t * s.speed2 + s.phase * 1.5) * s.amp2;

          const centerX = originX + drift;

          // Width tapers smoothly toward the bottom of the stream
          const currentWidth =
            s.baseWidth * (1.1 - 0.7 * normY) * (1 + 0.2 * Math.sin(py * 0.005 + t * 0.8));

          rightPoints.push({ x: centerX + currentWidth * 0.5, y: py });
          leftPoints.push({ x: centerX - currentWidth * 0.5, y: py });
        }

        // Build continuous fluid stream polygon
        ctx.beginPath();
        if (rightPoints.length > 0) {
          ctx.moveTo(leftPoints[0].x, leftPoints[0].y);
          // Right edge going down
          for (let i = 0; i < rightPoints.length; i++) {
            ctx.lineTo(rightPoints[i].x, rightPoints[i].y);
          }
          // Rounded bottom tip
          const lastR = rightPoints[rightPoints.length - 1];
          const lastL = leftPoints[leftPoints.length - 1];
          const midX = (lastR.x + lastL.x) * 0.5;
          ctx.quadraticCurveTo(midX, maxReachY + 15, lastL.x, lastL.y);

          // Left edge going up
          for (let i = leftPoints.length - 1; i >= 0; i--) {
            ctx.lineTo(leftPoints[i].x, leftPoints[i].y);
          }
        }
        ctx.closePath();

        // Vertical linear gradient from bright luminous top to transparent bottom
        const streamGrad = ctx.createLinearGradient(0, 0, 0, maxReachY);
        streamGrad.addColorStop(0, s.colorTop);
        streamGrad.addColorStop(0.35, s.colorMid);
        streamGrad.addColorStop(0.75, s.colorMid.replace(/[\d\.]+\)$/, '0.08)'));
        streamGrad.addColorStop(1, 'rgba(0, 5, 30, 0)');

        ctx.fillStyle = streamGrad;
        ctx.globalAlpha = s.opacity;
        ctx.fill();

        // Luminous highlight filament down the center of each fluid stream
        ctx.beginPath();
        for (let i = 0; i < rightPoints.length; i++) {
          const midX = (rightPoints[i].x + leftPoints[i].x) * 0.5;
          if (i === 0) ctx.moveTo(midX, rightPoints[i].y);
          else ctx.lineTo(midX, rightPoints[i].y);
        }
        const filamentGrad = ctx.createLinearGradient(0, 0, 0, maxReachY);
        filamentGrad.addColorStop(0, s.colorTop);
        filamentGrad.addColorStop(0.5, s.colorMid);
        filamentGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.strokeStyle = filamentGrad;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = s.opacity * 0.8;
        ctx.stroke();
      }
      ctx.restore();

      // 3. Drifting Starlight Motes flowing downwards along the fluid currents
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const p of particles) {
        // Advance downward
        p.yRatio = (p.yRatio + p.speed * 16);
        if (p.yRatio > 1) {
          p.yRatio = 0;
          p.x = Math.random();
        }

        const s = streams[p.streamIndex];
        const maxReachY = height * s.reachRatio;
        const py = p.yRatio * maxReachY;
        const originX = width * s.originXRatio;

        const drift =
          Math.sin(py * s.freq1 + t * s.speed1 + s.phase) * s.amp1 +
          Math.cos(py * s.freq2 + t * s.speed2) * s.amp2;
        const sway = Math.sin(t * p.swayFreq + p.phase) * p.swayAmp;
        const px = originX + drift + sway;

        // Fade in near top, fade out near bottom
        const alphaEnvelope =
          p.yRatio < 0.2
            ? p.yRatio / 0.2
            : p.yRatio > 0.75
            ? (1 - p.yRatio) / 0.25
            : 1.0;

        ctx.fillStyle = '#00F0FF';
        ctx.globalAlpha = p.alpha * alphaEnvelope * 0.85;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.restore();

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-hidden">
      <canvas
        ref={canvasRef}
        className="w-full h-full object-cover"
        style={{ width: '100%', height: '100%' }}
      />
    </div>
  );
};
