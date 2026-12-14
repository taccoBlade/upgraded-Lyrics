import { requireAccount } from '@/lib/account/requireAccount';
import { searchJioSaavnDirectStream } from '@/engine/catalog/jiosaavnFallback';

// Only metadata lookup crosses this boundary; audio streams directly from the public CDN in the browser.
export async function GET(request: Request) {
  const denied = await requireAccount(request);
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const title = searchParams.get('title')?.trim();
  const artist = searchParams.get('artist')?.trim();
  const durationRaw = searchParams.get('durationMs');
  const durationMs = durationRaw ? Number(durationRaw) : undefined;
  const looseDuration = searchParams.get('looseDuration') === '1';
  const bitrateRaw = Number(searchParams.get('bitrate'));
  const bitrateKbps: 320 | 160 | 96 = bitrateRaw === 160 ? 160 : bitrateRaw === 96 ? 96 : 320;

  if (!title || !artist || title.length > 200 || artist.length > 200) {
    return Response.json({ error: 'Valid track title and artist required.' }, { status: 400 });
  }

  const streamUrl = await searchJioSaavnDirectStream(
    {
      title,
      artist,
      durationMs: durationMs && Number.isFinite(durationMs) && durationMs > 0 ? durationMs : undefined,
    },
    request.signal,
    bitrateKbps,
    looseDuration ? 75_000 : 20_000
  );

  if (!streamUrl) {
    return Response.json({ error: 'No matching alternate stream.' }, { status: 404 });
  }

  return Response.json({ streamUrl, format: 'audio/mp4', bitrateKbps });
}
