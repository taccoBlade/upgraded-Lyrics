'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookmarkPlus, Check, Heart, Play } from 'lucide-react';
import { getMusicPage, type MusicPage } from '@/lib/youtubeMusic';
import { resolveGenreVoiceIntent } from '@/lib/voiceGenreCatalog';
import {
  curatedHomeConfig, curatedSections, findCuratedSection, getCuratedPlaylistPage,
  getCuratedPlaylistTracks, seasonalHolidaySection, extendShelfPlaylist, PLAYLIST_MINIMUM, type MusicRegion,
} from '@/lib/curatedCatalog';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { triggerHaptic } from '@/lib/haptics';
import type { GatekeepTrack } from '@/engine/types';
import type { MonochromeRelease } from '@/engine/catalog/MonochromeProvider';
import { TrackRow } from './TrackRow';
import { Cover } from './CatalogDialog';
import styles from './MusicTrialCatalog.module.css';

const mergeTracks = (...groups: GatekeepTrack[][]) =>
  [...new Map(groups.flat().map(track => [track.id, track])).values()];

const mergeAlbums = (...groups: readonly MonochromeRelease[][]) =>
  [...new Map(groups.flat().map(album => [album.id, album])).values()];

const catalogReleaseIndex = new Map<string, MonochromeRelease>(
  [
    ...curatedSections.English.flatMap(s => s.playlists),
    ...curatedSections.Hindi.flatMap(s => s.playlists),
    ...curatedHomeConfig.English.playlists.flatMap(s => s.items),
    ...curatedHomeConfig.Hindi.playlists.flatMap(s => s.items),
  ].map(item => [item.id, item]),
);

async function loadPlaylist(browse: string, signal: AbortSignal) {
  const result = await getMusicPage({ browse }, signal);
  if (!browse.startsWith('VL')) return result;
  const seen = new Set<string>();
  while (result.continuation && result.tracks.length < PLAYLIST_MINIMUM && seen.size < 5 &&
    !seen.has(result.continuation) && !signal.aborted) {
    const continuation = result.continuation;
    seen.add(continuation);
    const next = await getMusicPage({ browse, continuation }, signal).catch(() => null);
    if (!next) break;
    result.tracks = mergeTracks(result.tracks, next.tracks);
    result.continuation = next.continuation;
  }
  const tracks = extendShelfPlaylist(browse, result.tracks);
  return { ...result, tracks, relatedCount: tracks.length - result.tracks.length };
}

export function MusicTrialCatalog({
  query,
  onPlay,
  onPlayAll,
}: {
  query: string;
  onPlay: (track: GatekeepTrack, index: number) => void;
  onPlayAll?: (tracks: readonly GatekeepTrack[]) => void;
}) {
  const [region, setRegion] = useState<MusicRegion>('English');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [collection, setCollection] = useState<MonochromeRelease | null>(null);
  const [page, setPage] = useState<(MusicPage & { relatedCount?: number }) | null>(null);
  const [trending, setTrending] = useState<GatekeepTrack[] | null>(null);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [savedPlaylistIds, setSavedPlaylistIds] = useState<Record<string, boolean>>({});
  const [saveNotice, setSaveNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const moreController = useRef<AbortController | null>(null);
  const searching = Boolean(query.trim());
  const homeConfig = curatedHomeConfig[region];
  const category = categoryId ? findCuratedSection(region, categoryId) : null;
  const sections = curatedSections[region];
  const featured = trending?.[0];
  const featuredLiked = useLibraryStore(s => Boolean(featured && s.isFavourite(featured.id)));
  const libraryPlaylists = useLibraryStore(s => s.playlists);

  useEffect(() => { setCollection(null); setCategoryId(null); }, [query]);

  function selectRegion(next: MusicRegion) {
    if (next === region) return;
    setRegion(next);
    setCollection(null);
    setCategoryId(current => (current && findCuratedSection(next, current) ? current : null));
  }

  useEffect(() => {
    const controller = new AbortController();
    moreController.current?.abort();
    moreController.current = null;
    setLoadingMore(false);
    setError('');
    if (collection) {
      const curated = getCuratedPlaylistPage(collection.id);
      if (curated) { setPage(curated); return () => controller.abort(); }
      setPage(null);
    } else if (category && !searching) {
      const curatedTracks = category.curatedId ? getCuratedPlaylistTracks(category.curatedId) : [];
      setPage({ tracks: curatedTracks, albums: [...category.playlists] });
    } else if (searching) {
      setPage(null);
    } else {
      const curatedTracks = homeConfig.trending.curatedId ? getCuratedPlaylistTracks(homeConfig.trending.curatedId) : [];
      setTrending(curatedTracks.length ? curatedTracks : null);
      setPage(null);
    }

    const timer = window.setTimeout(async () => {
      try {
        if (collection) {
          const result = await loadPlaylist(collection.id, controller.signal);
          if (!controller.signal.aborted) setPage(result);
        } else if (searching) {
          const genreIntent = resolveGenreVoiceIntent(query, { defaultRegion: region });
          const songQuery = genreIntent ? genreIntent.liveSongQuery : query;
          const playlistQuery = genreIntent ? genreIntent.livePlaylistQuery : query;
          const curatedBrowse =
            genreIntent?.kind === 'genre' && genreIntent.playlistIds[0]
              ? loadPlaylist(genreIntent.playlistIds[0], controller.signal).catch(() => null)
              : Promise.resolve(null);
          const [songs, playlists, curatedLive] = await Promise.all([
            getMusicPage({ q: songQuery }, controller.signal),
            getMusicPage({ q: playlistQuery, type: 'playlists' }, controller.signal),
            curatedBrowse,
          ]);
          const matchedCards = genreIntent
            ? [...genreIntent.playlistIds, ...genreIntent.curatedIds]
                .map(id => catalogReleaseIndex.get(id))
                .filter((item): item is MonochromeRelease => Boolean(item))
            : [];
          const presetTracks = genreIntent
            ? genreIntent.curatedIds.flatMap(id => getCuratedPlaylistTracks(id))
            : [];
          if (!controller.signal.aborted) setPage({
            ...songs,
            tracks: genreIntent ? mergeTracks(curatedLive?.tracks ?? [], songs.tracks, presetTracks).slice(0, 60) : songs.tracks,
            albums: mergeAlbums(matchedCards, playlists.albums, songs.albums),
          });
        } else if (category) {
          const curatedTracks = category.curatedId ? getCuratedPlaylistTracks(category.curatedId) : [];
          const result = await loadPlaylist(category.tracksBrowseId, controller.signal);
          if (!controller.signal.aborted) setPage({
            albums: [...category.playlists],
            tracks: mergeTracks(curatedTracks, result.tracks),
            continuation: result.continuation,
          });
        } else {
          const curatedTracks = homeConfig.trending.curatedId ? getCuratedPlaylistTracks(homeConfig.trending.curatedId) : [];
          const result = await getMusicPage({ browse: homeConfig.trending.browseId }, controller.signal);
          if (!controller.signal.aborted) {
            setTrending(result.tracks.length ? mergeTracks(result.tracks, curatedTracks) : curatedTracks);
          }
        }
      } catch {
        if (controller.signal.aborted) return;
        const hasCategoryCurated = Boolean(!searching && !collection && category?.curatedId);
        const hasHomeCurated = Boolean(!searching && !collection && !category && homeConfig.trending.curatedId);
        if (!hasCategoryCurated && !hasHomeCurated) setError('Music is temporarily unavailable.');
      }
    }, searching ? 200 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); moreController.current?.abort(); };
  }, [query, region, collection, category, homeConfig, retry, searching]);

  async function more() {
    if (loadingMore || !page?.continuation) return;
    moreController.current?.abort();
    const controller = new AbortController();
    moreController.current = controller;
    setLoadingMore(true);
    try {
      const browseId = collection?.id || (!searching ? category?.tracksBrowseId : undefined);
      const next = await getMusicPage(
        { ...(browseId ? { browse: browseId } : { q: query }), continuation: page.continuation },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setPage(current => {
        if (!current) return current;
        const tracks = mergeTracks(current.tracks, next.tracks);
        const albums = searching && !collection ? mergeAlbums(current.albums, next.albums) : current.albums;
        const grew = tracks.length > current.tracks.length || albums.length > current.albums.length;
        return {
          tracks,
          albums,
          continuation: grew && next.continuation !== current.continuation ? next.continuation : undefined,
        };
      });
    } catch {
      if (!controller.signal.aborted) setError('Could not load more music.');
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }

  const languageSwitch = (
    <div className={styles.regions} role="group" aria-label="Music language">
      {(['English', 'Hindi'] as const).map(name => (
        <button key={name} type="button" aria-pressed={region === name} onClick={() => selectRegion(name)}>{name}</button>
      ))}
    </div>
  );

  async function saveCollectionToLibrary() {
    if (!collection || !page?.tracks.length || savingPlaylist) return;
    setSavingPlaylist(true);
    setSaveNotice('');
    try {
      triggerHaptic('medium');
      const store = useLibraryStore.getState();
      const existing = libraryPlaylists.find(p => p.title.trim().toLowerCase() === collection.title.trim().toLowerCase());
      const target = existing ?? await store.createPlaylist(
        collection.title,
        collection.artist === 'YouTube Music' ? 'Playlist' : collection.artist || '',
        collection.artwork,
      );
      await store.addTracksToPlaylist(target.id, page.tracks);
      setSavedPlaylistIds(prev => ({ ...prev, [collection.id]: true }));
      setSaveNotice(`Saved ${page.tracks.length} songs to "${target.title}"`);
    } catch {
      setSaveNotice('Could not save playlist to library.');
    } finally {
      setSavingPlaylist(false);
    }
  }

  function playTracks(tracks: readonly GatekeepTrack[]) {
    if (!tracks.length) return;
    if (onPlayAll) onPlayAll(tracks);
    else onPlay(tracks[0], 0);
  }

  const collectionSaved = Boolean(
    collection && (
      savedPlaylistIds[collection.id]
      || libraryPlaylists.some(p => p.title.trim().toLowerCase() === collection.title.trim().toLowerCase())
    ),
  );

  return <div className={styles.discovery}>
    {!searching && !collection && !category && <>
      <header className={styles.heading}>
        <div><h2>Find your next favorite</h2><p>Fresh picks, curated playlists, and songs worth coming back to.</p></div>
        {languageSwitch}
      </header>
      {new Date().getMonth() === 11 && <button type="button" className={styles.seasonal}
        onClick={() => setCategoryId(seasonalHolidaySection.id)}>
        <strong>Christmas favorites</strong><span>Open holiday playlists <ArrowRight size={15} aria-hidden="true" /></span>
      </button>}
      {featured && <div className={styles.hero}>
        <div className={styles.heroArt}><Cover src={featured.albumArt} priority /></div>
        <div className={styles.heroText}><span>{homeConfig.trending.title}</span>
          <h3>{featured.title}</h3><p>{featured.artist}</p>
          <div className={styles.heroActions}>
            <button type="button" onClick={() => onPlay(featured, 0)}><Play size={16} fill="currentColor" /> Play now</button>
            <button type="button" className={styles.secondaryAction} aria-pressed={featuredLiked}
              onClick={() => { triggerHaptic('light'); void useLibraryStore.getState().toggleFavourite(featured); }}>
              <Heart size={15} fill={featuredLiked ? 'currentColor' : 'none'} /> {featuredLiked ? 'In Library' : 'Add to Library'}
            </button>
          </div>
        </div>
      </div>}
      {!!trending?.length && <section className={styles.shelf}>
        <h3>{homeConfig.trending.title}</h3>
        <div className={styles.tracks}>{trending.slice(0, 8).map((track, index) =>
          <TrackRow key={track.id} track={track} index={index} onPlay={onPlay} />)}</div>
      </section>}
      {homeConfig.playlists.map(shelf => (
        <section key={shelf.title} className={styles.shelf}>
          <h3>{shelf.title}</h3>
          <div className={styles.cards}>{shelf.items.map(album => (
            <button type="button" key={album.id} className={styles.card} onClick={() => setCollection(album)}>
              <Cover src={album.artwork} /><strong>{album.title}</strong>
              <small>{album.artist === 'YouTube Music' ? 'Playlist' : album.artist || 'Playlist'}</small>
            </button>
          ))}</div>
        </section>
      ))}
      <section className={styles.shelf}>
        <h3>Browse everything</h3>
        <div className={styles.categoryGrid}>{sections.map(item => (
          <button type="button" key={item.id} className={styles.category} data-tone={item.tone} onClick={() => setCategoryId(item.id)}>
            {item.title}
          </button>
        ))}</div>
      </section>
    </>}
    {(searching || collection || category) && <>
      <header className={styles.heading}>
        <div>
          {(collection || category) && <button type="button" className={styles.back} onClick={() => collection ? setCollection(null) : setCategoryId(null)}><ArrowLeft size={16} /> Back</button>}
          <h2>{collection?.title || category?.title || 'Search results'}</h2>
          {collection?.artist && <p>{collection.artist === 'YouTube Music' ? 'Playlist' : collection.artist}
            {collection.id.startsWith('VL') && !!page?.tracks.length && ` · ${page.tracks.length} songs`}
            {!!page?.relatedCount && ` · includes ${page.relatedCount} related picks`}
          </p>}
          {collection && !!page?.tracks.length && <div className={styles.collectionActions}>
            <button type="button" className={styles.primaryAction} onClick={() => playTracks(page.tracks)}>
              <Play size={15} fill="currentColor" /> Play playlist
            </button>
            <button type="button" className={styles.secondaryAction} disabled={savingPlaylist} aria-pressed={collectionSaved}
              onClick={() => void saveCollectionToLibrary()}>
              {collectionSaved ? <Check size={15} /> : <BookmarkPlus size={15} />}
              {savingPlaylist ? 'Saving…' : collectionSaved ? 'Saved to Library' : 'Add to Library'}
            </button>
          </div>}
          {saveNotice && <p role="status" className={styles.saveNotice}>{saveNotice}</p>}
        </div>
        {!searching && !collection && category && languageSwitch}
      </header>
      {!collection && !!page?.albums.length && <section className={styles.shelf}><h3>{searching ? 'Playlists and albums' : 'Playlists'}</h3>
        <div className={styles.cards}>{page.albums.slice(0, 12).map(album => (
          <button type="button" key={album.id} className={styles.card} onClick={() => setCollection(album)}>
            <Cover src={album.artwork} /><strong>{album.title}</strong>
            <small>{album.artist === 'YouTube Music' ? 'Playlist' : album.artist || 'Playlist'}</small>
          </button>
        ))}</div></section>}
      {!!page?.tracks.length && <section className={styles.shelf}>
        <div className={styles.shelfHead}>
          <h3>Songs</h3>
          {!collection && <button type="button" className={styles.playAllLink} onClick={() => playTracks(page.tracks)}>
            <Play size={13} fill="currentColor" /> Play all
          </button>}
        </div>
        <div className={styles.tracks}>{page.tracks.map((track, index) =>
          <TrackRow key={track.id} track={track} index={index}
            onPlay={(collection?.releaseType === 'PLAYLIST' || (!collection && category)) && onPlayAll
              ? (_, start) => playTracks([...page.tracks.slice(start), ...page.tracks.slice(0, start)])
              : onPlay} />)}</div></section>}
      {page && !page.tracks.length && !page.albums.length && <p className={styles.status}>No music found. Try a song or artist.</p>}
      {page?.continuation && <button type="button" className={styles.more} onClick={more} disabled={loadingMore}>
        {loadingMore ? 'Loading…' : 'Show more'}</button>}
    </>}
    {((searching || collection || category) ? !page : trending === null) && !error && <p role="status" className={styles.status}>Loading music…</p>}
    {error && <p role="status" className={styles.status}>{error} <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
  </div>;
}
