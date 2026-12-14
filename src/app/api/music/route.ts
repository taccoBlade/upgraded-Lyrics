import { requireMusicUser } from '@/lib/account/requireMusicUser';
import { enrichTracksWithOfficialArtwork } from '@/lib/officialArtwork';
import { musicCatalog, musicRadio } from '@/lib/youtubeMusicServer';
import { videoIdPattern } from '@/lib/youtubeMusic';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = await requireMusicUser(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const play = params.get('play');
  if (play !== null) {
    if (!videoIdPattern.test(play)) return Response.json({ error: 'Invalid recording.' }, { status: 400 });
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return Response.json({ error: 'Music session required.' }, { status: 401 });
    const response = Response.json({ videoId: play }, { headers: { 'Cache-Control': 'private, no-store' } });
    response.headers.set('Set-Cookie', `music_trial_token=${token}; Max-Age=3600; Path=/api/music/stream; HttpOnly; SameSite=Strict${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`);
    return response;
  }
  const q = params.get('q'), browse = params.get('browse'), radio = params.get('radio');
  if ((q !== null && (!q.trim() || q.length > 256)) || (radio !== null && !videoIdPattern.test(radio))
    || (browse !== null && !/^(MPRE|VL)[\w-]{1,150}$/.test(browse))
    || (params.get('continuation')?.length ?? 0) > 4096) {
    return Response.json({ error: 'Invalid music request.' }, { status: 400 });
  }
  try {
    const page = radio ? await musicRadio(radio, request.signal) : await musicCatalog(params, request.signal);
    const tracks = await enrichTracksWithOfficialArtwork(page.tracks, request.signal);
    return Response.json({ ...page, tracks }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ error: 'YouTube Music is unavailable.' }, { status: 502 });
  }
}
