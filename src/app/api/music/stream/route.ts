import { requireMusicUser } from '@/lib/account/requireMusicUser';
import { videoIdPattern } from '@/lib/youtubeMusic';
import { fetchAudioMedia, resolveAudioPlaylist, resolveYouTubeAudio } from '@/lib/youtubeAudioServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const MAX_CHUNK = 512 * 1024;
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export async function GET(request: Request) {
  const cookies = request.headers.get('cookie') ?? '';
  const token = cookies.split(';').map(part => part.trim()).find(part => part.startsWith('music_trial_token='))?.slice(18);
  if (!token) return Response.json({ error: 'Music session required.' }, { status: 401 });
  const denied = await requireMusicUser(new Request(request.url, { headers: { Authorization: 'Bearer ' + token } }));
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const videoId = params.get('videoId') ?? '';
  if (!videoIdPattern.test(videoId)) return Response.json({ error: 'Invalid recording.' }, { status: 400 });
  const segment = params.get('segment');
  const manifest = params.get('format') === 'hls';
  if (segment !== null && !/^\d{1,5}$/.test(segment))
    return Response.json({ error: 'Invalid segment.' }, { status: 400 });
  try {
    if (manifest || segment !== null) {
      const playlist = await resolveAudioPlaylist(videoId, request.signal);
      if (!playlist) return new Response(null, { status: 404, headers: privateHeaders });
      if (segment === null) return new Response(playlist.content, {
        headers: { ...privateHeaders, 'Content-Type': 'application/vnd.apple.mpegurl' },
      });
      const url = playlist.segments[Number(segment)];
      if (!url) return new Response(null, { status: 404, headers: privateHeaders });
      const upstream = await fetchAudioMedia(url, request.signal, playlist.userAgent);
      if (upstream.status !== 200 || !upstream.body) throw new Error(`YouTube segment HTTP ${upstream.status}`);
      return new Response(upstream.body, { headers: { ...privateHeaders, 'Content-Type': 'audio/aac' } });
    }

    const { file: stream, userAgent } = await resolveYouTubeAudio(videoId, request.signal);
    if (!stream) return new Response(null, { status: 404, headers: privateHeaders });
    const range = request.headers.get('range');
    const match = range?.match(/^bytes=(\d+)-(\d*)$/);
    if (range && !match) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stream.size}` } });
    const start = match ? Number(match[1]) : 0;
    const requestedEnd = match?.[2] ? Number(match[2]) : stream.size - 1;
    const end = Math.min(requestedEnd, start + MAX_CHUNK - 1, stream.size - 1);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= stream.size)
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stream.size}` } });
    const url = new URL(stream.url);
    // Signed parameters must retain their original encoding.
    url.search += `&range=${start}-${end}`;
    const upstream = await fetchAudioMedia(url, request.signal, userAgent);
    if (![200, 206].includes(upstream.status)) throw new Error(`YouTube range HTTP ${upstream.status}`);
    const length = end - start + 1;
    const actualRange = `bytes ${start}-${end}/${stream.size}`;
    if (upstream.status === 206 && upstream.headers.get('content-range') !== actualRange)
      throw new Error('YouTube audio range mismatch.');
    if (Number(upstream.headers.get('content-length')) !== length) throw new Error('YouTube audio range length mismatch.');
    return new Response(upstream.body, {
      status: 206,
      headers: {
        'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': actualRange,
        'Content-Length': String(length), ...privateHeaders,
      },
    });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    const detail = error instanceof Error && /^YouTube (?:player|playlist|segment|range) (?:HTTP \d{3}|status: [A-Z_]{1,40})$/.test(error.message)
      ? error.message : 'Media request or validation failed';
    console.warn('[music stream]', videoId, manifest ? 'playlist' : segment === null ? 'file' : 'segment', detail);
    return Response.json({ error: 'This recording could not be streamed.' }, { status: 502, headers: privateHeaders });
  }
}
