/**
 * GATEKEEPENGINE V2 - Multi-Platform Playlist & Track Extractor
 * Pure URL normalization, SSRF hostname allowlisting, format detection,
 * and structured metadata parsers for Spotify, YouTube / YT Music,
 * Apple Music, JioSaavn, Deezer, SoundCloud, Tidal, and plain tracklists.
 */

import { cleanTrackTitle } from '../../../lib/lrclib';
import type { RawImportPlaylist, RawImportTrack } from '../types';

export type SupportedPlatform =
  | 'spotify'
  | 'youtube'
  | 'apple_music'
  | 'jiosaavn'
  | 'tidal'
  | 'soundcloud'
  | 'deezer'
  | 'amazon_music';

const HOST_TO_PLATFORM: Readonly<Record<string, SupportedPlatform>> = {
  'open.spotify.com': 'spotify',
  'play.spotify.com': 'spotify',
  'spotify.link': 'spotify',
  'spotify.app.link': 'spotify',
  'youtube.com': 'youtube',
  'www.youtube.com': 'youtube',
  'm.youtube.com': 'youtube',
  'music.youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'music.apple.com': 'apple_music',
  'itunes.apple.com': 'apple_music',
  'jiosaavn.com': 'jiosaavn',
  'www.jiosaavn.com': 'jiosaavn',
  'saavn.com': 'jiosaavn',
  'www.saavn.com': 'jiosaavn',
  'tidal.com': 'tidal',
  'listen.tidal.com': 'tidal',
  'soundcloud.com': 'soundcloud',
  'm.soundcloud.com': 'soundcloud',
  'on.soundcloud.com': 'soundcloud',
  'deezer.com': 'deezer',
  'www.deezer.com': 'deezer',
  'deezer.page.link': 'deezer',
  'link.deezer.com': 'deezer',
  'music.amazon.com': 'amazon_music',
  'music.amazon.in': 'amazon_music',
  'music.amazon.co.uk': 'amazon_music',
};

const LABEL_CHANNEL_RE =
  /\b(t-?series|sony\s*music|zee\s*music|yrf|saregama|tips\s*official|speed\s*records|eros\s*now|ultra\s*bollywood|vevo|warner\s*music|universal\s*music|atlantic\s*records|republic\s*records|interscope|columbia\s*records|rca\s*records|def\s*jam|monstercat|trap\s*nation|nocopyrightsounds|ncs)\b/i;

const VIDEO_NOISE_SEGMENT_RE =
  /^\s*(?:official(?:\s+(?:music|lyric|audio))?\s*(?:video|audio|visualizer)|full\s+(?:video|audio|song)|lyric(?:al)?\s*(?:video|song)?|audio\s*(?:only|song)?|music\s*video|hd|4k|8d|slowed|reverb|with\s+lyrics|ft\.?|feat\.?)\s*$/i;

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    });
}

/** Strict SSRF-safe URL validator restricted to explicit allowlisted HTTPS music platform hosts. */
export function isAllowedMigrateUrl(rawUrl: string): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  let normalized = trimmed;
  const spotifyUri = trimmed.match(/^spotify:(playlist|album|track):([a-zA-Z0-9]{22})$/i);
  if (spotifyUri) {
    normalized = `https://open.spotify.com/${spotifyUri[1].toLowerCase()}/${spotifyUri[2]}`;
  } else if (/^http:\/\//i.test(trimmed)) {
    normalized = `https://${trimmed.slice(7)}`;
  } else if (!/^https:\/\//i.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(HOST_TO_PLATFORM, host)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function detectPlatformUrl(
  raw: string
): { platform: SupportedPlatform; url: string } | null {
  const parsed = isAllowedMigrateUrl(raw);
  if (!parsed) return null;
  const platform = HOST_TO_PLATFORM[parsed.hostname.toLowerCase()];
  if (!platform) return null;
  return { platform, url: parsed.toString() };
}

export type UnifiedImportFormat = 'json' | 'csv' | 'url' | 'mixed_urls' | 'text';

export function detectUnifiedInputFormat(raw: string): UnifiedImportFormat {
  const trimmed = raw.trim();
  if (!trimmed) return 'text';
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Fall through to line inspection
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 1 && detectPlatformUrl(lines[0])) {
    return 'url';
  }

  if (
    lines.length >= 2 &&
    /(?:track\s*name|artist\s*name|track\s*uri)/i.test(lines[0]) &&
    lines[0].includes(',')
  ) {
    return 'csv';
  }

  if (lines.some((line) => Boolean(detectPlatformUrl(line)))) {
    return 'mixed_urls';
  }

  return 'text';
}

export function parseDurationMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value > 3600 ? Math.round(value) : Math.round(value * 1000);
  }
  if (typeof value !== 'string') return 180_000;
  const s = value.trim();
  if (!s) return 180_000;
  // ISO 8601 duration e.g. PT3M45S
  const iso = s.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (iso) {
    const h = Number(iso[1] || 0);
    const m = Number(iso[2] || 0);
    const sec = Number(iso[3] || 0);
    const ms = Math.round((h * 3600 + m * 60 + sec) * 1000);
    return ms > 0 ? ms : 180_000;
  }
  // Clock mm:ss or hh:mm:ss
  const parts = s.split(':').map((p) => Number(p));
  if (parts.length >= 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    const totalSec = parts.reduce((acc, val) => acc * 60 + val, 0);
    return totalSec > 0 ? Math.round(totalSec * 1000) : 180_000;
  }
  const num = Number(s);
  if (Number.isFinite(num) && num > 0) {
    return num > 3600 ? Math.round(num) : Math.round(num * 1000);
  }
  return 180_000;
}

export function cleanYouTubeChannelArtist(channelName?: string): string {
  if (!channelName) return '';
  let clean = decodeHtmlEntities(channelName)
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .replace(/\s*\bOfficial\b$/i, '')
    .trim();
  if (!clean || LABEL_CHANNEL_RE.test(clean)) return '';
  return clean;
}

/** Splits noisy YouTube video/track titles and channel names into clean { title, artist }. */
export function parseYouTubeTrackMeta(
  rawTitle: string,
  channelName?: string
): { title: string; artist: string } {
  const decodedTitle = decodeHtmlEntities(rawTitle).trim();
  const channelArtist = cleanYouTubeChannelArtist(channelName);

  // Pipe-heavy Bollywood / indie titles: e.g. "Tum Hi Ho Full Video | Arijit Singh | Aashiqui 2"
  const pipeParts = decodedTitle
    .split('|')
    .map((p) => cleanTrackTitle(p).trim())
    .filter((p) => p && !VIDEO_NOISE_SEGMENT_RE.test(p));

  if (pipeParts.length >= 2) {
    const first = pipeParts[0];
    const colonInFirst = first.match(/^([^:]{2,40}):\s+(.+)$/);
    if (colonInFirst) {
      return {
        artist: colonInFirst[1].trim(),
        title: cleanTrackTitle(colonInFirst[2]) || colonInFirst[2].trim(),
      };
    }
    const dashInFirst = first.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (dashInFirst) {
      const left = cleanTrackTitle(dashInFirst[1]);
      const right = cleanTrackTitle(dashInFirst[2]);
      if (channelArtist && left.toLowerCase().includes(channelArtist.toLowerCase())) {
        return { artist: channelArtist, title: right || left };
      }
      return { artist: left, title: right };
    }
    // Look for clean channel match or credible short second credit segment
    const secondary = pipeParts[1];
    const inferredArtist =
      channelArtist ||
      (secondary && secondary.length <= 42 && !LABEL_CHANNEL_RE.test(secondary) ? secondary : 'Unknown Artist');
    return {
      title: first,
      artist: inferredArtist,
    };
  }

  // Prefixed colon format: "Arijit Singh: Tum Hi Ho"
  const colonMatch = decodedTitle.match(/^([^:|]{2,40}):\s+(.+)$/);
  if (colonMatch && !/chapter|episode|part|track/i.test(colonMatch[1])) {
    return {
      artist: cleanTrackTitle(colonMatch[1]) || colonMatch[1].trim(),
      title: cleanTrackTitle(colonMatch[2]) || colonMatch[2].trim(),
    };
  }

  // Standard "Artist - Song Title (Official Video)" or "Song - Movie"
  const dashParts = decodedTitle.split(/\s+[-–—]\s+/);
  if (dashParts.length >= 2) {
    const leftClean = cleanTrackTitle(dashParts[0]);
    const rightClean = cleanTrackTitle(dashParts[1]);
    if (leftClean && rightClean && !VIDEO_NOISE_SEGMENT_RE.test(rightClean)) {
      if (channelArtist) {
        if (rightClean.toLowerCase().includes(channelArtist.toLowerCase())) {
          return { title: leftClean, artist: channelArtist };
        }
        return { artist: leftClean, title: rightClean };
      }
      // Strip generic "Full Video" left over inside dash halves
      if (/from\s+|soundtrack|lyrical|video/i.test(dashParts[1]) && !channelArtist) {
        return { title: leftClean, artist: rightClean };
      }
      return { artist: leftClean, title: rightClean };
    }
  }

  const finalTitle = cleanTrackTitle(decodedTitle) || decodedTitle;
  return {
    title: finalTitle,
    artist: channelArtist || 'Unknown Artist',
  };
}

/** Extracts a balanced `{...}` JSON literal starting right after `marker`. */
export function extractBalancedJsonObject(html: string, markers: string[]): any | null {
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const start = html.indexOf('{', idx + marker.length);
    if (start === -1) continue;

    let depth = 0;
    let inString = false;
    let escape = false;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escape) {
          escape = false;
        } else if (ch === '\\') {
          escape = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

function readScriptByIdJson(html: string, id: string): any | null {
  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(
    new RegExp(`<script[^>]*id=["']${escapedId}["'][^>]*>([\\s\\S]*?)</script>`, 'i')
  );
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function extractMetaTag(html: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeHtmlEntities(m[1]).trim();
  }
  return '';
}

function readTextRuns(node: any): string {
  if (!node) return '';
  if (typeof node.simpleText === 'string') return decodeHtmlEntities(node.simpleText).trim();
  if (Array.isArray(node.runs)) {
    return decodeHtmlEntities(node.runs.map((r: any) => r?.text ?? '').join('')).trim();
  }
  if (typeof node.content === 'string') return decodeHtmlEntities(node.content).trim();
  return '';
}

function walkObjectNodes(root: unknown, visitor: (obj: Record<string, any>) => void): void {
  const stack: unknown[] = [root];
  const seen = new Set<unknown>();
  while (stack.length > 0) {
    const curr = stack.pop();
    if (!curr || typeof curr !== 'object' || seen.has(curr)) continue;
    seen.add(curr);
    if (Array.isArray(curr)) {
      for (let i = curr.length - 1; i >= 0; i--) {
        stack.push(curr[i]);
      }
      continue;
    }
    const rec = curr as Record<string, any>;
    visitor(rec);
    const values = Object.values(rec);
    for (let i = values.length - 1; i >= 0; i--) {
      if (values[i] && typeof values[i] === 'object') {
        stack.push(values[i]);
      }
    }
  }
}

/** Parses Spotify public embed (`open.spotify.com/embed/...`) HTML without Spotify OAuth. */
export function extractSpotifyEmbedHtml(html: string, sourceUrl: string): RawImportPlaylist | null {
  const nextData = readScriptByIdJson(html, '__NEXT_DATA__');
  const entity = nextData?.props?.pageProps?.state?.data?.entity;
  if (entity && typeof entity === 'object') {
    const name = decodeHtmlEntities(String(entity.name || entity.title || 'Spotify Import')).trim();
    const coverArt = Array.isArray(entity.coverArt?.sources)
      ? entity.coverArt.sources[0]?.url
      : undefined;

    if (Array.isArray(entity.trackList) && entity.trackList.length > 0) {
      const tracks: RawImportTrack[] = [];
      for (const [idx, item] of entity.trackList.entries()) {
        const title = decodeHtmlEntities(String(item?.title || item?.name || '')).trim();
        if (!title) continue;
        const artist = decodeHtmlEntities(String(item?.subtitle || 'Unknown Artist')).trim();
        const spotifyId = String(item?.uri || '').match(/spotify:track:([a-zA-Z0-9]{22})/)?.[1];
        tracks.push({
          originalPosition: tracks.length || idx,
          title,
          artist: artist || 'Unknown Artist',
          durationMs: parseDurationMs(item?.duration),
          spotifyId,
          isExplicit: Boolean(item?.isExplicit),
        });
      }
      if (tracks.length > 0) {
        return { name, sourceUrl, coverArt, tracks };
      }
    }

    if (entity.type === 'track' || entity.title || entity.name) {
      const singleTitle = decodeHtmlEntities(String(entity.name || entity.title || '')).trim();
      const artistList = Array.isArray(entity.artists)
        ? entity.artists.map((a: any) => decodeHtmlEntities(String(a?.name || '')).trim()).filter(Boolean)
        : [];
      const artist =
        artistList.join(', ') ||
        decodeHtmlEntities(String(entity.subtitle || '')).trim() ||
        'Unknown Artist';
      const spotifyId = String(entity.uri || entity.id || '').match(/([a-zA-Z0-9]{22})$/)?.[1];
      if (singleTitle) {
        return {
          name: `${singleTitle} — ${artist}`,
          sourceUrl,
          coverArt,
          tracks: [
            {
              originalPosition: 0,
              title: singleTitle,
              artist,
              durationMs: parseDurationMs(entity.duration),
              spotifyId,
            },
          ],
        };
      }
    }
  }

  return extractJsonLdTracks(html, sourceUrl);
}

function extractYouTubeMusicInitialData(html: string): any | null {
  const pushes = [
    ...html.matchAll(
      /initialData\.push\(\{\s*path:\s*'([^']+)'[\s\S]*?data:\s*'((?:\\.|[^'\\])*)'/g
    ),
  ];
  for (const p of pushes) {
    if (!p[2].includes('musicResponsiveListItemRenderer') && !p[1].includes('browse')) continue;
    try {
      const decoded = p[2]
        .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
        .replace(/\\'/g, "'")
        .replace(/\\\\/g, '\\');
      return JSON.parse(decoded);
    } catch {
      // Ignore malformed YTM push payload
    }
  }
  return null;
}

/** Extracts tracks from YouTube / YouTube Music playlist HTML (`ytInitialData`, `lockupViewModel` & `initialData.push`). */
export function extractYouTubePlaylistHtml(html: string, sourceUrl: string): RawImportPlaylist | null {
  const initialData =
    extractBalancedJsonObject(html, [
      'var ytInitialData = ',
      'window["ytInitialData"] = ',
      'window.ytInitialData = ',
    ]) ?? extractYouTubeMusicInitialData(html);
  if (!initialData) return null;

  let playlistTitle = '';
  let coverArt: string | undefined;
  const tracks: RawImportTrack[] = [];
  const seenKeys = new Set<string>();

  walkObjectNodes(initialData, (node) => {
    if (!playlistTitle) {
      const metaTitle =
        node.playlistMetadataRenderer?.title ||
        readTextRuns(node.musicDetailHeaderRenderer?.title) ||
        readTextRuns(node.musicResponsiveHeaderRenderer?.title) ||
        readTextRuns(node.playlistHeaderRenderer?.title) ||
        node.microformatDataRenderer?.title;
      if (typeof metaTitle === 'string' && metaTitle.trim()) {
        playlistTitle = decodeHtmlEntities(metaTitle).trim();
      }
    }
    if (!coverArt && Array.isArray(node.playlistHeaderRenderer?.playlistHeaderBanner?.heroPlaylistThumbnailRenderer?.thumbnail?.thumbnails)) {
      const thumbs = node.playlistHeaderRenderer.playlistHeaderBanner.heroPlaylistThumbnailRenderer.thumbnail.thumbnails;
      coverArt = thumbs[thumbs.length - 1]?.url;
    }

    const renderer = node.playlistVideoRenderer || node.playlistPanelVideoRenderer;
    if (renderer && typeof renderer === 'object') {
      const rawTitle = readTextRuns(renderer.title);
      if (!rawTitle || /^\[?(?:deleted|private)\s+video\]?$/i.test(rawTitle)) return;
      const key = renderer.videoId ? `yt:${renderer.videoId}` : `title:${rawTitle}:${tracks.length}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      const channel =
        readTextRuns(renderer.shortBylineText) ||
        readTextRuns(renderer.longBylineText);
      const parsed = parseYouTubeTrackMeta(rawTitle, channel);
      tracks.push({
        originalPosition: tracks.length,
        title: parsed.title,
        artist: parsed.artist,
        durationMs: parseDurationMs(renderer.lengthSeconds ?? readTextRuns(renderer.lengthText)),
        sourceUrl: renderer.videoId ? `https://www.youtube.com/watch?v=${renderer.videoId}` : undefined,
      });
      return;
    }

    // Modern YouTube Desktop playlist row (2025/2026 lockupViewModel)
    const lockup = node.lockupViewModel;
    if (lockup && typeof lockup === 'object') {
      const rawTitle = lockup.metadata?.lockupMetadataViewModel?.title?.content;
      const vid = lockup.contentId;
      if (
        typeof rawTitle === 'string' &&
        rawTitle.trim() &&
        !/^\[?(?:deleted|private)\s+video\]?$/i.test(rawTitle) &&
        (!lockup.contentType || lockup.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO')
      ) {
        const key = vid ? `yt:${vid}` : `lockup:${rawTitle}:${tracks.length}`;
        if (seenKeys.has(key)) return;
        seenKeys.add(key);

        const rows = lockup.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows;
        const channel = Array.isArray(rows)
          ? rows[0]?.metadataParts?.map((p: any) => p?.text?.content || '').filter(Boolean).join(', ')
          : '';
        const overlays = lockup.contentImage?.thumbnailViewModel?.overlays;
        let durationBadge = '';
        if (Array.isArray(overlays)) {
          for (const ov of overlays) {
            const b = ov?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text;
            if (typeof b === 'string' && /^\d{1,2}:\d{2}/.test(b.trim())) {
              durationBadge = b.trim();
              break;
            }
          }
        }
        const parsed = parseYouTubeTrackMeta(rawTitle, channel);
        tracks.push({
          originalPosition: tracks.length,
          title: parsed.title,
          artist: parsed.artist,
          durationMs: parseDurationMs(durationBadge),
          sourceUrl: vid ? `https://www.youtube.com/watch?v=${vid}` : undefined,
        });
        return;
      }
    }

    // YouTube Music flex columns row
    const ytm = node.musicResponsiveListItemRenderer;
    if (ytm && Array.isArray(ytm.flexColumns) && ytm.flexColumns.length >= 2) {
      const col0 = readTextRuns(ytm.flexColumns[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
      const col1 = readTextRuns(ytm.flexColumns[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
      const vid =
        ytm.playlistItemData?.videoId ||
        ytm.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
      if (!col0 || (!vid && /^\d+\s+(?:songs?|tracks?)$/i.test(col0))) return;
      const key = vid ? `yt:${vid}` : `ytm:${col0}:${tracks.length}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);

      // YT Music col1 often joins "Artist • Album • 3:45" with bullets, while desktop YTM puts duration in fixedColumns[0]
      const parts = col1.split('•').map((p) => p.trim()).filter(Boolean);
      const artistText = parts[0] || '';
      const fixedDurText = Array.isArray(ytm.fixedColumns)
        ? readTextRuns(ytm.fixedColumns[0]?.musicResponsiveListItemFixedColumnRenderer?.text)
        : '';
      const maybeDuration =
        fixedDurText || parts.find((p) => /^\d{1,2}:\d{2}(?::\d{2})?$/.test(p));
      const maybeAlbum = parts.length >= 2 && !/^\d{1,2}:\d{2}/.test(parts[1]) ? parts[1] : undefined;
      const cleaned = cleanTrackTitle(col0) || col0;
      tracks.push({
        originalPosition: tracks.length,
        title: cleaned,
        artist: cleanYouTubeChannelArtist(artistText) || artistText || 'Unknown Artist',
        album: maybeAlbum,
        durationMs: parseDurationMs(maybeDuration),
        sourceUrl: vid ? `https://music.youtube.com/watch?v=${vid}` : undefined,
      });
    }
  });

  if (tracks.length === 0) return null;
  if (!playlistTitle) {
    const titleTag = html.match(/<title>([^<]+)<\/title>/i)?.[1] || '';
    playlistTitle = decodeHtmlEntities(titleTag)
      .replace(/\s*-\s*YouTube(?:\s+Music)?$/i, '')
      .trim() || 'YouTube Playlist';
  }
  return { name: playlistTitle, sourceUrl, coverArt, tracks };
}

/** Extracts single-track / playlist metadata from YouTube oEmbed JSON. */
export function parseYouTubeOEmbedPayload(
  payload: { title?: string; author_name?: string; thumbnail_url?: string },
  sourceUrl: string
): RawImportPlaylist | null {
  if (!payload?.title) return null;
  const parsed = parseYouTubeTrackMeta(payload.title, payload.author_name);
  if (!parsed.title) return null;
  return {
    name: `${parsed.title}${parsed.artist !== 'Unknown Artist' ? ` — ${parsed.artist}` : ''}`,
    sourceUrl,
    coverArt: payload.thumbnail_url,
    tracks: [
      {
        originalPosition: 0,
        title: parsed.title,
        artist: parsed.artist,
        durationMs: 180_000,
        sourceUrl,
      },
    ],
  };
}

/** Parses schema.org JSON-LD (`MusicPlaylist`, `MusicAlbum`, `MusicRecording`). */
export function extractJsonLdTracks(html: string, sourceUrl: string): RawImportPlaylist | null {
  const scripts = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  let playlistName = '';
  let coverArt: string | undefined;
  const tracks: RawImportTrack[] = [];

  for (const match of scripts) {
    let parsed: any;
    try {
      parsed = JSON.parse(match[1]);
    } catch {
      continue;
    }

    const candidates: any[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.['@graph'])
        ? parsed['@graph']
        : [parsed];

    for (const item of candidates) {
      if (!item || typeof item !== 'object') continue;
      const typeVal = String(item['@type'] || '');
      if (!playlistName && typeof item.name === 'string') {
        playlistName = decodeHtmlEntities(item.name).trim();
      }
      if (!coverArt && typeof item.image === 'string') {
        coverArt = item.image;
      }

      if (Array.isArray(item.track) && item.track.length > 0) {
        for (const t of item.track) {
          const title = decodeHtmlEntities(String(t?.name || '')).trim();
          if (!title) continue;
          const by = t?.byArtist;
          const artist = Array.isArray(by)
            ? by.map((a: any) => decodeHtmlEntities(String(a?.name || a || '')).trim()).filter(Boolean).join(', ')
            : typeof by === 'object' && by?.name
              ? decodeHtmlEntities(String(by.name)).trim()
              : typeof by === 'string'
                ? decodeHtmlEntities(by).trim()
                : 'Unknown Artist';
          tracks.push({
            originalPosition: tracks.length,
            title,
            artist: artist || 'Unknown Artist',
            album: t?.inAlbum?.name ? decodeHtmlEntities(String(t.inAlbum.name)).trim() : undefined,
            durationMs: parseDurationMs(t?.duration),
          });
        }
      } else if (/MusicRecording/i.test(typeVal) && item.name) {
        const by = item.byArtist;
        const artist = Array.isArray(by)
          ? by.map((a: any) => decodeHtmlEntities(String(a?.name || a || '')).trim()).filter(Boolean).join(', ')
          : decodeHtmlEntities(String(by?.name || by || 'Unknown Artist')).trim();
        tracks.push({
          originalPosition: tracks.length,
          title: decodeHtmlEntities(String(item.name)).trim(),
          artist: artist || 'Unknown Artist',
          album: item.inAlbum?.name ? decodeHtmlEntities(String(item.inAlbum.name)).trim() : undefined,
          durationMs: parseDurationMs(item.duration),
        });
      }
    }
  }

  if (tracks.length === 0) return null;
  return {
    name: playlistName || extractMetaTag(html, 'og:title') || 'Imported Playlist',
    sourceUrl,
    coverArt: coverArt || extractMetaTag(html, 'og:image') || undefined,
    tracks,
  };
}

/** Generic parser supporting Apple Music, SoundCloud hydration, Deezer, Tidal & OpenGraph fallbacks. */
export function extractGenericPlatformHtml(html: string, sourceUrl: string): RawImportPlaylist | null {
  // 1. JSON-LD (Apple Music, Deezer, Tidal, SoundCloud)
  const jsonLd = extractJsonLdTracks(html, sourceUrl);
  if (jsonLd && jsonLd.tracks.length > 0) return jsonLd;

  // 2. Apple Music serialized server data script
  const appleData = readScriptByIdJson(html, 'serialized-server-data');
  if (appleData) {
    const appleTracks: RawImportTrack[] = [];
    let appleTitle = '';
    walkObjectNodes(appleData, (node) => {
      if (!appleTitle && typeof node.title === 'string' && node.artwork && Array.isArray(node.items)) {
        appleTitle = decodeHtmlEntities(node.title).trim();
      }
      if (
        typeof node.title === 'string' &&
        typeof node.artistName === 'string' &&
        (node.trackNumber !== undefined || node.durationInMillis !== undefined)
      ) {
        const title = decodeHtmlEntities(node.title).trim();
        const artist = decodeHtmlEntities(node.artistName).trim();
        if (title && artist) {
          appleTracks.push({
            originalPosition: appleTracks.length,
            title,
            artist,
            album: typeof node.albumName === 'string' ? decodeHtmlEntities(node.albumName).trim() : undefined,
            durationMs: parseDurationMs(node.durationInMillis),
          });
        }
      }
    });
    if (appleTracks.length > 0) {
      return {
        name: appleTitle || extractMetaTag(html, 'og:title') || 'Apple Music Import',
        sourceUrl,
        tracks: appleTracks,
      };
    }
  }

  // 3. SoundCloud hydration JSON
  const scMatch = html.match(/window\.__sc_hydration\s*=\s*(\[[\s\S]*?\]);\s*<\/script>/i);
  if (scMatch?.[1]) {
    try {
      const hydration = JSON.parse(scMatch[1]);
      const scTracks: RawImportTrack[] = [];
      let scName = '';
      for (const entry of Array.isArray(hydration) ? hydration : []) {
        const d = entry?.data;
        if (!d) continue;
        if (entry?.hydratable === 'playlist' && Array.isArray(d.tracks)) {
          scName = decodeHtmlEntities(String(d.title || '')).trim();
          for (const t of d.tracks) {
            if (!t?.title) continue;
            const parsed = parseYouTubeTrackMeta(String(t.title), t.user?.username);
            scTracks.push({
              originalPosition: scTracks.length,
              title: parsed.title,
              artist: parsed.artist,
              durationMs: parseDurationMs(t.duration),
            });
          }
        } else if (entry?.hydratable === 'sound' && d.title) {
          const parsed = parseYouTubeTrackMeta(String(d.title), d.user?.username);
          scTracks.push({
            originalPosition: scTracks.length,
            title: parsed.title,
            artist: parsed.artist,
            durationMs: parseDurationMs(d.duration),
          });
        }
      }
      if (scTracks.length > 0) {
        return {
          name: scName || extractMetaTag(html, 'og:title') || 'SoundCloud Import',
          sourceUrl,
          tracks: scTracks,
        };
      }
    } catch {
      // Ignore hydration parse errors
    }
  }

  // 4. OpenGraph single track / album / playlist title fallback
  const ogTitle = extractMetaTag(html, 'og:title');
  if (ogTitle && !/^(apple music|tidal|jiosaavn|soundcloud|deezer|spotify)$/i.test(ogTitle)) {
    const ogDesc = extractMetaTag(html, 'og:description');
    const byMatch =
      ogTitle.match(/^(.+?)\s+(?:by|-|–|—)\s+(.+)$/i) ||
      ogDesc.match(/(?:Song|Track|Listen to)\s+·\s+([^·]+)/i);
    if (byMatch) {
      return {
        name: ogTitle,
        sourceUrl,
        coverArt: extractMetaTag(html, 'og:image') || undefined,
        tracks: [
          {
            originalPosition: 0,
            title: cleanTrackTitle(byMatch[1]) || byMatch[1].trim(),
            artist: decodeHtmlEntities((byMatch[2] || 'Unknown Artist').replace(/\s+on\s+(?:Spotify|Apple Music|Tidal|JioSaavn|Deezer).*$/i, '')).trim(),
            durationMs: 180_000,
          },
        ],
      };
    }
  }

  return null;
}

/** Parses Deezer unauthenticated JSON API payloads (playlist, album, or track). */
export function parseDeezerApiPayload(data: any, sourceUrl: string): RawImportPlaylist | null {
  if (!data || data.error) return null;
  const coverArt = data.picture_medium || data.cover_medium || undefined;
  const list = Array.isArray(data.tracks?.data) ? data.tracks.data : null;
  if (list && list.length > 0) {
    const tracks: RawImportTrack[] = list
      .filter((t: any) => t?.title)
      .map((t: any, idx: number) => ({
        originalPosition: idx,
        title: String(t.title).trim(),
        artist: String(t.artist?.name || data.artist?.name || 'Unknown Artist').trim(),
        album: t.album?.title || data.title || undefined,
        durationMs: parseDurationMs(t.duration),
      }));
    if (tracks.length > 0) {
      return {
        name: String(data.title || 'Deezer Import').trim(),
        sourceUrl,
        coverArt,
        tracks,
      };
    }
  }
  if (data.title && data.type === 'track') {
    return {
      name: `${data.title} — ${data.artist?.name || 'Unknown Artist'}`,
      sourceUrl,
      coverArt: data.album?.cover_medium || coverArt,
      tracks: [
        {
          originalPosition: 0,
          title: String(data.title).trim(),
          artist: String(data.artist?.name || 'Unknown Artist').trim(),
          album: data.album?.title || undefined,
          durationMs: parseDurationMs(data.duration),
        },
      ],
    };
  }
  return null;
}

/** Parses JioSaavn webapi.get JSON payloads (playlist, album, or song). */
export function parseJioSaavnApiPayload(data: any, sourceUrl: string): RawImportPlaylist | null {
  if (!data || typeof data !== 'object') return null;
  const rawList = Array.isArray(data.list)
    ? data.list
    : Array.isArray(data.songs)
      ? data.songs
      : [];
  const tracks: RawImportTrack[] = [];
  for (const item of rawList) {
    const rawTitle = decodeHtmlEntities(String(item?.title || item?.song || '')).trim();
    if (!rawTitle) continue;
    const primaryArtists = Array.isArray(item?.more_info?.artistMap?.primary_artists)
      ? item.more_info.artistMap.primary_artists
          .map((a: any) => decodeHtmlEntities(String(a?.name || '')).trim())
          .filter(Boolean)
          .join(', ')
      : '';
    const artist =
      primaryArtists ||
      decodeHtmlEntities(String(item?.more_info?.singers || item?.subtitle || '')).trim() ||
      'Unknown Artist';
    tracks.push({
      originalPosition: tracks.length,
      title: rawTitle,
      artist,
      album: item?.more_info?.album ? decodeHtmlEntities(String(item.more_info.album)).trim() : undefined,
      durationMs: parseDurationMs(item?.more_info?.duration ?? item?.duration),
    });
  }
  if (tracks.length === 0) return null;
  return {
    name: decodeHtmlEntities(String(data.title || data.listname || 'JioSaavn Import')).trim(),
    sourceUrl,
    coverArt: typeof data.image === 'string' ? data.image : undefined,
    tracks,
  };
}
