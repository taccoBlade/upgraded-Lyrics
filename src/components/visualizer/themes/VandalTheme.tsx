'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useLiteMode } from '@/lib/lightGraphics';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import {
  subscribeFlowVisualFrame,
  useThemeTransition,
} from '../ThemeTransitionOrchestrator';
import type { VisualizerThemeProps } from './ThemeRegistry';
import {
  VANDAL_INK,
  buildCutoutWordStyle,
  createVandalInkState,
  pickHeroWordIndex,
  renderHalftoneAlbumPrint,
  renderVandalInkCanvas,
  spawnDryBrushSlash,
  spawnInkBlot,
  spawnSprayStrokeNode,
  spawnTearShards,
  stepVandalInkState,
  triggerNegSlice,
} from './vandalModel';
import {
  CassetteSchematic,
  ChromeSafetyPin,
  FilmStripProof,
  HeroMarkerCircle,
  RazorBarbedLine,
  RegistrationMark,
  UnapprovedSeal,
  WireGlobe,
  ZineBarcodeStrip,
} from './VandalSvgProps';
import styles from './VandalTheme.module.css';

const WALL_PLATE_SRC = '/themes/vandal/vandal-wall.jpg';

/**
 * VANDAL — Monochrome Xerox, Aged Bone & Weaponized Hot-Pink Pop-Punk Zine.
 *
 * Art direction:
 * - Strict 3-ink screenprint discipline (#0A0A0C black / #EDE8DD bone / #FF1683 hot pink).
 * - Safe 2-column layout grid so lyrics NEVER overlap album artwork or Gatekeep chrome.
 * - Real-time Canvas2D Ben-Day halftone album print with pink misregistration offset.
 * - Giant double-offset screenprint ghost keyword drifting behind the lyrics.
 * - Hero-word scale explosion, animated hot-pink marker circle & strikethrough on prior line.
 * - Drag anywhere on the wall to freehand spray-paint live pink/bone graffiti with wet drips.
 * - Bass-triggered diagonal xerox negative inversion tear slice.
 */
export function VandalTheme({
  lyrics: propLyrics,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const transition = useThemeTransition();
  const track = transition.displayedTrack || currentTrack;
  const lyrics = propLyrics || storeLyrics;

  const prefersReducedMotion = useReducedMotion() ?? false;
  const lite = useLiteMode();
  const calm = prefersReducedMotion || lite;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const halftoneCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRigRef = useRef<HTMLDivElement | null>(null);
  const ghostWrapRef = useRef<HTMLDivElement | null>(null);
  const ghostPinkRef = useRef<HTMLSpanElement | null>(null);
  const printFrameRef = useRef<HTMLDivElement | null>(null);
  const printPinkTintRef = useRef<HTMLDivElement | null>(null);
  const regReadoutRef = useRef<HTMLSpanElement | null>(null);
  const flowCurtainRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const underRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const vuRefs = useRef<Array<HTMLDivElement | null>>([]);

  const inkStateRef = useRef(createVandalInkState());
  const sizeRef = useRef({ w: 1280, h: 720, dpr: 1 });
  const lastWordRef = useRef({ line: -2, word: -2 });
  const lastBassRef = useRef(0);
  const shakeRef = useRef(0);
  const bassCoolRef = useRef(0);
  const lastTrackIdRef = useRef('');
  const lastFlowPhaseRef = useRef('idle');
  const drawingRef = useRef<{ active: boolean; x: number; y: number; color: string }>({
    active: false,
    x: 0,
    y: 0,
    color: VANDAL_INK.pink,
  });

  const [halftoneReady, setHalftoneReady] = useState(false);
  const [artFailed, setArtFailed] = useState(false);
  const [heroActive, setHeroActive] = useState(false);
  const [userMarks, setUserMarks] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);

  const trackSeed = `${track.id || track.title || 'vandal'}|${track.artist || ''}`;

  const activeLine =
    activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const prevLine = activeLineIndex > 0 ? lyrics[activeLineIndex - 1] : null;
  const nextLine =
    activeLineIndex >= 0 && activeLineIndex + 1 < lyrics.length
      ? lyrics[activeLineIndex + 1]
      : activeLineIndex === -1 && lyrics.length > 0
        ? lyrics[0]
        : null;

  const activeText = useMemo(() => {
    if (activeLine?.text?.trim()) return activeLine.text.trim();
    if (lyrics.length === 0) return (track.title || 'INSTRUMENTAL').trim();
    return (track.title || 'NO SIGNAL').trim();
  }, [activeLine, lyrics.length, track.title]);

  const activeWordsTimed = useMemo(() => {
    if (!activeLine) return [];
    const nextTime = lyrics[activeLineIndex + 1]?.timeMs;
    return computeLineWordTimings(activeLine, nextTime, durationMs);
  }, [activeLine, activeLineIndex, lyrics, durationMs]);

  const displayWords = useMemo(() => {
    if (activeWordsTimed.length > 0) return activeWordsTimed.map((w) => w.text);
    return activeText.split(/\s+/).filter(Boolean).slice(0, 12);
  }, [activeWordsTimed, activeText]);

  const heroIndex = useMemo(() => pickHeroWordIndex(displayWords), [displayWords]);
  const heroWord = displayWords[heroIndex] || track.title || 'LOUD';

  wordRefs.current.length = displayWords.length;
  underRefs.current.length = displayWords.length;

  const wordStyles = useMemo(
    () =>
      displayWords.map((word, idx) =>
        buildCutoutWordStyle(trackSeed, activeLineIndex, idx, displayWords.length, word, heroIndex)
      ),
    [displayWords, trackSeed, activeLineIndex, heroIndex]
  );

  const fontSizeClamp = useMemo(() => {
    const count = displayWords.length;
    const chars = displayWords.join(' ').length;
    if (count >= 10 || chars >= 48) return 'clamp(1.0rem, 2.3vw, 2.1rem)';
    if (count >= 7 || chars >= 32) return 'clamp(1.25rem, 3.0vw, 2.75rem)';
    if (count >= 4 || chars >= 18) return 'clamp(1.55rem, 3.9vw, 3.55rem)';
    return 'clamp(2.0rem, 5.4vw, 4.7rem)';
  }, [displayWords]);

  // Process active album cover into real-time Ben-Day halftone print!
  useEffect(() => {
    setHalftoneReady(false);
    setArtFailed(false);
    if (!track.albumArt || !halftoneCanvasRef.current) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled || !halftoneCanvasRef.current) return;
      const ok = renderHalftoneAlbumPrint(halftoneCanvasRef.current, img, 5);
      if (ok) setHalftoneReady(true);
    };
    img.src = track.albumArt;
    return () => {
      cancelled = true;
      img.onload = null;
    };
  }, [track.albumArt]);

  // Initial raw ink frame (strictly restrained: bone & hot-pink dry-brush slashes along edges!)
  const seedInitialInk = useCallback(
    (w: number, h: number) => {
      const s = inkStateRef.current;
      if (s.blots.length > 0 || s.slashes.length > 0) return;
      spawnDryBrushSlash(s, w * 0.04, h * 0.28, w * 0.34, h * 0.14, VANDAL_INK.pink, 14, 28);
      spawnDryBrushSlash(s, w * 0.62, h * 0.86, w * 0.94, h * 0.72, VANDAL_INK.bone, 12, 28);
      spawnInkBlot(s, w * 0.08, h * 0.76, VANDAL_INK.pink, {
        radius: 26,
        dripCount: lite ? 1 : 4,
        includeStamp: true,
        lifeSec: 28,
      });
      spawnInkBlot(s, w * 0.91, h * 0.24, VANDAL_INK.bone, {
        radius: 18,
        dripCount: 0,
        includeStamp: false,
        lifeSec: 28,
      });
    },
    [lite]
  );

  // Resize canvas cleanly with DPR cap
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateSize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect?.width || window.innerWidth));
      const h = Math.max(1, Math.round(rect?.height || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 2);
      sizeRef.current = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        seedInitialInk(w, h);
        renderVandalInkCanvas(ctx, w, h, inkStateRef.current);
      } else {
        seedInitialInk(w, h);
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    if (stageRef.current) ro.observe(stageRef.current);
    window.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [lite, seedInitialInk]);

  // Slash fresh ink across the wall on track change
  useEffect(() => {
    if (!track.id || lastTrackIdRef.current === track.id) return;
    lastTrackIdRef.current = track.id;
    lastWordRef.current = { line: -2, word: -2 };
    setHeroActive(false);
    const { w, h } = sizeRef.current;
    const s = inkStateRef.current;
    spawnDryBrushSlash(s, w * 0.06, h * 0.65, w * 0.44, h * 0.28, VANDAL_INK.pink, 18, 8);
    spawnInkBlot(s, w * 0.14, h * 0.34, VANDAL_INK.pink, {
      radius: 28,
      dripCount: calm ? 1 : 5,
      includeStamp: true,
    });
    if (!calm) {
      triggerNegSlice(s);
      spawnTearShards(s, w * 0.42, h * 0.48, 0.9, 52);
      shakeRef.current = Math.max(shakeRef.current, 0.72);
    }
  }, [track.id, calm]);

  // Diagonal jagged pink/bone/black tear curtain for FLOW transitions
  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const curtain = flowCurtainRef.current;
      if (!curtain) return;
      if (frame.activeThemeId !== 'vandal' || calm || (frame.phase !== 'blending' && frame.phase !== 'departing')) {
        if (curtain.style.opacity !== '0') curtain.style.opacity = '0';
        lastFlowPhaseRef.current = frame.phase;
        return;
      }
      if (frame.phase === 'blending') {
        const p = frame.blend;
        curtain.style.opacity = (Math.sin(p * Math.PI) * 0.96).toFixed(3);
        curtain.style.transform = `translate3d(${(p * 236 - 118).toFixed(1)}%, 0, 0) skewX(-8deg)`;
        if (lastFlowPhaseRef.current !== 'blending') {
          const { w, h } = sizeRef.current;
          triggerNegSlice(inkStateRef.current);
          spawnTearShards(inkStateRef.current, w * 0.45, h * 0.5, 1, 56);
        }
      } else {
        curtain.style.opacity = (frame.depart * 0.45).toFixed(3);
        curtain.style.transform = `translate3d(${(-118 + frame.depart * 18).toFixed(1)}%, 0, 0) skewX(-8deg)`;
      }
      lastFlowPhaseRef.current = frame.phase;
    });
  }, [calm]);

  // Freehand drag-to-spray graffiti & click-to-stencil!
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const color = e.shiftKey ? VANDAL_INK.bone : VANDAL_INK.pink;
      drawingRef.current = { active: true, x, y, color };
      spawnInkBlot(inkStateRef.current, x, y, color, {
        radius: 22 + Math.random() * 14,
        dripCount: lite ? 1 : 4,
        includeStamp: true,
        isUser: true,
        maxBlots: 30,
        maxDrips: 58,
        lifeSec: 36,
      });
      if (!calm) {
        spawnTearShards(inkStateRef.current, x, y, 0.55, 52);
        shakeRef.current = Math.max(shakeRef.current, 0.28);
      }
      setUserMarks((n) => n + 1);
    },
    [calm, lite]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!drawingRef.current.active) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const dist = Math.hypot(x - drawingRef.current.x, y - drawingRef.current.y);
      if (dist < 6) return;
      const steps = Math.min(6, Math.ceil(dist / 10));
      for (let i = 1; i <= steps; i++) {
        const ix = drawingRef.current.x + ((x - drawingRef.current.x) * i) / steps;
        const iy = drawingRef.current.y + ((y - drawingRef.current.y) * i) / steps;
        const radius = Math.max(12, Math.min(34, 24 - dist * 0.14));
        spawnSprayStrokeNode(
          inkStateRef.current,
          ix,
          iy,
          drawingRef.current.color,
          radius,
          !lite && i === steps
        );
      }
      drawingRef.current.x = x;
      drawingRef.current.y = y;
    },
    [lite]
  );

  const stopDrawing = useCallback(() => {
    drawingRef.current.active = false;
  }, []);

  // 60fps FrameBus loop — zero React churn!
  useThemeLifecycle({
    onFrame(snap) {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const { w, h } = sizeRef.current;
      const dtSec = Math.min(0.05, Math.max(0.001, (snap.deltaTimeMs || 16.67) / 1000));
      const iState = inkStateRef.current;

      const hasTimed = activeWordsTimed.length > 0;
      const wordState = hasTimed ? resolveWordSyncState(activeWordsTimed, snap.timeMs) : null;
      const activeWordIdx = wordState ? wordState.activeWordIndex : -1;
      const wordProgress = wordState ? wordState.wordProgress : 0;

      // Update hero marker circle state only when hero flips
      const shouldCircleHero = hasTimed ? activeWordIdx >= heroIndex : false;
      if (shouldCircleHero !== heroActive) setHeroActive(shouldCircleHero);

      // 1. Word-by-word punch, hero ink flip & marker underline sweep
      for (let i = 0; i < displayWords.length; i++) {
        const el = wordRefs.current[i];
        const under = underRefs.current[i];
        const st = wordStyles[i];
        if (!el || !st) continue;

        const isCurrent = hasTimed ? i === activeWordIdx : false;
        const isSung = hasTimed ? i < activeWordIdx : true;
        const tag = isCurrent ? 'cur' : isSung ? 'sung' : 'idle';

        if (el.dataset.vandalState !== tag) {
          el.dataset.vandalState = tag;
          const lift = isCurrent && !calm ? -5 : 0;
          const punch = isCurrent && !calm ? (st.isHero ? 1.07 : 1.08) : 1;

          if (st.kind === 'hero') {
            el.style.color = isCurrent || isSung ? VANDAL_INK.pink : VANDAL_INK.bone;
            el.style.textShadow = isCurrent
              ? '7px 7px 0 #0A0A0C, -3px -3px 0 #EDE8DD'
              : '5px 5px 0 #0A0A0C, -2px -2px 0 rgba(255,22,131,0.45)';
          } else if (st.kind === 'hollow') {
            el.style.webkitTextStroke = isCurrent
              ? `2.5px ${VANDAL_INK.pink}`
              : `2px ${VANDAL_INK.bone}`;
          } else {
            el.style.backgroundColor = isCurrent ? st.activeBg : st.bg;
            el.style.color = isCurrent ? st.activeFg : st.fg;
            el.style.boxShadow = `${Math.round(st.shadowX * (isCurrent ? 1.45 : 1))}px ${Math.round(st.shadowY * (isCurrent ? 1.45 : 1))}px 0 #0A0A0C`;
          }
          el.style.opacity = !hasTimed || isSung || isCurrent ? '1' : '0.72';
          el.style.zIndex = isCurrent || st.isHero ? '9' : '2';
          el.style.transform = `translate3d(0, ${(st.offsetYPx + lift).toFixed(1)}px, 0) rotate(${st.rotationDeg.toFixed(2)}deg) scale(${(st.scale * punch).toFixed(3)})`;
        }

        if (under) {
          const sx = isCurrent ? Math.max(0.22, wordProgress) : isSung && hasTimed && st.isHero ? 1 : 0;
          under.style.transform = `scaleX(${sx.toFixed(3)}) rotate(-1.4deg)`;
          under.style.opacity = sx > 0.02 ? '1' : '0';
        }
      }

      // Live pink ink flick & dry-brush slash when a NEW word activates!
      if (
        activeWordIdx >= 0 &&
        (lastWordRef.current.line !== activeLineIndex || lastWordRef.current.word !== activeWordIdx)
      ) {
        const lineChanged = lastWordRef.current.line !== activeLineIndex;
        lastWordRef.current = { line: activeLineIndex, word: activeWordIdx };
        const el = wordRefs.current[activeWordIdx];
        const st = wordStyles[activeWordIdx];
        if (el && st && !lite) {
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          const cy = r.top + r.height * 0.5;
          if (st.isHero) {
            spawnDryBrushSlash(
              iState,
              r.left - 34,
              r.bottom + 4,
              r.right + 44,
              r.bottom - 10,
              VANDAL_INK.pink,
              14,
              5.5
            );
            spawnInkBlot(iState, r.right + 6, r.bottom - 4, VANDAL_INK.pink, {
              radius: 20,
              dripCount: calm ? 0 : 4,
              lifeSec: 6.5,
            });
          } else if (lineChanged) {
            spawnInkBlot(iState, cx - r.width * 0.3, cy, VANDAL_INK.bone, {
              radius: 12,
              dripCount: 0,
              lifeSec: 4.5,
            });
          }
        }
      }

      // 2. Bass hits: misregistration slip, xerox negative inversion tear & micro shake!
      const bass = snap.pulse.analysisAvailable ? snap.pulse.bass : 0;
      const bassDelta = bass - lastBassRef.current;
      lastBassRef.current = bass;
      bassCoolRef.current = Math.max(0, bassCoolRef.current - dtSec);

      if (!calm && snap.isPlaying && bass > 0.6 && bassDelta > 0.14 && bassCoolRef.current <= 0) {
        bassCoolRef.current = 0.34;
        shakeRef.current = Math.min(1, shakeRef.current + bass * 0.78);
        spawnTearShards(iState, w * 0.38, h * 0.48, bass, 52);
        if (bass > 0.74) {
          triggerNegSlice(iState);
        }
      }

      shakeRef.current *= Math.pow(0.014, dtSec);
      const regShift = calm ? 4 : 6 + shakeRef.current * 14 + bass * 6;

      if (ghostPinkRef.current) {
        ghostPinkRef.current.style.transform = `translate3d(${regShift.toFixed(1)}px, ${(regShift * 0.6).toFixed(1)}px, 0)`;
      }
      if (ghostWrapRef.current && !calm) {
        const drift = Math.sin(snap.clockTimeMs * 0.0004) * 18;
        ghostWrapRef.current.style.transform = `translate3d(${drift.toFixed(1)}px, 0, 0) rotate(-7deg)`;
      }
      if (regReadoutRef.current) {
        regReadoutRef.current.textContent = `REG ±${Math.round(regShift)}PX`;
      }

      if (cameraRigRef.current) {
        if (!calm && shakeRef.current > 0.03) {
          const m = shakeRef.current * 6.5;
          cameraRigRef.current.style.transform = `translate3d(${((Math.random() * 2 - 1) * m).toFixed(1)}px, ${((Math.random() * 2 - 1) * m).toFixed(1)}px, 0)`;
        } else if (cameraRigRef.current.style.transform) {
          cameraRigRef.current.style.transform = '';
        }
      }

      // Halftone flyer pink duotone hit & tilt jitter
      if (printPinkTintRef.current) {
        printPinkTintRef.current.style.opacity = !calm ? (0.04 + bass * 0.36).toFixed(3) : '0.06';
      }
      if (printFrameRef.current) {
        const tilt = 3.2 - (calm ? 0 : shakeRef.current * 2.4);
        printFrameRef.current.style.transform = `rotate(${tilt.toFixed(2)}deg)`;
      }

      // Live cassette reel spin toggle + analog VU meter peak bars
      if (snap.isPlaying !== isSpinning) setIsSpinning(snap.isPlaying);
      if (vuRefs.current.length) {
        const levels = snap.pulse.analysisAvailable
          ? [
              snap.pulse.bass,
              (snap.pulse.bass + snap.pulse.mid) * 0.55,
              snap.pulse.mid,
              (snap.pulse.mid + snap.pulse.treble) * 0.55,
              snap.pulse.treble,
              snap.pulse.overall,
            ]
          : snap.isPlaying
            ? [0.35, 0.55, 0.42, 0.65, 0.38, 0.48].map((v, i) => v + Math.sin(snap.clockTimeMs * 0.008 + i) * 0.2)
            : [0.12, 0.12, 0.12, 0.12, 0.12, 0.12];
        vuRefs.current.forEach((bar, i) => {
          if (!bar) return;
          const clamped = Math.max(0.12, Math.min(1, levels[i] ?? 0.15));
          bar.style.transform = `scaleY(${clamped.toFixed(2)})`;
          bar.style.backgroundColor = clamped > 0.78 ? VANDAL_INK.pink : VANDAL_INK.bone;
        });
      }

      // 3. Step & render hard-edged ink Canvas2D layer
      stepVandalInkState(iState, dtSec, snap.isPlaying);
      if (ctx) {
        renderVandalInkCanvas(ctx, w, h, iState);
      }
    },
    onDispose() {
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, sizeRef.current.w, sizeRef.current.h);
    },
  });

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDrawing}
      onPointerCancel={stopDrawing}
      onPointerLeave={stopDrawing}
      data-theme="vandal"
      className={`${styles.stage} ${className}`}
    >
      {/* Layer 1: Raw monochrome xerox concrete wall + restrained hot-pink halftone edge bleed */}
      <img
        src={WALL_PLATE_SRC}
        alt=""
        aria-hidden="true"
        className={styles.wallPlate}
        draggable={false}
      />
      <div className={styles.halftoneBleed} aria-hidden="true" />
      <div className={styles.rollerLines} aria-hidden="true" />
      <div className={styles.xeroxGrain} aria-hidden="true" />
      <div className={styles.vignette} aria-hidden="true" />

      {/* Layer 2: Giant double-offset screenprint ghost keyword drifting behind lyrics */}
      <div className={styles.ghostBackdrop} aria-hidden="true">
        <div ref={ghostWrapRef} className={styles.ghostWordWrap}>
          <span className={styles.ghostWordBase}>{heroWord}</span>
          <span ref={ghostPinkRef} className={styles.ghostWordPink}>{heroWord}</span>
        </div>
      </div>

      {/* Layer 2B: Curated editorial zine anchors (balanced negative space, zero sticker clutter) */}
      <div className={styles.propFloatLayer} aria-hidden="true">
        {/* Top-left darkroom 35mm contact sheet proof */}
        <FilmStripProof className="hidden md:block absolute left-[6.5%] top-[94px] w-48 lg:w-52 -rotate-[2.5deg] opacity-75" />

        {/* Upper-right subtle wireframe globe bridging the sky toward the halftone print */}
        <WireGlobe
          className="hidden lg:block absolute right-[25%] top-[86px] w-24 h-24 opacity-60"
          spinClassName={calm || !isSpinning ? '' : styles.spinReverse}
        />

        {/* Bottom-left live audio-reactive analog VU peak meter */}
        <div className={`${styles.vuBox} hidden sm:block absolute left-[64px] bottom-[106px] -rotate-[1.5deg]`}>
          <div className="flex items-end gap-[4px] h-7">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                ref={(el) => { vuRefs.current[i] = el; }}
                className={styles.vuBar}
                style={{ height: '100%' }}
              />
            ))}
          </div>
          <div className="mt-1 flex justify-between gap-2 font-mono text-[7px] tracking-[0.18em] text-[#EDE8DD]/70">
            <span>VU</span>
            <span className="text-[#FF1683]">+3DB</span>
          </div>
        </div>

        {/* Bottom-right balanced cassette schematic paired with edge barbed wire */}
        <CassetteSchematic
          className="hidden md:block absolute right-[25%] bottom-[108px] w-36 rotate-[2deg] opacity-78"
          spinClassName={calm || !isSpinning ? '' : styles.spinReel}
        />
      </div>

      {/* Layer 3: Interactive Canvas2D dry-brush, hard-edged ink blots, drips, freehand spray & negative slice */}
      <canvas ref={canvasRef} className={styles.inkCanvas} aria-hidden="true" />

      {/* Editorial press registration crop marks (safe corners, zero logo collision!) */}
      <RegistrationMark className="pointer-events-none fixed left-6 top-[78px] z-10 w-5 h-5 text-[#EDE8DD]/45" />
      <RegistrationMark className="pointer-events-none fixed right-6 top-[78px] z-10 w-5 h-5 text-[#FF1683]/65" />
      <RegistrationMark className="pointer-events-none fixed left-6 bottom-[104px] z-10 w-5 h-5 text-[#FF1683]/55 hidden sm:block" />

      {/* Left Vertical Zine Spine */}
      <div className={styles.verticalSpine}>
        <span>PUNK PRESS · ISSUE 01 · </span>
        <span ref={regReadoutRef} className="text-[#FF1683]">REG ±6PX</span>
        <span> · {userMarks > 0 ? `TAGS ×${userMarks}` : 'DRAG TO SPRAY'}</span>
      </div>

      {/* Subtle barbed-wire hairline accent far right bottom edge */}
      <RazorBarbedLine className="pointer-events-none fixed right-[-20px] bottom-[98px] z-10 w-56 opacity-50 hidden md:block" />

      {/* Layer 4: Safe 2-column zine layout (zero overlap with artwork or playback dock!) */}
      <div ref={cameraRigRef} className={styles.cameraRig}>
        <div className={styles.zineGrid}>
          {/* LEFT: Brutalist Ransom-Note & Hero-Word Lyric Poster */}
          <div className={styles.lyricColumn}>
            {/* Previous line — crossed out with hot-pink marker strikethrough! */}
            {prevLine?.text && (
              <div className={styles.prevStripWrap}>
                <span className={styles.prevStripText}>
                  {prevLine.text}
                </span>
                <span className={styles.prevStrike} aria-hidden="true" />
              </div>
            )}

            {/* Active line — Bone/Black paper cutouts + Giant Hot-Pink Hero Word + Live Marker Circle */}
            <div
              className="relative flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-4 sm:gap-x-4 sm:gap-y-5 max-w-full"
              style={{ fontSize: fontSizeClamp }}
            >
              {displayWords.map((word, idx) => {
                const st = wordStyles[idx];
                if (!st) return null;
                const variantClass =
                  st.kind === 'hero'
                    ? styles.wordHero
                    : st.kind === 'hollow'
                      ? styles.wordHollow
                      : styles.wordPaper;
                return (
                  <span
                    key={`${activeLineIndex}-${idx}-${word}`}
                    ref={(el) => { wordRefs.current[idx] = el; }}
                    className={`${styles.wordWrap} ${variantClass}`}
                    style={{
                      fontFamily: st.fontFamily,
                      fontWeight: st.fontWeight,
                      fontStyle: st.fontStyle,
                      textTransform: st.textTransform,
                      backgroundColor: st.bg,
                      color: st.fg,
                      borderColor: st.borderColor,
                      clipPath: st.kind === 'bone' || st.kind === 'redacted' ? st.clipPath : undefined,
                      boxShadow:
                        st.kind === 'bone' || st.kind === 'redacted'
                          ? `${st.shadowX}px ${st.shadowY}px 0 #0A0A0C`
                          : undefined,
                      transform: `translate3d(0, ${st.offsetYPx.toFixed(1)}px, 0) rotate(${st.rotationDeg.toFixed(2)}deg) scale(${st.scale.toFixed(3)})`,
                    }}
                  >
                    {st.hasTapeTab && (
                      <span
                        aria-hidden="true"
                        className={styles.frostedTape}
                        style={{
                          top: -10,
                          left: '50%',
                          width: 44,
                          height: 12,
                          transform: `translateX(-50%) rotate(${st.tapeAngleDeg.toFixed(1)}deg)`,
                        }}
                      />
                    )}
                    <span className="relative z-10 whitespace-pre-wrap">{word}</span>
                    {st.isHero && (
                      <HeroMarkerCircle
                        active={heroActive}
                        className={styles.heroCircle}
                      />
                    )}
                    <span
                      ref={(el) => { underRefs.current[idx] = el; }}
                      aria-hidden="true"
                      className={styles.wordUnderline}
                    />
                  </span>
                );
              })}
            </div>

            {/* Next line bone-paper teaser strip */}
            {nextLine?.text && (
              <div className={styles.nextStrip}>
                {nextLine.text}
              </div>
            )}
          </div>

          {/* RIGHT (desktop) / TOP (mobile): Real-Time Ben-Day Halftone Bootleg Album Flyer */}
          <div className={styles.railColumn}>
            {/* Rotating rubber stamp behind print */}
            <UnapprovedSeal
              className="pointer-events-none hidden md:block absolute -top-11 right-0 w-24 h-24 z-0 opacity-85"
              spinClassName={calm ? '' : styles.spinSlow}
            />

            <div
              ref={printFrameRef}
              className={`${styles.printFrame} relative z-10`}
              style={{ transform: 'rotate(3.2deg)' }}
            >
              {/* Frosted masking tape corners */}
              <div className={`${styles.frostedTape} -top-2.5 -left-4 -rotate-[22deg] z-20`} />
              <div className={`${styles.frostedTape} -bottom-2 -right-4 -rotate-[16deg] z-20 w-14`} />
              {/* Monochrome chrome safety pin */}
              <div className="hidden md:block absolute -top-4 -right-6 z-30 rotate-[24deg] w-20">
                <ChromeSafetyPin className="w-full h-auto" />
              </div>

              <div className={styles.printMedia}>
                {/* Real-time Canvas2D halftone Ben-Day dot renderer (when CORS allows) */}
                <canvas
                  ref={halftoneCanvasRef}
                  width={220}
                  height={220}
                  className={`absolute inset-0 w-full h-full ${halftoneReady ? 'opacity-100' : 'opacity-0'}`}
                  aria-hidden="true"
                />
                {/* Graceful fallback: high-contrast xerox B&W + hot-pink misregistered duplicate */}
                {!halftoneReady && track.albumArt && !artFailed && (
                  <>
                    <img
                      src={track.albumArt}
                      alt={track.title || 'Album art'}
                      className={styles.printFallbackBw}
                      onError={() => setArtFailed(true)}
                      draggable={false}
                    />
                    <img
                      src={track.albumArt}
                      alt=""
                      aria-hidden="true"
                      className={styles.printFallbackPink}
                      draggable={false}
                    />
                  </>
                )}
                {(!track.albumArt || artFailed) && (
                  <div className="w-full h-full flex items-center justify-center bg-[#0A0A0C] text-[#FF1683] font-black text-xs tracking-[0.2em]">
                    NO ART
                  </div>
                )}
                <div ref={printPinkTintRef} className={styles.printPinkTint} />
              </div>
            </div>

            <div className={`${styles.barcodePaper} relative z-10`}>
              <ZineBarcodeStrip
                trackId={track.id}
                title={track.title}
                artist={track.artist}
                durationMs={durationMs}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Layer 5: Jagged black/pink/bone paper-tear transition curtain */}
      <div ref={flowCurtainRef} className={styles.flowCurtain} aria-hidden="true" />
    </div>
  );
}

export default VandalTheme;
