'use client';

import React from 'react';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { SceneMotion } from './SceneMotion';
import { CINEMATIC_THEMES, cinematicArtwork, type CinematicThemeId } from '@/data/cinematicThemes';
import type { LyricLine } from '@/lib/lrclib';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { computeLineWordTimings, resolveWordSyncState, type SyncedWord } from '@/lib/wordSyncEngine';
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

const feeds = [
  { name: 'Ruins', focus: .82, image: cinematicArtwork('memory-exe') },
  { name: 'Relay', focus: .62, image: '/themes/cinematic/memory-exe-1.webp' },
  { name: 'Atrium', focus: .5, image: '/themes/cinematic/memory-exe-2.webp' },
  { name: 'Exit', focus: .57, image: '/themes/cinematic/memory-exe-3.webp' },
];

function TapeClock() {
  const seconds = usePlayerStore((s) => Math.floor(s.currentTimeMs / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return <time className={styles.clock} aria-label="Playback time">{pad(Math.floor(seconds / 3600))}:{pad(Math.floor(seconds / 60) % 60)}:{pad(seconds % 60)}</time>;
}

function CueTransport({ lyrics, index }: { lyrics: LyricLine[]; index: number }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  async function cue(target: number, replay = false) {
    const line = lyrics[target];
    if (!line || busy) return;
    const player = usePlayerStore.getState();
    const time = Math.max(0, Math.min(player.durationMs, line.timeMs - player.syncOffsetMs));
    setError(false);
    if (player.mode === 'demo') {
      player.seekTo(time);
      if (replay) player.setIsPlaying(true);
      return;
    }
    setBusy(true);
    try {
      const { executePlaybackCommand } = useSpotifyStore.getState();
      let ok = await executePlaybackCommand('seek', time);
      if (ok && replay && !player.isPlaying && usePlayerStore.getState().currentTrack.id === player.currentTrack.id) {
        ok = await executePlaybackCommand('play');
      }
      setError(!ok);
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.cueRow}>
    <button type="button" aria-label="Previous lyric cue" title={lyrics[index - 1]?.text} disabled={busy || index <= 0} onClick={() => cue(index - 1)}><ChevronLeft size={16} /></button>
    <button type="button" disabled={busy || index < 0} onClick={() => cue(index, true)}><RotateCcw size={13} /> Replay line</button>
    <button type="button" aria-label="Next lyric cue" title={lyrics[index + 1]?.text} disabled={busy || index + 1 >= lyrics.length} onClick={() => cue(index + 1)}><ChevronRight size={16} /></button>
    {error && <span role="status">Spotify couldn’t cue this line.</span>}
  </div>;
}

export function CinematicLyrics({ mode, lyrics }: { mode: CinematicThemeId; lyrics: LyricLine[] }) {
  const index = usePlayerStore((s) => s.activeLineIndex);
  const track = usePlayerStore((s) => s.currentTrack);
  const playing = usePlayerStore((s) => s.isPlaying);
  const hud = usePlayerStore((s) => s.isHudVisible);
  const [feed, setFeed] = React.useState(0);
  const [tracking, setTracking] = React.useState(68);
  const imageRef = React.useRef<HTMLImageElement>(null);
  const line = lyrics[index];
  const nextTime = lyrics[index + 1]?.timeMs;
  const words = React.useMemo(() => computeLineWordTimings(line, nextTime, track.durationMs), [line, nextTime, track.durationMs]);
  const name = CINEMATIC_THEMES[mode].name;
  const source = feeds[feed];
  const style = {
    '--focus': source.focus * 100 + '%',
    '--head': tracking + '%',
    '--slip': (tracking - 50) * .24 + 'px',
    '--lyric-size': line && line.text.length > 85 ? 'clamp(1.35rem, 3.1vw, 3rem)' : undefined,
  } as React.CSSProperties;

  function trackPicture(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    setTracking(Math.round(Math.max(0, Math.min(100, (event.clientY - rect.top) / rect.height * 100))));
  }

  return (
    <section className={styles.world} data-world={mode} style={style} aria-label={name}
      onKeyDown={(event) => {
        if (event.target instanceof HTMLButtonElement && event.key === ' ') event.stopPropagation();
      }}>
      <div className={styles.picture} aria-hidden="true"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          trackPicture(event);
        }}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) trackPicture(event); }}>
        <img key={`artwork-${feed}`} ref={imageRef} className={styles.artwork} src={source.image} alt="" draggable={false} />
        <div className={styles.tear}><img src={source.image} alt="" draggable={false} /></div>
        <SceneMotion key={`motion-${feed}`} mode={mode} words={words} index={index} lineTime={line?.timeMs} seed={feed + 1} imageRef={imageRef} focus={source.focus} />
      </div>
      <div className={styles.grade} aria-hidden="true" />
      <div className={styles.frame}>
        <header className={styles.readout}>
          <span className={styles.signal} data-playing={playing}><i />{playing ? 'Playback' : track.title ? 'Paused' : 'Standby'}</span>
          <span>CH 0{feed + 1} / {source.name}</span>
          <TapeClock />
        </header>
        <div className={styles.transcript}>
          {track.title && <div className={styles.track}>
            {track.albumArt && <img src={track.albumArt} alt="" />}
            <div><strong>{track.title}</strong><span>{track.artist}</span></div>
          </div>}
          {line ? <p className={styles.line} key={track.id + ':' + index} dir="auto">
            <TimedLine line={line} words={words} />
          </p> : <h2 className={styles.title}>Dead Air<br /><em>Replay</em></h2>}
          {hud && lyrics.length > 0 && <CueTransport key={track.id} lyrics={lyrics} index={index} />}
        </div>
        {hud && <div className={styles.deck}>
          <fieldset className={styles.channels}>
            <legend>Video feeds</legend>
            <div className={styles.strip}>{feeds.map((item, i) =>
              <button type="button" key={item.name} aria-label={`Select feed ${i + 1}, ${item.name}`} aria-pressed={i === feed} onClick={() => setFeed(i)}>
                <img src={item.image} alt="" draggable={false} />
                <span><b>0{i + 1}</b> {item.name}</span>
              </button>
            )}</div>
          </fieldset>
          <label className={styles.tracking}>
            <span>Tracking <output>{String(tracking).padStart(2, '0')}%</output></span>
            <input aria-label="Picture tracking" type="range" min="0" max="100" value={tracking} onChange={(e) => setTracking(e.target.valueAsNumber)} />
          </label>
        </div>}
      </div>
    </section>
  );
}
