'use client';

import React from 'react';
import { CINEMATIC_THEMES, cinematicArtwork, type CinematicThemeId } from '@/data/cinematicThemes';
import type { LyricLine } from '@/lib/lrclib';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { computeLineWordTimings, resolveWordSyncState, type SyncedWord } from '@/lib/wordSyncEngine';
import { SceneMotion } from './SceneMotion';
import styles from './CinematicLyrics.module.css';

function TimedLine({ line, words }: { line: LyricLine; words: SyncedWord[] }) {
  const activeWord = usePlayerStore((state) => {
    const time = state.currentTimeMs + state.syncOffsetMs;
    return resolveWordSyncState(words, time).activeWordIndex;
  });
  let end = 0;
  const spans = words.map((word, index) => {
    const start = line.text.indexOf(word.text, end);
    if (start < 0) return null;
    const separator = line.text.slice(end, start);
    end = start + word.text.length;
    return (
      <React.Fragment key={index}>
        {separator}
        <span data-phase={index < activeWord ? 'past' : index === activeWord ? 'current' : 'future'}>{word.text}</span>
      </React.Fragment>
    );
  });
  if (spans.includes(null)) return line.text;

  return <>
    <span className="sr-only">{line.text}</span>
    <span aria-hidden="true">
      {spans}
      {line.text.slice(end)}
    </span>
  </>;
}

export function CinematicLyrics({ mode, lyrics }: { mode: CinematicThemeId; lyrics: LyricLine[] }) {
  const index = usePlayerStore((state) => state.activeLineIndex);
  const trackId = usePlayerStore((state) => state.currentTrack.id);
  const albumArt = usePlayerStore((state) => state.currentTrack.albumArt);
  const albumName = usePlayerStore((state) => state.currentTrack.album || state.currentTrack.title);
  const duration = usePlayerStore((state) => state.currentTrack.durationMs);
  const playing = usePlayerStore((state) => state.isPlaying);
  const imageRef = React.useRef<HTMLImageElement>(null);
  const seed = React.useMemo(() => Array.from(trackId).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 8191, 1), [trackId]);
  const theme = CINEMATIC_THEMES[mode];
  const line = lyrics[index];
  const previous = lyrics[index - 1];
  const nextTime = lyrics[index + 1]?.timeMs;
  const words = React.useMemo(() => computeLineWordTimings(line, nextTime, duration), [line, nextTime, duration]);
  const style = {
    '--scene-accent': theme.accentColor,
    '--scene-backdrop': theme.backdrop,
    '--lyric-size': line && line.text.length > 115 ? 'clamp(1.4rem, 3.2vw, 3.75rem)' : undefined,
  } as React.CSSProperties;

  return (
    <div className={styles.world} data-world={mode} data-playing={playing} style={style} aria-label={theme.name}>
      <img ref={imageRef} className={styles.artwork} data-visible="true" src={cinematicArtwork(mode)}
        alt="" draggable={false} />
      <div className={styles.atmosphere} aria-hidden="true" />
      <div className={styles.effect} aria-hidden="true" />
      <SceneMotion mode={mode} imageRef={imageRef} seed={seed} index={index} words={words} lineTime={line?.timeMs} />
      <div className={styles.stage}>
        {line && (
          <div className={styles.lyrics}>
            {previous && previous.text !== line.text && (
              <p className={styles.previous} dir="auto" aria-hidden="true">{previous.text}</p>
            )}
            <p key={`${trackId}:${index}:${line.timeMs}`} className={styles.line} dir="auto">
              <TimedLine line={line} words={words} />
            </p>
            {lyrics[index + 1] && lyrics[index + 1].text !== line.text && (
              <p className={styles.upcoming} dir="auto" aria-hidden="true">{lyrics[index + 1].text}</p>
            )}
          </div>
        )}
        {albumArt && (
          <figure className={styles.albumArt}>
            <div className={styles.filmFrame}>
              <img src={albumArt} alt={`Album artwork for ${albumName}`} />
              <img key={`${trackId}-${index}`} className={styles.memoryFragment} src={albumArt} alt="" aria-hidden="true" />
            </div>
            <figcaption>{albumName}</figcaption>
          </figure>
        )}
      </div>
    </div>
  );
}
