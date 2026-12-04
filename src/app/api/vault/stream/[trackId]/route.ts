import { createClient } from '@supabase/supabase-js';
import { requireAccount } from '@/lib/account/requireAccount';
import { GoogleDriveAdapter } from '@/lib/vault/googleDriveAdapter';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const denied = await requireAccount(request);
  if (denied) return denied;

  const { trackId } = await context.params;
  const cleanId = trackId.replace(/^vault:/, '').trim();
  if (!UUID_RE.test(cleanId)) {
    return Response.json({ error: 'Invalid track ID.' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: track, error } = await supabase
      .from('vault_tracks')
      .select('storage_provider, storage_file_id, audio_format, availability_status')
      .eq('id', cleanId)
      .single();

    if (error || !track || track.availability_status !== 'available') {
      return Response.json({ error: 'Track not found or unavailable.' }, { status: 404 });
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
    headers.set('Cache-Control', 'private, max-age=300');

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
