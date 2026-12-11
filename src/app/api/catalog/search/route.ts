import { requireVaultOwner } from '@/lib/vault/ownerAuth';
import { getSupabaseAdmin } from '@/lib/vault/supabaseAdmin';
import { appendSignedVaultMediaParams } from '@/lib/vault/mediaToken';

function normalizeQuery(q: string): string {
  return q.toLowerCase().replace(/[^a-z0-9\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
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
    for (const token of norm.split(' ').filter(Boolean).slice(0, 5))
      queryBuilder = queryBuilder.ilike('search_text', `%${token}%`);
    queryBuilder = queryBuilder.order('artist_name').order('title').order('id');
  } else if (isAllBrowse) {
    queryBuilder = queryBuilder.order('artist_name').order('album_title').order('title').order('id');
  } else {
    queryBuilder = queryBuilder.order('created_at', { ascending: false }).order('id');
  }

  const { data, count, error } = await queryBuilder.range(safeOffset, safeOffset + safeLimit - 1);
  if (error) throw new Error('Vault catalog search failed');

  const releaseMap = new Map<string, {
    id: string; title: string; artistNames: string[]; releaseType: string; artwork: string
  }>();
  const tracks = (data ?? []).map((row: any) => {
    const analysis = Array.isArray(row.vault_audio_analysis)
      ? row.vault_audio_analysis[0] : row.vault_audio_analysis;
    const artwork = appendSignedVaultMediaParams(`/api/vault/artwork/${row.id}`, row.id, 'artwork');
    if (row.album_title && !releaseMap.has(`${row.artist_name}:${row.album_title}`)) {
      releaseMap.set(`${row.artist_name}:${row.album_title}`, {
        id: `vault-alb:${row.id}`, title: row.album_title, artistNames: [row.artist_name],
        releaseType: 'VAULT', artwork,
      });
    }
    return {
      id: `vault:${row.id}`,
      title: row.title,
      artist: row.artist_name,
      featuredArtists: row.featured_artists ?? [],
      album: row.album_title ?? '',
      albumArt: artwork,
      durationMs: row.duration_ms ?? 180_000,
      audioFormat: row.audio_format,
      recordingVersion: row.recording_version,
      flowAnalysis: analysis ? {
        bpm: typeof analysis.bpm === 'number' ? analysis.bpm : undefined,
        musicalKey: analysis.musical_key ?? undefined,
        energy: typeof analysis.energy === 'number' ? analysis.energy : undefined,
        mood: analysis.mood ?? undefined,
        genre: analysis.genre ?? row.genre ?? undefined,
        subgenre: analysis.subgenre ?? undefined,
        language: analysis.language ?? undefined,
      } : undefined,
      provider: 'vault',
      src: appendSignedVaultMediaParams(`/api/vault/stream/${row.id}`, row.id, 'stream'),
    };
  });

  return Response.json({
    tracks, releases: Array.from(releaseMap.values()), total: count ?? tracks.length,
    offset: safeOffset, limit: safeLimit, source: 'vault',
  });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const forceVault = params.get('source')?.trim().toLowerCase() === 'vault';
  if (!forceVault) return Response.json({ error: 'This catalog has been retired.' }, { status: 410 });
  const denied = await requireVaultOwner(request);
  if (denied) return denied;

  const query = params.get('q')?.trim() ?? 'all';
  if (query.length > 256)
    return Response.json({ error: 'Enter a search term of up to 256 characters.' }, { status: 400 });
  const rawOffset = Number(params.get('offset') ?? '0');
  const rawLimit = Number(params.get('limit') ?? '40');
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, Math.floor(rawLimit)) : 40;
  try {
    return await searchVaultCatalog(query, offset, limit);
  } catch {
    return Response.json({ error: 'Vault catalog unavailable.' }, { status: 502 });
  }
}
