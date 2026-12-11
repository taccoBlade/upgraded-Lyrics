'use client';
import { useEffect, useState } from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import { getMusicPage, type MusicPage } from '@/lib/youtubeMusic';
import type { GatekeepTrack } from '@/engine/types';
import type { MonochromeRelease } from '@/engine/catalog/MonochromeProvider';
import { TrackRow } from './TrackRow';
import { Cover } from './CatalogDialog';
import styles from './MusicTrialCatalog.module.css';

type Region = 'English' | 'Hindi';
const shelves = {
  English: [
    { title: 'Trending English', query: 'trending english songs 2026', type: 'songs' },
    { title: 'Top 50 English', query: 'top 50 global hits', type: 'playlists' },
    { title: 'On repeat', query: 'most popular english hits playlist', type: 'playlists' },
  ],
  Hindi: [
    { title: 'Trending Hindi', query: 'trending hindi songs 2026', type: 'songs' },
    { title: 'Top 50 Hindi', query: 'top 50 hindi songs', type: 'playlists' },
    { title: 'Everyone loves', query: 'bollywood favorites playlist', type: 'playlists' },
  ],
} as const;
const empty: MusicPage = { tracks: [], albums: [] };

export function MusicTrialCatalog({ query, onPlay }: { query: string; onPlay: (track: GatekeepTrack, index: number) => void }) {
  const [region, setRegion] = useState<Region>('English');
  const [collection, setCollection] = useState<MonochromeRelease | null>(null);
  const [page, setPage] = useState<MusicPage | null>(null);
  const [home, setHome] = useState<MusicPage[]>([]);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const searching = Boolean(query.trim());

  useEffect(() => { setCollection(null); }, [query, region]);
  useEffect(() => {
    const controller = new AbortController();
    setPage(null);
    setHome([]);
    setError('');
    const timer = window.setTimeout(async () => {
      try {
        if (collection) {
          const result = await getMusicPage({ browse: collection.id }, controller.signal);
          if (!controller.signal.aborted) setPage(result);
        } else if (searching) {
          const [songs, playlists] = await Promise.all([
            getMusicPage({ q: query }, controller.signal),
            getMusicPage({ q: query, type: 'playlists' }, controller.signal),
          ]);
          if (!controller.signal.aborted) setPage({
            ...songs,
            albums: [...new Map([...playlists.albums, ...songs.albums].map(album => [album.id, album])).values()],
          });
        } else {
          const results = await Promise.allSettled(shelves[region].map(shelf =>
            getMusicPage({ q: shelf.query, ...(shelf.type === 'playlists' ? { type: 'playlists' } : {}) }, controller.signal)));
          if (controller.signal.aborted) return;
          if (results.every(result => result.status === 'rejected')) throw new Error();
          setHome(results.map(result => result.status === 'fulfilled' ? result.value : empty));
        }
      } catch {
        if (!controller.signal.aborted) setError('Music is temporarily unavailable.');
      }
    }, searching ? 200 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, region, collection, retry, searching]);

  async function more() {
    if (loadingMore || !page?.continuation) return;
    setLoadingMore(true);
    try {
      const next = await getMusicPage({ ...(collection ? { browse: collection.id } : { q: query }), continuation: page.continuation });
      setPage(current => current && ({
        tracks: [...new Map([...current.tracks, ...next.tracks].map(track => [track.id, track])).values()],
        albums: [...new Map([...current.albums, ...next.albums].map(album => [album.id, album])).values()],
        continuation: next.continuation === current.continuation ? undefined : next.continuation,
      }));
    } catch { setError('Could not load more music.'); }
    finally { setLoadingMore(false); }
  }

  const featured = home[0]?.tracks[0];
  return <div className={styles.discovery}>
    {!searching && !collection && <>
      <header className={styles.heading}>
        <div><h2>Find your next favorite</h2><p>Fresh picks and songs worth coming back to.</p></div>
        <div className={styles.regions} role="group" aria-label="Music language">
          {(['English', 'Hindi'] as const).map(name => <button key={name} type="button"
            aria-pressed={region === name} onClick={() => setRegion(name)}>{name}</button>)}
        </div>
      </header>
      {featured && <div className={styles.hero}>
        <div className={styles.heroArt}><Cover src={featured.albumArt} priority /></div>
        <div className={styles.heroText}><span>{shelves[region][0].title}</span>
          <h3>{featured.title}</h3><p>{featured.artist}</p>
          <button type="button" onClick={() => onPlay(featured, 0)}><Play size={16} fill="currentColor" /> Play now</button>
        </div>
      </div>}
      {home[0]?.tracks.length > 0 && <section className={styles.shelf}>
        <h3>{shelves[region][0].title}</h3>
        <div className={styles.tracks}>{home[0].tracks.slice(0, 8).map((track, index) =>
          <TrackRow key={track.id} track={track} index={index} onPlay={onPlay} />)}</div>
      </section>}
      {shelves[region].slice(1).map((shelf, index) => {
        const albums = home[index + 1]?.albums ?? [];
        return albums.length > 0 && <section key={shelf.title} className={styles.shelf}>
          <h3>{shelf.title}</h3>
          <div className={styles.cards}>{albums.slice(0, 8).map(album =>
            <button type="button" key={album.id} className={styles.card} onClick={() => setCollection(album)}>
              <Cover src={album.artwork} /><strong>{album.title}</strong><small>{album.artist || 'Playlist'}</small>
            </button>)}</div>
        </section>;
      })}
    </>}
    {(searching || collection) && <>
      <header className={styles.heading}><div>
        {collection && <button type="button" className={styles.back} onClick={() => setCollection(null)}><ArrowLeft size={16} /> Back</button>}
        <h2>{collection?.title || 'Search results'}</h2>
        {collection?.artist && <p>{collection.artist}</p>}
      </div></header>
      {!!page?.albums.length && <section className={styles.shelf}><h3>Playlists and albums</h3>
        <div className={styles.cards}>{page.albums.slice(0, 12).map(album =>
          <button type="button" key={album.id} className={styles.card} onClick={() => setCollection(album)}>
            <Cover src={album.artwork} /><strong>{album.title}</strong><small>{album.artist || 'Playlist'}</small>
          </button>)}</div></section>}
      {!!page?.tracks.length && <section className={styles.shelf}><h3>Songs</h3>
        <div className={styles.tracks}>{page.tracks.map((track, index) =>
          <TrackRow key={track.id} track={track} index={index} onPlay={onPlay} />)}</div></section>}
      {page && !page.tracks.length && !page.albums.length && <p className={styles.status}>No music found. Try a song or artist.</p>}
      {page?.continuation && <button type="button" className={styles.more} onClick={more} disabled={loadingMore}>
        {loadingMore ? 'Loading…' : 'Show more'}</button>}
    </>}
    {!home.length && !page && !error && <p role="status" className={styles.status}>Loading music…</p>}
    {error && <p role="status" className={styles.status}>{error} <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
  </div>;
}
