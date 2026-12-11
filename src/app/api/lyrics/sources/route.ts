import { requireMusicUser } from '@/lib/account/requireMusicUser';
import { loadLyricChoices } from '@/lib/lyricSourcesServer';
import { videoIdPattern } from '@/lib/youtubeMusic';

export async function GET(request: Request) {
  const denied = await requireMusicUser(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const title = params.get('title')?.trim() || '', artist = params.get('artist')?.trim() || '';
  const album = params.get('album')?.trim() || '', videoId = params.get('videoId') || undefined;
  const duration = Number(params.get('duration')) || undefined;
  if (!title || title.length > 300 || artist.length > 300 || album.length > 300 || (videoId && !videoIdPattern.test(videoId))
    || (duration !== undefined && (!Number.isFinite(duration) || duration < 0 || duration > 86400))) {
    return Response.json({ error: 'Invalid track metadata.' }, { status: 400 });
  }
  const choices = await loadLyricChoices({ title, artist, album, videoId, duration }, request.signal);
  return Response.json({ choices }, { headers: { 'Cache-Control': 'private, no-store' } });
}
