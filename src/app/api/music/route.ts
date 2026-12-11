import { requireOwner } from '@/lib/account/requireOwner';
import { musicCatalog, musicRadio } from '@/lib/youtubeMusicServer';
import { videoIdPattern } from '@/lib/youtubeMusic';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = await requireOwner(request, 'music');
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const play = params.get('play');
  if (play !== null) return videoIdPattern.test(play)
    ? Response.json({ videoId: play }, { headers: { 'Cache-Control': 'private, no-store' } })
    : Response.json({ error: 'Invalid recording.' }, { status: 400 });
  const q = params.get('q'), browse = params.get('browse'), radio = params.get('radio');
  if ((q !== null && (!q.trim() || q.length > 256)) || (radio !== null && !videoIdPattern.test(radio))
    || (browse !== null && !/^(MPRE|VL)[\w-]{1,150}$/.test(browse))
    || (params.get('continuation')?.length ?? 0) > 4096) {
    return Response.json({ error: 'Invalid music request.' }, { status: 400 });
  }
  try {
    const page = radio ? await musicRadio(radio, request.signal) : await musicCatalog(params, request.signal);
    return Response.json(page, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ error: 'YouTube Music is unavailable.' }, { status: 502 });
  }
}
