import { MonochromeProvider } from '@/engine/catalog/MonochromeProvider';
import { getLibraryRepository } from '@/engine/library/repository';
import type { DbPlaylist } from '@/engine/library/types';
import type { GatekeepTrack, QueueOrigin } from '@/engine/types';
import { isFeatureEntitledForCurrentIdentity } from '@/lib/account/entitlements';
import { emitTelemetryEvent } from '@/lib/account/clientTelemetry';
import { hasMusicAccess } from '@/lib/account/musicTrial';
import { useIdentity } from '@/lib/account/session';
import { resolveGenreVoiceIntent, type VoiceGenreIntent } from '@/lib/voiceGenreCatalog';
import { getMusicPage, youtubeVideoId } from '@/lib/youtubeMusic';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';

export const UNWANTED_VARIANT_RE =
  /\b(remix|sped\s*up|slowed|reverb|nightcore|karaoke|tribute|cover|instrumental|8-bit|lofi|bootleg|mashup|edit)\b/i;

const APP_SUFFIX_RE = /\s+(?:on|in|from|using)\s+gatekeep(?:\s+app)?$/i;
const GENERIC_MUSIC_RE = /^(?:some\s+)?(?:music|songs?|tracks?|something)$/i;
const FAVOURITES_QUERY_RE =
  /^(?:my\s+)?(?:liked\s+songs?|favou?rites?(?:\s+songs?)?|loved\s+songs?)(?:\s+playlist)?$/i;

export interface AndroidVoiceSearchResult {
  handled: boolean;
  action: 'resumed' | 'favourites' | 'playlist' | 'genre' | 'catalog' | 'aborted' | 'not_found';
  query: string;
  trackTitle?: string;
  playlistTitle?: string;
}

type VoiceSearchWindow = Window & {
  __gatekeepPendingVoiceSearch?: string;
};

let sharedVaultCatalog: MonochromeProvider | null = null;
let activeController: AbortController | null = null;
let activeRequestSeq = 0;

function getVaultCatalog(): MonochromeProvider {
  if (!sharedVaultCatalog) sharedVaultCatalog = new MonochromeProvider();
  return sharedVaultCatalog;
}

function clearPendingWindowVoiceSearch(): void {
  if (typeof window === 'undefined') return;
  const win = window as VoiceSearchWindow;
  if ('__gatekeepPendingVoiceSearch' in win) {
    delete win.__gatekeepPendingVoiceSearch;
  }
}

function shouldStripLeadingPlay(tail: string): boolean {
  if (!tail) return false;
  if (/^play\s+/i.test(tail)) return true;
  if (/^(?:some|me)\s+\S+/i.test(tail)) return true;
  const cleanedTail = tail.replace(/^(?:some|me)\s+/i, '').trim();
  if (isGenericMusicRequest(cleanedTail) || isFavouritesVoiceQuery(cleanedTail)) return true;
  return Boolean(resolveGenreVoiceIntent(cleanedTail));
}

/** Normalize raw Android voice-search text without mangling song titles like "Play Date". */
export function normalizeVoiceSearchQuery(rawQuery: string): string {
  if (typeof rawQuery !== 'string') return '';
  const withoutSuffix = rawQuery
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(APP_SUFFIX_RE, '')
    .trim();
  const isQuoted = /^["'“”]/.test(withoutSuffix);
  let cleaned = withoutSuffix.replace(/^["'“”]+|["'“”]+$/g, '').trim();

  if (!isQuoted) {
    const playMatch = cleaned.match(/^play\s+(.+)$/i);
    if (playMatch && shouldStripLeadingPlay(playMatch[1].trim())) {
      cleaned = playMatch[1].trim().replace(/^(?:some|me)\s+(?=\S)/i, '').trim();
    }
  }
  return cleaned;
}

/** Case- and punctuation-insensitive normalization for title/artist matching. */
export function foldMatchText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGenericMusicRequest(query: string): boolean {
  return GENERIC_MUSIC_RE.test(query.trim());
}

export function isFavouritesVoiceQuery(query: string): boolean {
  return FAVOURITES_QUERY_RE.test(foldMatchText(query));
}

/** Match a user playlist unambiguously, allowing substring matches when "playlist" is spoken. */
export function pickMatchingPlaylist(
  playlists: readonly DbPlaylist[],
  query: string
): DbPlaylist | null {
  const normalized = foldMatchText(query);
  if (!normalized || playlists.length === 0) return null;

  const explicitPlaylist = /\bplaylist\b/i.test(query);
  const stripped = explicitPlaylist
    ? foldMatchText(query.replace(/\bplaylist\b/gi, ' ').replace(/^\s*my\s+/i, ''))
    : normalized;

  for (const playlist of playlists) {
    const title = foldMatchText(playlist.title);
    if (!title) continue;
    if (title === normalized || (explicitPlaylist && stripped && title === stripped)) {
      return playlist;
    }
  }

  if (!explicitPlaylist || stripped.length < 3) return null;

  let best: DbPlaylist | null = null;
  let bestScore = 0;
  for (const playlist of playlists) {
    const title = foldMatchText(playlist.title);
    if (!title) continue;
    let score = 0;
    if (title.startsWith(stripped)) score = 3;
    else if (title.includes(stripped) || stripped.includes(title)) score = 2;
    if (score > bestScore) {
      best = playlist;
      bestScore = score;
    }
  }
  return best;
}

/** Score a catalog candidate against the spoken song/artist query, deprioritizing covers and edits. */
export function scoreVoiceSearchTrack(track: GatekeepTrack, query: string): number {
  const queryFold = foldMatchText(query);
  const titleFold = foldMatchText(track.title);
  const artistFold = foldMatchText(track.artist);
  if (!titleFold || track.provider === 'demo') return Number.NEGATIVE_INFINITY;

  const wantsVariant = UNWANTED_VARIANT_RE.test(query);
  const isUnwantedVariant =
    !wantsVariant &&
    (UNWANTED_VARIANT_RE.test(track.title) || UNWANTED_VARIANT_RE.test(track.album || ''));

  let score = isUnwantedVariant ? -50 : 0;
  if (!queryFold) return score;

  if (titleFold === queryFold) score += 60;
  else if (titleFold.startsWith(queryFold)) score += 35;
  else if (titleFold.includes(queryFold)) score += 22;

  const qTokens = queryFold.split(' ').filter(Boolean);
  if (qTokens.length > 0) {
    const combined = `${titleFold} ${artistFold}`.trim();
    const matchedCount = qTokens.filter((token) => combined.includes(token)).length;
    if (matchedCount === qTokens.length) score += 25;
    score += Math.round((matchedCount / qTokens.length) * 20);
  }
  return score;
}

/** Pick the highest-scoring playable track while preserving API ordering on ties. */
export function pickVoiceSearchTrack(
  tracks: readonly GatekeepTrack[],
  query: string
): GatekeepTrack | null {
  const playable = tracks.filter(
    (track) => Boolean(track?.id && track?.title) && track.provider !== 'demo'
  );
  if (playable.length === 0) return null;

  let bestTrack = playable[0];
  let bestScore = scoreVoiceSearchTrack(bestTrack, query);
  for (let i = 1; i < playable.length; i++) {
    const score = scoreVoiceSearchTrack(playable[i], query);
    if (score > bestScore) {
      bestTrack = playable[i];
      bestScore = score;
    }
  }
  return bestTrack;
}

/**
 * Cleanly deduplicate and spread consecutive tracks by the same primary artist while optionally
 * picking a fresh top hit within the opening window so repeated genre asks stay varied.
 */
export function arrangeGenreQueueTracks(
  tracks: readonly GatekeepTrack[],
  query: string,
  rng: () => number = Math.random
): GatekeepTrack[] {
  const wantsVariant = UNWANTED_VARIANT_RE.test(query);
  const seen = new Set<string>();
  const clean: GatekeepTrack[] = [];
  for (const track of tracks) {
    if (!track?.id || !track.title || track.provider === 'demo' || seen.has(track.id)) continue;
    if (!wantsVariant && (UNWANTED_VARIANT_RE.test(track.title) || UNWANTED_VARIANT_RE.test(track.album || ''))) {
      continue;
    }
    seen.add(track.id);
    clean.push(track);
  }
  if (clean.length <= 2) return clean;

  // Spread same-artist tracks out slightly without burying top-ranked hits.
  const remaining = [...clean];
  const spread: GatekeepTrack[] = [];
  while (remaining.length > 0) {
    const prevArtist = foldMatchText(spread[spread.length - 1]?.artist.split(/[,&]/)[0] ?? '');
    let pickIdx = remaining.findIndex(
      (candidate) => foldMatchText(candidate.artist.split(/[,&]/)[0] ?? '') !== prevArtist
    );
    if (pickIdx < 0) pickIdx = 0;
    spread.push(remaining.splice(pickIdx, 1)[0]);
  }

  const headWindow = Math.min(4, spread.length);
  const startOffset = Math.floor(Math.max(0, Math.min(0.9999, rng())) * headWindow);
  return startOffset > 0
    ? [...spread.slice(startOffset), ...spread.slice(0, startOffset)]
    : spread;
}

function isVaultEnabled(): boolean {
  return (
    usePlayerStore.getState().isVaultLibraryEnabled &&
    isFeatureEntitledForCurrentIdentity('vaultLibrary')
  );
}

function hasPlayableMusicSession(): boolean {
  return hasMusicAccess(useIdentity.getState().user);
}

function startVoiceTrackList(
  tracks: readonly GatekeepTrack[],
  playlistId: string | undefined,
  origin: QueueOrigin
): boolean {
  const playable = tracks.filter(
    (track) => Boolean(track?.id && track?.title) && track.provider !== 'demo'
  );
  if (playable.length === 0) return false;

  const player = usePlayerStore.getState();
  player.clearQueue();
  player.playGatekeepTrack(playable[0], playlistId, origin);
  for (let i = 1; i < Math.min(playable.length, 60); i++) {
    player.addToQueue(playable[i], origin);
  }
  if (playable.length > 1) {
    player.optimizePlaylistQueueForFlow();
  }
  return true;
}

function resumeLoadedTrackIfAvailable(): boolean {
  const state = usePlayerStore.getState();
  if (state.mode === 'spotify') {
    void useSpotifyStore.getState().executePlaybackCommand('play');
    return true;
  }
  if (state.mode === 'demo' && state.currentTrack.id && state.currentTrack.title) {
    if (state.isPlaying && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('gatekeep-resume-audio'));
    } else {
      state.setIsPlaying(true);
    }
    return true;
  }
  return false;
}

async function waitForIdentityReady(signal: AbortSignal): Promise<void> {
  if (useIdentity.getState().ready || signal.aborted) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener('abort', done);
      resolve();
    };
    const unsubscribe = useIdentity.subscribe((state) => {
      if (state.ready) done();
    });
    const timer = setTimeout(done, 4000);
    signal.addEventListener('abort', done, { once: true });
    if (useIdentity.getState().ready) done();
  });
}

async function ensureLibraryInitialized(): Promise<void> {
  const library = useLibraryStore.getState();
  if (!library.isInitialized) {
    await library.initLibrary();
  }
}

async function enqueueFollowUpRadioTail(
  selected: GatekeepTrack,
  signal: AbortSignal
): Promise<void> {
  try {
    const videoId = youtubeVideoId(selected.id);
    if (videoId && hasPlayableMusicSession()) {
      const radio = await getMusicPage({ radio: videoId }, signal);
      if (signal.aborted) return;
      const state = usePlayerStore.getState();
      if (
        state.mode === 'demo' &&
        state.currentTrack.id === selected.id &&
        state.queue.some((t) => t.id === selected.id)
      ) {
        const pool = radio.tracks.filter(
          (t) => t.id !== selected.id && t.provider !== 'demo' && !UNWANTED_VARIANT_RE.test(t.title)
        );
        if (pool.length > 0) state.enqueueAutoplayTail(pool.slice(0, 12), selected);
      }
      return;
    }

    if (selected.provider === 'vault' && selected.artist && isVaultEnabled()) {
      const res = await getVaultCatalog().search(
        { query: selected.artist, limit: 12, source: 'vault', signal },
        false
      );
      if (signal.aborted) return;
      const state = usePlayerStore.getState();
      if (
        state.mode === 'demo' &&
        state.currentTrack.id === selected.id &&
        state.queue.some((t) => t.id === selected.id)
      ) {
        const seen = new Set(state.queue.map((t) => t.id));
        const pool = res.tracks.filter(
          (track) =>
            track.provider !== 'demo' &&
            !seen.has(track.id) &&
            !UNWANTED_VARIANT_RE.test(track.title) &&
            (seen.add(track.id), true)
        );
        if (pool.length > 0) state.enqueueAutoplayTail(pool.slice(0, 10), selected);
      }
    }
  } catch {
    // Keep the requested track playing cleanly even if follow-up radio lookup fails.
  }
}

async function tryPlaySavedPlaylist(
  playlist: DbPlaylist,
  requestSeq: number,
  signal: AbortSignal
): Promise<boolean> {
  const entries = await getLibraryRepository().getPlaylistEntries(playlist.id);
  if (signal.aborted || requestSeq !== activeRequestSeq) return false;
  const tracks = entries.map((entry) => entry.track).filter((t): t is GatekeepTrack => Boolean(t));
  return startVoiceTrackList(tracks, playlist.id, 'saved_playlist');
}

async function loadVaultMatches(query: string, signal: AbortSignal): Promise<GatekeepTrack[]> {
  if (!isVaultEnabled() || !query.trim()) return [];
  try {
    const res = await getVaultCatalog().search(
      { query, limit: 24, source: 'vault', signal },
      false
    );
    return res.tracks.filter((track) => track.provider !== 'demo');
  } catch {
    return [];
  }
}

async function playGenreVoiceIntent(
  intent: VoiceGenreIntent,
  rawQuery: string,
  requestSeq: number,
  signal: AbortSignal
): Promise<AndroidVoiceSearchResult> {
  const canStreamYt = hasPlayableMusicSession();

  if (intent.kind === 'similar_artist' && intent.artistQuery && canStreamYt) {
    try {
      const search = await getMusicPage({ q: intent.artistQuery }, signal);
      if (signal.aborted || requestSeq !== activeRequestSeq) {
        return { handled: false, action: 'aborted', query: rawQuery };
      }
      const seed = pickVoiceSearchTrack(search.tracks, intent.artistQuery) ?? search.tracks[0];
      if (seed) {
        const videoId = youtubeVideoId(seed.id);
        const radio = videoId ? await getMusicPage({ radio: videoId }, signal).catch(() => null) : null;
        if (signal.aborted || requestSeq !== activeRequestSeq) {
          return { handled: false, action: 'aborted', query: rawQuery };
        }
        const combined = arrangeGenreQueueTracks(
          [...(radio?.tracks ?? []), ...search.tracks],
          rawQuery
        );
        const finalQueue = combined.length > 0 ? combined : [seed];
        if (startVoiceTrackList(finalQueue.slice(0, 35), undefined, 'saved_playlist')) {
          return { handled: true, action: 'genre', query: rawQuery, playlistTitle: intent.label, trackTitle: finalQueue[0]?.title };
        }
      }
    } catch {
      // Fall through cleanly if radio fails.
    }
  }

  const vaultPoolPromise = loadVaultMatches(intent.vaultTerms.join(' ') || intent.region, signal);
  const curatedPoolPromise = canStreamYt && intent.curatedIds.length > 0
    ? import('@/lib/curatedCatalog')
        .then((mod) => intent.curatedIds.flatMap((id) => mod.getCuratedPlaylistTracks(id)))
        .catch(() => [] as GatekeepTrack[])
    : Promise.resolve([] as GatekeepTrack[]);

  const livePoolPromise = (async (): Promise<GatekeepTrack[]> => {
    if (!canStreamYt) return [];
    const browseTasks = intent.playlistIds
      .slice(0, 2)
      .map((id) => getMusicPage({ browse: id }, signal));

    const needsLivePlaylistLookup = intent.playlistIds.length === 0;
    const songTask = getMusicPage({ q: intent.liveSongQuery }, signal);
    const playlistSearchTask = needsLivePlaylistLookup
      ? getMusicPage({ q: intent.livePlaylistQuery, type: 'playlists' }, signal)
      : null;

    const settled = await Promise.allSettled([
      ...browseTasks,
      songTask,
      ...(playlistSearchTask ? [playlistSearchTask] : []),
    ]);
    if (signal.aborted) return [];

    const collected: GatekeepTrack[] = [];
    for (let i = 0; i < browseTasks.length; i++) {
      const res = settled[i];
      if (res.status === 'fulfilled') collected.push(...res.value.tracks);
    }

    if (playlistSearchTask) {
      const plRes = settled[settled.length - 1];
      const topPlaylist = plRes.status === 'fulfilled'
        ? plRes.value.albums.find((a) => a.id.startsWith('VL'))
        : undefined;
      if (topPlaylist) {
        try {
          const browsed = await getMusicPage({ browse: topPlaylist.id }, signal);
          if (!signal.aborted) collected.unshift(...browsed.tracks);
        } catch {
          // Use song search results if playlist browse fails.
        }
      }
    }

    const songRes = settled[browseTasks.length];
    if (songRes?.status === 'fulfilled') {
      collected.push(...songRes.value.tracks);
    }
    return collected;
  })();

  const [vaultPool, livePool, curatedPool] = await Promise.all([
    vaultPoolPromise,
    livePoolPromise,
    curatedPoolPromise,
  ]);
  if (signal.aborted || requestSeq !== activeRequestSeq) {
    return { handled: false, action: 'aborted', query: rawQuery };
  }

  const combined = arrangeGenreQueueTracks([...livePool, ...vaultPool, ...curatedPool], rawQuery);
  if (startVoiceTrackList(combined.slice(0, 35), undefined, 'saved_playlist')) {
    return {
      handled: true,
      action: 'genre',
      query: rawQuery,
      playlistTitle: intent.label,
      trackTitle: combined[0]?.title,
    };
  }
  return { handled: false, action: 'not_found', query: rawQuery };
}

async function handleGenericStartMusic(
  query: string,
  requestSeq: number,
  signal: AbortSignal
): Promise<AndroidVoiceSearchResult> {
  await ensureLibraryInitialized();
  if (signal.aborted || requestSeq !== activeRequestSeq) {
    return { handled: false, action: 'aborted', query };
  }

  const library = useLibraryStore.getState();
  if (startVoiceTrackList(library.favourites, undefined, 'saved_playlist')) {
    return { handled: true, action: 'favourites', query, trackTitle: library.favourites[0]?.title };
  }

  for (const playlist of library.playlists.slice(0, 5)) {
    if (await tryPlaySavedPlaylist(playlist, requestSeq, signal)) {
      return { handled: true, action: 'playlist', query, playlistTitle: playlist.title };
    }
    if (signal.aborted || requestSeq !== activeRequestSeq) {
      return { handled: false, action: 'aborted', query };
    }
  }

  if (hasPlayableMusicSession()) {
    try {
      const { curatedHomeConfig, getCuratedPlaylistTracks } = await import('@/lib/curatedCatalog');
      const live = await getMusicPage({ browse: curatedHomeConfig.English.trending.browseId }, signal)
        .catch(() => null);
      if (signal.aborted || requestSeq !== activeRequestSeq) {
        return { handled: false, action: 'aborted', query };
      }
      const fallback = curatedHomeConfig.English.trending.curatedId
        ? getCuratedPlaylistTracks(curatedHomeConfig.English.trending.curatedId)
        : [];
      const tracks = arrangeGenreQueueTracks([...(live?.tracks ?? []), ...fallback], '');
      if (startVoiceTrackList(tracks.slice(0, 24), undefined, 'user_queue')) {
        return { handled: true, action: 'catalog', query, trackTitle: tracks[0]?.title };
      }
    } catch {
      // Fall through to Vault check if present.
    }
  }

  const vaultTracks = await loadVaultMatches('all', signal);
  if (signal.aborted || requestSeq !== activeRequestSeq) {
    return { handled: false, action: 'aborted', query };
  }
  if (startVoiceTrackList(vaultTracks.slice(0, 24), undefined, 'user_queue')) {
    return { handled: true, action: 'catalog', query, trackTitle: vaultTracks[0]?.title };
  }

  return { handled: false, action: 'not_found', query };
}

/** Resolve and immediately begin playback for an Android Assistant / MediaBrowser search query. */
export async function handleAndroidPlaySearch(rawQuery: string): Promise<AndroidVoiceSearchResult> {
  const startedAt = Date.now();
  const res = await runAndroidPlaySearch(rawQuery);
  if (res.action !== 'aborted') {
    emitTelemetryEvent({
      kind: 'voice_search',
      severity: res.handled ? 'info' : 'warn',
      trackTitle: res.trackTitle || res.playlistTitle || '',
      latencyMs: Date.now() - startedAt,
      message: res.query || '(empty voice query)',
      details: { action: res.action, handled: res.handled },
    });
  }
  return res;
}

async function runAndroidPlaySearch(rawQuery: string): Promise<AndroidVoiceSearchResult> {
  clearPendingWindowVoiceSearch();
  const query = normalizeVoiceSearchQuery(rawQuery);

  if (!query && resumeLoadedTrackIfAvailable()) {
    return { handled: true, action: 'resumed', query };
  }

  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  const requestSeq = ++activeRequestSeq;
  const { signal } = controller;

  await waitForIdentityReady(signal);
  if (signal.aborted || requestSeq !== activeRequestSeq) {
    return { handled: false, action: 'aborted', query };
  }

  if (!query || isGenericMusicRequest(query)) {
    return handleGenericStartMusic(query, requestSeq, signal);
  }

  await ensureLibraryInitialized();
  if (signal.aborted || requestSeq !== activeRequestSeq) {
    return { handled: false, action: 'aborted', query };
  }

  const library = useLibraryStore.getState();
  if (
    isFavouritesVoiceQuery(query) &&
    startVoiceTrackList(library.favourites, undefined, 'saved_playlist')
  ) {
    return {
      handled: true,
      action: 'favourites',
      query,
      trackTitle: library.favourites[0]?.title,
    };
  }

  const matchedPlaylist = pickMatchingPlaylist(library.playlists, query);
  if (matchedPlaylist && (await tryPlaySavedPlaylist(matchedPlaylist, requestSeq, signal))) {
    return {
      handled: true,
      action: 'playlist',
      query,
      playlistTitle: matchedPlaylist.title,
    };
  }
  if (signal.aborted || requestSeq !== activeRequestSeq) {
    return { handled: false, action: 'aborted', query };
  }

  const genreIntent = resolveGenreVoiceIntent(query);
  if (genreIntent) {
    return playGenreVoiceIntent(genreIntent, query, requestSeq, signal);
  }

  if (isVaultEnabled()) {
    const vaultTracks = await loadVaultMatches(query, signal);
    if (signal.aborted || requestSeq !== activeRequestSeq) {
      return { handled: false, action: 'aborted', query };
    }
    const vaultMatch = pickVoiceSearchTrack(vaultTracks, query);
    if (
      vaultMatch &&
      scoreVoiceSearchTrack(vaultMatch, query) >= 30 &&
      startVoiceTrackList([vaultMatch], undefined, 'user_queue')
    ) {
      void enqueueFollowUpRadioTail(vaultMatch, signal);
      return { handled: true, action: 'catalog', query, trackTitle: vaultMatch.title };
    }
  }

  if (hasPlayableMusicSession()) {
    try {
      const page = await getMusicPage({ q: query }, signal);
      if (signal.aborted || requestSeq !== activeRequestSeq) {
        return { handled: false, action: 'aborted', query };
      }
      const selected = pickVoiceSearchTrack(page.tracks, query);
      if (selected && startVoiceTrackList([selected], undefined, 'user_queue')) {
        void enqueueFollowUpRadioTail(selected, signal);
        return { handled: true, action: 'catalog', query, trackTitle: selected.title };
      }
    } catch {
      // Fall back only to a strong user-favourites match if catalog lookup fails.
    }
  }

  const favMatch = pickVoiceSearchTrack(library.favourites, query);
  if (
    favMatch &&
    scoreVoiceSearchTrack(favMatch, query) >= 45 &&
    startVoiceTrackList([favMatch], undefined, 'saved_playlist')
  ) {
    return { handled: true, action: 'favourites', query, trackTitle: favMatch.title };
  }

  return { handled: false, action: 'not_found', query };
}

/** Consume any voice search queued on window before MediaSessionSync finished mounting. */
export function consumePendingAndroidVoiceSearch(): Promise<AndroidVoiceSearchResult> | null {
  if (typeof window === 'undefined') return null;
  const win = window as VoiceSearchWindow;
  if (typeof win.__gatekeepPendingVoiceSearch !== 'string') return null;
  const pending = win.__gatekeepPendingVoiceSearch;
  delete win.__gatekeepPendingVoiceSearch;
  return handleAndroidPlaySearch(pending);
}
