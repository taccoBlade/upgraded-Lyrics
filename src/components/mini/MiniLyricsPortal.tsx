'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Play, Pause, SkipBack, SkipForward } from 'lucide-react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { getSharedFrameBus } from '@/engine/runtime';
import { getSharedSoundCore } from '@/engine/sound/SoundCore';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';

function formatClockMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const MINI_WINDOW_CSS = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #040509;
    color: #ffffff;
    font-family: "Inter", "Space Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  @keyframes gkMiniSpin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  @keyframes gkMiniEq {
    0%, 100% { transform: scaleY(0.32); }
    50% { transform: scaleY(1); }
  }
  .gk-mini-root {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 13px 16px 15px;
    background: #040509;
    overflow: hidden;
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.18),
      inset 0 0 42px var(--gk-glow, rgba(56, 189, 248, 0.24));
  }
  .gk-mini-backdrop {
    position: absolute;
    inset: -24%;
    background-size: cover;
    background-position: center;
    filter: blur(36px) saturate(1.85) brightness(0.42);
    transform: scale(calc(1.06 + var(--gk-pulse, 0) * 0.08));
    transition: transform 0.14s ease-out;
    pointer-events: none;
    z-index: 0;
  }
  .gk-mini-vignette {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(circle at 18% 12%, var(--gk-glow, rgba(56, 189, 248, 0.28)), transparent 54%),
      radial-gradient(circle at 88% 85%, color-mix(in srgb, var(--gk-accent, #38bdf8) 26%, transparent), transparent 56%),
      linear-gradient(180deg, rgba(4,5,9,0.52) 0%, rgba(4,5,9,0.68) 60%, rgba(3,4,8,0.92) 100%);
    pointer-events: none;
    z-index: 1;
  }
  .gk-mini-spectrum {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    height: 54%;
    opacity: 0.78;
    pointer-events: none;
    z-index: 1;
  }
  .gk-mini-header {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    z-index: 3;
  }
  .gk-mini-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .gk-mini-art-wrap {
    position: relative;
    width: 40px;
    height: 40px;
    border-radius: 10px;
    flex-shrink: 0;
    padding: 1.5px;
    background: linear-gradient(135deg, rgba(255,255,255,0.45), var(--gk-accent, #38bdf8), rgba(255,255,255,0.08));
    box-shadow: 0 8px 22px -4px var(--gk-glow, rgba(56, 189, 248, 0.45));
  }
  .gk-mini-art {
    width: 100%;
    height: 100%;
    border-radius: 8.5px;
    object-fit: cover;
    display: block;
    background: #0b0d14;
  }
  .gk-mini-eq-badge {
    position: absolute;
    right: -3px;
    bottom: -3px;
    height: 14px;
    padding: 0 4px;
    border-radius: 999px;
    background: rgba(5, 7, 12, 0.92);
    border: 1px solid rgba(255,255,255,0.22);
    display: flex;
    align-items: center;
    gap: 1.5px;
  }
  .gk-mini-eq-bar {
    width: 2px;
    height: 7px;
    border-radius: 1px;
    background: var(--gk-accent, #38bdf8);
    transform-origin: bottom;
    animation: gkMiniEq 0.75s ease-in-out infinite;
  }
  .gk-mini-eq-bar:nth-child(2) { animation-delay: 0.16s; height: 9px; }
  .gk-mini-eq-bar:nth-child(3) { animation-delay: 0.34s; height: 6px; }
  .gk-mini-root[data-playing="false"] .gk-mini-eq-bar {
    animation: none;
    transform: scaleY(0.35);
    opacity: 0.45;
  }
  .gk-mini-titles {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .gk-mini-title-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .gk-mini-title {
    font-size: 12.5px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: rgba(255,255,255,0.97);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-shadow: 0 1px 8px rgba(0,0,0,0.65);
  }
  .gk-mini-artist {
    font-size: 9.5px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgba(255,255,255,0.62);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .gk-mini-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  .gk-mini-time {
    font-size: 10px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-variant-numeric: tabular-nums;
    color: rgba(255,255,255,0.64);
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 999px;
    padding: 3px 8px;
    backdrop-filter: blur(10px);
  }
  .gk-mini-controls {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 3px;
    border-radius: 999px;
    background: rgba(10, 12, 18, 0.56);
    border: 1px solid rgba(255, 255, 255, 0.14);
    backdrop-filter: blur(16px);
    opacity: 0.84;
    transition: opacity 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
  }
  .gk-mini-root:hover .gk-mini-controls {
    opacity: 1;
    border-color: rgba(255, 255, 255, 0.28);
  }
  .gk-btn {
    width: 26px;
    height: 26px;
    border-radius: 999px;
    border: 1px solid transparent;
    background: transparent;
    color: rgba(255,255,255,0.86);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: transform 0.15s cubic-bezier(0.22, 1, 0.36, 1), background 0.15s ease, color 0.15s ease;
  }
  .gk-btn:hover { background: rgba(255,255,255,0.14); color: #ffffff; transform: scale(1.08); }
  .gk-btn:active { transform: scale(0.94); }
  .gk-btn-play {
    background: #ffffff;
    color: #050608;
    box-shadow: 0 0 16px var(--gk-glow, rgba(56, 189, 248, 0.45));
  }
  .gk-btn-play:hover { background: #ffffff; color: #050608; transform: scale(1.1); }
  .gk-mini-lyrics {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    z-index: 3;
    padding: 6px 2px;
  }
  .gk-mini-prev {
    font-size: 11px;
    font-weight: 500;
    color: rgba(255,255,255,0.28);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    letter-spacing: -0.01em;
  }
  .gk-mini-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.28em;
    font-size: clamp(18px, 4.3vw, 22px);
    line-height: 1.22;
    font-weight: 800;
    letter-spacing: -0.028em;
  }
  .gk-word {
    color: rgba(255,255,255,0.34);
    transition:
      color 0.14s ease,
      transform 0.2s cubic-bezier(0.22, 1, 0.36, 1),
      text-shadow 0.18s ease,
      filter 0.18s ease;
    display: inline-block;
    transform-origin: bottom center;
  }
  .gk-word[data-sung="true"] {
    color: rgba(255,255,255,0.88);
  }
  .gk-word[data-active="true"] {
    color: #ffffff;
    transform: translateY(-2px) scale(1.07);
    text-shadow:
      0 0 18px var(--gk-accent, rgba(56, 189, 248, 0.92)),
      0 0 34px var(--gk-glow, rgba(79, 70, 229, 0.7));
  }
  .gk-mini-next {
    font-size: 11.5px;
    font-weight: 550;
    color: rgba(255,255,255,0.46);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    letter-spacing: -0.01em;
  }
  .gk-mini-progress-track {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 6px;
    cursor: pointer;
    z-index: 4;
    display: flex;
    align-items: flex-end;
  }
  .gk-mini-progress-rail {
    width: 100%;
    height: 2.5px;
    background: rgba(255,255,255,0.12);
    transition: height 0.16s ease;
    overflow: hidden;
  }
  .gk-mini-progress-track:hover .gk-mini-progress-rail {
    height: 4.5px;
  }
  .gk-mini-progress-fill {
    height: 100%;
    width: 0%;
    background: linear-gradient(90deg, var(--gk-accent, #38bdf8), #f8fafc);
    box-shadow: 0 0 12px var(--gk-accent, #38bdf8);
    transition: width 0.08s linear;
  }
`;

export function MiniLyricsPortal({ container }: { container: HTMLElement | null }) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const mode = usePlayerStore((s) => s.mode);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);

  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const prevLine = activeLineIndex - 1 >= 0 && activeLineIndex - 1 < lyrics.length ? lyrics[activeLineIndex - 1] : null;
  const activeLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const nextLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;

  const lineWords = useMemo(() => {
    if (!activeLine) return [];
    return computeLineWordTimings(activeLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [activeLine, nextLine, currentTrack.durationMs]);

  const accentHex = currentTrack.palette?.[3] || '#38BDF8';
  const glowHex = currentTrack.palette?.[2] || '#4F46E5';

  useEffect(() => {
    if (!container) return;
    let smoothLevel = 0;

    return getSharedFrameBus().subscribe((snap) => {
      const nextIdx = resolveWordSyncState(lineWords, snap.timeMs + syncOffsetMs).activeWordIndex;
      setActiveWordIndex((prev) => (prev !== nextIdx ? nextIdx : prev));

      const dur = Math.max(1, usePlayerStore.getState().durationMs || currentTrack.durationMs || 1);
      if (progressRef.current) {
        const pct = Math.max(0, Math.min(100, (snap.timeMs / dur) * 100));
        progressRef.current.style.width = `${pct.toFixed(2)}%`;
      }
      if (timeRef.current) {
        timeRef.current.textContent = `${formatClockMs(snap.timeMs)} / ${formatClockMs(dur)}`;
      }
      if (rootRef.current) {
        const bass = snap.pulse.bass ?? 0;
        smoothLevel += (bass - smoothLevel) * 0.25;
        rootRef.current.style.setProperty('--gk-pulse', smoothLevel.toFixed(2));
      }

      const cvs = canvasRef.current;
      if (cvs) {
        const rectW = Math.max(120, Math.round(cvs.clientWidth || 460));
        const rectH = Math.max(40, Math.round(cvs.clientHeight || 110));
        if (cvs.width !== rectW || cvs.height !== rectH) {
          cvs.width = rectW;
          cvs.height = rectH;
        }
        const ctx = cvs.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, rectW, rectH);
          const core = getSharedSoundCore();
          const fft = core.getFrequencyData?.() as Uint8Array | undefined;
          const barCount = 34;
          const gap = 4;
          const barW = Math.max(2, (rectW - gap * (barCount - 1)) / barCount);
          const playingNow = usePlayerStore.getState().isPlaying;
          const tSec = snap.clockTimeMs / 1000;

          const grad = ctx.createLinearGradient(0, rectH, 0, rectH * 0.18);
          grad.addColorStop(0, `${glowHex}18`);
          grad.addColorStop(0.55, `${accentHex}52`);
          grad.addColorStop(1, '#ffffff99');
          ctx.fillStyle = grad;

          let peakEnv = 0;
          for (let i = 0; i < barCount; i++) {
            const symIdx = Math.abs(i - (barCount - 1) * 0.5) / ((barCount - 1) * 0.5);
            const bin = Math.min(110, Math.floor(symIdx * 64));
            const rawFft = fft && fft.length > bin ? fft[bin] / 255 : 0;
            peakEnv = Math.max(peakEnv, rawFft);

            const synthetic = playingNow
              ? (0.14 + 0.16 * (0.5 + 0.5 * Math.sin(tSec * 4.2 + i * 0.42)) + (snap.pulse.bass ?? 0) * 0.26) *
                (1 - symIdx * 0.48)
              : 0.04;
            const norm = Math.max(rawFft * (1 - symIdx * 0.25), rawFft > 0.02 ? rawFft : synthetic);
            const h = Math.max(3, Math.min(rectH * 0.86, norm * rectH * 0.88));
            const x = i * (barW + gap);
            const y = rectH - h;
            ctx.beginPath();
            ctx.roundRect(x, y, barW, h + 2, barW * 0.5);
            ctx.fill();
          }
        }
      }
    });
  }, [container, lineWords, syncOffsetMs, currentTrack.durationMs, accentHex, glowHex]);

  const handleTogglePlay = useCallback(() => {
    if (mode === 'spotify') {
      const playing = usePlayerStore.getState().isPlaying;
      useSpotifyStore.getState().executePlaybackCommand(playing ? 'pause' : 'play');
      setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 250);
    } else {
      togglePlay();
    }
  }, [mode, togglePlay]);

  const handlePrev = useCallback(() => {
    if (mode === 'spotify') {
      useSpotifyStore.getState().executePlaybackCommand('previous');
      setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 300);
    } else {
      prevTrack();
    }
  }, [mode, prevTrack]);

  const handleNext = useCallback(() => {
    if (mode === 'spotify') {
      useSpotifyStore.getState().executePlaybackCommand('next');
      setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 300);
    } else {
      nextTrack();
    }
  }, [mode, nextTrack]);

  const handleSeekBar = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const dur = Math.max(1000, usePlayerStore.getState().durationMs || currentTrack.durationMs || 1);
    const targetMs = Math.round(pct * dur);
    if (mode === 'spotify') {
      useSpotifyStore.getState().executePlaybackCommand('seek', { positionMs: targetMs });
    } else {
      usePlayerStore.getState().seekTo(targetMs);
    }
  }, [mode, currentTrack.durationMs]);

  if (!container) return null;

  return createPortal(
    <div
      ref={rootRef}
      className="gk-mini-root"
      data-playing={String(isPlaying)}
      style={
        {
          '--gk-accent': accentHex,
          '--gk-glow': `${glowHex}52`,
        } as React.CSSProperties
      }
    >
      {currentTrack.albumArt && (
        <div
          className="gk-mini-backdrop"
          style={{ backgroundImage: `url("${currentTrack.albumArt.replace(/"/g, '\\"')}")` }}
        />
      )}
      <div className="gk-mini-vignette" />
      <canvas ref={canvasRef} className="gk-mini-spectrum" aria-hidden="true" />

      <div className="gk-mini-header">
        <div className="gk-mini-meta">
          <div className="gk-mini-art-wrap">
            {currentTrack.albumArt ? (
              <img src={currentTrack.albumArt} alt="" className="gk-mini-art" />
            ) : (
              <div className="gk-mini-art" />
            )}
            <div className="gk-mini-eq-badge" aria-hidden="true">
              <span className="gk-mini-eq-bar" />
              <span className="gk-mini-eq-bar" />
              <span className="gk-mini-eq-bar" />
            </div>
          </div>
          <div className="gk-mini-titles">
            <div className="gk-mini-title-row">
              <span className="gk-mini-title">{currentTrack.title || 'GATEKEEP MINI'}</span>
            </div>
            <span className="gk-mini-artist">{currentTrack.artist || 'LIVE LYRICS'}</span>
          </div>
        </div>

        <div className="gk-mini-right">
          <span ref={timeRef} className="gk-mini-time">
            {`${formatClockMs(usePlayerStore.getState().currentTimeMs)} / ${formatClockMs(
              usePlayerStore.getState().durationMs || currentTrack.durationMs || 0
            )}`}
          </span>
          <div className="gk-mini-controls">
            <button type="button" className="gk-btn" onClick={handlePrev} title="Previous" aria-label="Previous track">
              <SkipBack size={12} />
            </button>
            <button
              type="button"
              className="gk-btn gk-btn-play"
              onClick={handleTogglePlay}
              title={isPlaying ? 'Pause' : 'Play'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
            </button>
            <button type="button" className="gk-btn" onClick={handleNext} title="Next" aria-label="Next track">
              <SkipForward size={12} />
            </button>
          </div>
        </div>
      </div>

      <div className="gk-mini-lyrics">
        {prevLine?.text && <p className="gk-mini-prev">{prevLine.text}</p>}
        {lineWords.length > 0 ? (
          <div className="gk-mini-line">
            {lineWords.map((w, idx) => (
              <span
                key={w.id}
                className="gk-word"
                data-active={idx === activeWordIndex}
                data-sung={activeWordIndex >= 0 && idx < activeWordIndex}
              >
                {w.text}
              </span>
            ))}
          </div>
        ) : (
          <div className="gk-mini-line">
            <span className="gk-word" data-sung="true">
              {currentTrack.title ? 'Waiting for vocals…' : 'Start playback for live lyrics'}
            </span>
          </div>
        )}
        {nextLine?.text && <p className="gk-mini-next">{nextLine.text}</p>}
      </div>

      <div
        className="gk-mini-progress-track"
        role="slider"
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={100}
        onClick={handleSeekBar}
      >
        <div className="gk-mini-progress-rail">
          <div ref={progressRef} className="gk-mini-progress-fill" />
        </div>
      </div>
    </div>,
    container
  );
}
