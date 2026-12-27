'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { resolveWordSyncState } from '@/lib/wordSyncEngine';
import { formatAtlasTime, hashString, mulberry32, renderAtlasAlbumPrint } from '../atlasModel';
import { resizeCanvasToViewport, type AtlasWorldRuntimeProps } from './worldTypes';
import styles from './RisoWorld.module.css';

interface InkRibbon { x: number; y: number; r: number; color: string; life: number; maxLife: number; stamp?: string; }
interface InkFlake { x: number; y: number; vy: number; s: number; rot: number; red: boolean; }

const HANKO = ['印', '刷', '押', '版', '★', 'OK'] as const;

/**
 * WORLD 1: RISO — Full-Bleed Diagonal Tokyo Poster Wall!
 * Giant spinning halftone album-disc behind a roaring vermillion diagonal banner,
 * towering vertical side-wall typography, dual-drum slip on bass kicks, and
 * wide layered risograph ink brayer painting!
 */
export function RisoWorld({
  track,
  activeLineIndex,
  prevLine,
  nextLine,
  activeWordsTimed,
  displayWords,
  heroIndex,
  heroWord,
  durationMs,
  trackSeed,
  fontSizeClamp,
  calm,
  lite,
}: AtlasWorldRuntimeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const discCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rigRef = useRef<HTMLDivElement | null>(null);
  const bandRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const sizeRef = useRef({ w: 1280, h: 720 });
  const ribbonsRef = useRef<InkRibbon[]>([]);
  const flakesRef = useRef<InkFlake[]>([]);
  const lastBassRef = useRef(0);
  const punchRef = useRef(0);
  const dragRef = useRef({ active: false, x: 0, y: 0, red: true });
  const [halftoneOk, setHalftoneOk] = useState(false);

  const tilts = useMemo(
    () =>
      displayWords.map((w, i) => {
        const rand = mulberry32(hashString(`riso2|${trackSeed}|${activeLineIndex}|${i}|${w}`));
        return {
          rot: (rand() * 2 - 1) * (i === heroIndex ? 4 : 6.5),
          oy: (rand() * 2 - 1) * 10,
          serif: rand() > 0.55,
        };
      }),
    [displayWords, trackSeed, activeLineIndex, heroIndex]
  );

  useEffect(() => {
    setHalftoneOk(false);
    if (!track.albumArt || !discCanvasRef.current) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled || !discCanvasRef.current) return;
      if (renderAtlasAlbumPrint(discCanvasRef.current, img, 'riso', 6)) setHalftoneOk(true);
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
      flakesRef.current = Array.from({ length: lite ? 14 : 36 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vy: 18 + Math.random() * 44,
        s: 4 + Math.random() * 9,
        rot: Math.random() * Math.PI,
        red: Math.random() > 0.45,
      }));
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [lite]);

  const onDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const red = !e.shiftKey;
    dragRef.current = { active: true, x, y, red };
    ribbonsRef.current.push({
      x, y, r: 42, color: red ? '#162347' : '#FF3B2F', life: 0, maxLife: 24,
      stamp: HANKO[Math.floor(Math.random() * HANKO.length)],
    });
    if (ribbonsRef.current.length > 180) ribbonsRef.current.shift();
    punchRef.current = 0.85;
  }, []);

  const onMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (Math.hypot(x - dragRef.current.x, y - dragRef.current.y) < 10) return;
    // Layered dual-drum offset roller stroke!
    ribbonsRef.current.push({ x, y, r: 30, color: dragRef.current.red ? '#162347' : '#FF3B2F', life: 0, maxLife: 18 });
    ribbonsRef.current.push({ x: x + 8, y: y + 6, r: 22, color: dragRef.current.red ? '#FF3B2F' : '#162347', life: 0, maxLife: 18 });
    if (ribbonsRef.current.length > 220) ribbonsRef.current.splice(0, 2);
    dragRef.current.x = x;
    dragRef.current.y = y;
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
        const t = tilts[i];
        if (!el || !t) return;
        const isHero = i === heroIndex;
        const isCur = hasTimed ? i === activeIdx : false;
        const isSung = hasTimed ? i < activeIdx : true;
        const tag = isCur ? 'c' : isSung ? 's' : 'i';
        if (el.dataset.rs2 !== tag) {
          el.dataset.rs2 = tag;
          const sc = isCur && !calm ? 1.14 : 1;
          if (isHero) {
            el.style.backgroundColor = isCur ? '#FAF5E8' : '#162347';
            el.style.color = isCur ? '#162347' : '#F2EAD8';
            el.style.borderColor = isCur ? '#162347' : '#FAF5E8';
          } else {
            el.style.backgroundColor = isCur ? '#162347' : '#FAF5E8';
            el.style.color = isCur ? '#F2EAD8' : '#162347';
          }
          el.style.opacity = !hasTimed || isSung || isCur ? '1' : '0.72';
          el.style.transform = `translate3d(0, ${(t.oy + (isCur && !calm ? -6 : 0)).toFixed(1)}px, 0) rotate(${t.rot.toFixed(1)}deg) scale(${sc})`;
        }
      });

      const bass = snap.pulse.analysisAvailable ? snap.pulse.bass : 0;
      if (!calm && snap.isPlaying && bass > 0.56 && bass - lastBassRef.current > 0.13) {
        punchRef.current = Math.min(1, punchRef.current + bass * 0.9);
      }
      lastBassRef.current = bass;
      punchRef.current *= Math.pow(0.018, dt);

      if (bandRef.current) {
        const ang = -7 + (calm ? 0 : Math.sin(snap.clockTimeMs * 0.002) * 1.4 - punchRef.current * 2.4);
        const sy = 1 + (calm ? 0 : punchRef.current * 0.12 + bass * 0.05);
        bandRef.current.style.transform = `translateY(-50%) rotate(${ang.toFixed(2)}deg) scaleY(${sy.toFixed(3)})`;
      }
      if (rigRef.current && !calm && punchRef.current > 0.04) {
        rigRef.current.style.transform = `translate3d(${((Math.random() - 0.5) * 9 * punchRef.current).toFixed(1)}px, ${((Math.random() - 0.5) * 6 * punchRef.current).toFixed(1)}px, 0)`;
      } else if (rigRef.current?.style.transform) rigRef.current.style.transform = '';

      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      // Bold drifting confetti/ink flecks across the paper wall
      for (const f of flakesRef.current) {
        if (snap.isPlaying) {
          f.y += f.vy * dt * (1 + bass * 1.6);
          f.rot += dt * 1.4;
        }
        if (f.y > h + 24) { f.y = -20; f.x = Math.random() * w; }
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.fillStyle = f.red ? 'rgba(255,59,47,0.52)' : 'rgba(22,35,71,0.34)';
        ctx.fillRect(-f.s * 0.5, -f.s * 0.3, f.s, f.s * 0.6);
        ctx.restore();
      }

      // Layered wide dual-drum brayer ribbons + bold hanko chop stamps
      for (let i = ribbonsRef.current.length - 1; i >= 0; i--) {
        const m = ribbonsRef.current[i];
        m.life += dt * 0.45;
        if (m.life >= m.maxLife) { ribbonsRef.current.splice(i, 1); continue; }
        const a = Math.max(0, 1 - m.life / m.maxLife);
        ctx.save();
        ctx.globalAlpha = a * 0.78;
        ctx.fillStyle = m.color;
        ctx.translate(m.x, m.y);
        if (m.stamp) {
          ctx.rotate(-0.14);
          ctx.strokeStyle = '#FAF5E8';
          ctx.lineWidth = 4;
          ctx.fillRect(-26, -26, 52, 52);
          ctx.strokeRect(-26, -26, 52, 52);
          ctx.fillStyle = '#FAF5E8';
          ctx.font = '900 28px serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(m.stamp, 0, 2);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, m.r * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    },
  });

  return (
    <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={onUp} className={styles.stage} data-world="riso">
      <div className={styles.halftoneWash} aria-hidden="true" />

      {/* Giant centered spinning halftone album disc! */}
      <div className={styles.giantDisc} aria-hidden="true">
        <div className={calm ? 'w-full h-full' : styles.discSpin}>
          <canvas ref={discCanvasRef} width={320} height={320} className={`w-full h-full ${halftoneOk ? 'opacity-100' : 'opacity-0'}`} />
          {!halftoneOk && track.albumArt && (
            <img src={track.albumArt} alt="" className="w-full h-full object-cover" style={{ filter: 'grayscale(1) contrast(1.8) sepia(0.5) hue-rotate(190deg) saturate(2.5)' }} />
          )}
        </div>
      </div>

      {/* Roaring full-bleed diagonal vermillion press ribbon */}
      <div ref={bandRef} className={styles.diagonalBand} aria-hidden="true" />

      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />

      {/* Towering vertical magazine edge walls */}
      <div className={styles.verticalLeft} aria-hidden="true">{heroWord} · {heroWord} · {heroWord}</div>
      <div className={styles.verticalRight} aria-hidden="true">東京印刷 · RISOGRAPH · {track.title || 'PRESS'}</div>

      {/* Center poster stage */}
      <div ref={rigRef} className={styles.stageCenter}>
        <div className={styles.metaBanner}>
          <span>TOKYO 2-INK PRESS</span>
          <span className="text-[#FF3B2F]">●</span>
          <span>{track.title || 'UNTITLED'}</span>
          <span>{formatAtlasTime(durationMs)}</span>
        </div>

        {prevLine?.text && <div className={styles.prevBar}>{prevLine.text}</div>}

        <div className={styles.wordRow} style={{ fontSize: fontSizeClamp }}>
          {displayWords.map((w, i) => {
            const t = tilts[i];
            const isHero = i === heroIndex;
            return (
              <span
                key={`${activeLineIndex}-${i}-${w}`}
                ref={(el) => { wordRefs.current[i] = el; }}
                className={`${styles.word} ${isHero ? styles.wordHero : styles.wordPlain}`}
                style={{
                  fontFamily: isHero
                    ? '"Bowlby One SC", "Archivo", Impact, sans-serif'
                    : t?.serif
                      ? '"Playfair Display", Georgia, serif'
                      : '"Archivo", "Arial Black", sans-serif',
                  fontStyle: t?.serif && !isHero ? 'italic' : 'normal',
                  fontWeight: isHero ? 400 : 900,
                }}
              >
                {w}
              </span>
            );
          })}
        </div>

        {nextLine?.text && <div className={styles.nextBar}>{nextLine.text}</div>}
      </div>

      {/* Twin spinning ink-drum wheels bottom-right */}
      <div className={styles.drumCluster} aria-hidden="true">
        <svg viewBox="0 0 60 60" className={styles.drumWheel}>
          <circle cx="30" cy="30" r="26" fill="#162347" stroke="#F2EAD8" strokeWidth="3" />
          <circle cx="30" cy="14" r="5" fill="#F2EAD8" />
          <circle cx="30" cy="46" r="5" fill="#F2EAD8" />
          <circle cx="14" cy="30" r="5" fill="#F2EAD8" />
          <circle cx="46" cy="30" r="5" fill="#F2EAD8" />
          <circle cx="30" cy="30" r="6" fill="#FF3B2F" />
        </svg>
        <svg viewBox="0 0 60 60" className={styles.drumWheel} style={{ animationDirection: 'reverse' }}>
          <circle cx="30" cy="30" r="26" fill="#FF3B2F" stroke="#162347" strokeWidth="3" />
          <rect x="25" y="10" width="10" height="40" fill="#FAF5E8" />
          <rect x="10" y="25" width="40" height="10" fill="#FAF5E8" />
          <circle cx="30" cy="30" r="7" fill="#162347" />
        </svg>
      </div>
    </div>
  );
}
