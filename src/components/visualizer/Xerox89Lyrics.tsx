'use client';

import React, { useMemo, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import type { LyricLine } from '@/lib/lrclib';
import { getDailyVariation } from '@/engine/director';
import { useHiddenWorld } from '@/hooks/useHiddenWorld';
import { smoothstep, easeInOutSine } from '@/engine/hiddenWorlds';
import { FlowArtworkMorph } from './flow/FlowArtworkMorph';
import { useThemeTransition } from './ThemeTransitionOrchestrator';
import styles from './Xerox89Lyrics.module.css';

export interface Xerox89LyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
}

export function Xerox89Lyrics({ className = '', customLyrics }: Xerox89LyricsProps) {
  const storeLyrics = usePlayerStore((state) => state.lyrics);
  const index = usePlayerStore((state) => state.activeLineIndex);
  const duration = usePlayerStore((state) => state.currentTrack.durationMs);
  const track = usePlayerStore((state) => state.currentTrack);
  const transition = useThemeTransition();
  const displayTrack = transition.displayedTrack || track;
  const playing = usePlayerStore((state) => state.isPlaying);
  const lyrics = customLyrics || storeLyrics;
  const worldRef = useRef<HTMLDivElement | null>(null);
  const { scene: hwScene, isHiddenWorldActive } = useHiddenWorld('xerox-89', lyrics, worldRef);
  const line = lyrics[index];
  const previous = lyrics[index - 1];
  const nextTime = lyrics[index + 1]?.timeMs;
  const words = useMemo(() => computeLineWordTimings(line, nextTime, duration), [line, nextTime, duration]);
  const dailyXerox = useMemo(() => getDailyVariation('xerox-89', track.id || 'default'), [track.id]);
  useThemeLifecycle();

  // Tactile archival states for ECHO ("The Found Artifact")
  const artifactState = useMemo(() => {
    if (!isHiddenWorldActive) return null;
    const sec = hwScene.elapsedMs / 1000;
    const handoff = hwScene.phase === 'handoff' ? easeInOutSine(hwScene.handoffProgress) : 0;
    const isReduced = hwScene.reducedMotion;

    // 1. Entry impression from previous line into paper fibers
    const entryImpressionOpacity =
      hwScene.hasPrecedingLyric && sec < 2.2
        ? Math.max(0.08, 0.34 * (1 - smoothstep(0.3, 2.0, sec))) * (1 - handoff)
        : 0;

    // 2. Older real impression surfaced gently during paper shadow pass (or subtle debossed rule for instrumental)
    const olderLine = hwScene.recentHistory.length > 1
      ? hwScene.recentHistory[hwScene.recentHistory.length - 2]
      : hwScene.recentHistory[0] ?? null;
    const shadowBandT = hwScene.mode === 'GAP'
      ? smoothstep(2.0, 9.0, sec)
      : smoothstep(0.15, 0.78, hwScene.trackProgress);
    const archiveEchoOpacity =
      hwScene.chapter === 3 && hwScene.mode !== 'GAP'
        ? 0
        : (1 - handoff) * Math.sin(shadowBandT * Math.PI) * 0.22;

    // Subtle reframe toward paper edge then settle onto fresh page area before return
    const zoom = isReduced ? 1 : 1 + (1 - handoff) * (hwScene.chapter === 1 ? 0.032 : 0.015);
    const panX = isReduced ? 0 : (1 - handoff) * (hwScene.chapter === 2 ? -1.4 : 1.1);
    const layeredSheetSlide =
      hwScene.chapter >= 2 || (hwScene.mode === 'GAP' && sec > 6.5)
        ? (1 - handoff) * smoothstep(6.0, 8.2, sec || hwScene.trackProgress * 60)
        : 0;

    return {
      entryImpressionOpacity,
      olderLine,
      archiveEchoOpacity,
      shadowX: -25 + shadowBandT * 145,
      stageTransform: `scale(${zoom.toFixed(4)}) translate3d(${panX.toFixed(2)}%, 0, 0)`,
      layeredSheetSlide,
      handoff,
    };
  }, [isHiddenWorldActive, hwScene]);
  const characterCount = usePlayerStore((state) => {
    if (!line || !words.length) return line?.text.length ?? 0;
    const sync = resolveWordSyncState(words, state.currentTimeMs + state.syncOffsetMs);
    if (sync.activeWordIndex < 0) return 0;
    let end = 0;
    for (let i = 0; i <= sync.activeWordIndex; i++) {
      const start = line.text.indexOf(words[i].text, end);
      if (start < 0) return line.text.length;
      end = i === sync.activeWordIndex
        ? start + Math.ceil(words[i].text.length * sync.wordProgress)
        : start + words[i].text.length;
    }
    return end;
  });

  // Keep every word in the layout so typing cannot change its line break.
  const printRuns = useMemo(() => {
    const text = line?.text ?? '';
    let offset = 0;
    return (text.match(/\s+|\S+/gu) ?? []).map((text) => {
      const start = offset;
      offset += text.length;
      return { text, start };
    });
  }, [line?.text]);

  return (
    <div ref={worldRef} className={`${styles.world} ${className}`} data-playing={playing}>
      <div className={styles.paper} aria-hidden="true" />
      <div className={styles.light} aria-hidden="true" />
      <aside aria-hidden="true" className={styles.scrap} style={{ '--scrap-angle': `${(-9 + (track.id.charCodeAt(0) || 0) % 13 + dailyXerox.scrapAngleOffsetDeg).toFixed(2)}deg` } as React.CSSProperties}>
        {track.artist}<br />{track.title.slice(0, Math.ceil(track.title.length / 2))}
        {track.albumArt && (
          <div className={styles.proofs}>
            {[0, 1, 2].map((frame) => (
              <span key={frame}><img src={track.albumArt} alt="" /></span>
            ))}
          </div>
        )}
      </aside>
      {(displayTrack.albumArt || transition.flowVisual.incomingAlbumArt) && (
        <figure className={styles.cover}>
          <div className={styles.print}>
            <FlowArtworkMorph
              mode="xerox-89"
              className="w-full h-full"
              imgClassName="w-full h-full object-cover"
              alt={`Album artwork for ${displayTrack.album || displayTrack.title}`}
            />
          </div>
          <figcaption><small className={styles.exposure}>35 MM {index >= 0 && ` / FRAME ${String(index + 1).padStart(2, '0')}`}</small>{displayTrack.title}<br /><span>{displayTrack.artist}</span></figcaption>
        </figure>
      )}
      <div
        className={`${styles.stage} transition-transform duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]`}
        style={{ transform: artifactState?.stageTransform ?? undefined }}
      >
        {isHiddenWorldActive && artifactState ? (
          <div className="relative w-full h-full flex flex-col justify-center items-start overflow-hidden">
            {/* Soft passing shadow band across the warm paper grain */}
            <div
              aria-hidden="true"
              className="absolute inset-y-0 w-1/2 pointer-events-none"
              style={{
                background: 'linear-gradient(90deg, transparent, rgba(35, 22, 16, 0.16), transparent)',
                transform: `translateX(${artifactState.shadowX.toFixed(1)}%) skewX(-8deg)`,
                opacity: 1 - artifactState.handoff,
              }}
            />

            {/* Layered clean archive page sheet sliding into margin during extended states */}
            {artifactState.layeredSheetSlide > 0.02 && (
              <div
                aria-hidden="true"
                className="absolute inset-y-3 right-0 w-2/3 pointer-events-none border-l border-[#774e38]/40 bg-[#d8c19d]/30"
                style={{
                  opacity: artifactState.layeredSheetSlide * 0.75,
                  transform: `translateX(${((1 - artifactState.layeredSheetSlide) * 18).toFixed(1)}%) rotate(-0.8deg)`,
                }}
              />
            )}

            {/* Faint paper impression retained from final real line */}
            {hwScene.previousLyric && artifactState.entryImpressionOpacity > 0.01 && (
              <p
                className={styles.line}
                style={{ opacity: artifactState.entryImpressionOpacity }}
              >
                {hwScene.previousLyric.text}
              </p>
            )}

            {/* Older real impression surfaced briefly OR quiet embossed rule for purely instrumental */}
            {artifactState.olderLine && artifactState.archiveEchoOpacity > 0.01 ? (
              <p
                className={`${styles.previous} mt-4 transition-opacity duration-500`}
                style={{ opacity: artifactState.archiveEchoOpacity }}
              >
                {artifactState.olderLine}
              </p>
            ) : !hwScene.hasPrecedingLyric ? (
              <div
                aria-hidden="true"
                className="w-24 h-px bg-[#4a3529]/35 transition-opacity duration-500"
                style={{ opacity: (1 - artifactState.handoff) * 0.65 }}
              />
            ) : null}
          </div>
        ) : (
          <>
            {previous && <p className={styles.previous} dir="auto" aria-hidden="true">{previous.text}</p>}
            {line && (
              <p key={`${index}-${line.timeMs}`} className={styles.line} dir="auto">
                <span className="sr-only">{line.text}</span>
                <span aria-hidden="true" className={styles.typed}>
                  {printRuns.map(({ text, start }) => {
                    if (/^\s/u.test(text)) return text;
                    const split = Math.max(0, characterCount - start);
                    return (
                      <span className={styles.printWord} data-lyric-word={split > 0 && split <= text.length} key={start}>
                        {text.slice(0, split)}<span className={styles.unprinted}>{text.slice(split)}</span>
                      </span>
                    );
                  })}
                </span>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default Xerox89Lyrics;
