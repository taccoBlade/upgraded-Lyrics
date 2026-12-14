'use client';

import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, ArrowUpRight, Play } from 'lucide-react';
import type { GatekeepTrack } from '@/engine/types';
import { SpotifyParser } from '@/engine/library/importer/SpotifyParser';
import { detectPlatformUrl } from '@/engine/library/importer/PlatformExtractor';
import { FlowPlanner } from '@/engine/nexus';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LibraryView } from '@/components/library/LibraryView';
import { MigrateView } from '@/components/library/MigrateView';
import { getMusicPage, youtubeVideoId } from '@/lib/youtubeMusic';
import { hasMusicAccess } from '@/lib/account/musicTrial';
import { useIdentity } from '@/lib/account/session';
import { MusicTrialCatalog } from './MusicTrialCatalog';
import { triggerHaptic } from '@/lib/haptics';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import { CatalogDialog, CatalogHeader, Cover } from './CatalogDialog';
import { QueueActions, TrackRow } from './TrackRow';
import { catalog, localTracks, presets, useCatalogSelection } from './useCatalogSelection';
import styles from './Catalog.module.css';

const tabs = ['Discover', 'Search', 'Tracks', 'Albums', 'Artists', 'Migrate', 'Library', 'Queue'] as const;
type Tab = typeof tabs[number] | 'Listen';
const artists = [
  ['Frank Ocean', 'Alternative R&B'], ['The Weeknd', 'Pop / R&B'],
  ['Kendrick Lamar', 'Hip-hop'], ['Arijit Singh', 'Hindi film music'],
  ['A.R. Rahman', 'Film scores'], ['Karan Aujla', 'Punjabi pop'],
  ['Daft Punk', 'French house'], ['Travis Scott', 'Psychedelic trap'],
];

interface Props { isOpen: boolean; onClose: () => void }

function focusAdjacent(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  event.preventDefault();
  buttons[(index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length].focus();
}

export const SearchDiscoveryDrawer = memo(function SearchDiscoveryDrawer({ isOpen, onClose }: Props) {
  const trial = useIdentity(s => hasMusicAccess(s.user));
  const [tab, setTab] = useState<Tab>(trial ? 'Listen' : 'Discover');
  const [trialQuery, setTrialQuery] = useState('');
  const trialOpen = trial && tab === 'Listen';
  const [query, setQuery] = useState('');
  const [preset, setPreset] = useState(0);
  const [queueLimit, setQueueLimit] = useState(48);
  const input = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const visible = usePlayerStore(s => s.isHudVisible) && isOpen;
  const queue = usePlayerStore(s => s.queue);
  const canUseVaultLibrary = useAccountFeatureAccess('vaultLibrary');
  const isVaultLibraryEnabled = usePlayerStore(s => s.isVaultLibraryEnabled);
  const toggleVaultLibrary = usePlayerStore(s => s.toggleVaultLibrary);
  const vaultActive = canUseVaultLibrary && isVaultLibraryEnabled;
  const catalogTab = tab === 'Discover' || tab === 'Tracks' || tab === 'Albums' || tab === 'Search';
  const selection = useCatalogSelection(visible && !trial && catalogTab, query.trim(), preset);
  const { tracks, albums, error, loading } = selection;
  const featured = tracks[0];
  useEffect(() => {
    if (visible && !useLibraryStore.getState().isInitialized) void useLibraryStore.getState().initLibrary();
  }, [visible]);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [tab, query]);
  useEffect(() => {
    if (trial && catalogTab) setTab('Listen');
    if (!trial && tab === 'Listen') setTab('Discover');
  }, [trial, catalogTab, tab]);

  useEffect(() => {
    function showLibrary() {setQuery('');setTab('Library');}
    window.addEventListener('gatekeep:open-library', showLibrary);
    function showMigration() { setQuery(''); setTab('Migrate'); }
    window.addEventListener('gatekeep:open-migrate', showMigration);
    return () => {
      window.removeEventListener('gatekeep:open-library', showLibrary);
      window.removeEventListener('gatekeep:open-migrate', showMigration);
    };
  }, []);

  function navigate(next: Tab) {
    triggerHaptic('light');
    if (next === 'Discover') setQuery('');
    setTab(next);
    if (next === 'Search') input.current?.focus();
  }
  function search(value: string) {
    if (detectPlatformUrl(value) || SpotifyParser.extractPlaylistId(value)) {
      setTab('Migrate');
      setQuery('');
      void useLibraryStore.getState().startImport('auto', value.trim());
    } else {
      setQuery(value);
      setTab(value.trim() ? 'Search' : 'Discover');
    }
  }
  const play = useCallback((track: GatekeepTrack, index: number) => {
    const player = usePlayerStore.getState();
    triggerHaptic('medium');
    if (tab === 'Queue') {
      player.jumpToQueueIndex(index);
      onClose();
      return;
    }
    player.clearQueue();
    player.playGatekeepTrack(track);
    onClose();
    if (track.provider === 'demo') {
      localTracks.filter(t => t.id !== track.id).forEach(player.addToQueue);
      return;
    }
    const videoId = youtubeVideoId(track.id);
    if (videoId && trial) {
      void getMusicPage({ radio: videoId }).then(page => {
        const state = usePlayerStore.getState();
        if (state.currentTrack.id !== track.id || state.mode !== 'demo' || !state.queue.some(t => t.id === track.id)) return;
        const queued = new Set(state.queue.map(t => t.id));
        for (const next of page.tracks.slice(0, 20)) {
          if (!queued.has(next.id)) { state.addToQueue(next); queued.add(next.id); }
        }
      }).catch(() => {});
      return;
    }
    const terms = [...new Set([track.artist, track.album].filter(Boolean))];
    window.setTimeout(() => {
      const current = usePlayerStore.getState();
      if (current.mode !== 'demo' || current.currentTrack.id !== track.id) return;
      const source = current.isVaultLibraryEnabled || track.provider === 'vault' ? 'vault' : 'monochrome';
      void Promise.all(terms.map((term, i) => catalog.search({ query: term, limit: i ? 8 : 12, source }, true)))
        .then((results) => {
          const state = usePlayerStore.getState();
          if (state.mode !== 'demo' || state.currentTrack.id !== track.id || !state.queue.some((t) => t.id === track.id)) return;
          const seen = new Set(state.queue.map((t) => t.id));
          const pool = results
            .flatMap((result) => result.tracks)
            .filter((t) => !seen.has(t.id) && (seen.add(t.id), true));

          let cursor: GatekeepTrack = track;
          const ordered: GatekeepTrack[] = [];
          const remaining = [...pool];
          while (remaining.length > 0 && ordered.length < 8) {
            const pick = FlowPlanner.selectBestNext(cursor, remaining, ordered.map((o) => o.id));
            if (!pick) break;
            ordered.push(pick.track);
            cursor = pick.track;
            const idx = remaining.indexOf(pick.track);
            if (idx >= 0) remaining.splice(idx, 1);
          }
          for (const next of ordered) {
            state.addToQueue(next);
          }
        })
        .catch(() => {});
    }, 1500);
  }, [tab, onClose, trial]);

  const playTracks = useCallback((items: readonly GatekeepTrack[]) => {
    if (!items.length) return;
    const player = usePlayerStore.getState();
    triggerHaptic('medium');
    player.clearQueue();
    player.playGatekeepTrack(items[0]);
    for (let i = 1; i < items.length; i++) {
      player.addToQueue(items[i]);
    }
    onClose();
  }, [onClose]);

  const playAllPreset = useCallback(() => {
    playTracks(tracks);
  }, [tracks, playTracks]);

  function rows(items: readonly GatekeepTrack[], offset = 0) {
    return items.map((track, i) => <TrackRow key={`${track.id}-${i}`} track={track} index={i + offset} onPlay={play} />);
  }
  function albumGrid(limit: number) {
    return <div className={styles.albums}>{albums.slice(0, limit).map(a =>
      <button key={a.id} className={styles.sleeve} type="button" onClick={() => search(a.title)}>
        <Cover src={a.artwork} /><strong>{a.title}</strong><small>{a.artist}{a.releaseDate && ` · ${a.releaseDate.slice(0, 4)}`}</small>
      </button>)}</div>;
  }
  function artistList(limit: number) {
    return <div className={styles.roster}>{artists.slice(0, limit).map(([name, genre]) =>
      <button type="button" key={name} onClick={() => search(name)}>
        <span>{name}<small>{genre}</small></span><ArrowUpRight size={16} />
      </button>)}</div>;
  }
  return (
    <CatalogDialog open={visible} title="Frequencies" onClose={onClose} testId="search-discovery-drawer">
      <CatalogHeader title="Frequencies" inputRef={input} prominent={trial} placeholder={trial ? "Search songs, artists, playlists" : "Search tracks, artists, albums"}
        query={trial ? trialQuery : query} onQuery={trial ? value => { setTrialQuery(value); setTab('Listen'); } : search} onClose={onClose} />
      <nav className={styles.nav} aria-label="Frequencies" onKeyDown={focusAdjacent}>
        {trial && <button type="button" onClick={() => navigate('Listen')} aria-current={trialOpen ? 'page' : undefined}>Listen</button>}
        {tabs.filter(name => !trial || !['Discover', 'Search', 'Tracks', 'Albums', 'Artists'].includes(name)).map(name => {
          const count = name === 'Tracks' ? tracks.length : name === 'Albums' ? albums.length : name === 'Queue' ? queue.length : 0;
          return <button type="button" key={name} onClick={() => navigate(name)}
            aria-current={tab === name ? 'page' : undefined} className={name === 'Migrate' ? styles.utilityStart : undefined}>
            {name}{count > 0 && <small>{count}</small>}
          </button>;
        })}
        {canUseVaultLibrary && (
          <button
            type="button"
            aria-pressed={vaultActive}
            onClick={() => {
              triggerHaptic('light');
              toggleVaultLibrary();
              setTab('Library');
            }}
            className={vaultActive ? '!text-emerald-300 font-semibold' : undefined}
            title="Switch between standard catalog and your private Vault Library"
          >
            Vault {vaultActive ? 'ON' : 'OFF'}
          </button>
        )}
      </nav>
      <div ref={body} className={styles.body}>
        <div key={tab} className={styles.page}>
          {visible && trialOpen && <MusicTrialCatalog query={trialQuery.trim()} onPlay={play} onPlayAll={playTracks} />}
          {catalogTab && loading && <p className={tab === 'Discover' ? styles.loadingFeature : styles.status} role="status">Loading recordings…</p>}
          {catalogTab && !loading && error && <div className={styles.notice} role="status">
            <span>{error}</span>
            <button type="button" onClick={selection.retry}>Retry</button>
          </div>}
          {tab === 'Discover' && <>
            {featured && <section className={styles.feature} aria-label="Featured recording">
              <div className={styles.featureArt}><Cover src={featured.albumArt} priority /></div>
              <div className={styles.featureText}>
                {featured.albumArt && <img className={styles.atmosphere} src={featured.albumArt} alt="" aria-hidden="true" />}
                <div className={styles.featureContent}>
                  <p className={styles.caption}>{presets[preset].name}</p>
                  <h2>{featured.title}</h2><p className={styles.byline}>{featured.artist}</p>
                  {featured.album && <p className={styles.release}>{featured.album}</p>}
                  <div className={styles.featureActions}>
                    <button type="button" className={styles.play} onClick={() => play(featured, 0)}
                      aria-label={`Play ${featured.title}`}><Play size={14} fill="currentColor" />Play</button>
                    <QueueActions track={featured} />
                  </div>
                </div>
              </div>
            </section>}
            <section><div className={styles.sectionHead}><h2>{vaultActive ? 'Vault catalog' : presets[preset].name}</h2>
              <div className="flex items-center gap-4">
                {tracks.length > 0 && <button type="button" onClick={playAllPreset}>Play playlist <Play size={12} fill="currentColor" /></button>}
                {tracks.length > 7 && <button type="button" onClick={() => navigate('Tracks')}>All tracks <ArrowRight size={14} /></button>}
              </div>
            </div>
            {!vaultActive && <nav className={styles.presets} aria-label="Discovery categories" onKeyDown={focusAdjacent}>{presets.map((p, i) =>
              <button type="button" key={p.name} aria-pressed={i === preset} onClick={() => setPreset(i)}>{p.name}</button>)}</nav>}
            {rows(tracks.slice(0, 7))}
            {!loading && !error && !tracks.length && <p className={styles.status}>No recordings in this selection.</p>}
            </section>
            {albums.length > 0 && <section><div className={styles.sectionHead}><h2>Album selections</h2>
              <button type="button" onClick={() => navigate('Albums')}>All albums <ArrowRight size={14} /></button>
            </div>{albumGrid(4)}</section>}
            <section><div className={styles.sectionHead}><h2>Artist spotlight</h2>
              <button type="button" onClick={() => navigate('Artists')}>All artists <ArrowRight size={14} /></button>
            </div>{artistList(4)}</section>
          </>}
          {(tab === 'Search' || tab === 'Tracks') && <>
            <div className={styles.sectionHead}><h2>{tab === 'Search' ? query.trim() ? 'Search results' : 'Browse tracks' : 'Tracks'}</h2>
              {!loading && !error && <small>{selection.total} recordings</small>}</div>
            {rows(tracks)}
            {!loading && !error && !tracks.length && <p className={styles.status}>No matching tracks. Try another title or artist.</p>}
            {tracks.length < selection.total && <button className={styles.load} type="button"
              onClick={selection.loadMore} disabled={selection.paging}>{selection.paging ? 'Loading…' : selection.pageError ? 'Retry loading tracks' : 'More tracks'}</button>}
          </>}
          {tab === 'Albums' && <><div className={styles.sectionHead}><h2>Albums</h2></div>
            {albumGrid(albums.length)}{!loading && !error && !albums.length && <p className={styles.status}>No albums in this selection.</p>}</>}
          {tab === 'Artists' && <><div className={styles.sectionHead}><h2>Artist spotlight</h2></div>{artistList(artists.length)}</>}
          {tab === 'Queue' && <><div className={styles.sectionHead}><h2>Play queue</h2><small>{queue.length} tracks</small></div>
            {rows(queue.slice(0, queueLimit))}
            {queue.length > queueLimit && <button className={styles.load} type="button" onClick={() => setQueueLimit(n => n + 48)}>More queued tracks</button>}
            {!queue.length && <p className={styles.status}>Your queue is empty. Add a track from Discover or Search.</p>}</>}
          {tab === 'Migrate' && <MigrateView />}
          {tab === 'Library' && <LibraryView />}
        </div>
      </div>
    </CatalogDialog>
  );
});

export default SearchDiscoveryDrawer;
