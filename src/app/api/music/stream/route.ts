import { requireMusicUser } from '@/lib/account/requireMusicUser';
import { videoIdPattern } from '@/lib/youtubeMusic';
import { resolveYouTubeAudio, youtubeAudioAgent } from '@/lib/youtubeAudioServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const MAX_CHUNK = 2 * 1024 * 1024;

export async function GET(request: Request) {
  const cookies = request.headers.get('cookie') ?? '';
  const token = cookies.split(';').map(part => part.trim()).find(part => part.startsWith('music_trial_token='))?.slice(18);
  if (!token) return Response.json({ error: 'Music session required.' }, { status: 401 });
  const denied = await requireMusicUser(new Request(request.url, { headers: { Authorization: 'Bearer ' + token } }));
  if (denied) return denied;
  const videoId = new URL(request.url).searchParams.get('videoId') ?? '';
  if (!videoIdPattern.test(videoId)) return Response.json({ error: 'Invalid recording.' }, { status: 400 });
  try {
    const stream = await resolveYouTubeAudio(videoId, request.signal);
    const range = request.headers.get('range');
    const match = range?.match(/^bytes=(\d+)-(\d*)$/);
    if (range && !match) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stream.size}` } });
    const start = match ? Number(match[1]) : 0;
    const requestedEnd = match?.[2] ? Number(match[2]) : stream.size - 1;
    const end = Math.min(requestedEnd, start + MAX_CHUNK - 1, stream.size - 1);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= stream.size)
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stream.size}` } });
    const upstream = await fetch(stream.url, {
      headers: { Range: `bytes=${start}-${end}`, 'User-Agent': youtubeAudioAgent },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30000)]), cache: 'no-store',
    });
    if (upstream.status !== 206 || !upstream.body) throw new Error('Music stream range unavailable.');
    const actualRange = upstream.headers.get('content-range');
    if (!actualRange?.startsWith(`bytes ${start}-`)) throw new Error('Music stream range mismatch.');
    return new Response(upstream.body, {
      status: 206,
      headers: {
        'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': actualRange,
        'Content-Length': upstream.headers.get('content-length') ?? String(end - start + 1),
        'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return Response.json({ error: 'This recording could not be streamed.' }, { status: 502 });
  }
}
