import { requireAccount } from '@/lib/account/requireAccount';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface UnreleasedArtist {
  id: string;
  name: string;
  artwork: string;
}

export interface UnreleasedTrack {
  id: string;
  title: string;
  artist: string;
  era: string;
  notes?: string;
  leakDate?: string;
  quality?: string;
  durationMs: number;
  audioSrc: string;
  fallbackUrls?: string[];
  artwork: string;
}

function slugifyArtist(name: string): string {
  return name
    .toLowerCase()
    .replace(/\[.*?\]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseDurationMs(trackLength?: string): number {
  if (!trackLength || trackLength === 'N/A') return 0;
  const parts = trackLength.trim().split(':').map(Number);
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
    return (parts[0] * 60 + parts[1]) * 1000;
  }
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  }
  return 0;
}

function resolveDirectAudioUrl(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const url = rawUrl.replace(/pillowcase\.su/g, 'pillows.su').trim();

  // Pillows.su -> direct CORS-enabled MP3/M4A download
  const pillowsMatch = url.match(/pillows\.su\/f\/([a-f0-9]+)/i);
  if (pillowsMatch) {
    return `https://api.pillows.su/api/download/${pillowsMatch[1]}`;
  }

  // Pixeldrain -> ArtistGrid direct stream
  const pixeldrainMatch = url.match(/pixeldrain\.com\/[du]\/([a-zA-Z0-9]+)/i);
  if (pixeldrainMatch) {
    return `https://fuck-unvaulted.artistgrid.cx/${pixeldrainMatch[1]}`;
  }

  // Google Drive -> ArtistGrid direct stream
  const gdMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (gdMatch) {
    return `https://fuck-unvaulted.artistgrid.cx/gd/${gdMatch[1]}`;
  }

  // SoundCloud -> Monochrome restream
  const scMatch = url.match(/soundcloud\.com\/([^/]+\/[^/?#]+)/i);
  if (scMatch) {
    return `https://sc.monochrome.tf/_/restream/${scMatch[1]}`;
  }

  // JuiceWRLD API -> direct stream
  if (/juicewrldapi\.com\/juicewrld/i.test(url)) {
    return url;
  }

  return null;
}

// In-memory cache for artist list and tracker payloads
let cachedArtists: { data: UnreleasedArtist[]; expiresAt: number } | null = null;
const trackerCache = new Map<string, { data: any; expiresAt: number }>();

async function fetchArtistDirectory(): Promise<UnreleasedArtist[]> {
  if (cachedArtists && Date.now() < cachedArtists.expiresAt) {
    return cachedArtists.data;
  }

  const res = await fetch('https://artistgrid.cx/', {
    headers: { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
  });
  if (!res.ok) throw new Error(`ArtistGrid directory returned ${res.status}`);

  const html = await res.text();
  const artists: UnreleasedArtist[] = [];
  const seen = new Set<string>();

  // Parse JSON-LD ItemList first (contains clean name & url)
  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  if (ldMatch) {
    try {
      const ld = JSON.parse(ldMatch[1]);
      const graph = Array.isArray(ld['@graph']) ? ld['@graph'] : [];
      const listNode = graph.find((n: any) => Array.isArray(n.itemListElement));
      if (listNode) {
        for (const item of listNode.itemListElement) {
          const name = String(item?.name || '').replace(/\s+Tracker$/i, '').trim();
          const itemUrl = String(item?.url || '');
          const idMatch = itemUrl.match(/\/sh\/([^/]+)\/?/);
          if (name && idMatch && !seen.has(idMatch[1])) {
            seen.add(idMatch[1]);
            artists.push({
              id: idMatch[1],
              name,
              artwork: `https://assets.artistgrid.cx/webp/${slugifyArtist(name)}.webp`,
            });
          }
        }
      }
    } catch {
      // Fallback to regex below
    }
  }

  if (artists.length === 0) {
    const linkRegex = /href="https:\/\/artistgrid\.cx\/sh\/([^/"]+)\/"[^>]*>([^<]+)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = linkRegex.exec(html)) !== null) {
      const id = m[1];
      const name = m[2].replace(/\s*Tracker$/i, '').trim();
      if (id && name && !seen.has(id)) {
        seen.add(id);
        artists.push({
          id,
          name,
          artwork: `https://assets.artistgrid.cx/webp/${slugifyArtist(name)}.webp`,
        });
      }
    }
  }

  if (artists.length > 0) {
    cachedArtists = { data: artists, expiresAt: Date.now() + 3600_000 };
  }
  return artists;
}

async function fetchTrackerTracks(sheetId: string, artistHint?: string) {
  const cached = trackerCache.get(sheetId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const res = await fetch(`https://trackerapi.artistgrid.cx/sh/${encodeURIComponent(sheetId)}`, {
    headers: { 'User-Agent': 'GATEKEEP-Visualizer/2.0' },
  });
  if (!res.ok) throw new Error(`Tracker API returned ${res.status}`);

  const json = await res.json();
  const trackerName = String(json?.name || artistHint || 'Unreleased Tracker');
  const cleanArtist =
    artistHint ||
    trackerName
      .replace(/\s*Tracker.*$/i, '')
      .replace(/\s*\[.*?\]/g, '')
      .trim();
  const artwork = `https://assets.artistgrid.cx/webp/${slugifyArtist(cleanArtist)}.webp`;

  const tracks: UnreleasedTrack[] = [];
  const eras = Array.isArray(json?.eras) ? json.eras : [];

  for (const era of eras) {
    const eraName = String(era?.name || 'Unreleased');
    const rawTracks = Array.isArray(era?.tracks)
      ? era.tracks
      : era?.data && typeof era.data === 'object'
        ? Object.values(era.data).flat()
        : [];

    for (let i = 0; i < rawTracks.length; i++) {
      const item: any = rawTracks[i];
      if (!item) continue;

      const candidateUrls: string[] = [];
      if (Array.isArray(item.links)) {
        for (const l of item.links) {
          if (typeof l?.url === 'string') candidateUrls.push(l.url);
        }
      }
      if (Array.isArray(item.urls)) {
        for (const u of item.urls) {
          if (typeof u === 'string') candidateUrls.push(u);
        }
      }
      if (typeof item.url === 'string') candidateUrls.push(item.url);

      const resolvedList: string[] = [];
      const seenUrls = new Set<string>();
      for (const candidate of candidateUrls) {
        const resolved = resolveDirectAudioUrl(candidate);
        if (resolved && !seenUrls.has(resolved)) {
          seenUrls.add(resolved);
          resolvedList.push(resolved);
        }
      }

      if (resolvedList.length === 0) continue;

      // Prefer most reliable/CORS-friendly hosts first: pillows > soundcloud > juicewrldapi > pixeldrain > gdrive
      const hostRank = (u: string) => {
        if (u.includes('api.pillows.su')) return 0;
        if (u.includes('sc.monochrome.tf')) return 1;
        if (u.includes('juicewrldapi.com')) return 2;
        if (u.includes('fuck-unvaulted.artistgrid.cx/gd/')) return 4;
        return 3;
      };
      resolvedList.sort((a, b) => hostRank(a) - hostRank(b));

      const rawTitle =
        typeof item.name === 'object' ? item.name?.title || item.name?.raw : item.name;
      const title = String(rawTitle || 'Untitled Leak').split('\n')[0].trim();

      tracks.push({
        id: `artistgrid:${sheetId}:${tracks.length}`,
        title,
        artist: cleanArtist,
        era: eraName,
        notes: item.notes || item.description || undefined,
        leakDate: item.leak_date || undefined,
        quality: item.quality || undefined,
        durationMs: parseDurationMs(item.track_length),
        audioSrc: resolvedList[0],
        fallbackUrls: resolvedList.length > 1 ? resolvedList.slice(1) : undefined,
        artwork,
      });
    }
  }

  const payload = { trackerName, artist: cleanArtist, artwork, tracks };
  if (trackerCache.size >= 30) {
    const firstKey = trackerCache.keys().next().value;
    if (firstKey) trackerCache.delete(firstKey);
  }
  trackerCache.set(sheetId, { data: payload, expiresAt: Date.now() + 1800_000 });
  return payload;
}

async function searchUnreleasedTracks(q: string): Promise<UnreleasedTrack[]> {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];

  const artists = await fetchArtistDirectory();
  // Warm top 15 popular trackers (plus any already cached) to enable instant cross-artist song search
  const targetIds = new Set<string>(trackerCache.keys());
  for (const a of artists.slice(0, 15)) {
    targetIds.add(a.id);
  }

  const artistNameById = new Map(artists.map((a) => [a.id, a.name]));
  await Promise.allSettled(
    Array.from(targetIds).map((id) => fetchTrackerTracks(id, artistNameById.get(id)))
  );

  const matches: UnreleasedTrack[] = [];
  for (const entry of trackerCache.values()) {
    const list: UnreleasedTrack[] = entry.data?.tracks || [];
    for (const t of list) {
      if (
        t.title.toLowerCase().includes(needle) ||
        t.artist.toLowerCase().includes(needle) ||
        t.era.toLowerCase().includes(needle)
      ) {
        matches.push(t);
        if (matches.length >= 40) return matches;
      }
    }
  }
  return matches;
}

export async function GET(req: NextRequest) {
  const denied = await requireAccount(req);
  if (denied) return denied;
  try {
    const sheetId = req.nextUrl.searchParams.get('id')?.trim();
    const artistHint = req.nextUrl.searchParams.get('artist')?.trim();
    const searchQuery = req.nextUrl.searchParams.get('q')?.trim();

    if (sheetId) {
      const data = await fetchTrackerTracks(sheetId, artistHint);
      return NextResponse.json(data);
    }

    if (searchQuery) {
      const tracks = await searchUnreleasedTracks(searchQuery);
      return NextResponse.json({ tracks });
    }

    const artists = await fetchArtistDirectory();
    return NextResponse.json({ artists });
  } catch (err: any) {
    console.warn('[API /api/unreleased] Error:', err?.message || err);
    return NextResponse.json(
      { error: err?.message || 'Failed to load unreleased library' },
      { status: 502 }
    );
  }
}
