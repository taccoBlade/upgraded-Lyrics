import { requireAccount } from '@/lib/account/requireAccount';
import {
  detectPlatformUrl,
  extractBalancedJsonObject,
  extractGenericPlatformHtml,
  extractSpotifyEmbedHtml,
  extractYouTubePlaylistHtml,
  isAllowedMigrateUrl,
  parseDeezerApiPayload,
  parseDurationMs,
  parseJioSaavnApiPayload,
  parseYouTubeOEmbedPayload,
  parseYouTubeTrackMeta,
} from '@/engine/library/importer/PlatformExtractor';
import type { RawImportPlaylist } from '@/engine/library/types';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface SafeFetchResult {
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
}

async function safePlatformFetch(
  rawUrl: string,
  signal: AbortSignal,
  accept = 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  maxRedirects = 3
): Promise<SafeFetchResult | null> {
  let current = isAllowedMigrateUrl(rawUrl);
  for (let hop = 0; hop <= maxRedirects && current; hop++) {
    const res = await fetch(current.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': DESKTOP_UA,
        Accept: accept,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      try {
        const nextUrl = new URL(loc, current).toString();
        current = isAllowedMigrateUrl(nextUrl);
        continue;
      } catch {
        return null;
      }
    }

    const rawText = await res.text();
    return {
      finalUrl: current.toString(),
      status: res.status,
      contentType: res.headers.get('content-type') || '',
      body: rawText.slice(0, 4_000_000),
    };
  }
  return null;
}

async function resolveFinalPlatformUrl(rawUrl: string, signal: AbortSignal): Promise<URL | null> {
  let current = isAllowedMigrateUrl(rawUrl);
  if (!current) return null;
  const host = current.hostname.toLowerCase();
  if (
    host === 'spotify.link' ||
    host === 'spotify.app.link' ||
    host === 'youtu.be' ||
    host === 'deezer.page.link' ||
    host === 'link.deezer.com' ||
    host === 'on.soundcloud.com'
  ) {
    const fetched = await safePlatformFetch(current.toString(), signal);
    if (fetched?.finalUrl) {
      current = isAllowedMigrateUrl(fetched.finalUrl) ?? current;
    }
  }
  return current;
}

async function extractSpotifyPlaylist(url: URL, signal: AbortSignal): Promise<RawImportPlaylist | null> {
  const resolved = (await resolveFinalPlatformUrl(url.toString(), signal)) ?? url;
  const match = resolved.pathname.match(/\/(playlist|album|track)\/([a-zA-Z0-9]{22})/);
  if (match) {
    const [, kind, id] = match;
    const embedUrl = `https://open.spotify.com/embed/${kind.toLowerCase()}/${id}`;
    const embedRes = await safePlatformFetch(embedUrl, signal);
    if (embedRes && embedRes.status < 400) {
      const parsed = extractSpotifyEmbedHtml(embedRes.body, resolved.toString());
      if (parsed && parsed.tracks.length > 0) return parsed;
    }
  }

  const pageRes = await safePlatformFetch(resolved.toString(), signal);
  if (pageRes && pageRes.status < 400) {
    const parsed = extractSpotifyEmbedHtml(pageRes.body, resolved.toString());
    if (parsed && parsed.tracks.length > 0) return parsed;
  }

  // Last-resort official oEmbed single item
  const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(resolved.toString())}`;
  try {
    const oe = await fetch(oembedUrl, {
      headers: { Accept: 'application/json', 'User-Agent': DESKTOP_UA },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    });
    if (oe.ok) {
      const json = (await oe.json()) as { title?: string; thumbnail_url?: string };
      if (json?.title) {
        return {
          name: json.title,
          sourceUrl: resolved.toString(),
          coverArt: json.thumbnail_url,
          tracks: [{ originalPosition: 0, title: json.title, artist: 'Unknown Artist', durationMs: 180_000 }],
        };
      }
    }
  } catch {
    // Ignore oEmbed failure
  }
  return null;
}

function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (host === 'youtu.be') {
    return url.pathname.replace(/^\/+/, '').split('/')[0] || null;
  }
  const vParam = url.searchParams.get('v');
  if (vParam) return vParam;
  const pathMatch = url.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{6,})/);
  return pathMatch?.[1] ?? null;
}

async function extractYouTube(
  url: URL,
  signal: AbortSignal
): Promise<{ playlist: RawImportPlaylist | null; error?: string }> {
  const resolved = (await resolveFinalPlatformUrl(url.toString(), signal)) ?? url;
  const listId = resolved.searchParams.get('list')?.trim();
  const videoId = extractYouTubeVideoId(resolved);

  if (listId) {
    if (listId === 'WL' || listId === 'LL' || listId === 'LM') {
      return {
        playlist: null,
        error: 'Private YouTube lists (Watch Later / Liked) cannot be fetched. Make the playlist Unlisted or Public first.',
      };
    }

    const candidates = listId.startsWith('RD') && videoId
      ? [`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&list=${encodeURIComponent(listId)}&hl=en`]
      : [
          `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}&hl=en`,
          `https://music.youtube.com/playlist?list=${encodeURIComponent(listId)}&hl=en`,
        ];

    for (const candidateUrl of candidates) {
      const pageRes = await safePlatformFetch(candidateUrl, signal);
      if (pageRes && pageRes.status < 400) {
        const parsed = extractYouTubePlaylistHtml(pageRes.body, resolved.toString());
        if (parsed && parsed.tracks.length > 0) {
          return { playlist: parsed };
        }
      }
    }
  }

  if (videoId) {
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const oembedRes = await safePlatformFetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
      signal,
      'application/json'
    );
    if (oembedRes && oembedRes.status < 400) {
      try {
        const json = JSON.parse(oembedRes.body);
        const parsed = parseYouTubeOEmbedPayload(json, watchUrl);
        if (parsed) return { playlist: parsed };
      } catch {
        // Fall through to watch HTML
      }
    }

    const watchHtml = await safePlatformFetch(`${watchUrl}&hl=en`, signal);
    if (watchHtml && watchHtml.status < 400) {
      const playerResp = extractBalancedJsonObject(watchHtml.body, [
        'var ytInitialPlayerResponse = ',
        'window["ytInitialPlayerResponse"] = ',
      ]);
      const details = playerResp?.videoDetails;
      if (details?.title) {
        const meta = parseYouTubeTrackMeta(String(details.title), String(details.author || ''));
        return {
          playlist: {
            name: `${meta.title}${meta.artist !== 'Unknown Artist' ? ` — ${meta.artist}` : ''}`,
            sourceUrl: watchUrl,
            tracks: [
              {
                originalPosition: 0,
                title: meta.title,
                artist: meta.artist,
                durationMs: parseDurationMs(details.lengthSeconds),
                sourceUrl: watchUrl,
              },
            ],
          },
        };
      }
    }
  }

  return { playlist: null };
}

async function extractDeezer(url: URL, signal: AbortSignal): Promise<RawImportPlaylist | null> {
  const resolved = (await resolveFinalPlatformUrl(url.toString(), signal)) ?? url;
  const match = resolved.pathname.match(/\/(?:[a-z]{2}\/)?(playlist|album|track)\/(\d+)/i);
  if (match) {
    const [, kind, id] = match;
    try {
      const apiRes = await fetch(`https://api.deezer.com/${kind.toLowerCase()}/${id}`, {
        headers: { Accept: 'application/json', 'User-Agent': DESKTOP_UA },
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
      });
      if (apiRes.ok) {
        const data = await apiRes.json();
        const parsed = parseDeezerApiPayload(data, resolved.toString());
        if (parsed) return parsed;
      }
    } catch {
      // Fallback to HTML
    }
  }
  const htmlRes = await safePlatformFetch(resolved.toString(), signal);
  return htmlRes && htmlRes.status < 400 ? extractGenericPlatformHtml(htmlRes.body, resolved.toString()) : null;
}

async function extractJioSaavn(url: URL, signal: AbortSignal): Promise<RawImportPlaylist | null> {
  const parts = url.pathname.split('/').filter(Boolean);
  const token = parts[parts.length - 1];
  const saavnType = url.pathname.includes('/album/')
    ? 'album'
    : url.pathname.includes('/song/')
      ? 'song'
      : 'playlist';

  if (token && /^[a-zA-Z0-9_-]{4,64}$/.test(token)) {
    const apiUrl = `https://www.jiosaavn.com/api.php?__call=webapi.get&token=${encodeURIComponent(token)}&type=${saavnType}&_format=json&_marker=0&api_version=4&ctx=web6dot0`;
    const apiRes = await safePlatformFetch(apiUrl, signal, 'application/json');
    if (apiRes && apiRes.status < 400) {
      try {
        const data = JSON.parse(apiRes.body);
        const parsed = parseJioSaavnApiPayload(data, url.toString());
        if (parsed) return parsed;
      } catch {
        // Fallback to HTML
      }
    }
  }
  const htmlRes = await safePlatformFetch(url.toString(), signal);
  return htmlRes && htmlRes.status < 400 ? extractGenericPlatformHtml(htmlRes.body, url.toString()) : null;
}

export async function POST(request: Request) {
  const denied = await requireAccount(request);
  if (denied) return denied;

  let body: { url?: string };
  try {
    body = (await request.json()) as { url?: string };
  } catch {
    return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
  const detected = detectPlatformUrl(rawUrl);
  if (!detected) {
    return Response.json(
      {
        error:
          'Unsupported or invalid URL. Paste a Spotify, YouTube, YouTube Music, Apple Music, JioSaavn, Deezer, Tidal, or SoundCloud link.',
      },
      { status: 400 }
    );
  }

  try {
    const parsedUrl = new URL(detected.url);
    let playlist: RawImportPlaylist | null = null;
    let customError: string | undefined;

    switch (detected.platform) {
      case 'spotify':
        playlist = await extractSpotifyPlaylist(parsedUrl, request.signal);
        break;
      case 'youtube': {
        const yt = await extractYouTube(parsedUrl, request.signal);
        playlist = yt.playlist;
        customError = yt.error;
        break;
      }
      case 'deezer':
        playlist = await extractDeezer(parsedUrl, request.signal);
        break;
      case 'jiosaavn':
        playlist = await extractJioSaavn(parsedUrl, request.signal);
        break;
      default: {
        const resolved = (await resolveFinalPlatformUrl(parsedUrl.toString(), request.signal)) ?? parsedUrl;
        const page = await safePlatformFetch(resolved.toString(), request.signal);
        if (page && page.status < 400) {
          playlist = extractGenericPlatformHtml(page.body, resolved.toString());
        }
        break;
      }
    }

    if (!playlist || playlist.tracks.length === 0) {
      return Response.json(
        {
          error:
            customError ||
            `Could not read tracks from this ${detected.platform.replace('_', ' ')} link (it may be private or empty). You can also paste track names directly or upload a CSV/JSON.`,
        },
        { status: 422 }
      );
    }

    return Response.json({ playlist, platform: detected.platform });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return Response.json({ error: 'Import extraction aborted.' }, { status: 499 });
    }
    return Response.json(
      { error: 'Failed to fetch playlist metadata from platform.' },
      { status: 502 }
    );
  }
}
