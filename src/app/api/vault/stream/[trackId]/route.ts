import { requireAccount } from '@/lib/account/requireAccount';
import {
  appendSignedVaultMediaParams,
  buildCappedVaultRangeHeader,
  verifyVaultMediaToken,
} from '@/lib/vault/mediaToken';
import { GoogleDriveAdapter } from '@/lib/vault/googleDriveAdapter';
import { getSupabaseAdmin } from '@/lib/vault/supabaseAdmin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRACK_META_TTL_MS = 5 * 60_000;
const MAX_TRACK_META_CACHE = 500;

interface CachedVaultTrackMeta {
  storage_provider: string;
  storage_file_id: string;
  audio_format: string;
  file_size_bytes: number | null;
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

export async function GET(
  request: Request,
  context: { params: Promise<{ trackId: string }> }
) {
  const { trackId } = await context.params;
  const cleanId = trackId.replace(/^vault:/, '').trim();
  if (!UUID_RE.test(cleanId)) {
    return Response.json({ error: 'Invalid track ID.' }, { status: 400 });
  }

  const reqUrl = new URL(request.url);
  if (reqUrl.searchParams.get('sign') === '1') {
    const denied = await requireAccount(request);
    if (denied) return denied;
    return Response.json({
      url: appendSignedVaultMediaParams(`/api/vault/stream/${cleanId}`, cleanId, 'stream'),
    });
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
        .select('storage_provider, storage_file_id, audio_format, file_size_bytes, availability_status')
        .eq('id', cleanId)
        .single();

      if (error || !data || data.availability_status !== 'available') {
        return Response.json({ error: 'Track not found or unavailable.' }, { status: 404 });
      }
      track = {
        storage_provider: data.storage_provider,
        storage_file_id: data.storage_file_id,
        audio_format: data.audio_format,
        file_size_bytes: typeof data.file_size_bytes === 'number' ? data.file_size_bytes : null,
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

    const rangeHeader = buildCappedVaultRangeHeader(request.headers.get('range'), track.file_size_bytes);
    const adapter = new GoogleDriveAdapter();
    const upstream = await adapter.openStream(track.storage_file_id, rangeHeader, request.signal);

    if (!upstream.ok && upstream.status !== 206) {
      console.warn('[vault/stream] Upstream Drive response not OK:', upstream.status, cleanId);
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

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) headers.set('Content-Range', contentRange);

    let contentLength = upstream.headers.get('content-length');
    if (!contentLength && contentRange) {
      const m = contentRange.match(/^bytes\s+(\d+)-(\d+)\//i);
      if (m) {
        const start = Number(m[1]);
        const end = Number(m[2]);
        if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
          contentLength = String(end - start + 1);
        }
      }
    }
    if (!contentLength && upstream.status === 200 && track.file_size_bytes) {
      contentLength = String(track.file_size_bytes);
    }
    if (contentLength) headers.set('Content-Length', contentLength);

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
