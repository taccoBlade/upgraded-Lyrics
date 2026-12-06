import { createClient } from '@supabase/supabase-js';
import { requireAccount } from '@/lib/account/requireAccount';
import { verifyVaultMediaToken } from '@/lib/vault/mediaToken';
import { GoogleDriveAdapter } from '@/lib/vault/googleDriveAdapter';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRACK_META_TTL_MS = 5 * 60_000;
const MAX_TRACK_META_CACHE = 500;

interface CachedVaultTrackMeta {
  storage_provider: string;
  storage_file_id: string;
  audio_format: string;
  expiresAt: number;
}

const vaultTrackMetaCache = new Map<string, CachedVaultTrackMeta>();

const FORMAT_TO_MIME: Record<string, string> = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
};

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error('Supabase configuration incomplete');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ trackId: string }> }
) {
  const { trackId } = await context.params;
  const cleanId = trackId.replace(/^vault:/, '').trim();
  if (!UUID_RE.test(cleanId)) {
    return Response.json({ error: 'Invalid track ID.' }, { status: 400 });
  }

  if (!verifyVaultMediaToken(request.url, cleanId, 'stream')) {
    const denied = await requireAccount(request);
    if (denied) return denied;
  }

  try {
    const now = Date.now();
    let track = vaultTrackMetaCache.get(cleanId);
    if (track && track.expiresAt <= now) {
      vaultTrackMetaCache.delete(cleanId);
      track = undefined;
    }

    if (!track) {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('vault_tracks')
        .select('storage_provider, storage_file_id, audio_format, availability_status')
        .eq('id', cleanId)
        .single();

      if (error || !data || data.availability_status !== 'available') {
        return Response.json({ error: 'Track not found or unavailable.' }, { status: 404 });
      }
      track = {
        storage_provider: data.storage_provider,
        storage_file_id: data.storage_file_id,
        audio_format: data.audio_format,
        expiresAt: now + TRACK_META_TTL_MS,
      };
      if (vaultTrackMetaCache.size >= MAX_TRACK_META_CACHE) {
        const oldestKey = vaultTrackMetaCache.keys().next().value;
        if (oldestKey) vaultTrackMetaCache.delete(oldestKey);
      }
      vaultTrackMetaCache.set(cleanId, track);
    }

    if (track.storage_provider !== 'google_drive') {
      return Response.json({ error: 'Unsupported storage provider.' }, { status: 501 });
    }

    const rangeHeader = request.headers.get('range');
    const adapter = new GoogleDriveAdapter();
    const upstream = await adapter.openStream(track.storage_file_id, rangeHeader, request.signal);

    if (!upstream.ok && upstream.status !== 206) {
      return Response.json(
        { error: 'Upstream audio stream unavailable.' },
        { status: upstream.status === 404 ? 404 : 502 }
      );
    }

    const headers = new Headers();
    headers.set('Content-Type', FORMAT_TO_MIME[track.audio_format] ?? 'audio/mp4');
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', 'private, max-age=3600');
    headers.set('Vary', 'Range');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) headers.set('Content-Length', contentLength);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) headers.set('Content-Range', contentRange);

    return new Response(upstream.body, {
      status: upstream.status === 206 ? 206 : 200,
      headers,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return new Response(null, { status: 499 });
    }
    return Response.json({ error: 'Failed to stream audio.' }, { status: 502 });
  }
}
