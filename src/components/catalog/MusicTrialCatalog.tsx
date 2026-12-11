'use client';

import { useEffect, useRef, useState } from 'react';
import { getMusicPage, type MusicPage } from '@/lib/youtubeMusic';
import type { GatekeepTrack } from '@/engine/types';
import { TrackRow } from './TrackRow';
import { Cover } from './CatalogDialog';
import styles from './Catalog.module.css';

export function MusicTrialCatalog({ query, onPlay }: { query: string; onPlay: (t: GatekeepTrack, index: number) => void }) {
  const [collection, setCollection] = useState<{ id: string; title: string; query: string }>();
  const active = collection?.query === query ? collection : undefined;
  const [page, setPage] = useState<MusicPage>();
  const [error, setError] = useState('');
  const [paging, setPaging] = useState(false);
  const [retry, setRetry] = useState(0);
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setPage(undefined); setError(''); setPaging(false);
    const timer = setTimeout(async () => {
      try {
        const result = await getMusicPage(active ? { browse: active.id } : query ? { q: query } : {}, controller.signal);
        if (!controller.signal.aborted) setPage(result);
      } catch {
        if (!controller.signal.aborted) setError('Could not reach YouTube Music.');
      }
    }, query ? 200 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, active, retry]);

  async function more() {
    const signal = request.current?.signal;
    if (paging || !signal || !page?.continuation) return;
    setPaging(true); setError('');
    try {
      const params: Record<string, string> = active ? { browse: active.id } : { q: query };
      const next = await getMusicPage({ ...params, continuation: page.continuation }, signal);
      if (signal.aborted) return;
      const tracks = new Map([...page.tracks, ...next.tracks].map(t => [t.id, t]));
      const albums = new Map([...page.albums, ...next.albums].map(a => [a.id, a]));
      setPage({ tracks: [...tracks.values()], albums: [...albums.values()], continuation: next.continuation !== page.continuation ? next.continuation : undefined });
    } catch { if (!signal.aborted) setError('Could not load more recordings.'); }
    finally { if (!signal.aborted) setPaging(false); }
  }

  return <section>
    <div className={styles.sectionHead}><h2>{active?.title || (query ? 'Search results' : 'YouTube Music')}</h2>
      {active && <button type="button" onClick={() => setCollection(undefined)}>Back to results</button>}
    </div>
    {!page && !error && <p role="status" className={styles.status}>Loading recordings…</p>}
    {page?.tracks.map((t, i) => <TrackRow key={t.id} track={t} index={i} onPlay={onPlay} />)}
    {page && !page.tracks.length && !page.albums.length && <p className={styles.status}>No recordings found.</p>}
    {error && <p role="status" className={styles.notice}>{error} <button onClick={() => page ? void more() : setRetry(n => n + 1)}>Retry</button></p>}
    {page?.continuation && !error && <button className={styles.load} onClick={more} disabled={paging}>{paging ? 'Loading…' : 'More recordings'}</button>}
    {!!page?.albums.length && !active && <>
      <div className={styles.sectionHead}><h2>Albums and playlists</h2></div>
      <div className={styles.albums}>{page.albums.map(a => <button key={a.id} className={styles.sleeve}
        onClick={() => setCollection({ id: a.id, title: a.title, query })}>
        <Cover src={a.artwork} /><strong>{a.title}</strong><small>{a.artist}</small>
      </button>)}</div>
    </>}
  </section>;
}
