'use client';

import React, { useMemo, useState } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import type { LyricLine } from '@/lib/lrclib';
import { getDailyVariation } from '@/engine/director';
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
  const playing = usePlayerStore((state) => state.isPlaying);
  const lyrics = customLyrics || storeLyrics;
  const line = lyrics[index];
  const previous = lyrics[index - 1];
  const nextTime = lyrics[index + 1]?.timeMs;
  const words = useMemo(() => computeLineWordTimings(line, nextTime, duration), [line, nextTime, duration]);
  const dailyXerox = useMemo(() => getDailyVariation('xerox-89', track.id || 'default'), [track.id]);
  useThemeLifecycle();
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
    <div className={`${styles.world} ${className}`} data-playing={playing}>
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
      {track.albumArt && (
        <figure className={styles.cover}>
          <div className={styles.print}>
            <img src={track.albumArt} alt={`Album artwork for ${track.album || track.title}`} />
          </div>
          <figcaption><small className={styles.exposure}>35 MM {index >= 0 && ` / FRAME ${String(index + 1).padStart(2, '0')}`}</small>{track.title}<br /><span>{track.artist}</span></figcaption>
        </figure>
      )}
      <div className={styles.stage}>
        {previous && <p className={styles.previous} dir="auto" aria-hidden="true">{previous.text}</p>}
        {line && (
          <p key={`${index}-${line.timeMs}`} className={styles.line} dir="auto">
            <span className="sr-only">{line.text}</span>
            <span aria-hidden="true" className={styles.typed}>
              {printRuns.map(({ text, start }) => {
                if (/^\s/u.test(text)) return text;
                const split = Math.max(0, characterCount - start);
                return (
                  <span className={styles.printWord} key={start}>
                    {text.slice(0, split)}<span className={styles.unprinted}>{text.slice(split)}</span>
                  </span>
                );
              })}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}

export default Xerox89Lyrics;
