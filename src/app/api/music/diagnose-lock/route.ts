import { createHash, timingSafeEqual } from 'node:crypto';
import { fetchAudioMedia, resolveAudioPlaylist, resolveYouTubeAudio } from '@/lib/youtubeAudioServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 25;

const digest = Buffer.from('56261022916181369fad3aa542c96ed9316a297dd2772c9d0883bdcafc597d1f', 'hex');
const sample = 'Txnqzr_DZYg';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  const key = request.headers.get('x-lock-probe') ?? '';
  if (!timingSafeEqual(createHash('sha256').update(key).digest(), digest))
    return new Response(null, { status: 404, headers });
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(19000)]);
  async function result<T>(task: () => Promise<T>) {
    try {
      return await task();
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      return /^YouTube (?:player|playlist|segment|range) (?:HTTP \d{3}|status: [A-Z_]{1,40})$/.test(detail)
        ? detail : 'Upstream request failed';
    }
  }

  const player = await result(() => resolveYouTubeAudio(sample, signal));
  if (typeof player === 'string') return Response.json({ player }, { headers });

  const [direct, segmented] = await Promise.all([
    result(async () => {
      if (!player.file) return 'No direct audio';
      const last = player.file.size - 1;
      const url = new URL(player.file.url);
      url.search += `&range=${last}-${last}`;
      const response = await fetchAudioMedia(url, signal);
      await response.body?.cancel();
      return { status: response.status, length: response.headers.get('content-length') };
    }),
    result(async () => {
      const playlist = await resolveAudioPlaylist(sample, signal);
      if (!playlist) return 'No audio playlist';
      const response = await fetchAudioMedia(playlist.segments[0], signal);
      await response.body?.cancel();
      return { status: response.status, type: response.headers.get('content-type') };
    }),
  ]);
  return Response.json({ direct, segmented }, { headers });
}
