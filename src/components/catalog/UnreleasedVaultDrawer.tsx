'use client';

import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Grid2X2, List } from 'lucide-react';
import type { UnreleasedArtist, UnreleasedTrack } from '@/app/api/unreleased/route';
import { usePlayerStore } from '@/stores/usePlayerStore';
import type { GatekeepTrack } from '@/engine/types';
import { triggerHaptic } from '@/lib/haptics';
import { CatalogDialog, CatalogHeader, Cover } from './CatalogDialog';
import { TrackRow } from './TrackRow';
import styles from './Catalog.module.css';

const FEATURED_ARTISTS: UnreleasedArtist[] = [
  { id: '12nGHPPh5dVTfLuBLVQYzC3QgPxKfvp-jgCoNccvEasM', name: 'Kanye West', artwork: 'https://assets.artistgrid.cx/webp/kanyewest.webp' },
  { id: '1ivoRJskby8zykhH_szifY4a1HIQCTnVh6c2WfIfMbkM', name: 'Playboi Carti', artwork: 'https://assets.artistgrid.cx/webp/playboicarti.webp' },
  { id: '1zqqdIds1iwnx4lh29iF1IlraeuqfGhxH9qLNlWOnryo', name: 'Lil Uzi Vert', artwork: 'https://assets.artistgrid.cx/webp/liluzivert.webp' },
  { id: 'franktracker.net', name: 'Frank Ocean', artwork: 'https://assets.artistgrid.cx/webp/frankocean.webp' },
  { id: '1v55XAPLzw1iuWxH1OQKajCIYPhW2BXcLoV4mXDZ55DI', name: 'Drake', artwork: 'https://assets.artistgrid.cx/webp/drake.webp' },
  { id: '1i4OQglDHiiqMDthqfUFPutGmpZzK7n63LaoWApqhQXI', name: 'Kendrick Lamar', artwork: 'https://assets.artistgrid.cx/webp/kendricklamar.webp' },
  { id: '1gJqbQrb3dIWF-PLMsKkNUrftpQb8zxsZFDAIpSvT5Fo', name: 'Travis Scott', artwork: 'https://assets.artistgrid.cx/webp/travisscott.webp' },
  { id: '1tD3ytt5wPx4zfcefXi5ATeYhIiDaugWjMS46nZrP568', name: 'Juice WRLD', artwork: 'https://assets.artistgrid.cx/webp/juicewrld.webp' },
  { id: '1OARID98xCqRaBr8gyQCvI3aD4jKQDGgtedyRaiP_pyo', name: 'Ken Carson', artwork: 'https://assets.artistgrid.cx/webp/kencarson.webp' },
  { id: '1J16EyxHqZD4m0VZ6g6SoY_1GC21TU7P2kk9FeteSKvE', name: 'Destroy Lonely', artwork: 'https://assets.artistgrid.cx/webp/destroylonely.webp' },
  { id: '1FUzAZyTCgFTVxQ--qbCAS2bUk4dsAw6ASxwjURPHbyI', name: 'Yeat', artwork: 'https://assets.artistgrid.cx/webp/yeat.webp' },
  { id: 'asaprockytracker.net', name: 'A$AP Rocky', artwork: 'https://assets.artistgrid.cx/webp/aaprocky.webp' },
];

function toGatekeepTrack(t: UnreleasedTrack): GatekeepTrack {
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: `${t.era} (Unreleased)`,
    albumArt: t.artwork,
    durationMs: t.durationMs,
    palette: ['#080808', '#151515', '#929292', '#F2F2F2'],
    vibeTag: t.quality || 'Unreleased Vault',
    provider: 'monochrome',
    audioSrc: t.audioSrc,
    stream: {
      streamUrl: t.audioSrc,
      format: 'audio/mpeg',
      requiresCORS: true,
      isPermitted: true,
      providerId: 'artistgrid',
      fallbackUrls: t.fallbackUrls,
    },
  };
}

const batch = 48;

function play(track: GatekeepTrack) {
  triggerHaptic('medium');
  usePlayerStore.getState().playGatekeepTrack(track);
}

function archiveRows(entries: UnreleasedTrack[], directory: boolean) {
  return entries.map((entry, index) => <TrackRow key={entry.id} archive track={toGatekeepTrack(entry)}
    index={index} onPlay={play} detail={[directory && entry.artist, entry.era, entry.leakDate].filter(Boolean).join(' · ')} />);
}

async function readArchive(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, headers: await (await import('@/lib/account/client')).musicRequestHeaders() });
  if (!response.ok) throw new Error('Archive unavailable');
  return response.json();
}

export const UnreleasedVaultDrawer = memo(function UnreleasedVaultDrawer({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [artists, setArtists] = useState<UnreleasedArtist[]>(FEATURED_ARTISTS);
  const [directoryLoaded, setDirectoryLoaded] = useState(false);
  const [directoryError, setDirectoryError] = useState(false);
  const [selected, setSelected] = useState<UnreleasedArtist | null>(null);
  const [query, setQuery] = useState('');
  const [trackQuery, setTrackQuery] = useState('');
  const [view, setView] = useState<'auto' | 'grid' | 'list'>('auto');
  const [firstPortraitMissing, setFirstPortraitMissing] = useState(false);
  const compact = view === 'list' || (view === 'auto' && directoryError && firstPortraitMissing);
  const [artistLimit, setArtistLimit] = useState(batch);
  const [trackLimit, setTrackLimit] = useState(batch);
  const [tracks, setTracks] = useState<UnreleasedTrack[]>([]);
  const [matches, setMatches] = useState<UnreleasedTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const lastArtist = useRef<{ id: string; top: number } | null>(null);
  const filter = useDeferredValue(query.trim().toLowerCase());
  const trackFilter = useDeferredValue(trackQuery.trim().toLowerCase());
  const filteredArtists = useMemo(() => artists.filter(a => a.name.toLowerCase().includes(filter)), [artists, filter]);
  const filteredTracks = useMemo(() => tracks.filter(t => [t.title, t.era, t.notes].some(s =>
    s?.toLowerCase().includes(trackFilter))), [tracks, trackFilter]);

  useEffect(() => {
    if (!isOpen || directoryLoaded) return;
    const controller = new AbortController();
    setDirectoryError(false);
    readArchive('/api/unreleased', controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(data.artists) || !data.artists.length) throw new Error('Empty directory');
      setArtists(data.artists);
      setDirectoryLoaded(true);
    }).catch(() => { if (!controller.signal.aborted) setDirectoryError(true); });
    return () => controller.abort();
  }, [isOpen, directoryLoaded, revision]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    setFailed(false);
    if (!selected && filter.length < 2) {
      setMatches([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    if (selected) setTracks([]); else setMatches([]);
    const url = selected ? `/api/unreleased?id=${encodeURIComponent(selected.id)}&artist=${encodeURIComponent(selected.name)}`
      : `/api/unreleased?q=${encodeURIComponent(filter)}`;
    const timer = setTimeout(() => {
      readArchive(url, controller.signal).then(data => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data.tracks)) throw new Error('Invalid archive response');
        (selected ? setTracks : setMatches)(data.tracks);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, selected ? 0 : 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [isOpen, selected, filter, revision]);

  function select(artist: UnreleasedArtist) {
    lastArtist.current = { id: artist.id, top: body.current?.scrollTop || 0 };
    setTrackQuery('');
    setTrackLimit(batch);
    setTracks([]);
    setLoading(true);
    setFailed(false);
    setSelected(artist);
    triggerHaptic('light');
  }
  useLayoutEffect(() => {
    if (!body.current) return;
    if (selected) {
      body.current.scrollTop = 0;
      back.current?.focus({ preventScroll: true });
    } else if (lastArtist.current) {
      const { id, top } = lastArtist.current;
      body.current.scrollTop = top;
      body.current.querySelector<HTMLButtonElement>(`[data-artist="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      lastArtist.current = null;
    }
  }, [selected]);

  const retry = <button type="button" onClick={() => setRevision(n => n + 1)}>Retry</button>;
  return <CatalogDialog open={isOpen} title="Unreleased Vault" onClose={onClose}>
    <CatalogHeader title="Unreleased Vault" inputRef={input} query={selected ? trackQuery : query}
      placeholder={selected ? 'Search recordings or eras' : 'Search artists or recordings'} onClose={onClose}
      onQuery={value => {
        if (selected) { setTrackQuery(value); setTrackLimit(batch); }
        else { setQuery(value); setArtistLimit(batch); }
        body.current?.scrollTo(0, 0);
      }} />
    <div className={styles.body} ref={body}>
      <div className={styles.page} key={selected?.id || 'directory'}>
        {!selected ? <>
          <div className={styles.indexHead}>
            <div><h2>Artist index</h2><p>{filter ? `${filteredArtists.length} of ` : ''}{artists.length} artists</p></div>
            <div className={styles.switcher} aria-label="Artist view">
              <button type="button" className={styles.icon} aria-label="Portrait grid" title="Portrait grid"
                aria-pressed={!compact} onClick={() => setView('grid')}><Grid2X2 size={17} /></button>
              <button type="button" className={styles.icon} aria-label="Compact list" title="Compact list"
                aria-pressed={compact} onClick={() => setView('list')}><List size={19} /></button>
            </div>
          </div>
          {directoryError && <div className={styles.notice}><span>Showing the featured directory. Full index unavailable.</span>{retry}</div>}
          <div className={compact ? styles.artistList : styles.artistGrid}>
            {filteredArtists.slice(0, artistLimit).map(artist =>
              <button type="button" className={styles.artist} key={artist.id} data-search-result data-artist={artist.id} onClick={() => select(artist)}>
                <Cover src={artist.artwork} initials={artist.name.split(/\s+/).slice(0, 2).map(n => n[0]).join('')}
                  onUnavailable={artist.id === artists[0]?.id ? () => setFirstPortraitMissing(true) : undefined} />
                <span>{artist.name}</span><ArrowUpRight size={15} aria-hidden="true" />
              </button>)}
          </div>
          {!filteredArtists.length && <p className={styles.status}>No matching artists.</p>}
          {filteredArtists.length > artistLimit && <button className={styles.load} type="button"
            onClick={() => setArtistLimit(n => n + batch)}>More artists</button>}
          {filter.length >= 2 && <section><div className={styles.sectionHead}><h2>Matching recordings</h2></div>
            {loading ? <p className={styles.status} role="status">Searching recordings…</p>
              : failed ? <div className={styles.notice}>Recording search unavailable. {retry}</div>
              : matches.length ? archiveRows(matches, true) : <p className={styles.status}>No recordings matched in the indexed archives.</p>}
          </section>}
        </> : <>
          <button className={styles.back} ref={back} type="button" onClick={() => setSelected(null)}><ArrowLeft size={15} /> Artist index</button>
          <div className={styles.artistHead}><Cover src={selected.artwork} initials={selected.name[0]} />
            <div><h2>{selected.name}</h2><p>{loading ? 'Loading recordings…' : failed ? 'Artist archive' : `${tracks.length} playable recordings`}</p></div>
          </div>
          {failed ? <div className={styles.notice} role="status">Artist archive unavailable. {retry}</div>
            : !loading && !filteredTracks.length ? <p className={styles.status}>{trackFilter ? 'No recordings match your search.' : 'No playable recordings available.'}</p>
            : <div>{archiveRows(filteredTracks.slice(0, trackLimit), false)}</div>}
          {filteredTracks.length > trackLimit && <button type="button" className={styles.load}
            onClick={() => setTrackLimit(n => n + batch)}>More recordings</button>}
        </>}
      </div>
    </div>
  </CatalogDialog>;
});

export default UnreleasedVaultDrawer;
