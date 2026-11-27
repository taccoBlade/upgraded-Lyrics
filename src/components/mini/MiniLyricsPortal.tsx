'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Play, Pause, SkipBack, SkipForward } from 'lucide-react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { getSharedFrameBus } from '@/engine/runtime';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';

export const MINI_WINDOW_CSS = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #040508;
    color: #ffffff;
    font-family: "Inter", "Space Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  .gk-mini-root {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 12px 16px 14px;
    background: radial-gradient(circle at 18% 12%, var(--gk-glow, rgba(56, 189, 248, 0.22)), transparent 58%), #040508;
    overflow: hidden;
  }
  .gk-mini-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    z-index: 2;
  }
  .gk-mini-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .gk-mini-art {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    object-fit: cover;
    border: 1px solid rgba(255,255,255,0.16);
    flex-shrink: 0;
  }
  .gk-mini-titles {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .gk-mini-title {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: rgba(255,255,255,0.92);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .gk-mini-artist {
    font-size: 9px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: rgba(255,255,255,0.48);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .gk-mini-controls {
    display: flex;
    align-items: center;
    gap: 4px;
    opacity: 0.28;
    transition: opacity 0.22s ease;
  }
  .gk-mini-root:hover .gk-mini-controls {
    opacity: 1;
  }
  .gk-btn {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    border: 1px solid rgba(255,255,255,0.12);
    background: rgba(255,255,255,0.06);
    color: rgba(255,255,255,0.88);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: transform 0.15s ease, background 0.15s ease;
  }
  .gk-btn:hover { background: rgba(255,255,255,0.16); transform: scale(1.06); }
  .gk-btn-play {
    background: #ffffff;
    color: #050608;
    border-color: #ffffff;
  }
  .gk-btn-play:hover { background: #e5e7eb; }
  .gk-mini-lyrics {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    z-index: 2;
    padding: 4px 0;
  }
  .gk-mini-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.28em;
    font-size: 17px;
    line-height: 1.28;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .gk-word {
    color: rgba(255,255,255,0.36);
    transition: color 0.14s ease, transform 0.16s ease, text-shadow 0.16s ease;
    display: inline-block;
  }
  .gk-word[data-sung="true"] {
    color: rgba(255,255,255,0.84);
  }
  .gk-word[data-active="true"] {
    color: #ffffff;
    transform: translateY(-1px) scale(1.04);
    text-shadow: 0 0 14px var(--gk-accent, rgba(255,255,255,0.6));
  }
  .gk-mini-next {
    font-size: 11px;
    font-weight: 500;
    color: rgba(255,255,255,0.34);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .gk-mini-progress-track {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: rgba(255,255,255,0.08);
  }
  .gk-mini-progress-fill {
    height: 100%;
    width: 0%;
    background: linear-gradient(90deg, var(--gk-accent, #38bdf8), #ffffff);
    transition: width 0.12s linear;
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
  const rootRef = useRef<HTMLDivElement | null>(null);

  const activeLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const nextLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;

  const lineWords = useMemo(() => {
    if (!activeLine) return [];
    return computeLineWordTimings(activeLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [activeLine, nextLine, currentTrack.durationMs]);

  useEffect(() => {
    if (!container) return;
    return getSharedFrameBus().subscribe((snap) => {
      const nextIdx = resolveWordSyncState(lineWords, snap.timeMs + syncOffsetMs).activeWordIndex;
      setActiveWordIndex((prev) => (prev !== nextIdx ? nextIdx : prev));

      if (progressRef.current) {
        const dur = Math.max(1, usePlayerStore.getState().durationMs || currentTrack.durationMs || 1);
        const pct = Math.max(0, Math.min(100, (snap.timeMs / dur) * 100));
        progressRef.current.style.width = `${pct.toFixed(2)}%`;
      }
      if (rootRef.current) {
        const bass = snap.pulse.bass ?? 0;
        rootRef.current.style.setProperty('--gk-pulse', bass.toFixed(2));
      }
    });
  }, [container, lineWords, syncOffsetMs, currentTrack.durationMs]);

  if (!container) return null;

  const accentHex = currentTrack.palette?.[3] || '#38BDF8';
  const glowHex = currentTrack.palette?.[2] || '#4F46E5';

  const handleTogglePlay = () => {
    if (mode === 'spotify') {
      const playing = usePlayerStore.getState().isPlaying;
      useSpotifyStore.getState().executePlaybackCommand(playing ? 'pause' : 'play');
      setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 250);
    } else {
      togglePlay();
    }
  };

  const handlePrev = () => {
    if (mode === 'spotify') {
      useSpotifyStore.getState().executePlaybackCommand('previous');
      setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 300);
    } else {
      prevTrack();
    }
  };

  const handleNext = () => {
    if (mode === 'spotify') {
      useSpotifyStore.getState().executePlaybackCommand('next');
      setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 300);
    } else {
      nextTrack();
    }
  };

  return createPortal(
    <div
      ref={rootRef}
      className="gk-mini-root"
      style={
        {
          '--gk-accent': accentHex,
          '--gk-glow': `${glowHex}38`,
        } as React.CSSProperties
      }
    >
      <div className="gk-mini-header">
        <div className="gk-mini-meta">
          {currentTrack.albumArt && (
            <img src={currentTrack.albumArt} alt="" className="gk-mini-art" />
          )}
          <div className="gk-mini-titles">
            <span className="gk-mini-title">{currentTrack.title || 'GATEKEEP MINI'}</span>
            <span className="gk-mini-artist">{currentTrack.artist || 'LIVE LYRICS'}</span>
          </div>
        </div>

        <div className="gk-mini-controls">
          <button type="button" className="gk-btn" onClick={handlePrev} title="Previous">
            <SkipBack size={11} />
          </button>
          <button type="button" className="gk-btn gk-btn-play" onClick={handleTogglePlay} title={isPlaying ? 'Pause' : 'Play'}>
            {isPlaying ? <Pause size={11} /> : <Play size={11} />}
          </button>
          <button type="button" className="gk-btn" onClick={handleNext} title="Next">
            <SkipForward size={11} />
          </button>
        </div>
      </div>

      <div className="gk-mini-lyrics">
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

      <div className="gk-mini-progress-track">
        <div ref={progressRef} className="gk-mini-progress-fill" />
      </div>
    </div>,
    container
  );
}
