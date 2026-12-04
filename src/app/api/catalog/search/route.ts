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
    // If circuit breaker is tripped (10 Monochrome failures -> 2-day VAULT mode) or NEXUS health blocks Monochrome, use VAULT
    if ((await shouldUseVaultCatalog()) || !runtime.healthMonitor.canAttempt('monochrome')) {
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
      runtime.healthMonitor.recordSuccess('monochrome');
      await recordMonochromeSuccess();
      return Response.json({ tracks, releases: Array.isArray(releases) ? releases : [], source: 'monochrome' });
    } catch {
      runtime.healthMonitor.recordFailure('monochrome', { category: 'transient_timeout', message: 'Upstream search failed' });
      await recordMonochromeFailure();
      return await searchVaultCatalog(rawQuery);
    }
  } catch {
    return Response.json({ error: 'Catalog unavailable.', providerStatus: 'UNAVAILABLE' }, { status: 502 });
  }
}
