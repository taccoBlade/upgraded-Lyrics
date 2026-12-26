'use client';

import React, { useEffect, useRef } from 'react';
import type { VisualizerMode } from '@/stores/usePlayerStore';

interface ThemeGalleryPreviewProps {
  themeId: VisualizerMode;
  active: boolean;
  accentColor: string;
}

/**
 * Single-instance 16:9 lightweight micro-preview canvas rendered exclusively for the
 * currently hovered or explicitly previewed card. Zero audio, authentic 1.0x motion timing,
 * immediate cancelAnimationFrame cleanup on leave/unmount.
 */
export const ThemeGalleryPreview = React.memo(function ThemeGalleryPreview({
  themeId,
  active,
  accentColor,
}: ThemeGalleryPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    if (
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = 320;
    const height = 180;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId: number | null = null;
    const startMs = performance.now();

    const drawFrame = (nowMs: number) => {
      if (document.hidden) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      const elapsedSec = (nowMs - startMs) / 1000;
      renderThemeMicroScene(ctx, width, height, themeId, accentColor, elapsedSec);
      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [active, themeId, accentColor]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-95 transition-opacity duration-200"
    />
  );
});

function renderThemeMicroScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  themeId: VisualizerMode,
  accentColor: string,
  t: number
) {
  ctx.clearRect(0, 0, w, h);

  switch (themeId) {
    case 'constellation': {
      ctx.fillStyle = 'rgba(3, 3, 8, 0.86)';
      ctx.fillRect(0, 0, w, h);
      const pts = [
        [0.18, 0.62],
        [0.36, 0.34],
        [0.54, 0.48],
        [0.72, 0.28],
        [0.84, 0.56],
      ].map(([px, py], i) => ({
        x: px * w + Math.sin(t * 0.45 + i * 1.4) * 3,
        y: py * h + Math.cos(t * 0.38 + i * 1.1) * 2.5,
      }));
      ctx.strokeStyle = 'rgba(226, 184, 87, 0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const progress = Math.min(1, t / 2.6);
      const segments = pts.length - 1;
      const drawn = progress * segments;
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 0; i < segments; i++) {
        const segP = Math.max(0, Math.min(1, drawn - i));
        if (segP <= 0) break;
        const nx = pts[i].x + (pts[i + 1].x - pts[i].x) * segP;
        const ny = pts[i].y + (pts[i + 1].y - pts[i].y) * segP;
        ctx.lineTo(nx, ny);
      }
      ctx.stroke();
      for (let i = 0; i < pts.length; i++) {
        const pulse = 0.65 + 0.35 * Math.sin(t * 1.4 + i);
        ctx.fillStyle = `rgba(255, 244, 214, ${pulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, i === 1 ? 2.4 : 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'js-terminal': {
      ctx.fillStyle = 'rgba(9, 13, 18, 0.92)';
      ctx.fillRect(0, 0, w, h);
      ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
      const lines = [
        'const voice = stream.trace(0x02);',
        'await signal.emit({ timing: 1.0 });',
        '// memory holds in quiet mode_',
      ];
      const revealChars = Math.floor(t * 14);
      let remaining = revealChars;
      lines.forEach((line, idx) => {
        if (remaining <= 0) return;
        const slice = line.slice(0, remaining);
        remaining -= line.length;
        ctx.fillStyle = idx === 1 ? '#00FF66' : 'rgba(180, 210, 195, 0.72)';
        ctx.fillText(slice, 18, 58 + idx * 24);
      });
      if (Math.floor(t * 2) % 2 === 0) {
        ctx.fillStyle = '#00FF66';
        ctx.fillRect(18 + ((Math.min(revealChars, 26) % 26) * 5.8), 108, 6, 10);
      }
      break;
    }

    case 'thermal-flir': {
      const grad = ctx.createRadialGradient(
        w * (0.5 + 0.08 * Math.sin(t * 0.55)),
        h * 0.52,
        12,
        w * 0.5,
        h * 0.52,
        w * 0.65
      );
      grad.addColorStop(0, 'rgba(255, 224, 130, 0.88)');
      grad.addColorStop(0.28, 'rgba(255, 110, 0, 0.82)');
      grad.addColorStop(0.62, 'rgba(128, 16, 94, 0.84)');
      grad.addColorStop(1, 'rgba(10, 6, 20, 0.95)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255, 236, 179, 0.24)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        const r = ((t * 22 + i * 28) % 90) + 12;
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * 0.52, r * 1.4, r * 0.75, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case 'swiss-editorial': {
      ctx.fillStyle = 'rgba(10, 10, 11, 0.94)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let c = 1; c < 4; c++) {
        const x = (w / 4) * c;
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, h - 12);
        ctx.stroke();
      }
      const sweepX = w * (0.2 + 0.6 * ((Math.sin(t * 0.7) + 1) * 0.5));
      ctx.fillStyle = '#FF3B30';
      ctx.fillRect(sweepX - 18, h * 0.47, 36, 3);
      ctx.fillStyle = '#F5F5F5';
      ctx.font = '700 18px Inter, Arial, sans-serif';
      ctx.fillText('04 EDITORIAL', 22, h * 0.44);
      break;
    }

    case 'void': {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.94)';
      ctx.fillRect(0, 0, w, h);
      const breath = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.9));
      ctx.strokeStyle = `rgba(226, 232, 240, ${(breath * 0.45).toFixed(2)})`;
      ctx.lineWidth = 1;
      const halfSpan = 26 + breath * 34;
      ctx.beginPath();
      ctx.moveTo(w / 2 - halfSpan, h / 2);
      ctx.lineTo(w / 2 + halfSpan, h / 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(255, 255, 255, ${breath.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'spotify-card-3d': {
      ctx.fillStyle = 'rgba(13, 14, 16, 0.92)';
      ctx.fillRect(0, 0, w, h);
      const spotX = w * (0.3 + 0.4 * ((Math.sin(t * 0.65) + 1) * 0.5));
      const beam = ctx.createRadialGradient(spotX, h * 0.45, 8, spotX, h * 0.45, 130);
      beam.addColorStop(0, 'rgba(29, 185, 84, 0.26)');
      beam.addColorStop(1, 'rgba(13, 14, 16, 0)');
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.strokeRect(w * 0.22, h * 0.24, h * 0.52, h * 0.52);
      ctx.beginPath();
      ctx.arc(w * 0.56, h * 0.5, 28, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(29, 185, 84, 0.45)';
      ctx.stroke();
      break;
    }

    case 'xerox-89': {
      ctx.fillStyle = 'rgba(24, 21, 18, 0.92)';
      ctx.fillRect(0, 0, w, h);
      const lampX = w * (0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 0.55)));
      const lamp = ctx.createRadialGradient(lampX, h * 0.35, 10, lampX, h * 0.35, 145);
      lamp.addColorStop(0, 'rgba(244, 238, 224, 0.32)');
      lamp.addColorStop(1, 'rgba(20, 18, 16, 0)');
      ctx.fillStyle = lamp;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(240, 236, 224, 0.82)';
      ctx.fillRect(46, 48, 228, 84);
      ctx.fillStyle = '#1f1d1a';
      ctx.font = '11px Georgia, serif';
      ctx.fillText('08 · memory preserved', 62, 94);
      break;
    }

    case 'overworld': {
      ctx.fillStyle = 'rgba(15, 26, 22, 0.88)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255, 204, 102, 0.18)';
      ctx.fillRect(w * 0.62, h * 0.42, 16, 20);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      for (let i = 0; i < 18; i++) {
        const sx = ((i * 53 + t * 14) % w);
        const sy = ((i * 31 + t * (16 + (i % 4) * 5)) % h);
        ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
      }
      ctx.fillStyle = '#55FF55';
      ctx.fillRect(20, h - 18, Math.min(w - 40, (t * 28) % (w - 40)), 2);
      break;
    }

    case 'type-garden': {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.92)';
      ctx.fillRect(0, 0, w, h);
      const p = Math.min(1, (t % 4.5) / 2.4);
      ctx.strokeStyle = '#3257FF';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.42, h * 0.68);
      ctx.quadraticCurveTo(w * 0.38, h * (0.68 - 0.36 * p), w * 0.45, h * (0.68 - 0.44 * p));
      ctx.stroke();
      if (p > 0.55) {
        const bloom = Math.min(1, (p - 0.55) / 0.45);
        ctx.fillStyle = '#FF1400';
        ctx.beginPath();
        ctx.arc(w * 0.45, h * (0.68 - 0.44 * p), 9 * bloom, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 22px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('flora', w * 0.52, h * 0.74);
      break;
    }

    case 'depth-flow': {
      ctx.fillStyle = '#050508';
      ctx.fillRect(0, 0, w, h);
      const glow = ctx.createRadialGradient(w * 0.44, h * 0.36, 4, w * 0.48, h * 0.48, w * 0.65);
      glow.addColorStop(0, 'rgba(185, 28, 28, 0.58)');
      glow.addColorStop(0.55, 'rgba(180, 83, 9, 0.32)');
      glow.addColorStop(1, 'rgba(5, 5, 8, 0.95)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const phase = (t * 0.65) % 1;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(248, 250, 252, ${(0.28 + 0.1 * Math.sin(t)).toFixed(2)})`;
      ctx.font = '700 13px sans-serif';
      ctx.fillText('home', w * 0.48, h * (0.42 - phase * 0.05));
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'italic 900 32px sans-serif';
      ctx.fillText('coming', w * 0.5, h * (0.62 - phase * 0.04));
      break;
    }

    case 'unsent': {
      ctx.fillStyle = '#04050A';
      ctx.fillRect(0, 0, w, h);
      const glow = ctx.createRadialGradient(w * 0.72, h * 0.65, 4, w * 0.72, h * 0.65, w * 0.55);
      glow.addColorStop(0, 'rgba(37, 124, 255, 0.24)');
      glow.addColorStop(1, 'rgba(4, 5, 10, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(34, 37, 46, 0.92)';
      ctx.beginPath();
      ctx.roundRect(w * 0.14, h * 0.25, w * 0.44, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#F3F4F6';
      ctx.font = '500 10.5px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('still awake?', w * 0.18, h * 0.25 + 15.5);

      ctx.fillStyle = '#1D6DF2';
      ctx.beginPath();
      ctx.roundRect(w * 0.36, h * 0.48, w * 0.5, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 10.5px sans-serif';
      ctx.fillText('never left.', w * 0.41, h * 0.48 + 16.5);

      const pulse = 0.45 + 0.45 * Math.sin(t * 3.2);
      ctx.fillStyle = `rgba(161, 161, 170, ${pulse.toFixed(2)})`;
      for (let d = 0; d < 3; d++) {
        ctx.beginPath();
        ctx.arc(w * 0.18 + d * 8, h * 0.72, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'vandal': {
      ctx.fillStyle = '#0A0A0C';
      ctx.fillRect(0, 0, w, h);

      // Subtle hot-pink halftone edge dots only
      ctx.fillStyle = 'rgba(255, 22, 131, 0.25)';
      for (let gx = 8; gx < w; gx += 12) {
        for (let gy = 8; gy < h; gy += 12) {
          if (Math.hypot(gx - w * 0.5, gy - h * 0.5) > w * 0.28) {
            ctx.beginPath();
            ctx.arc(gx, gy, 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Misregistered screenprint ghost text
      const slip = 4 + Math.sin(t * 4.2) * 3;
      ctx.save();
      ctx.translate(w * 0.44, h * 0.54);
      ctx.rotate(-0.11);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'italic 900 44px sans-serif';
      ctx.strokeStyle = 'rgba(237, 232, 221, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.strokeText('LOUD', 0, 0);
      ctx.strokeStyle = 'rgba(255, 22, 131, 0.36)';
      ctx.strokeText('LOUD', slip, slip * 0.6);
      ctx.restore();

      // Strikethrough prev strip
      ctx.save();
      ctx.translate(w * 0.1, h * 0.26);
      ctx.rotate(-0.03);
      ctx.fillStyle = 'rgba(237, 232, 221, 0.12)';
      ctx.fillRect(0, 0, w * 0.46, 12);
      ctx.fillStyle = '#FF1683';
      ctx.fillRect(-4, 5, w * 0.5, 2.5);
      ctx.restore();

      // Bone paper + Hot-pink hero cutout
      ctx.save();
      ctx.translate(w * 0.22, h * 0.55);
      ctx.rotate(-0.05);
      ctx.fillStyle = '#0A0A0C';
      ctx.fillRect(-20, -12, 46, 26);
      ctx.fillStyle = '#EDE8DD';
      ctx.fillRect(-23, -15, 46, 26);
      ctx.fillStyle = '#0A0A0C';
      ctx.font = '900 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NOT', 0, -2);
      ctx.restore();

      ctx.save();
      ctx.translate(w * 0.52, h * 0.56);
      ctx.rotate(0.04);
      const pulse = Math.sin(t * 5) > 0.35 ? 1.1 : 1;
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#0A0A0C';
      ctx.font = 'italic 900 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OK!', 3, 3);
      ctx.fillStyle = '#FF1683';
      ctx.fillText('OK!', 0, 0);
      ctx.restore();

      // Tiny right halftone card silhouette
      ctx.save();
      ctx.translate(w * 0.81, h * 0.5);
      ctx.rotate(0.07);
      ctx.fillStyle = '#FF1683';
      ctx.fillRect(-24, -26, 44, 48);
      ctx.fillStyle = '#EDE8DD';
      ctx.fillRect(-21, -23, 44, 48);
      ctx.fillStyle = '#0A0A0C';
      ctx.fillRect(-17, -19, 36, 36);
      ctx.fillStyle = '#EDE8DD';
      ctx.beginPath();
      ctx.arc(1, -1, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'atlas': {
      const worlds = [
        { bg: '#F2EAD8', acc: '#FF3B2F', ink: '#162347' },
        { bg: '#08080A', acc: '#FF8A1F', ink: '#E6E0D3' },
        { bg: '#072447', acc: '#44E5FF', ink: '#EAF4FF' },
        { bg: '#060706', acc: '#B8FF00', ink: '#F3F5EF' },
        { bg: '#1A1016', acc: '#FF9E5E', ink: '#F6E3CE' },
        { bg: '#0B0A09', acc: '#E62429', ink: '#F0EAD8' },
      ];
      const sw = w / worlds.length;
      const activeIdx = Math.floor(t * 0.9) % worlds.length;
      worlds.forEach((wl, i) => {
        ctx.fillStyle = wl.bg;
        ctx.fillRect(i * sw, 0, sw + 1, h);
        ctx.fillStyle = wl.acc;
        ctx.globalAlpha = i === activeIdx ? 0.95 : 0.42;
        ctx.beginPath();
        ctx.arc(i * sw + sw * 0.5, h * 0.28, i === activeIdx ? 10 : 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      });
      ctx.fillStyle = 'rgba(10,10,12,0.88)';
      ctx.strokeStyle = worlds[activeIdx].acc;
      ctx.lineWidth = 2;
      ctx.fillRect(w * 0.16, h * 0.44, w * 0.68, h * 0.34);
      ctx.strokeRect(w * 0.16, h * 0.44, w * 0.68, h * 0.34);
      ctx.fillStyle = '#F2EAD8';
      ctx.font = 'italic 900 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ATLAS', w * 0.5, h * 0.61);
      break;
    }

    default: {
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, 2, h);
    }
  }
}
