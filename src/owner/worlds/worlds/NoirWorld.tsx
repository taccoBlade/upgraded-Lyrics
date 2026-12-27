'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { resolveWordSyncState } from '@/lib/wordSyncEngine';
import { formatAtlasTime, formatCatalogCode, renderAtlasAlbumPrint } from '../atlasModel';
import { hideBrokenPlate, resizeCanvasToViewport, type AtlasWorldRuntimeProps } from './worldTypes';
import noirGlassPlate from '../plates/noir-glass.jpg';
import styles from './NoirWorld.module.css';

const PLATE = typeof noirGlassPlate === 'string' ? noirGlassPlate : noirGlassPlate.src;
const CLUES = ['ALIBI', '03:00', 'EXHIBIT', 'SUSPECT', 'CLOSED'] as const;

interface RainDrop { x: number; y: number; len: number; vy: number; amber: boolean; }
interface GlassMark { x: number; y: number; x2?: number; y2?: number; label?: string; life: number; maxLife: number; }

/**
 * WORLD 2: NOIR — Interactive Interrogation Room!
 * Move your mouse to steer the live amber flashlight/spotlight cone across the dark room,
 * illuminating hidden words & revealing the tall pinned crime dossier with red-string evidence links!
 */
export function NoirWorld({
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
  const halftoneRef = useRef<HTMLCanvasElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const redactRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const sizeRef = useRef({ w: 1280, h: 720 });
  const spotRef = useRef({ x: 0.42, y: 0.62 });
  const rainRef = useRef<RainDrop[]>([]);
  const marksRef = useRef<GlassMark[]>([]);
  const flashRefLife = useRef(0);
  const lastBassRef = useRef(0);
  const dragRef = useRef({ active: false, x: 0, y: 0 });
  const [halftoneOk, setHalftoneOk] = useState(false);

  const caseNo = useMemo(() => formatCatalogCode(trackSeed, 'FILE #'), [trackSeed]);

  useEffect(() => {
    setHalftoneOk(false);
    if (!track.albumArt || !halftoneRef.current) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled || !halftoneRef.current) return;
      if (renderAtlasAlbumPrint(halftoneRef.current, img, 'noir', 5)) setHalftoneOk(true);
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
      rainRef.current = Array.from({ length: lite ? 28 : 96 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        len: 20 + Math.random() * 52,
        vy: 360 + Math.random() * 480,
        amber: Math.random() < 0.25,
      }));
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [lite]);

  const setSpot = useCallback((clientX: number, clientY: number) => {
    const el = rootRef.current;
    if (!el) return;
    const px = `${clientX}px`;
    const py = `${clientY}px`;
    el.style.setProperty('--spot-x', px);
    el.style.setProperty('--spot-y', py);
    spotRef.current = { x: clientX, y: clientY };
  }, []);

  const onDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    setSpot(e.clientX, e.clientY);
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    marksRef.current.push({
      x: e.clientX, y: e.clientY,
      label: CLUES[Math.floor(Math.random() * CLUES.length)],
      life: 0, maxLife: 18,
    });
    if (marksRef.current.length > 140) marksRef.current.shift();
    if (!calm) flashRefLife.current = 0.085;
  }, [calm, setSpot]);

  const onMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    setSpot(e.clientX, e.clientY);
    if (!dragRef.current.active) return;
    if (Math.hypot(e.clientX - dragRef.current.x, e.clientY - dragRef.current.y) < 10) return;
    marksRef.current.push({ x: dragRef.current.x, y: dragRef.current.y, x2: e.clientX, y2: e.clientY, life: 0, maxLife: 10 });
    if (marksRef.current.length > 180) marksRef.current.shift();
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
  }, [setSpot]);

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
        const bar = redactRefs.current[i];
        if (!el) return;
        const isHero = i === heroIndex;
        const isCur = hasTimed ? i === activeIdx : false;
        const revealed = !hasTimed || i <= activeIdx;
        if (bar) bar.style.transform = revealed ? 'scaleX(0)' : 'scaleX(1)';
        const tag = isCur ? 'c' : revealed ? 'r' : 'h';
        if (el.dataset.nr2 !== tag) {
          el.dataset.nr2 = tag;
          if (!isHero) {
            el.style.color = isCur ? '#FF8A1F' : '#E6E0D3';
          }
          el.style.transform = isCur && !calm ? 'translate3d(0, -4px, 0) scale(1.06)' : 'none';
        }
      });

      const bass = snap.pulse.analysisAvailable ? snap.pulse.bass : 0;
      if (!calm && snap.isPlaying && bass > 0.68 && bass - lastBassRef.current > 0.16) {
        flashRefLife.current = 0.095;
      }
      lastBassRef.current = bass;
      flashRefLife.current = Math.max(0, flashRefLife.current - dt);
      if (flashRef.current) {
        flashRef.current.style.opacity = ((flashRefLife.current / 0.095) * 0.34).toFixed(3);
      }

      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      // Red investigation yarn string connecting the dossier pin straight to the active hero word!
      const heroEl = wordRefs.current[heroIndex];
      if (heroEl && w > 900) {
        const hr = heroEl.getBoundingClientRect();
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 138, 31, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(w - 140, 148);
        ctx.quadraticCurveTo(w * 0.58, h * 0.42 + Math.sin(snap.clockTimeMs * 0.002) * 14, hr.left + hr.width * 0.5, hr.top + 8);
        ctx.stroke();
        ctx.restore();
      }

      // Pouring diagonal noir rain hitting the glass
      for (const d of rainRef.current) {
        if (snap.isPlaying) {
          d.y += d.vy * dt * (1 + bass * 0.65);
          d.x -= d.vy * dt * 0.15;
        }
        if (d.y > h + 40) { d.y = -40; d.x = Math.random() * (w + 180); }
        ctx.strokeStyle = d.amber ? 'rgba(255,138,31,0.52)' : 'rgba(230,224,211,0.22)';
        ctx.lineWidth = d.amber ? 1.8 : 1;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.15, d.y + d.len);
        ctx.stroke();
      }

      // Amber rain wipes & evidence stamps
      for (let i = marksRef.current.length - 1; i >= 0; i--) {
        const m = marksRef.current[i];
        m.life += dt * 0.45;
        if (m.life >= m.maxLife) { marksRef.current.splice(i, 1); continue; }
        const a = 1 - m.life / m.maxLife;
        ctx.save();
        ctx.globalAlpha = a * 0.9;
        if (m.x2 !== undefined && m.y2 !== undefined) {
          ctx.strokeStyle = '#FF8A1F';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(m.x2, m.y2);
          ctx.stroke();
        } else if (m.label) {
          ctx.translate(m.x, m.y);
          ctx.rotate(-0.08);
          ctx.fillStyle = '#08080A';
          ctx.strokeStyle = '#FF8A1F';
          ctx.lineWidth = 2.4;
          ctx.fillRect(-40, -14, 80, 28);
          ctx.strokeRect(-40, -14, 80, 28);
          ctx.fillStyle = '#FF8A1F';
          ctx.font = '700 10px "Courier Prime", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(m.label, 0, 1);
        }
        ctx.restore();
      }
    },
  });

  return (
    <div ref={rootRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className={styles.stage} data-world="noir">
      <img src={PLATE} alt="" aria-hidden="true" className={styles.plate} onError={hideBrokenPlate} draggable={false} />
      <div className={styles.blinds} aria-hidden="true" />
      <div className={styles.spotlightMask} aria-hidden="true" />
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div ref={flashRef} className={styles.flash} aria-hidden="true" />
      <div className={styles.crossReticle} aria-hidden="true" />

      {/* Tall pinned crime dossier hanging off RIGHT edge */}
      <aside className={styles.dossierWall} aria-hidden="true">
        <div className={styles.pinDot} style={{ top: -6, left: '50%', transform: 'translateX(-50%)' }} />
        <div className="font-mono text-[8px] tracking-[0.24em] text-[#FF8A1F] border-b border-[#FF8A1F]/40 pb-1">
          {caseNo}
        </div>
        <div className={styles.dossierPhoto}>
          <canvas ref={halftoneRef} width={220} height={290} className={`w-full h-full object-cover ${halftoneOk ? 'opacity-100' : 'opacity-0'}`} />
          {!halftoneOk && track.albumArt && (
            <img src={track.albumArt} alt="" className="w-full h-full object-cover" style={{ filter: 'grayscale(1) contrast(1.9)' }} />
          )}
        </div>
        <div className="font-mono text-[10px] font-bold uppercase text-[#E6E0D3] truncate">{track.title || 'UNKNOWN'}</div>
        <div className="font-mono text-[8px] uppercase text-[#8B8579] truncate">{track.artist || 'SUSPECT'}</div>
        <div className="mt-auto border-t border-dashed border-[#FF8A1F]/40 pt-2 flex justify-between font-mono text-[8px] text-[#FF8A1F]">
          <span>OPEN CASE</span>
          <span>{formatAtlasTime(durationMs)}</span>
        </div>
      </aside>

      {/* Bottom-left interrogation transcript desk */}
      <div className={styles.transcript}>
        <div className={styles.caseBadge}>{caseNo} · MOVE CURSOR TO SWEEP LAMP · CLICK FOR FLASH</div>
        {prevLine?.text && <div className={styles.prevLine}>{prevLine.text}</div>}
        <div className={styles.wordRow} style={{ fontSize: fontSizeClamp }}>
          {displayWords.map((w, i) => {
            const isHero = i === heroIndex;
            return (
              <span
                key={`${activeLineIndex}-${i}-${w}`}
                ref={(el) => { wordRefs.current[i] = el; }}
                className={`${styles.word} ${isHero ? styles.wordHero : styles.wordTyped}`}
              >
                <span className="relative z-10 whitespace-pre-wrap">{w}</span>
                {!isHero && <span ref={(el) => { redactRefs.current[i] = el; }} className={styles.redactCover} aria-hidden="true" />}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
