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
  ATLAS_WORLDS,
  ATLAS_WORLD_ORDER,
  buildAtlasWordStyle,
  createAtlasCanvasState,
  pickAtlasHeroWordIndex,
  renderAtlasAlbumPrint,
  renderAtlasCanvas,
  resolveAtlasWorld,
  seedAtlasAmbient,
  spawnAtlasInteractiveMark,
  stepAtlasCanvasState,
  triggerAtlasFlash,
  type AtlasWorldId,
} from './atlasModel';
import { useAtlasWorldStore } from './atlasWorldStore';
import {
  AtlasCornerMark,
  AtlasHeroDecoration,
  AtlasStampSeal,
  AtlasTicketStrip,
  AtlasTopSpecimen,
  AtlasWorldArtifact,
} from './AtlasSvgProps';
import styles from './AtlasTheme.module.css';

const TEXTURE_CLASS: Record<AtlasWorldId, string> = {
  riso: styles.texRiso,
  noir: styles.texNoir,
  blue: styles.texBlue,
  acid: styles.texAcid,
  dusk: styles.texDusk,
  kino: styles.texKino,
};

/**
 * ATLAS — Multi-world adaptive editorial visualizer.
 * One unified theme spanning six distinct strict 3-ink worlds:
 *   RISO (light Tokyo risograph) · NOIR (rain detective) · BLUE (cyanotype blueprint)
 *   ACID (brutalist volt rave) · DUSK (35mm golden analog) · KINO (widescreen cinema)
 *
 * Automatically chooses a world per song OR lets listeners switch worlds live.
 */
export function AtlasTheme({ lyrics: propLyrics, className = '' }: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const transition = useThemeTransition();
  const track = transition.displayedTrack || currentTrack;
  const lyrics = propLyrics || storeLyrics;

  const override = useAtlasWorldStore((s) => s.override);
  const setOverride = useAtlasWorldStore((s) => s.setOverride);
  const setActiveWorldStore = useAtlasWorldStore((s) => s.setActiveWorld);

  const autoWorld = useMemo(
    () =>
      resolveAtlasWorld({
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        vibeTag: track.vibeTag,
        palette: track.palette,
      }),
    [track.id, track.title, track.artist, track.album, track.vibeTag, track.palette]
  );

  const worldId: AtlasWorldId = override === 'auto' ? autoWorld : override;
  const spec = ATLAS_WORLDS[worldId];

  useEffect(() => {
    setActiveWorldStore(worldId);
  }, [worldId, setActiveWorldStore]);

  const prefersReducedMotion = useReducedMotion() ?? false;
  const lite = useLiteMode();
  const calm = prefersReducedMotion || lite;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const halftoneCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRigRef = useRef<HTMLDivElement | null>(null);
  const ghostWrapRef = useRef<HTMLDivElement | null>(null);
  const ghostAccentRef = useRef<HTMLSpanElement | null>(null);
  const printFrameRef = useRef<HTMLDivElement | null>(null);
  const wipeCurtainRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const canvasStateRef = useRef(createAtlasCanvasState(worldId));
  const sizeRef = useRef({ w: 1280, h: 720 });
  const lastBassRef = useRef(0);
  const shakeRef = useRef(0);
  const coolRef = useRef(0);
  const lastWorldRef = useRef<AtlasWorldId>(worldId);
  const lastFlowPhaseRef = useRef('idle');
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  const [halftoneReady, setHalftoneReady] = useState(false);
  const [artFailed, setArtFailed] = useState(false);
  const [heroActive, setHeroActive] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);

  const trackSeed = `${track.id || track.title || 'atlas'}|${track.artist || ''}`;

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
    return (track.title || spec.label).trim();
  }, [activeLine, lyrics.length, track.title, spec.label]);

  const activeWordsTimed = useMemo(() => {
    if (!activeLine) return [];
    const nextTime = lyrics[activeLineIndex + 1]?.timeMs;
    return computeLineWordTimings(activeLine, nextTime, durationMs);
  }, [activeLine, activeLineIndex, lyrics, durationMs]);

  const displayWords = useMemo(() => {
    if (activeWordsTimed.length > 0) return activeWordsTimed.map((w) => w.text);
    return activeText.split(/\s+/).filter(Boolean).slice(0, 12);
  }, [activeWordsTimed, activeText]);

  const heroIndex = useMemo(() => pickAtlasHeroWordIndex(displayWords), [displayWords]);
  const heroWord = displayWords[heroIndex] || track.title || spec.label;

  wordRefs.current.length = displayWords.length;

  const wordStyles = useMemo(
    () =>
      displayWords.map((word, idx) =>
        buildAtlasWordStyle(worldId, trackSeed, activeLineIndex, idx, displayWords.length, word, heroIndex)
      ),
    [worldId, displayWords, trackSeed, activeLineIndex, heroIndex]
  );

  const fontSizeClamp = useMemo(() => {
    const count = displayWords.length;
    const chars = displayWords.join(' ').length;
    if (count >= 10 || chars >= 48) return 'clamp(1.0rem, 2.3vw, 2.1rem)';
    if (count >= 7 || chars >= 32) return 'clamp(1.25rem, 3.0vw, 2.75rem)';
    if (count >= 4 || chars >= 18) return 'clamp(1.55rem, 3.9vw, 3.55rem)';
    return 'clamp(2.0rem, 5.4vw, 4.7rem)';
  }, [displayWords]);

  // Trigger sleek shutter wipe when switching worlds
  useEffect(() => {
    const { w, h } = sizeRef.current;
    seedAtlasAmbient(canvasStateRef.current, worldId, w, h, lite);
    canvasStateRef.current.marks = [];
    if (lastWorldRef.current !== worldId && !calm && wipeCurtainRef.current) {
      const el = wipeCurtainRef.current;
      el.style.backgroundColor = spec.wipeBg;
      el.animate(
        [
          { transform: 'translate3d(-115%, 0, 0) skewX(-6deg)', opacity: 0.92 },
          { transform: 'translate3d(0%, 0, 0) skewX(-6deg)', opacity: 0.96, offset: 0.45 },
          { transform: 'translate3d(115%, 0, 0) skewX(-6deg)', opacity: 0 },
        ],
        { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
    lastWorldRef.current = worldId;
    setHeroActive(false);
  }, [worldId, spec.wipeBg, calm, lite]);

  // Re-render real-time halftone album print whenever artwork OR world changes!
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
      if (renderAtlasAlbumPrint(halftoneCanvasRef.current, img, worldId, 5)) {
        setHalftoneReady(true);
      }
    };
    img.src = track.albumArt;
    return () => {
      cancelled = true;
      img.onload = null;
    };
  }, [track.albumArt, worldId]);

  // Resize canvas cleanly with DPR cap
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateSize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect?.width || window.innerWidth));
      const h = Math.max(1, Math.round(rect?.height || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 2);
      sizeRef.current = { w, h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (canvasStateRef.current.ambient.length === 0) {
          seedAtlasAmbient(canvasStateRef.current, worldId, w, h, lite);
        }
        renderAtlasCanvas(ctx, w, h, canvasStateRef.current);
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
  }, [lite, worldId]);

  // FLOW song transition curtain
  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const el = wipeCurtainRef.current;
      if (!el) return;
      if (frame.activeThemeId !== 'atlas' || calm || (frame.phase !== 'blending' && frame.phase !== 'departing')) {
        if (lastFlowPhaseRef.current === 'blending' || lastFlowPhaseRef.current === 'departing') {
          el.style.opacity = '0';
        }
        lastFlowPhaseRef.current = frame.phase;
        return;
      }
      el.style.backgroundColor = spec.wipeBg;
      if (frame.phase === 'blending') {
        const p = frame.blend;
        el.style.opacity = (Math.sin(p * Math.PI) * 0.92).toFixed(3);
        el.style.transform = `translate3d(${(p * 230 - 115).toFixed(1)}%, 0, 0) skewX(-6deg)`;
      } else {
        el.style.opacity = (frame.depart * 0.35).toFixed(3);
        el.style.transform = `translate3d(${(-115 + frame.depart * 18).toFixed(1)}%, 0, 0) skewX(-6deg)`;
      }
      lastFlowPhaseRef.current = frame.phase;
    });
  }, [calm, spec.wipeBg]);

  // Interactive world-native pointer canvas tool
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement)?.closest('button')) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      dragRef.current = { active: true, x, y };
      spawnAtlasInteractiveMark(canvasStateRef.current, x, y, 'stamp', { useInk: e.shiftKey });
      spawnAtlasInteractiveMark(canvasStateRef.current, x, y, 'ring');
    },
    []
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const dist = Math.hypot(x - dragRef.current.x, y - dragRef.current.y);
    if (dist < 10) return;
    spawnAtlasInteractiveMark(canvasStateRef.current, dragRef.current.x, dragRef.current.y, 'stroke', {
      x2: x,
      y2: y,
      r: Math.min(28, 12 + dist * 0.16),
      useInk: e.shiftKey,
    });
    dragRef.current.x = x;
    dragRef.current.y = y;
  }, []);

  const stopDrag = useCallback(() => {
    dragRef.current.active = false;
  }, []);

  // 60fps FrameBus loop
  useThemeLifecycle({
    onFrame(snap) {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const { w, h } = sizeRef.current;
      const dtSec = Math.min(0.05, Math.max(0.001, (snap.deltaTimeMs || 16.67) / 1000));
      const cState = canvasStateRef.current;

      if (snap.isPlaying !== isSpinning) setIsSpinning(snap.isPlaying);

      const hasTimed = activeWordsTimed.length > 0;
      const wordState = hasTimed ? resolveWordSyncState(activeWordsTimed, snap.timeMs) : null;
      const activeWordIdx = wordState ? wordState.activeWordIndex : -1;

      const shouldHero = hasTimed ? activeWordIdx >= heroIndex : false;
      if (shouldHero !== heroActive) setHeroActive(shouldHero);

      for (let i = 0; i < displayWords.length; i++) {
        const el = wordRefs.current[i];
        const st = wordStyles[i];
        if (!el || !st) continue;
        const isCurrent = hasTimed ? i === activeWordIdx : false;
        const isSung = hasTimed ? i < activeWordIdx : true;
        const tag = isCurrent ? 'cur' : isSung ? 'sung' : 'idle';
        if (el.dataset.atlasState !== tag) {
          el.dataset.atlasState = tag;
          const lift = isCurrent && !calm ? -4 : 0;
          const punch = isCurrent && !calm ? 1.07 : 1;
          if (st.kind === 'hero') {
            el.style.color = isCurrent || isSung ? spec.accent : spec.ink;
            el.style.textShadow = st.shadowX
              ? `${st.shadowX}px ${st.shadowY}px 0 ${spec.shadow}`
              : 'none';
          } else if (st.kind === 'ghost') {
            el.style.color = isCurrent ? spec.accent : spec.ink;
          } else {
            el.style.backgroundColor = isCurrent ? st.activeBg : st.bg;
            el.style.color = isCurrent ? st.activeFg : st.fg;
            el.style.boxShadow = st.shadowX ? `${st.shadowX}px ${st.shadowY}px 0 ${spec.shadow}` : 'none';
          }
          el.style.opacity = !hasTimed || isSung || isCurrent ? '1' : '0.68';
          el.style.transform = `translate3d(0, ${(st.offsetYPx + lift).toFixed(1)}px, 0) rotate(${st.rotationDeg.toFixed(2)}deg) scale(${punch.toFixed(3)})`;
        }
      }

      // Bass energy drives registration shift, subtle shake & world-native flash!
      const bass = snap.pulse.analysisAvailable ? snap.pulse.bass : 0;
      const delta = bass - lastBassRef.current;
      lastBassRef.current = bass;
      coolRef.current = Math.max(0, coolRef.current - dtSec);

      if (!calm && snap.isPlaying && bass > 0.6 && delta > 0.14 && coolRef.current <= 0) {
        coolRef.current = 0.36;
        shakeRef.current = Math.min(1, shakeRef.current + bass * 0.72);
        spawnAtlasInteractiveMark(cState, w * 0.42, h * 0.5, 'ring');
        if (bass > 0.72) triggerAtlasFlash(cState);
      }

      shakeRef.current *= Math.pow(0.015, dtSec);
      const slip = calm ? 3 : (worldId === 'blue' ? 2 : 5) + shakeRef.current * 12 + bass * 5;
      if (ghostAccentRef.current) {
        ghostAccentRef.current.style.transform = `translate3d(${slip.toFixed(1)}px, ${(slip * 0.55).toFixed(1)}px, 0)`;
      }
      if (ghostWrapRef.current && !calm) {
        const drift = Math.sin(snap.clockTimeMs * 0.00035) * 16;
        ghostWrapRef.current.style.transform = `translate3d(${drift.toFixed(1)}px, 0, 0) rotate(${worldId === 'blue' || worldId === 'kino' ? -1 : -5}deg)`;
      }
      if (cameraRigRef.current) {
        if (!calm && shakeRef.current > 0.03 && (worldId === 'acid' || worldId === 'noir' || worldId === 'kino')) {
          const m = shakeRef.current * (worldId === 'acid' ? 6 : 3);
          cameraRigRef.current.style.transform = `translate3d(${((Math.random() * 2 - 1) * m).toFixed(1)}px, ${((Math.random() * 2 - 1) * m).toFixed(1)}px, 0)`;
        } else if (cameraRigRef.current.style.transform) {
          cameraRigRef.current.style.transform = '';
        }
      }
      if (printFrameRef.current) {
        const tilt = (worldId === 'blue' || worldId === 'kino' ? 0 : 2.6) - (calm ? 0 : shakeRef.current * 1.6);
        printFrameRef.current.style.transform = `rotate(${tilt.toFixed(2)}deg)`;
      }

      stepAtlasCanvasState(cState, dtSec, w, h, snap.isPlaying);
      if (ctx) renderAtlasCanvas(ctx, w, h, cState, bass);
    },
    onDispose() {
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, sizeRef.current.w, sizeRef.current.h);
    },
  });

  return (
    <div
      ref={stageRef}
      data-theme="atlas"
      data-world={worldId}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
      onPointerLeave={stopDrag}
      className={`${styles.stage} ${className}`}
      style={{ backgroundColor: spec.ground, color: spec.ink }}
    >
      {/* Layer 1: World-native texture & grain */}
      <div className={`${styles.textureLayer} ${TEXTURE_CLASS[worldId]}`} aria-hidden="true" />
      <div className={styles.grain} aria-hidden="true" />

      {/* Layer 2: Giant misregistered background ghost keyword */}
      <div className={styles.ghostBackdrop} aria-hidden="true">
        <div ref={ghostWrapRef} className={styles.ghostWordWrap}>
          <span
            className={styles.ghostBase}
            style={{
              fontFamily: spec.heroFont,
              fontWeight: spec.heroWeight,
              fontStyle: spec.heroStyle,
              WebkitTextStroke: `2px ${spec.ink}22`,
            }}
          >
            {heroWord}
          </span>
          <span
            ref={ghostAccentRef}
            className={styles.ghostAccent}
            style={{
              fontFamily: spec.heroFont,
              fontWeight: spec.heroWeight,
              fontStyle: spec.heroStyle,
              WebkitTextStroke: `2.5px ${spec.accent}44`,
            }}
          >
            {heroWord}
          </span>
        </div>
      </div>

      {/* Layer 3: 60fps Canvas2D world atmosphere, interactive painting & beat flashes */}
      <canvas ref={canvasRef} className={styles.fxCanvas} aria-hidden="true" />

      {/* Curated 4-corner editorial marks & top specimen */}
      <AtlasCornerMark world={worldId} className="pointer-events-none fixed left-6 top-[78px] z-10 w-5 h-5 opacity-70" />
      <AtlasCornerMark world={worldId} className="pointer-events-none fixed right-6 top-[78px] z-10 w-5 h-5 opacity-70" />
      <AtlasTopSpecimen world={worldId} className="pointer-events-none hidden md:block fixed left-[68px] top-[82px] z-10" />

      {/* Left vertical colophon spine */}
      <div className={styles.verticalSpine} style={{ color: spec.inkMuted }}>
        <span>{spec.spineLabel} · </span>
        <span style={{ color: spec.accent }}>{spec.dragHint}</span>
      </div>

      {/* Single curated world artifact bottom-right */}
      <AtlasWorldArtifact
        world={worldId}
        spinClassName={calm || !isSpinning ? '' : styles.spinSlow}
        className="pointer-events-none hidden md:block fixed right-[46px] bottom-[108px] z-10 w-36 opacity-85"
      />

      {/* Layer 4: Safe 2-column editorial layout */}
      <div ref={cameraRigRef} className={styles.cameraRig}>
        <div className={styles.zineGrid}>
          {/* Lyric Stage */}
          <div className={styles.lyricColumn}>
            {prevLine?.text && (
              <div className={styles.prevStripWrap}>
                <span
                  className={styles.prevStripText}
                  style={{
                    fontFamily: spec.monoFont,
                    backgroundColor: spec.prevLineMode === 'redact' ? spec.ink : spec.isLight ? `${spec.ink}12` : 'rgba(0,0,0,0.5)',
                    color: spec.prevLineMode === 'redact' ? spec.ground : spec.inkMuted,
                    border: `1px solid ${spec.inkMuted}66`,
                    textDecoration: spec.prevLineMode === 'strike' ? 'line-through' : 'none',
                    textDecorationColor: spec.accent,
                    textDecorationThickness: '2.5px',
                  }}
                >
                  {spec.prevLineMode === 'bracket' ? `[ ${prevLine.text} ]` : prevLine.text}
                </span>
              </div>
            )}

            <div
              className="relative flex flex-wrap items-center justify-center md:justify-start gap-x-2.5 gap-y-3 sm:gap-x-3.5 sm:gap-y-4 max-w-full"
              style={{ fontSize: fontSizeClamp }}
            >
              {displayWords.map((word, idx) => {
                const st = wordStyles[idx];
                if (!st) return null;
                return (
                  <span
                    key={`${worldId}-${activeLineIndex}-${idx}-${word}`}
                    ref={(el) => { wordRefs.current[idx] = el; }}
                    className={`${styles.wordWrap} ${st.isHero ? styles.wordHero : styles.wordPaper}`}
                    style={{
                      fontFamily: st.fontFamily,
                      fontWeight: st.fontWeight,
                      fontStyle: st.fontStyle,
                      textTransform: st.textTransform,
                      backgroundColor: st.bg,
                      color: st.fg,
                      borderColor: st.kind === 'solid' ? st.borderColor : 'transparent',
                      clipPath: st.clipPath,
                      boxShadow: st.shadowX && st.kind !== 'hero' && st.kind !== 'ghost' ? `${st.shadowX}px ${st.shadowY}px 0 ${spec.shadow}` : 'none',
                      transform: `translate3d(0, ${st.offsetYPx.toFixed(1)}px, 0) rotate(${st.rotationDeg.toFixed(2)}deg)`,
                    }}
                  >
                    <span className="relative z-10 whitespace-pre-wrap">{word}</span>
                    {st.isHero && <AtlasHeroDecoration world={worldId} active={heroActive} />}
                  </span>
                );
              })}
            </div>

            {nextLine?.text && (
              <div
                className={styles.nextStrip}
                style={{
                  fontFamily: spec.monoFont,
                  backgroundColor: spec.surface,
                  color: spec.ink,
                  border: `1.5px solid ${spec.inkMuted}88`,
                }}
              >
                {nextLine.text}
              </div>
            )}
          </div>

          {/* Right Print Rail (Top on mobile) */}
          <div className={styles.railColumn}>
            <AtlasStampSeal
              world={worldId}
              className="pointer-events-none hidden md:block absolute -top-11 right-0 w-24 h-24 z-0 opacity-85"
              spinClassName={calm || !isSpinning ? '' : styles.spinSlow}
            />
            <div
              ref={printFrameRef}
              className={`${styles.printFrame} relative z-10`}
              style={{
                backgroundColor: worldId === 'blue' ? spec.surface : worldId === 'acid' ? spec.accent : spec.isLight ? spec.surface : '#EDE8DD',
                borderColor: worldId === 'blue' ? spec.accent : '#0A0A0C',
                boxShadow: `6px 6px 0 ${spec.shadow}, -3px -3px 0 ${spec.accent}`,
              }}
            >
              <div className={styles.printMedia} style={{ backgroundColor: spec.ground }}>
                <canvas
                  ref={halftoneCanvasRef}
                  width={220}
                  height={220}
                  className={`absolute inset-0 w-full h-full ${halftoneReady ? 'opacity-100' : 'opacity-0'}`}
                  aria-hidden="true"
                />
                {!halftoneReady && track.albumArt && !artFailed && (
                  <img
                    src={track.albumArt}
                    alt={track.title || 'Album cover'}
                    className={styles.printFallbackImg}
                    onError={() => setArtFailed(true)}
                    draggable={false}
                  />
                )}
                {(!track.albumArt || artFailed) && (
                  <div className="w-full h-full flex items-center justify-center font-mono text-[10px] tracking-[0.2em]" style={{ color: spec.accent }}>
                    NO ART
                  </div>
                )}
              </div>
            </div>

            <AtlasTicketStrip
              world={worldId}
              trackId={track.id}
              title={track.title}
              artist={track.artist}
              durationMs={durationMs}
              className={styles.ticketPaper}
            />
          </div>
        </div>
      </div>

      {/* Live World Selector Strip — AUTO matches every song OR lock any of the 6 worlds */}
      <nav
        aria-label="Atlas world switcher"
        className={styles.worldSwitcher}
        style={{
          backgroundColor: spec.isLight ? 'rgba(250, 245, 232, 0.92)' : 'rgba(8, 8, 10, 0.85)',
          borderColor: `${spec.inkMuted}88`,
          boxShadow: `4px 4px 0 ${spec.shadow}`,
        }}
      >
        {(['auto', ...ATLAS_WORLD_ORDER] as const).map((choice) => {
          const active = override === choice;
          const label = choice === 'auto' ? 'AUTO' : ATLAS_WORLDS[choice].shortLabel;
          return (
            <button
              key={choice}
              type="button"
              onClick={() => setOverride(choice)}
              className={styles.worldBtn}
              style={{
                backgroundColor: active ? spec.accent : 'transparent',
                color: active ? (worldId === 'riso' || worldId === 'kino' ? '#FAF6EE' : '#060706') : spec.inkMuted,
              }}
              aria-pressed={active}
            >
              {label}
            </button>
          );
        })}
      </nav>

      {/* World-switch / FLOW shutter wipe */}
      <div ref={wipeCurtainRef} className={styles.wipeCurtain} aria-hidden="true" />
    </div>
  );
}

export default AtlasTheme;
