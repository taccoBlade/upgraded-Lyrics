import { createClient } from '@supabase/supabase-js';
import { requireAccount } from '@/lib/account/requireAccount';
import { getNexusRuntime } from '@/engine/nexus';
import {
  recordMonochromeFailure,
  recordMonochromeSuccess,
  shouldUseVaultCatalog,
} from '@/lib/vault/catalogCircuit';

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error('Supabase configuration incomplete');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchVaultCatalog(rawQuery: string) {
  const supabase = getSupabaseAdmin();
  const norm = normalizeQuery(rawQuery);
  let queryBuilder = supabase
    .from('vault_tracks')
    .select(
      'id, title, artist_name, featured_artists, album_title, duration_ms, audio_format, recording_version, has_embedded_artwork'
    )
    .eq('availability_status', 'available')
    .limit(40);

  if (norm && norm !== 'top') {
    const tokens = norm.split(' ').filter(Boolean).slice(0, 5);
    for (const tok of tokens) {
      queryBuilder = queryBuilder.ilike('search_text', `%${tok}%`);
    }
  } else {
    queryBuilder = queryBuilder.order('created_at', { ascending: false });
  }

  const { data, error } = await queryBuilder;
  if (error) throw new Error('Vault catalog search failed');

  const tracks = (data ?? []).map((row) => ({
    id: `vault:${row.id}`,
    title: row.title,
    artist: row.artist_name,
    featuredArtists: row.featured_artists ?? [],
    album: row.album_title ?? '',
    albumArt: `/api/vault/artwork/${row.id}`,
    durationMs: row.duration_ms ?? 180_000,
    audioFormat: row.audio_format,
    recordingVersion: row.recording_version,
    provider: 'vault',
    src: `/api/vault/stream/${row.id}`,
  }));

  return Response.json({ tracks, releases: [], source: 'vault' });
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

  const qNorm = normalizeQuery(rawQuery);
  if (!qNorm || qNorm === 'top') return filtered;
  const qTokens = qNorm.split(' ').filter((t) => t.length >= 2);
  if (qTokens.length === 0) return filtered;

  // Prefer tracks whose artist matches the searched query cleanly
  return [...filtered].sort((a, b) => {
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

// Search metadata route combining NEXUS health/circuit controls with Vault catalog failover.
export async function GET(request: Request) {
  const denied = await requireAccount(request);
  if (denied) return denied;

  const rawQuery = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (!rawQuery || rawQuery.length > 256) {
    return Response.json({ error: 'Enter a search term of up to 256 characters.' }, { status: 400 });
  }

  const runtime = getNexusRuntime();

  try {
    // If circuit breaker is tripped (10 Monochrome failures -> 2-day VAULT mode), use VAULT
    if (await shouldUseVaultCatalog()) {
      return await searchVaultCatalog(rawQuery);
    }

    const url = new URL('https://tracks.monochrome.st/search');
    url.searchParams.set('q', rawQuery);
    try {
      const upstream = await fetch(url, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(6500)]),
      });
      if (upstream.status === 429) {
        runtime.healthMonitor.recordFailure('monochrome', { category: 'rate_limited', retryAfterMs: 60_000 });
        await recordMonochromeFailure();
        return await searchVaultCatalog(rawQuery);
      }
      if (!upstream.ok) {
        runtime.healthMonitor.recordFailure('monochrome', { category: 'upstream_down', message: `HTTP ${upstream.status}` });
        await recordMonochromeFailure();
        return await searchVaultCatalog(rawQuery);
      }
      const { tracks, releases } = await upstream.json();
      if (!Array.isArray(tracks)) {
        runtime.healthMonitor.recordFailure('monochrome', { category: 'upstream_down', message: 'Invalid search response' });
        await recordMonochromeFailure();
        return await searchVaultCatalog(rawQuery);
      }
      const cleanTracks = filterAndRankTracks(tracks, rawQuery);
      if (cleanTracks.length === 0) {
        return await searchVaultCatalog(rawQuery);
      }
      runtime.healthMonitor.recordSuccess('monochrome');
      await recordMonochromeSuccess();
      return Response.json({ tracks: cleanTracks, releases: Array.isArray(releases) ? releases : [], source: 'monochrome' });
    } catch {
      runtime.healthMonitor.recordFailure('monochrome', { category: 'transient_timeout', message: 'Upstream search failed' });
      await recordMonochromeFailure();
      return await searchVaultCatalog(rawQuery);
    }
  } catch {
    return Response.json({ error: 'Catalog unavailable.', providerStatus: 'UNAVAILABLE' }, { status: 502 });
  }
}
