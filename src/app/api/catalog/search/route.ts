import { requireAccount } from '@/lib/account/requireAccount';
import { requireOwner } from '@/lib/account/requireOwner';
import { getSupabaseAdmin } from '@/lib/vault/supabaseAdmin';
import { appendSignedVaultMediaParams } from '@/lib/vault/mediaToken';
import { getNexusRuntime } from '@/engine/nexus';
import { HIFI_STREAMING_MIRRORS } from '@/engine/catalog/streamFallback';
import {
  recordMonochromeFailure,
  recordMonochromeSuccess,
  shouldUseVaultCatalog,
} from '@/lib/vault/catalogCircuit';

function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchVaultCatalog(rawQuery: string, offset = 0, limit = 40) {
  const supabase = getSupabaseAdmin();
  const norm = normalizeQuery(rawQuery);
  const safeOffset = Math.max(0, Math.floor(offset));
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const isAllBrowse = norm === 'all' || norm === '';

  let queryBuilder = supabase
    .from('vault_tracks')
    .select(
      'id, title, artist_name, featured_artists, album_title, duration_ms, audio_format, recording_version, has_embedded_artwork, genre, vault_audio_analysis(bpm, musical_key, energy, mood, genre, subgenre, language)',
      { count: 'exact' }
    )
    .eq('availability_status', 'available');

  if (!isAllBrowse && norm !== 'top') {
    const tokens = norm.split(' ').filter(Boolean).slice(0, 5);
    for (const tok of tokens) {
      queryBuilder = queryBuilder.ilike('search_text', `%${tok}%`);
    }
    queryBuilder = queryBuilder
      .order('artist_name', { ascending: true })
      .order('title', { ascending: true })
      .order('id', { ascending: true });
  } else if (isAllBrowse) {
    queryBuilder = queryBuilder
      .order('artist_name', { ascending: true })
      .order('album_title', { ascending: true })
      .order('title', { ascending: true })
      .order('id', { ascending: true });
  } else {
    queryBuilder = queryBuilder
      .order('created_at', { ascending: false })
      .order('id', { ascending: true });
  }

  const { data, count, error } = await queryBuilder.range(safeOffset, safeOffset + safeLimit - 1);
  if (error) throw new Error('Vault catalog search failed');

  const releaseMap = new Map<
    string,
    { id: string; title: string; artistNames: string[]; releaseType: string; artwork: string }
  >();

  const tracks = (data ?? []).map((row: any) => {
    const rawAnalysis = Array.isArray(row.vault_audio_analysis)
      ? row.vault_audio_analysis[0]
      : row.vault_audio_analysis;
    const artworkUrl = appendSignedVaultMediaParams(`/api/vault/artwork/${row.id}`, row.id, 'artwork');
    if (row.album_title && !releaseMap.has(`${row.artist_name}:${row.album_title}`)) {
      releaseMap.set(`${row.artist_name}:${row.album_title}`, {
        id: `vault-alb:${row.id}`,
        title: row.album_title,
        artistNames: [row.artist_name],
        releaseType: 'VAULT',
        artwork: artworkUrl,
      });
    }
    return {
      id: `vault:${row.id}`,
      title: row.title,
      artist: row.artist_name,
      featuredArtists: row.featured_artists ?? [],
      album: row.album_title ?? '',
      albumArt: artworkUrl,
      durationMs: row.duration_ms ?? 180_000,
      audioFormat: row.audio_format,
      recordingVersion: row.recording_version,
      flowAnalysis: rawAnalysis
        ? {
            bpm: typeof rawAnalysis.bpm === 'number' ? rawAnalysis.bpm : undefined,
            musicalKey: rawAnalysis.musical_key ?? undefined,
            energy: typeof rawAnalysis.energy === 'number' ? rawAnalysis.energy : undefined,
            mood: rawAnalysis.mood ?? undefined,
            genre: rawAnalysis.genre ?? row.genre ?? undefined,
            subgenre: rawAnalysis.subgenre ?? undefined,
            language: rawAnalysis.language ?? undefined,
          }
        : undefined,
      provider: 'vault',
      src: appendSignedVaultMediaParams(`/api/vault/stream/${row.id}`, row.id, 'stream'),
    };
  });

  return Response.json({
    tracks,
    releases: Array.from(releaseMap.values()),
    total: count ?? tracks.length,
    offset: safeOffset,
    limit: safeLimit,
    source: 'vault',
  });
}

const UNWANTED_VARIANT_RE =
  /\b(remix|sped\s*up|slowed|reverb|nightcore|karaoke|tribute|cover|instrumental|8-bit|lofi|bootleg|mashup|edit)\b/i;

function filterAndRankTracks(rawTracks: any[], rawQuery: string): any[] {
  const queryWantsVariant = UNWANTED_VARIANT_RE.test(rawQuery);
  const filtered = queryWantsVariant
    ? rawTracks
    : rawTracks.filter((item) => {
        const title = String(item?.title ?? '');
        const album = String(item?.album ?? item?.releaseTitle ?? '');
        return !UNWANTED_VARIANT_RE.test(title) && !UNWANTED_VARIANT_RE.test(album);
      });
  // Keep raw Monochrome hits if variant filtering would strip every result
  const pool = filtered.length > 0 ? filtered : rawTracks;

  const qNorm = normalizeQuery(rawQuery);
  if (!qNorm || qNorm === 'top') return pool;
  const qTokens = qNorm.split(' ').filter((t) => t.length >= 2);
  if (qTokens.length === 0) return pool;

  // Prefer tracks whose artist matches the searched query cleanly
  return [...pool].sort((a, b) => {
    const aArtist = normalizeQuery(
      Array.isArray(a?.artistNames) ? a.artistNames.join(' ') : String(a?.artist ?? '')
    );
    const bArtist = normalizeQuery(
      Array.isArray(b?.artistNames) ? b.artistNames.join(' ') : String(b?.artist ?? '')
    );
    const aExact = aArtist.includes(qNorm) ? 2 : qTokens.every((t) => aArtist.includes(t)) ? 1 : 0;
    const bExact = bArtist.includes(qNorm) ? 2 : qTokens.every((t) => bArtist.includes(t)) ? 1 : 0;
    return bExact - aExact;
  });
}

async function searchMonochromeHifiMirrors(rawQuery: string, signal: AbortSignal): Promise<any[]> {
  try {
    const probes = HIFI_STREAMING_MIRRORS.slice(0, 4).map(async (mirror) => {
      const res = await fetch(`${mirror}/search/?s=${encodeURIComponent(rawQuery)}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const items: any[] = Array.isArray(json?.data?.items)
        ? json.data.items
        : Array.isArray(json?.items)
          ? json.items
          : [];
      if (!items.length) throw new Error('Empty mirror items');
      return items.map((item) => {
        const coverUuid = typeof item?.album?.cover === 'string' ? item.album.cover.trim() : '';
        const artwork = coverUuid
          ? `https://resources.tidal.com/images/${coverUuid.replace(/-/g, '/')}/640x640.jpg`
          : '';
        const artistNames = Array.isArray(item?.artists) && item.artists.length > 0
          ? item.artists.map((a: any) => String(a?.name || '').trim()).filter(Boolean)
          : item?.artist?.name
            ? [String(item.artist.name)]
            : ['Unknown Artist'];
        return {
          id: String(item.id),
          trackId: String(item.id),
          title: item.title || 'Untitled Track',
          artistNames,
          album: item?.album?.title || 'Single',
          artwork,
          durationMs: typeof item?.duration === 'number' && item.duration > 0 ? item.duration * 1000 : 180_000,
          explicit: Boolean(item?.explicit),
        };
      });
    });
    return await Promise.any(probes);
  } catch {
    return [];
  }
}

// Search metadata route prioritizing live Monochrome library (with HiFi mirror retry & Vault only on explicit request or true outage).
export async function GET(request: Request) {
  const urlObj = new URL(request.url);
  const requestedSource = urlObj.searchParams.get('source')?.trim().toLowerCase();
  const forceVault = requestedSource === 'vault';
  const forceMonochrome = requestedSource === 'monochrome';

  if (forceVault) {
    const ownerDenied = await requireOwner(request);
    if (ownerDenied) return ownerDenied;
  } else {
    const denied = await requireAccount(request);
    if (denied) return denied;
  }

  const rawQuery = urlObj.searchParams.get('q')?.trim() ?? (forceVault ? 'all' : '');
  if ((!forceVault && !rawQuery) || rawQuery.length > 256) {
    return Response.json({ error: 'Enter a search term of up to 256 characters.' }, { status: 400 });
  }

  const rawOffset = Number(urlObj.searchParams.get('offset') ?? '0');
  const rawLimit = Number(urlObj.searchParams.get('limit') ?? '40');
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, Math.floor(rawLimit)) : 40;

  const runtime = getNexusRuntime();

  try {
    // Explicit Vault browse OR non-strict fallback when circuit is temporarily open
    if (forceVault || (!forceMonochrome && (await shouldUseVaultCatalog()))) {
      return await searchVaultCatalog(rawQuery, offset, limit);
    }

    const url = new URL('https://tracks.monochrome.st/search');
    url.searchParams.set('q', rawQuery);
    try {
      let upstream = await fetch(url, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(6500)]),
      });
      if (upstream.status === 429) {
        await new Promise((r) => setTimeout(r, 350));
        upstream = await fetch(url, {
          headers: { Accept: 'application/json' },
          redirect: 'error',
          cache: 'no-store',
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(6500)]),
        });
      }
      if (upstream.status === 429) {
        runtime.healthMonitor.recordFailure('monochrome', { category: 'rate_limited', retryAfterMs: 60_000 });
        const mirrorTracks = await searchMonochromeHifiMirrors(rawQuery, request.signal);
        if (mirrorTracks.length > 0) {
          return Response.json({
            tracks: filterAndRankTracks(mirrorTracks, rawQuery),
            releases: [],
            source: 'monochrome',
          });
        }
        return forceMonochrome
          ? Response.json({ tracks: [], releases: [], source: 'monochrome' })
          : await searchVaultCatalog(rawQuery, offset, limit);
      }
      if (!upstream.ok) {
        runtime.healthMonitor.recordFailure('monochrome', { category: 'upstream_down', message: `HTTP ${upstream.status}` });
        const mirrorTracks = await searchMonochromeHifiMirrors(rawQuery, request.signal);
        if (mirrorTracks.length > 0) {
          return Response.json({
            tracks: filterAndRankTracks(mirrorTracks, rawQuery),
            releases: [],
            source: 'monochrome',
          });
        }
        await recordMonochromeFailure();
        return forceMonochrome
          ? Response.json({ tracks: [], releases: [], source: 'monochrome' })
          : await searchVaultCatalog(rawQuery, offset, limit);
      }
      const { tracks, releases } = await upstream.json();
      if (!Array.isArray(tracks)) {
        runtime.healthMonitor.recordFailure('monochrome', { category: 'upstream_down', message: 'Invalid search response' });
        await recordMonochromeFailure();
        return forceMonochrome
          ? Response.json({ tracks: [], releases: [], source: 'monochrome' })
          : await searchVaultCatalog(rawQuery, offset, limit);
      }
      const cleanTracks = filterAndRankTracks(tracks, rawQuery);
      runtime.healthMonitor.recordSuccess('monochrome');
      await recordMonochromeSuccess();
      return Response.json({ tracks: cleanTracks, releases: Array.isArray(releases) ? releases : [], source: 'monochrome' });
    } catch {
      runtime.healthMonitor.recordFailure('monochrome', { category: 'transient_timeout', message: 'Upstream search failed' });
      const mirrorTracks = await searchMonochromeHifiMirrors(rawQuery, request.signal);
      if (mirrorTracks.length > 0) {
        return Response.json({
          tracks: filterAndRankTracks(mirrorTracks, rawQuery),
          releases: [],
          source: 'monochrome',
        });
      }
      await recordMonochromeFailure();
      return forceMonochrome
        ? Response.json({ tracks: [], releases: [], source: 'monochrome' })
        : await searchVaultCatalog(rawQuery, offset, limit);
    }
  } catch {
    return Response.json({ error: 'Catalog unavailable.', providerStatus: 'UNAVAILABLE' }, { status: 502 });
  }
}
