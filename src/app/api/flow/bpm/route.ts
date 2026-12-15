import { requireMusicUser } from '@/lib/account/requireMusicUser';
import { resolveOpenBpmBatch, type OpenBpmQueryTrack } from '@/lib/openBpmLookup';

export async function POST(request: Request) {
  const denied = await requireMusicUser(request);
  if (denied) return denied;

  let body: { tracks?: unknown };
  try {
    body = (await request.json()) as { tracks?: unknown };
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (!Array.isArray(body.tracks) || body.tracks.length === 0) {
    return Response.json({ error: 'Tracks array required.' }, { status: 400 });
  }

  const normalized: OpenBpmQueryTrack[] = [];
  for (const item of body.tracks.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 180) : '';
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 220) : '';
    const artist = typeof raw.artist === 'string' ? raw.artist.trim().slice(0, 220) : '';
    if (!id || !title) continue;
    normalized.push({
      id,
      title,
      artist,
      durationMs: typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs) ? raw.durationMs : undefined,
      spotifyUri: typeof raw.spotifyUri === 'string' ? raw.spotifyUri.trim().slice(0, 120) : undefined,
      externalUrl: typeof raw.externalUrl === 'string' ? raw.externalUrl.trim().slice(0, 220) : undefined,
    });
  }

  if (!normalized.length) {
    return Response.json({ results: {} });
  }

  const results = await resolveOpenBpmBatch(normalized, request.signal);
  return Response.json(
    { results },
    {
      headers: {
        'Cache-Control': 'private, max-age=1800',
      },
    }
  );
}
