import type { GatekeepTrack, RepeatMode } from '../types';
import { AudiusProvider } from './AudiusProvider';

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const MODIFIERS = ['instrumental', 'karaoke', 'slowed', 'reverb', '8d', 'nightcore', 'sped up'];

function hasUnexpectedModifier(sourceTitle: string, candidateTitle: string): boolean {
  const src = sourceTitle.toLowerCase();
  const cand = candidateTitle.toLowerCase();
  return MODIFIERS.some((mod) => cand.includes(mod) && !src.includes(mod));
}

export const HIFI_STREAMING_MIRRORS = [
  'https://arran.monochrome.tf',
  'https://triton.squid.wtf',
  'https://wolf.qqdl.site',
  'https://maus.qqdl.site',
  'https://vogel.qqdl.site',
  'https://katze.qqdl.site',
  'https://hund.qqdl.site',
  'https://hifi.p1nkhamster.xyz',
] as const;

let mirrorRotationCursor = 0;

function extractStreamUrlFromHifiPayload(payload: any): string | null {
  const entries = Array.isArray(payload) ? payload : payload?.data ? [payload.data] : [payload];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    if (typeof entry.OriginalTrackUrl === 'string' && entry.OriginalTrackUrl.startsWith('http')) {
      return entry.OriginalTrackUrl;
    }
    const manifest = entry.manifest ?? entry.info?.manifest;
    if (!manifest) continue;
    try {
      const decoded =
        typeof manifest === 'string'
          ? typeof atob === 'function'
            ? atob(manifest)
            : Buffer.from(manifest, 'base64').toString('utf-8')
          : JSON.stringify(manifest);
      if (decoded.includes('<MPD')) continue;
      const parsed = typeof manifest === 'string' ? JSON.parse(decoded) : manifest;
      if (Array.isArray(parsed?.urls) && typeof parsed.urls[0] === 'string') {
        return parsed.urls[0];
      }
    } catch {
      // Try next entry
    }
  }
  return null;
}

/**
 * Queries Monochrome's public HiFi streaming mirrors (from instances.json) for an exact
 * title+artist match when tracks.monochrome.st is rate-limited or unavailable.
 */
export async function findMonochromeMirrorFallback(
  track: { title: string; artist: string; durationMs?: number },
  signal?: AbortSignal
): Promise<string | null> {
  const cleanTitle = normalize(track.title);
  const primaryArtist = normalize(track.artist.split(/[,&]/)[0] || track.artist);
  if (!cleanTitle || !primaryArtist) return null;

  const query = `${cleanTitle} ${primaryArtist}`.trim();
  const total = HIFI_STREAMING_MIRRORS.length;
  const startIdx = mirrorRotationCursor % total;
  mirrorRotationCursor = (mirrorRotationCursor + 1) % total;

  // Probe mirrors in parallel with a tight timeout so dead mirrors fail fast (~2.2s max, not 32s sequential).
  const probeMirror = async (mirror: string): Promise<string> => {
    if (signal?.aborted) throw new Error('Aborted');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = ctrl ? setTimeout(() => ctrl.abort(), 2200) : null;
    const reqSignal =
      signal && ctrl && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([signal, ctrl.signal])
        : (signal ?? ctrl?.signal);
    try {
      const searchRes = await fetch(`${mirror}/search/?s=${encodeURIComponent(query)}`, {
        signal: reqSignal,
      });
      if (!searchRes.ok) throw new Error(`Mirror search ${searchRes.status}`);
      const searchJson = await searchRes.json();
      const items: any[] = Array.isArray(searchJson?.data?.items)
        ? searchJson.data.items
        : Array.isArray(searchJson?.items)
          ? searchJson.items
          : [];

      let matchedId: string | number | null = null;
      for (const item of items.slice(0, 8)) {
        const candTitleRaw = String(item?.title || '');
        if (!candTitleRaw || hasUnexpectedModifier(track.title, candTitleRaw)) continue;
        const candTitle = normalize(candTitleRaw);
        const candArtist = normalize(
          item?.artist?.name ||
            (Array.isArray(item?.artists) ? item.artists.map((a: any) => a?.name).join(' ') : '') ||
            ''
        );
        const titleMatch =
          candTitle === cleanTitle || candTitle.startsWith(cleanTitle) || cleanTitle.startsWith(candTitle);
        const artistMatch =
          !candArtist || candArtist.includes(primaryArtist) || primaryArtist.includes(candArtist);
        if (!titleMatch || !artistMatch) continue;
        if (
          track.durationMs &&
          typeof item?.duration === 'number' &&
          Math.abs(track.durationMs - item.duration * 1000) > 20_000
        ) {
          continue;
        }
        if (item?.id) {
          matchedId = item.id;
          break;
        }
      }

      if (!matchedId) throw new Error('No match');

      // Prefer HIGH (320 kbps AAC) over giant LOSSLESS FLAC when recovering from stalls
      for (const quality of ['HIGH', 'LOSSLESS'] as const) {
        const trackRes = await fetch(`${mirror}/track/?id=${matchedId}&quality=${quality}`, {
          signal: reqSignal,
        });
        if (!trackRes.ok) continue;
        const trackJson = await trackRes.json();
        const streamUrl = extractStreamUrlFromHifiPayload(trackJson);
        if (streamUrl) return streamUrl;
      }
      throw new Error('No stream url');
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  };

  try {
    const orderedMirrors = Array.from({ length: total }, (_, i) => HIFI_STREAMING_MIRRORS[(startIdx + i) % total]);
    return await Promise.any(orderedMirrors.map(probeMirror));
  } catch {
    return null;
  }
}

/**
 * Resolves the single next track in the queue for gentle background preloading.
 */
export function resolveNextPreloadTrack(
  queue: readonly GatekeepTrack[],
  queueIndex: number,
  repeatMode: RepeatMode
): GatekeepTrack | null {
  if (!queue.length) return null;
  if (repeatMode === 'track') return null;
  const nextIndex = queueIndex + 1;
  if (nextIndex < queue.length) return queue[nextIndex] ?? null;
  if (repeatMode === 'queue' && queue.length > 1) return queue[0] ?? null;
  return null;
}

const audiusFallback = new AudiusProvider();
const compressedStreamCache = new Map<string, string>();

/**
 * Resolves a direct AAC stream (320 or 160 kbps) via `/api/catalog/fallback-stream` (JioSaavn CDN metadata lookup).
 */
export async function findExactJioSaavnFallback(
  track: { title: string; artist: string; durationMs?: number },
  signal?: AbortSignal,
  bitrate: 320 | 160 = 320,
  looseDuration = false
): Promise<string | null> {
  if (typeof window === 'undefined' || !track.title || !track.artist) return null;
  const cacheKey = `${normalize(track.title)}::${normalize(track.artist)}::${bitrate}::${looseDuration ? 'loose' : 'strict'}`;
  const cached = compressedStreamCache.get(cacheKey);
  if (cached) return cached;
  try {
    const params = new URLSearchParams({ title: track.title, artist: track.artist });
    if (track.durationMs && track.durationMs > 0) params.set('durationMs', String(Math.round(track.durationMs)));
    if (bitrate !== 320) params.set('bitrate', String(bitrate));
    if (looseDuration) params.set('looseDuration', '1');
    const headers = await (await import('../../lib/account/client')).musicRequestHeaders();
    const res = await fetch(`/api/catalog/fallback-stream?${params.toString()}`, {
      headers,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const streamUrl =
      typeof data?.streamUrl === 'string' && data.streamUrl.startsWith('https://') ? data.streamUrl : null;
    if (streamUrl) {
      if (compressedStreamCache.size >= 120) compressedStreamCache.clear();
      compressedStreamCache.set(cacheKey, streamUrl);
    }
    return streamUrl;
  } catch {
    return null;
  }
}

/**
 * Searches Audius (320 kbps MP3) for an exact title+artist+duration match
 * when the primary stream fails or rate-limits.
 */
export async function findExactAudiusFallback(
  track: { title: string; artist: string; durationMs?: number },
  signal?: AbortSignal
): Promise<string | null> {
  const cleanTitle = normalize(track.title);
  const primaryArtist = normalize(track.artist.split(/[,&]/)[0] || track.artist);
  if (!cleanTitle || !primaryArtist) return null;

  try {
    const res = await audiusFallback.search({ query: `${cleanTitle} ${primaryArtist}`, limit: 6, signal });
    for (const candidate of res.tracks) {
      const streamUrl = candidate.stream?.streamUrl || candidate.audioSrc;
      if (!streamUrl) continue;
      if (hasUnexpectedModifier(track.title, candidate.title)) continue;

      const candTitle = normalize(candidate.title);
      const candArtist = normalize(candidate.artist);
      const titleMatch = candTitle === cleanTitle || candTitle.startsWith(cleanTitle) || cleanTitle.startsWith(candTitle);
      const artistMatch = candArtist.includes(primaryArtist) || primaryArtist.includes(candArtist);
      if (!titleMatch || !artistMatch) continue;

      if (track.durationMs && candidate.durationMs && Math.abs(track.durationMs - candidate.durationMs) > 20_000) {
        continue;
      }
      return streamUrl;
    }
  } catch {
    // Fallback lookup is best-effort
  }
  return null;
}

/**
 * Resolves fast compressed CORS-enabled streams (JioSaavn 320/160 kbps AAC)
 * immediately without blocking on offline mirrors, falling back to HiFi mirrors & Audius if needed.
 */
export async function findAlternateStreamFallback(
  track: { title: string; artist: string; durationMs?: number },
  signal?: AbortSignal,
  opts: { bitrate?: 320 | 160; fastOnly?: boolean; looseDuration?: boolean } = {}
): Promise<{ url: string; expectedCORS: boolean } | null> {
  const bitrate = opts.bitrate ?? 320;
  const jiosaavnUrl = await findExactJioSaavnFallback(track, signal, bitrate, Boolean(opts.looseDuration));
  if (jiosaavnUrl) return { url: jiosaavnUrl, expectedCORS: true };
  if (opts.fastOnly) return null;

  const mirrorUrl = await findMonochromeMirrorFallback(track, signal);
  if (mirrorUrl) return { url: mirrorUrl, expectedCORS: false };

  const audiusUrl = await findExactAudiusFallback(track, signal).catch(() => null);
  if (audiusUrl) return { url: audiusUrl, expectedCORS: true };
  return null;
}
