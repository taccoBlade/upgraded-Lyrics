import { cleanArtistName, cleanTrackTitle, isLikelyTrackMatch } from './lrclib';

const OFFICIAL_ARTWORK_HOSTS = /(?:mzstatic\.com|saavncdn\.com|scdn\.co|\/api\/vault\/artwork\/)/i;
const GENERIC_LABEL_RE =
  /^(?:t-?series|sony\s*music(?:\s*india)?|zee\s*music(?:\s*company)?|saregama(?:\s*music)?|tips(?:\s*official)?|speed\s*records|yrf|yash\s*raj\s*films|white\s*hill\s*music|desi\s*music\s*factory|times\s*music|eros\s*now|shemaroo|various\s*artists|unknown\s*artist|vevo)$/i;
const SPAM_MODIFIER_RE = /\b(karaoke|instrumental|tribute|cover|made famous|slowed|reverb|sped up|nightcore|8d audio|remix)\b/i;
const YT_VIEWS_NOISE_RE =
  /\s*(?:\(|\[)?\b(?:\d+(?:\.\d+)?\s*[mkb]\+?\s*views|most viewed|4k(?:\s*video)?|ultra\s*hd|hd\s*video)\b(?:\)|\])?/gi;

const MAX_CACHE_ENTRIES = 2000;
const artworkCache = new Map<string, string | null>();
const inFlightLookups = new Map<string, Promise<string | null>>();

function setCacheEntry(key: string, value: string | null) {
  if (artworkCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = artworkCache.keys().next().value;
    if (oldest !== undefined) artworkCache.delete(oldest);
  }
  artworkCache.set(key, value);
}

export function isOfficialCoverUrl(url?: string | null): boolean {
  return Boolean(url && OFFICIAL_ARTWORK_HOSTS.test(url));
}

function normalizeArtworkQuery(title: string, artist: string) {
  const withoutViews = title.replace(YT_VIEWS_NOISE_RE, ' ').replace(/\s+/g, ' ').trim();
  const cleanedTitle = cleanTrackTitle(withoutViews) || withoutViews;
  const rawPrimaryArtist = cleanArtistName(artist).replace(/\s*-\s*Topic$/i, '').trim();
  const isLabel = !rawPrimaryArtist || GENERIC_LABEL_RE.test(rawPrimaryArtist);

  let inferredArtist = isLabel ? '' : rawPrimaryArtist;
  let coreTitle = cleanedTitle;
  const segments = withoutViews.split(/\s*[|]\s*|\s+-\s+/).map((s) => s.trim()).filter(Boolean);
  if (segments.length >= 2) {
    coreTitle = cleanTrackTitle(segments[0]) || segments[0];
    if (!inferredArtist) {
      const candidateSeg = cleanArtistName(segments[1]);
      if (candidateSeg && !GENERIC_LABEL_RE.test(candidateSeg) && candidateSeg.length <= 60) {
        inferredArtist = candidateSeg;
      }
    }
  }

  return {
    title: coreTitle,
    artist: inferredArtist,
  };
}

function cacheKey(title: string, artist: string): string {
  return `${title.toLocaleLowerCase().trim()}::${artist.toLocaleLowerCase().trim()}`;
}

function normTokens(value: string): string {
  return value.toLocaleLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function hasDisallowedModifier(expectedTitle: string, candidateTitle: string): boolean {
  const expLower = expectedTitle.toLocaleLowerCase();
  const candLower = candidateTitle.toLocaleLowerCase();
  const match = candLower.match(SPAM_MODIFIER_RE);
  if (!match) return false;
  return !expLower.includes(match[1].toLocaleLowerCase());
}

export async function queryItunesCover(
  rawTitle: string,
  rawArtist: string,
  signal?: AbortSignal
): Promise<string | null> {
  const { title, artist } = normalizeArtworkQuery(rawTitle, rawArtist);
  if (!title || signal?.aborted) return null;
  const term = artist ? `${artist} ${title}` : title;
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=6`,
      {
        headers: { Accept: 'application/json' },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(2600)]) : AbortSignal.timeout(2600),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: Array<{ trackName?: string; artistName?: string; artworkUrl100?: string }>;
    };
    const results = Array.isArray(json.results) ? json.results : [];
    for (const item of results) {
      if (!item.trackName || !item.artworkUrl100) continue;
      if (hasDisallowedModifier(title, item.trackName)) continue;
      const matched = artist
        ? isLikelyTrackMatch(title, artist, item.trackName, item.artistName || '')
        : normTokens(cleanTrackTitle(item.trackName)) === normTokens(title);
      if (!matched) continue;
      return item.artworkUrl100
        .replace(/^http:\/\//i, 'https://')
        .replace(/\/\d+x\d+bb\./i, '/600x600bb.');
    }
  } catch {
    // Try fallback source
  }
  return null;
}

async function queryJioSaavnCover(
  rawTitle: string,
  rawArtist: string,
  signal?: AbortSignal
): Promise<string | null> {
  const { title, artist } = normalizeArtworkQuery(rawTitle, rawArtist);
  const query = artist ? `${title} ${artist}` : title;
  if (!query) return null;
  try {
    const res = await fetch(
      `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&cc=in&includeMetaTags=1&n=6&q=${encodeURIComponent(query)}`,
      {
        headers: { Accept: 'application/json' },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(2600)]) : AbortSignal.timeout(2600),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: Array<{
        song?: string;
        title?: string;
        image?: string;
        primary_artists?: string;
        singers?: string;
        more_info?: { primary_artists?: string };
      }>;
    };
    const results = Array.isArray(json.results) ? json.results : [];
    for (const item of results) {
      const candTitle = String(item.song || item.title || '').trim();
      const rawImage = typeof item.image === 'string' ? item.image.trim() : '';
      if (!candTitle || !rawImage) continue;
      if (hasDisallowedModifier(title, candTitle)) continue;
      const candArtist = String(item.more_info?.primary_artists || item.primary_artists || item.singers || '');
      const matched = artist
        ? isLikelyTrackMatch(title, artist, candTitle, candArtist)
        : normTokens(cleanTrackTitle(candTitle)) === normTokens(title);
      if (!matched) continue;
      return rawImage
        .replace(/^http:\/\//i, 'https://')
        .replace(/-(?:50x50|150x150)\./i, '-500x500.');
    }
  } catch {
    // Graceful miss
  }
  return null;
}

export async function fetchOfficialCoverArt(
  rawTitle: string,
  rawArtist: string,
  signal?: AbortSignal
): Promise<string | null> {
  const { title, artist } = normalizeArtworkQuery(rawTitle, rawArtist);
  if (!title) return null;

  const key = cacheKey(title, artist);
  if (artworkCache.has(key)) return artworkCache.get(key) ?? null;

  const existing = inFlightLookups.get(key);
  if (existing) return existing;

  const job = (async () => {
    const [itunes, saavn] = await Promise.all([
      queryItunesCover(title, artist, signal),
      queryJioSaavnCover(title, artist, signal),
    ]);
    const chosen = itunes ?? saavn;
    if (chosen) {
      setCacheEntry(key, chosen);
      return chosen;
    }
    if (!signal?.aborted) setCacheEntry(key, null);
    return null;
  })().finally(() => {
    inFlightLookups.delete(key);
  });

  inFlightLookups.set(key, job);
  return job;
}

export async function enrichTracksClientFallback<
  T extends { title: string; artist: string; albumArt: string }
>(tracks: readonly T[], signal?: AbortSignal): Promise<T[]> {
  if (typeof window === 'undefined' || tracks.length === 0 || signal?.aborted) return [...tracks];
  const unresolved = tracks.filter((t) => t.title && !isOfficialCoverUrl(t.albumArt)).slice(0, 12);
  if (unresolved.length === 0) return [...tracks];

  const batchSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(1400)])
    : AbortSignal.timeout(1400);

  const resolved = new Map<string, string>();
  await Promise.all(
    unresolved.map(async (track) => {
      const { title, artist } = normalizeArtworkQuery(track.title, track.artist);
      const k = cacheKey(title, artist);
      if (artworkCache.has(k)) {
        const hit = artworkCache.get(k);
        if (hit) resolved.set(k, hit);
        return;
      }
      const cover = await queryItunesCover(track.title, track.artist, batchSignal).catch(() => null);
      if (cover) {
        setCacheEntry(k, cover);
        resolved.set(k, cover);
      }
    })
  );

  if (resolved.size === 0) return [...tracks];
  return tracks.map((track) => {
    if (isOfficialCoverUrl(track.albumArt)) return track;
    const { title, artist } = normalizeArtworkQuery(track.title, track.artist);
    const cover = resolved.get(cacheKey(title, artist));
    return cover ? { ...track, albumArt: cover } : track;
  });
}

export async function enrichTracksWithOfficialArtwork<
  T extends { title: string; artist: string; albumArt: string }
>(tracks: readonly T[], signal?: AbortSignal): Promise<T[]> {
  if (tracks.length === 0 || signal?.aborted) return [...tracks];

  const batchSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(3500)])
    : AbortSignal.timeout(3500);

  const uniqueKeys = new Map<string, { title: string; artist: string }>();
  for (const track of tracks) {
    if (isOfficialCoverUrl(track.albumArt)) continue;
    const { title, artist } = normalizeArtworkQuery(track.title, track.artist);
    if (!title) continue;
    const key = cacheKey(title, artist);
    if (!uniqueKeys.has(key)) uniqueKeys.set(key, { title: track.title, artist: track.artist });
  }

  if (uniqueKeys.size === 0) return [...tracks];

  const entries = Array.from(uniqueKeys.entries());
  const resolved = new Map<string, string>();
  const concurrency = Math.min(6, entries.length);
  let cursor = 0;

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (!batchSignal.aborted) {
        const index = cursor++;
        if (index >= entries.length) break;
        const [key, item] = entries[index];
        const cover = await fetchOfficialCoverArt(item.title, item.artist, batchSignal).catch(() => null);
        if (cover) resolved.set(key, cover);
      }
    })
  );

  if (resolved.size === 0) return [...tracks];

  return tracks.map((track) => {
    if (isOfficialCoverUrl(track.albumArt)) return track;
    const { title, artist } = normalizeArtworkQuery(track.title, track.artist);
    const cover = resolved.get(cacheKey(title, artist));
    return cover ? { ...track, albumArt: cover } : track;
  });
}
