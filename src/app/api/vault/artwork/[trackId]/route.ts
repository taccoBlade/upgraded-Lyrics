import { createClient } from '@supabase/supabase-js';
import { requireAccount } from '@/lib/account/requireAccount';
import { verifyVaultMediaToken } from '@/lib/vault/mediaToken';
import { extractEmbeddedArtworkFromBytes } from '@/lib/vault/audioMetadata';
import { GoogleDriveAdapter } from '@/lib/vault/googleDriveAdapter';
import { cleanTrackTitle } from '@/lib/lrclib';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  if (!verifyVaultMediaToken(request.url, cleanId, 'artwork')) {
    const denied = await requireAccount(request);
    if (denied) return denied;
  }
  if (!UUID_RE.test(cleanId)) {
    return new Response(null, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: track } = await supabase
      .from('vault_tracks')
      .select('title, artist_name, storage_file_id, audio_format, file_size_bytes, has_embedded_artwork, availability_status')
      .eq('id', cleanId)
      .single();

    if (!track || track.availability_status !== 'available') {
      return new Response(null, { status: 404 });
    }

    if (track.has_embedded_artwork) {
      const adapter = new GoogleDriveAdapter();
      const size = Number(track.file_size_bytes ?? 0);
      const headEnd = size > 0 ? Math.min(size - 1, 131_071) : 131_071;
      const headRes = await adapter.openStream(track.storage_file_id, `bytes=0-${headEnd}`, request.signal);
      const head = new Uint8Array(await headRes.arrayBuffer());
      let art = extractEmbeddedArtworkFromBytes(head, track.audio_format);

      if (!art && (track.audio_format === 'm4a' || track.audio_format === 'mp4') && size > 131_072) {
        const tailStart = Math.max(0, size - 524_288);
        const tailRes = await adapter.openStream(
          track.storage_file_id,
          `bytes=${tailStart}-${size - 1}`,
          request.signal
        );
        if (tailRes.ok || tailRes.status === 206) {
          art = extractEmbeddedArtworkFromBytes(new Uint8Array(await tailRes.arrayBuffer()), track.audio_format);
        }
      }

      if (art && art.bytes.length > 0) {
        return new Response(Buffer.from(art.bytes), {
          status: 200,
          headers: {
            'Content-Type': art.mimeType,
            'Cache-Control': 'private, max-age=86400',
          },
        });
      }
    }

    // Fallback: free public iTunes artwork lookup when audio file has no embedded cover art
    const artistPart = track.artist_name && track.artist_name !== 'Unknown Artist' ? track.artist_name : '';
    const cleanedTitle = cleanTrackTitle(track.title) || track.title;
    const prefixTitle = cleanedTitle.split(/\s+/).slice(0, 3).join(' ');
    const terms = [
      `${artistPart} ${cleanedTitle}`.trim(),
      `${artistPart} ${prefixTitle}`.trim(),
      cleanedTitle.trim(),
    ].filter((q, idx, arr) => q.length > 0 && arr.indexOf(q) === idx);

    for (const term of terms) {
      const itunesRes = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=1`,
        { signal: AbortSignal.any([request.signal, AbortSignal.timeout(4000)]) }
      );
      if (!itunesRes.ok) continue;
      const itunesJson = (await itunesRes.json()) as {
        results?: Array<{ artworkUrl100?: string }>;
      };
      const url100 = itunesJson.results?.[0]?.artworkUrl100;
      if (!url100) continue;
      const url600 = url100.replace(/100x100bb\./, '600x600bb.');
      const imgRes = await fetch(url600, {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(4000)]),
      });
      if (imgRes.ok && imgRes.body) {
        return new Response(imgRes.body, {
          status: 200,
          headers: {
            'Content-Type': imgRes.headers.get('content-type') || 'image/jpeg',
            'Cache-Control': 'private, max-age=86400',
          },
        });
      }
    }

    return new Response(null, { status: 404 });
  } catch {
    return new Response(null, { status: 502 });
  }
}
