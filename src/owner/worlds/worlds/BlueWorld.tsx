'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { resolveWordSyncState } from '@/lib/wordSyncEngine';
import { formatAtlasTime, formatCatalogCode, renderAtlasAlbumPrint } from '../atlasModel';
import { hideBrokenPlate, resizeCanvasToViewport, type AtlasWorldRuntimeProps } from './worldTypes';
import blueDraftPlate from '../plates/blue-draft.jpg';
import styles from './BlueWorld.module.css';

const PLATE = typeof blueDraftPlate === 'string' ? blueDraftPlate : blueDraftPlate.src;

// Real 3D wireframe icosahedron vertices & edges rendered in Canvas2D!
const PHI = (1 + Math.sqrt(5)) / 2;
const ICO_VERTS: Array<[number, number, number]> = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
];
const ICO_EDGES: Array<[number, number]> = [];
for (let i = 0; i < ICO_VERTS.length; i++) {
  for (let j = i + 1; j < ICO_VERTS.length; j++) {
    const d = Math.hypot(
      ICO_VERTS[i][0] - ICO_VERTS[j][0],
      ICO_VERTS[i][1] - ICO_VERTS[j][1],
      ICO_VERTS[i][2] - ICO_VERTS[j][2]
    );
    if (d < 2.1) ICO_EDGES.push([i, j]);
  }
}

interface CadVec { x1: number; y1: number; x2: number; y2: number; life: number; maxLife: number; }
interface PulseRing { x: number; y: number; r: number; a: number; }

/**
 * WORLD 3: BLUE — Live 3D CAD Cyanotype Blueprint Table!
 * Full-viewport mouse-tracking X/Y crosshairs, giant circular halftone lens reticle,
 * REAL spinning 3D wireframe icosahedron reacting to audio energy, and drag-to-draft vectors
 * with live PX · DEG° labels!
 */
export function BlueWorld({
  track,
  activeLineIndex,
  prevLine,
  activeWordsTimed,
  displayWords,
  heroIndex,
  durationMs,
  trackSeed,
  fontSizeClamp,
  calm,
  lite,
}: AtlasWorldRuntimeProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lensRef = useRef<HTMLCanvasElement | null>(null);
  const coordRef = useRef<HTMLSpanElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const sizeRef = useRef({ w: 1280, h: 720 });
  const vecsRef = useRef<CadVec[]>([]);
  const ringsRef = useRef<PulseRing[]>([]);
  const dragRef = useRef({ active: false, x: 0, y: 0, cx: 0, cy: 0 });
  const angleRef = useRef({ rx: 0.4, ry: 0 });
  const [lensOk, setLensOk] = useState(false);

  const dwg = useMemo(() => formatCatalogCode(trackSeed, 'CAD-'), [trackSeed]);

  useEffect(() => {
    setLensOk(false);
    if (!track.albumArt || !lensRef.current) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled || !lensRef.current) return;
      if (renderAtlasAlbumPrint(lensRef.current, img, 'blue', 5)) setLensOk(true);
    };
    img.src = track.albumArt;
    return () => { cancelled = true; img.onload = null; };
  }, [track.albumArt]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const onResize = () => { sizeRef.current = resizeCanvasToViewport(c, lite); };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [lite]);

  const onDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    dragRef.current = { active: true, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY };
    ringsRef.current.push({ x: e.clientX, y: e.clientY, r: 10, a: 0.95 });
    if (ringsRef.current.length > 12) ringsRef.current.shift();
  }, []);

  const onMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (rootRef.current) {
      rootRef.current.style.setProperty('--cad-x', `${e.clientX}px`);
      rootRef.current.style.setProperty('--cad-y', `${e.clientY}px`);
    }
    if (coordRef.current) coordRef.current.textContent = `X:${Math.round(e.clientX)} Y:${Math.round(e.clientY)}`;
    if (dragRef.current.active) {
      dragRef.current.cx = e.clientX;
      dragRef.current.cy = e.clientY;
    }
  }, []);

  const onUp = useCallback(() => {
    if (!dragRef.current.active) return;
    const { x, y, cx, cy } = dragRef.current;
    if (Math.hypot(cx - x, cy - y) > 16) {
      vecsRef.current.push({ x1: x, y1: y, x2: cx, y2: cy, life: 0, maxLife: 24 });
      if (vecsRef.current.length > 50) vecsRef.current.shift();
    }
    dragRef.current.active = false;
  }, []);

  useThemeLifecycle({
    onFrame(snap) {
      const ctx = canvasRef.current?.getContext('2d');
      const { w, h } = sizeRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (snap.deltaTimeMs || 16.67) / 1000));
      const hasTimed = activeWordsTimed.length > 0;
      const ws = hasTimed ? resolveWordSyncState(activeWordsTimed, snap.timeMs) : null;
      const activeIdx = ws ? ws.activeWordIndex : -1;

      wordRefs.current.forEach((el, i) => {
        if (!el) return;
        const isHero = i === heroIndex;
        const isCur = hasTimed ? i === activeIdx : false;
        const isSung = hasTimed ? i < activeIdx : true;
        const tag = isCur ? 'c' : isSung ? 's' : 'i';
        if (el.dataset.bl2 !== tag) {
          el.dataset.bl2 = tag;
          if (!isHero) {
            el.style.borderColor = isCur ? '#44E5FF' : 'rgba(234,244,255,0.34)';
            el.style.backgroundColor = isCur ? 'rgba(68,229,255,0.22)' : 'transparent';
            el.style.color = isCur ? '#44E5FF' : '#EAF4FF';
          } else {
            el.style.backgroundColor = isCur ? '#EAF4FF' : '#44E5FF';
          }
          el.style.transform = isCur && !calm ? 'scale(1.06)' : 'scale(1)';
        }
      });

      const bass = snap.pulse.analysisAvailable ? snap.pulse.bass : 0;
      const mid = snap.pulse.analysisAvailable ? snap.pulse.mid : 0.28;
      if (snap.isPlaying && !calm) {
        angleRef.current.ry += dt * (0.45 + bass * 1.4);
        angleRef.current.rx += dt * (0.28 + mid * 0.7);
      }

      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      // REAL 3D spinning wireframe icosahedron monument in bottom-right!
      const cx = w > 900 ? w * 0.78 : w * 0.5;
      const cy = w > 900 ? h * 0.62 : h * 0.34;
      const scale = (w > 900 ? Math.min(w, h) * 0.16 : 64) * (1 + bass * 0.34);
      const { rx, ry } = angleRef.current;
      const crx = Math.cos(rx), srx = Math.sin(rx), cry = Math.cos(ry), sry = Math.sin(ry);
      const proj = ICO_VERTS.map(([vx, vy, vz]) => {
        const x1 = vx * cry - vz * sry;
        const z1 = vx * sry + vz * cry;
        const y2 = vy * crx - z1 * srx;
        const z2 = vy * srx + z1 * crx + 4.4;
        const f = 3.2 / z2;
        return [cx + x1 * scale * f, cy + y2 * scale * f] as const;
      });
      ctx.save();
      ctx.strokeStyle = '#44E5FF';
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.78;
      for (const [a, b] of ICO_EDGES) {
        ctx.beginPath();
        ctx.moveTo(proj[a][0], proj[a][1]);
        ctx.lineTo(proj[b][0], proj[b][1]);
        ctx.stroke();
      }
      ctx.fillStyle = '#EAF4FF';
      for (const [px, py] of proj) {
        ctx.fillRect(px - 2.2, py - 2.2, 4.4, 4.4);
      }
      ctx.restore();

      // Expanding dashed sonar pulse rings
      for (let i = ringsRef.current.length - 1; i >= 0; i--) {
        const r = ringsRef.current[i];
        r.r += dt * 220;
        r.a -= dt * 0.85;
        if (r.a <= 0.02) { ringsRef.current.splice(i, 1); continue; }
        ctx.save();
        ctx.globalAlpha = r.a;
        ctx.strokeStyle = '#44E5FF';
        ctx.setLineDash([7, 6]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // CAD drafted vectors with live dimension labels
      const drawVec = (x1: number, y1: number, x2: number, y2: number, a: number) => {
        const len = Math.round(Math.hypot(x2 - x1, y2 - y1));
        const deg = Math.round((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = '#44E5FF';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.fillStyle = '#EAF4FF';
        ctx.fillRect(x1 - 3, y1 - 3, 6, 6);
        ctx.fillRect(x2 - 3, y2 - 3, 6, 6);
        ctx.font = '700 9px "Space Mono", monospace';
        ctx.fillStyle = '#44E5FF';
        ctx.fillText(`${len}PX ∠${deg}°`, (x1 + x2) * 0.5 + 8, (y1 + y2) * 0.5 - 8);
        ctx.restore();
      };
      for (let i = vecsRef.current.length - 1; i >= 0; i--) {
        const v = vecsRef.current[i];
        v.life += dt * 0.3;
        if (v.life >= v.maxLife) { vecsRef.current.splice(i, 1); continue; }
        drawVec(v.x1, v.y1, v.x2, v.y2, Math.max(0, 1 - v.life / v.maxLife));
      }
      if (dragRef.current.active) {
        drawVec(dragRef.current.x, dragRef.current.y, dragRef.current.cx, dragRef.current.cy, 1);
      }
    },
  });

  return (
    <div ref={rootRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className={styles.stage} data-world="blue">
      <img src={PLATE} alt="" aria-hidden="true" className={styles.plate} onError={hideBrokenPlate} draggable={false} />
      <div className={styles.gridMesh} aria-hidden="true" />
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div className={styles.crossX} aria-hidden="true" />
      <div className={styles.crossY} aria-hidden="true" />

      {/* Circular cyanotype aperture lens top-right */}
      <div className={styles.lensCircle} aria-hidden="true">
        <canvas ref={lensRef} width={250} height={250} className={`w-full h-full ${lensOk ? 'opacity-100' : 'opacity-0'}`} />
        {!lensOk && track.albumArt && (
          <img src={track.albumArt} alt="" className="w-full h-full object-cover" style={{ filter: 'grayscale(1) contrast(1.4) sepia(1) hue-rotate(175deg) saturate(3)' }} />
        )}
      </div>

      {/* Top-left CAD spec lyrics */}
      <div className={styles.specPanel}>
        <div className={styles.hudLine}>
          <span className="font-bold">{dwg}</span>
          <span>{track.title || 'BLUEPRINT'}</span>
          <span>{formatAtlasTime(durationMs)}</span>
          <span ref={coordRef}>X:0 Y:0</span>
        </div>
        {prevLine?.text && <div className={styles.prevSpec}>REF // {prevLine.text}</div>}
        <div className={styles.wordRow} style={{ fontSize: fontSizeClamp }}>
          {displayWords.map((w, i) => (
            <span
              key={`${activeLineIndex}-${i}-${w}`}
              ref={(el) => { wordRefs.current[i] = el; }}
              className={`${styles.word} ${i === heroIndex ? styles.wordHero : styles.wordNode}`}
            >
              {w}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
