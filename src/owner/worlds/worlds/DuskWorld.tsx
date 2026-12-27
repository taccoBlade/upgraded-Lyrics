'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { resolveWordSyncState } from '@/lib/wordSyncEngine';
import { formatAtlasTime, renderAtlasAlbumPrint } from '../atlasModel';
import { resizeCanvasToViewport, type AtlasWorldRuntimeProps } from './worldTypes';
import styles from './DuskWorld.module.css';

interface Bokeh { x: number; y: number; vx: number; vy: number; r: number; ph: number; }
interface Flare { x: number; y: number; r: number; life: number; maxLife: number; }

/**
 * WORLD 5: DUSK — Golden-Hour Horizon Sky & Album-Art Sun!
 * Zero cards, zero boxes, zero rails — the album artwork literally melts into a glowing
 * circular evening sun behind floating centered Playfair Display cinema poetry!
 */
export function DuskWorld({
  track,
  activeLineIndex,
  prevLine,
  nextLine,
  activeWordsTimed,
  displayWords,
  heroIndex,
  durationMs,
  fontSizeClamp,
  calm,
  lite,
}: AtlasWorldRuntimeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sunRef = useRef<HTMLCanvasElement | null>(null);
  const sunWrapRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const sizeRef = useRef({ w: 1280, h: 720 });
  const bokehRef = useRef<Bokeh[]>([]);
  const flaresRef = useRef<Flare[]>([]);
  const dragRef = useRef({ active: false, x: 0, y: 0 });
  const [sunOk, setSunOk] = useState(false);

  useEffect(() => {
    setSunOk(false);
    if (!track.albumArt || !sunRef.current) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled || !sunRef.current) return;
      if (renderAtlasAlbumPrint(sunRef.current, img, 'dusk', 6)) setSunOk(true);
    };
    img.src = track.albumArt;
    return () => { cancelled = true; img.onload = null; };
  }, [track.albumArt]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const onResize = () => {
      const { w, h } = resizeCanvasToViewport(c, lite);
      sizeRef.current = { w, h };
      bokehRef.current = Array.from({ length: lite ? 18 : 48 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 16,
        vy: -12 - Math.random() * 28,
        r: 4 + Math.random() * 22,
        ph: Math.random() * Math.PI * 2,
      }));
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [lite]);

  const onDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    flaresRef.current.push({ x: e.clientX, y: e.clientY, r: 95, life: 0, maxLife: 3.8 });
    if (flaresRef.current.length > 70) flaresRef.current.shift();
  }, []);

  const onMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    if (Math.hypot(e.clientX - dragRef.current.x, e.clientY - dragRef.current.y) < 16) return;
    flaresRef.current.push({ x: e.clientX, y: e.clientY, r: 68 + Math.random() * 32, life: 0, maxLife: 3.2 });
    if (flaresRef.current.length > 90) flaresRef.current.shift();
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
  }, []);

  const onUp = useCallback(() => { dragRef.current.active = false; }, []);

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
        if (el.dataset.dk2 !== tag) {
          el.dataset.dk2 = tag;
          el.style.opacity = !hasTimed || isSung || isCur ? '1' : '0.32';
          el.style.color = isCur ? '#FFE4C4' : isHero ? '#FF9E5E' : '#F6E3CE';
          el.style.textShadow = isCur
            ? '0 0 46px rgba(255,158,94,0.92)'
            : isHero
              ? '0 0 26px rgba(255,158,94,0.52)'
              : '0 2px 16px rgba(26,10,18,0.55)';
          el.style.transform = isCur && !calm ? 'translate3d(0, -6px, 0) scale(1.07)' : 'translate3d(0, 0, 0) scale(1)';
        }
      });

      const bass = snap.pulse.analysisAvailable ? snap.pulse.bass : 0;
      if (sunWrapRef.current && !calm) {
        const sc = 1 + bass * 0.08 + Math.sin(snap.clockTimeMs * 0.0008) * 0.02;
        sunWrapRef.current.style.transform = `translate(-50%, -50%) scale(${sc.toFixed(3)})`;
      }

      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      // Soft rising golden bokeh orbs
      for (const b of bokehRef.current) {
        if (snap.isPlaying) {
          b.x += b.vx * dt;
          b.y += b.vy * dt * (1 + bass * 0.7);
          b.ph += dt * 1.1;
        }
        if (b.y < -40) { b.y = h + 40; b.x = Math.random() * w; }
        const a = 0.06 + 0.09 * (0.5 + 0.5 * Math.sin(b.ph));
        ctx.fillStyle = `rgba(255,184,122,${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * (1 + bass * 0.25), 0, Math.PI * 2);
        ctx.fill();
      }

      // Billowing painted golden light-leak blooms
      for (let i = flaresRef.current.length - 1; i >= 0; i--) {
        const f = flaresRef.current[i];
        f.life += dt;
        if (f.life >= f.maxLife) { flaresRef.current.splice(i, 1); continue; }
        const a = 1 - f.life / f.maxLife;
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        g.addColorStop(0, `rgba(255, 224, 178, ${(a * 0.5).toFixed(2)})`);
        g.addColorStop(0.5, `rgba(255, 138, 86, ${(a * 0.24).toFixed(2)})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  });

  return (
    <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className={styles.stage} data-world="dusk">
      {/* The album cover dissolves into a giant glowing evening sun! */}
      <div ref={sunWrapRef} className={styles.sunsetSun} aria-hidden="true">
        <canvas ref={sunRef} width={320} height={320} className={`w-full h-full object-cover ${sunOk ? 'opacity-100' : 'opacity-0'}`} />
        {!sunOk && track.albumArt && (
          <img src={track.albumArt} alt="" className="w-full h-full object-cover" style={{ filter: 'sepia(0.65) saturate(1.4) contrast(1.08)' }} />
        )}
      </div>
      <div className={styles.horizonGlow} aria-hidden="true" />
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div className={styles.grain} aria-hidden="true" />

      <div className={styles.skyStage}>
        <div className={styles.filmStamp}>
          {track.title || 'GOLDEN HOUR'} · {track.artist || '35MM'} · {formatAtlasTime(durationMs)}
        </div>
        {prevLine?.text && <div className={styles.prevSoft}>{prevLine.text}</div>}
        <div className={styles.wordRow} style={{ fontSize: fontSizeClamp }}>
          {displayWords.map((w, i) => (
            <span
              key={`${activeLineIndex}-${i}-${w}`}
              ref={(el) => { wordRefs.current[i] = el; }}
              className={`${styles.word} ${i === heroIndex ? styles.wordHero : ''}`}
            >
              {w}
            </span>
          ))}
        </div>
        {nextLine?.text && <div className={styles.nextSoft}>{nextLine.text}</div>}
      </div>
    </div>
  );
}
