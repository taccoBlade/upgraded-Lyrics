'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { resolveWordSyncState } from '@/lib/wordSyncEngine';
import { formatAtlasTime, renderAtlasAlbumPrint } from '../atlasModel';
import { resizeCanvasToViewport, type AtlasWorldRuntimeProps } from './worldTypes';
import styles from './AcidWorld.module.css';

interface Laser { x1: number; y1: number; x2: number; y2: number; life: number; maxLife: number; }
interface Boom { x: number; y: number; r: number; a: number; label?: string; }

const TAGS = ['VOLT', 'CLIP', '142HZ', 'RAW', 'PEAK'] as const;

/**
 * WORLD 4: ACID — Full-Screen Rushing 3D Perspective Rave Tunnel + Twin FFT Towers!
 * Diamond-cropped 1-bit volt matrix centered behind full-width strobe typography,
 * scrolling top/bottom volt marquees, and drag plasma laser ribbons!
 */
export function AcidWorld({
  track,
  activeLineIndex,
  prevLine,
  activeWordsTimed,
  displayWords,
  heroIndex,
  durationMs,
  fontSizeClamp,
  calm,
  lite,
}: AtlasWorldRuntimeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const artRef = useRef<HTMLCanvasElement | null>(null);
  const rigRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const sizeRef = useRef({ w: 1280, h: 720 });
  const zOffsetRef = useRef(0);
  const lasersRef = useRef<Laser[]>([]);
  const boomsRef = useRef<Boom[]>([]);
  const tearRef = useRef(0);
  const shakeRef = useRef(0);
  const lastBassRef = useRef(0);
  const dragRef = useRef({ active: false, x: 0, y: 0 });
  const [artOk, setArtOk] = useState(false);

  useEffect(() => {
    setArtOk(false);
    if (!track.albumArt || !artRef.current) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled || !artRef.current) return;
      if (renderAtlasAlbumPrint(artRef.current, img, 'acid', 6)) setArtOk(true);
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
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    boomsRef.current.push({ x: e.clientX, y: e.clientY, r: 16, a: 1, label: TAGS[Math.floor(Math.random() * TAGS.length)] });
    if (boomsRef.current.length > 14) boomsRef.current.shift();
    if (!calm) { shakeRef.current = 0.85; tearRef.current = 0.085; }
  }, [calm]);

  const onMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    if (Math.hypot(e.clientX - dragRef.current.x, e.clientY - dragRef.current.y) < 8) return;
    lasersRef.current.push({ x1: dragRef.current.x, y1: dragRef.current.y, x2: e.clientX, y2: e.clientY, life: 0, maxLife: 1.6 });
    if (lasersRef.current.length > 180) lasersRef.current.shift();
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
        const tag = isCur ? 'c' : hasTimed && i < activeIdx ? 's' : 'i';
        if (el.dataset.ac2 !== tag) {
          el.dataset.ac2 = tag;
          if (isHero) {
            el.style.backgroundColor = isCur ? '#F3F5EF' : '#B8FF00';
            el.style.color = '#050605';
            el.style.boxShadow = isCur ? '10px 10px 0 #B8FF00' : '8px 8px 0 #F3F5EF';
          } else {
            el.style.color = isCur ? '#B8FF00' : '#F3F5EF';
          }
          el.style.transform = isCur && !calm ? 'scale(1.1) skewX(-8deg)' : 'scale(1)';
        }
      });

      const bass = snap.pulse.analysisAvailable ? snap.pulse.bass : 0;
      const mid = snap.pulse.analysisAvailable ? snap.pulse.mid : 0.35;
      const treble = snap.pulse.analysisAvailable ? snap.pulse.treble : 0.28;
      if (snap.isPlaying && !calm) {
        zOffsetRef.current = (zOffsetRef.current + dt * (0.65 + bass * 2.1)) % 1;
      }
      if (!calm && snap.isPlaying && bass > 0.56 && bass - lastBassRef.current > 0.12) {
        shakeRef.current = Math.min(1, shakeRef.current + bass);
        boomsRef.current.push({ x: w * 0.5, y: h * 0.5, r: 22, a: 0.92 });
        if (boomsRef.current.length > 10) boomsRef.current.shift();
        if (bass > 0.7) tearRef.current = 0.095;
      }
      lastBassRef.current = bass;
      shakeRef.current *= Math.pow(0.012, dt);
      tearRef.current = Math.max(0, tearRef.current - dt);

      if (rigRef.current) {
        if (!calm && shakeRef.current > 0.03) {
          const m = shakeRef.current * 10;
          rigRef.current.style.transform = `translate3d(${((Math.random() * 2 - 1) * m).toFixed(1)}px, ${((Math.random() * 2 - 1) * m * 0.6).toFixed(1)}px, 0)`;
        } else if (rigRef.current.style.transform) rigRef.current.style.transform = '';
      }

      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      // 1. RUSHING 3D PERSPECTIVE CYBER TUNNEL GRID
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(184, 255, 0, 0.3)';
      ctx.lineWidth = 1.4;
      const rings = 9;
      for (let i = 0; i < rings; i++) {
        const t = ((i + zOffsetRef.current) / rings);
        const p = t * t;
        const rw = w * 0.64 * p;
        const rh = h * 0.62 * p;
        ctx.globalAlpha = 0.08 + p * 0.52;
        ctx.strokeRect(cx - rw, cy - rh, rw * 2, rh * 2);
      }
      // Radiating corner rails
      ctx.globalAlpha = 0.25;
      for (const [tx, ty] of [[0, 0], [w, 0], [w, h], [0, h], [w * 0.5, 0], [w * 0.5, h]]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.restore();

      // 2. Twin vertical FFT equalizer towers slamming up both sides!
      const barCount = 14;
      const barH = (h - 210) / barCount;
      for (let i = 0; i < barCount; i++) {
        const wave = Math.sin(snap.clockTimeMs * 0.012 + i * 0.8) * 0.5 + 0.5;
        const energy = Math.min(1, 0.14 + (i % 3 === 0 ? bass : i % 2 === 0 ? mid : treble) * 0.95 * (0.6 + wave * 0.6));
        const bw = 14 + energy * (w > 900 ? 78 : 26);
        const by = 104 + i * barH;
        ctx.fillStyle = energy > 0.72 ? '#B8FF00' : 'rgba(184, 255, 0, 0.45)';
        ctx.fillRect(0, by, bw, Math.max(4, barH - 5));
        ctx.fillRect(w - bw, by, bw, Math.max(4, barH - 5));
      }

      // 3. Shock diamonds + stamps
      for (let i = boomsRef.current.length - 1; i >= 0; i--) {
        const b = boomsRef.current[i];
        b.r += dt * 380;
        b.a -= dt * 1.15;
        if (b.a <= 0.02) { boomsRef.current.splice(i, 1); continue; }
        ctx.save();
        ctx.globalAlpha = b.a;
        ctx.translate(b.x, b.y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = '#B8FF00';
        ctx.lineWidth = 3;
        ctx.strokeRect(-b.r * 0.6, -b.r * 0.6, b.r * 1.2, b.r * 1.2);
        if (b.label) {
          ctx.rotate(-Math.PI / 4);
          ctx.fillStyle = '#F3F5EF';
          ctx.font = '700 11px "Silkscreen", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(b.label, 0, 4);
        }
        ctx.restore();
      }

      // 4. Electric plasma laser ribbons with jitter
      for (let i = lasersRef.current.length - 1; i >= 0; i--) {
        const l = lasersRef.current[i];
        l.life += dt;
        if (l.life >= l.maxLife) { lasersRef.current.splice(i, 1); continue; }
        const a = 1 - l.life / l.maxLife;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = '#B8FF00';
        ctx.lineWidth = 4 * a + 1.5;
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo((l.x1 + l.x2) * 0.5 + (Math.random() - 0.5) * 6, (l.y1 + l.y2) * 0.5 + (Math.random() - 0.5) * 6);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();
        ctx.restore();
      }

      // 5. Brutalist CRT difference tear bar
      if (tearRef.current > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = '#B8FF00';
        ctx.fillRect(0, h * (0.25 + (Math.random() * 0.42)), w, h * 0.14);
        ctx.restore();
      }
    },
  });

  const tickerText = ` /// ${track.title || 'ACID'} · ${track.artist || 'LIVE'} · ${formatAtlasTime(durationMs)} · OVERDRIVE · VOLT MODE · DRAG FOR LASERS `;

  return (
    <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className={styles.stage} data-world="acid">
      <div className={styles.diamondArt} aria-hidden="true">
        <div className={styles.diamondInner}>
          <canvas ref={artRef} width={360} height={360} className={`w-full h-full ${artOk ? 'opacity-100' : 'opacity-0'}`} />
          {!artOk && track.albumArt && (
            <img src={track.albumArt} alt="" className="w-full h-full object-cover" style={{ filter: 'grayscale(1) contrast(3.4) sepia(1) hue-rotate(42deg) saturate(4)' }} />
          )}
        </div>
      </div>

      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div className={styles.scanlines} aria-hidden="true" />

      <div className={styles.marqueeTop} aria-hidden="true">
        <div className={styles.marqueeInner}>{tickerText.repeat(6)}</div>
      </div>
      <div className={styles.marqueeBottom} aria-hidden="true">
        <div className={styles.marqueeInner}>{tickerText.repeat(6)}</div>
      </div>

      <div ref={rigRef} className={styles.centerSlam}>
        {prevLine?.text && <div className={styles.prevGhost}>[{prevLine.text}]</div>}
        <div className={styles.wordRow} style={{ fontSize: fontSizeClamp }}>
          {displayWords.map((w, i) => (
            <span
              key={`${activeLineIndex}-${i}-${w}`}
              ref={(el) => { wordRefs.current[i] = el; }}
              className={`${styles.word} ${i === heroIndex ? styles.wordHero : styles.wordRaw}`}
            >
              {w}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
