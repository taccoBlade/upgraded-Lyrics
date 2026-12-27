'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { resolveWordSyncState } from '@/lib/wordSyncEngine';
import { formatAtlasTime } from '../atlasModel';
import { resizeCanvasToViewport, type AtlasWorldRuntimeProps } from './worldTypes';
import styles from './KinoWorld.module.css';

interface Dust { x: number; y: number; vx: number; vy: number; r: number; }
interface Mark { x: number; y: number; x2?: number; y2?: number; label?: string; life: number; maxLife: number; }

const CUES = ['ACT I', '24FPS', 'REEL 1', 'CUT!', 'SCENE'] as const;

/**
 * WORLD 6: KINO — Symmetrical IMAX Opening Title-Sequence Theater!
 * Heavy crimson velvet curtains flanking a monumental monochrome projected backdrop,
 * volumetric triangular projector beam fanning from the top booth through floating dust motes,
 * dead-center Saul Bass title-card lyrics, gate weave & scarlet grease-pencil edits!
 */
export function KinoWorld({
  track,
  activeLineIndex,
  prevLine,
  nextLine,
  activeWordsTimed,
  displayWords,
  heroIndex,
  fontSizeClamp,
  calm,
  lite,
}: AtlasWorldRuntimeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rigRef = useRef<HTMLDivElement | null>(null);
  const cueRef = useRef<HTMLDivElement | null>(null);
  const tcRef = useRef<HTMLSpanElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const sizeRef = useRef({ w: 1280, h: 720 });
  const dustRef = useRef<Dust[]>([]);
  const marksRef = useRef<Mark[]>([]);
  const cueLifeRef = useRef(0);
  const lastBassRef = useRef(0);
  const dragRef = useRef({ active: false, x: 0, y: 0 });

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const onResize = () => {
      const { w, h } = resizeCanvasToViewport(c, lite);
      sizeRef.current = { w, h };
      dustRef.current = Array.from({ length: lite ? 16 : 44 }, () => ({
        x: Math.random() * w,
        y: 68 + Math.random() * Math.max(100, h - 166),
        vx: (Math.random() - 0.5) * 20,
        vy: (Math.random() - 0.5) * 14,
        r: 1 + Math.random() * 2.8,
      }));
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [lite]);

  const onDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    marksRef.current.push({ x: e.clientX, y: e.clientY, label: CUES[Math.floor(Math.random() * CUES.length)], life: 0, maxLife: 16 });
    if (marksRef.current.length > 120) marksRef.current.shift();
    cueLifeRef.current = 0.24;
  }, []);

  const onMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    if (Math.hypot(e.clientX - dragRef.current.x, e.clientY - dragRef.current.y) < 10) return;
    marksRef.current.push({ x: dragRef.current.x, y: dragRef.current.y, x2: e.clientX, y2: e.clientY, life: 0, maxLife: 10 });
    if (marksRef.current.length > 160) marksRef.current.shift();
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
  }, []);

  const onUp = useCallback(() => { dragRef.current.active = false; }, []);

  useThemeLifecycle({
    onFrame(snap) {
      const ctx = canvasRef.current?.getContext('2d');
      const { w, h } = sizeRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (snap.deltaTimeMs || 16.67) / 1000));
      const f = Math.floor(((snap.timeMs % 1000) / 1000) * 24);
      if (tcRef.current) tcRef.current.textContent = `${formatAtlasTime(snap.timeMs)}:${String(f).padStart(2, '0')} · 24FPS`;

      const hasTimed = activeWordsTimed.length > 0;
      const ws = hasTimed ? resolveWordSyncState(activeWordsTimed, snap.timeMs) : null;
      const activeIdx = ws ? ws.activeWordIndex : -1;

      wordRefs.current.forEach((el, i) => {
        if (!el) return;
        const isHero = i === heroIndex;
        const isCur = hasTimed ? i === activeIdx : false;
        const tag = isCur ? 'c' : hasTimed && i < activeIdx ? 's' : 'i';
        if (el.dataset.kn2 !== tag) {
          el.dataset.kn2 = tag;
          el.style.color = isCur ? '#E62429' : '#F0EAD8';
          el.style.opacity = !hasTimed || i <= activeIdx ? '1' : '0.48';
          if (isHero) el.style.borderBottomColor = isCur ? '#F0EAD8' : '#E62429';
          el.style.transform = isCur && !calm ? 'translate3d(0, -4px, 0) scale(1.06)' : 'scale(1)';
        }
      });

      const bass = snap.pulse.analysisAvailable ? snap.pulse.bass : 0;
      if (!calm && snap.isPlaying && bass > 0.65 && bass - lastBassRef.current > 0.14) cueLifeRef.current = 0.24;
      lastBassRef.current = bass;
      cueLifeRef.current = Math.max(0, cueLifeRef.current - dt);
      if (cueRef.current) cueRef.current.style.opacity = cueLifeRef.current > 0 ? '1' : '0';

      if (rigRef.current && !calm && snap.isPlaying) {
        rigRef.current.style.transform = `translate3d(0, ${(Math.sin(snap.clockTimeMs * 0.045) * (0.7 + bass * 2.2)).toFixed(2)}px, 0)`;
      }

      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      // Illuminated floating dust motes inside the volumetric projector beam
      for (const d of dustRef.current) {
        if (snap.isPlaying) { d.x += d.vx * dt; d.y += d.vy * dt; }
        if (d.x < 0) d.x = w; else if (d.x > w) d.x = 0;
        if (d.y < 68) d.y = h - 102; else if (d.y > h - 100) d.y = 70;
        const inCone = Math.abs(d.x - w * 0.5) < (d.y / h) * w * 0.48;
        ctx.fillStyle = inCone ? 'rgba(240,234,216,0.58)' : 'rgba(240,234,216,0.12)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Vertical celluloid scratches
      if (!lite && snap.isPlaying) {
        ctx.fillStyle = Math.random() > 0.8 ? 'rgba(230,36,41,0.22)' : 'rgba(240,234,216,0.14)';
        ctx.fillRect(Math.random() * w, 68, 1, h - 166);
      }

      // Director's scarlet grease-pencil cue marks
      for (let i = marksRef.current.length - 1; i >= 0; i--) {
        const m = marksRef.current[i];
        m.life += dt * 0.5;
        if (m.life >= m.maxLife) { marksRef.current.splice(i, 1); continue; }
        const a = 1 - m.life / m.maxLife;
        ctx.save();
        ctx.globalAlpha = a * 0.92;
        if (m.x2 !== undefined && m.y2 !== undefined) {
          ctx.strokeStyle = '#E62429';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(m.x2, m.y2);
          ctx.stroke();
        } else if (m.label) {
          ctx.strokeStyle = '#E62429';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(m.x, m.y, 26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#F0EAD8';
          ctx.font = '700 9px "DM Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(m.label, m.x, m.y + 3);
        }
        ctx.restore();
      }
    },
  });

  return (
    <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className={styles.stage} data-world="kino">
      {/* Projected monochrome album backdrop filling the theater screen */}
      <div className={styles.projection} aria-hidden="true">
        {track.albumArt && <img src={track.albumArt} alt="" className={styles.projectionImg} draggable={false} />}
      </div>
      <div className={styles.beamCone} aria-hidden="true" />
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div className={styles.curtainLeft} aria-hidden="true" />
      <div className={styles.curtainRight} aria-hidden="true" />
      <div className={styles.barTop} aria-hidden="true" />
      <div className={styles.barBottom} aria-hidden="true" />
      <div ref={cueRef} className={styles.cueDot} aria-hidden="true" />

      <div ref={rigRef} className={styles.theaterCenter}>
        <div className={styles.billingLine}>
          <span>{track.artist || 'A GATEKEEP PICTURE'}</span>
          <span className="mx-3 text-[#F0EAD8]/50">·</span>
          <span ref={tcRef} className="text-[#F0EAD8]/70">00:00:00 · 24FPS</span>
        </div>
        {prevLine?.text && <div className={styles.prevCredit}>{prevLine.text}</div>}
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
        {nextLine?.text && <div className={styles.nextCredit}>{nextLine.text}</div>}
      </div>
    </div>
  );
}
