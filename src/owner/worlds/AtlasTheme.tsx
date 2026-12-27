'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useLiteMode } from '@/lib/lightGraphics';
import { computeLineWordTimings } from '@/lib/wordSyncEngine';
import type { LyricLine } from '@/lib/lrclib';
import { subscribeFlowVisualFrame, useThemeTransition } from '@/components/visualizer/ThemeTransitionOrchestrator';
import {
  ATLAS_WORLDS,
  ATLAS_WORLD_ORDER,
  pickAtlasHeroWordIndex,
  resolveAtlasWorld,
  type AtlasWorldId,
} from './atlasModel';
import { useAtlasWorldStore } from './atlasWorldStore';
import { RisoWorld } from './worlds/RisoWorld';
import { NoirWorld } from './worlds/NoirWorld';
import { BlueWorld } from './worlds/BlueWorld';
import { AcidWorld } from './worlds/AcidWorld';
import { DuskWorld } from './worlds/DuskWorld';
import { KinoWorld } from './worlds/KinoWorld';
import styles from './AtlasTheme.module.css';

interface AtlasProps {
  lyrics?: LyricLine[];
  className?: string;
}

/**
 * WORLDS (owner-only id: 'worlds') — Dispatcher for 6 completely bespoke, VANDAL-caliber worlds:
 *   RISO (Tokyo dual-drum risograph) · NOIR (3 AM detective dossier + rain)
 *   BLUE (Cyanotype CAD blueprint) · ACID (Berlin CRT oscilloscope rave)
 *   DUSK (35mm Kodak analog film) · KINO (2.39:1 widescreen cinema)
 */
export function AtlasTheme({ lyrics: propLyrics, className = '' }: AtlasProps) {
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

  const wipeRef = useRef<HTMLDivElement | null>(null);
  const lastWorldRef = useRef<AtlasWorldId>(worldId);
  const lastFlowPhaseRef = useRef('idle');

  const trackSeed = `${track.id || track.title || 'worlds'}|${track.artist || ''}`;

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

  const fontSizeClamp = useMemo(() => {
    const count = displayWords.length;
    const chars = displayWords.join(' ').length;
    if (count >= 10 || chars >= 48) return 'clamp(1.0rem, 2.3vw, 2.1rem)';
    if (count >= 7 || chars >= 32) return 'clamp(1.25rem, 3.0vw, 2.75rem)';
    if (count >= 4 || chars >= 18) return 'clamp(1.55rem, 3.9vw, 3.55rem)';
    return 'clamp(2.0rem, 5.4vw, 4.7rem)';
  }, [displayWords]);

  useEffect(() => {
    if (lastWorldRef.current !== worldId && !calm && wipeRef.current) {
      const el = wipeRef.current;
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
  }, [worldId, spec.wipeBg, calm]);

  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const el = wipeRef.current;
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

  const shared = {
    track,
    lyrics,
    activeLineIndex,
    activeLine,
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
  };

  return (
    <div className={className} data-theme="atlas" data-world={worldId}>
      {worldId === 'riso' && <RisoWorld {...shared} />}
      {worldId === 'noir' && <NoirWorld {...shared} />}
      {worldId === 'blue' && <BlueWorld {...shared} />}
      {worldId === 'acid' && <AcidWorld {...shared} />}
      {worldId === 'dusk' && <DuskWorld {...shared} />}
      {worldId === 'kino' && <KinoWorld {...shared} />}

      {/* Live World Selector Strip */}
      <nav
        aria-label="Worlds theme switcher"
        className={styles.worldSwitcher}
        style={{
          backgroundColor: spec.isLight ? 'rgba(250, 245, 232, 0.94)' : 'rgba(8, 8, 10, 0.88)',
          borderColor: `${spec.inkMuted}99`,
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

      <div ref={wipeRef} className={styles.wipeCurtain} aria-hidden="true" />
    </div>
  );
}

export default AtlasTheme;
