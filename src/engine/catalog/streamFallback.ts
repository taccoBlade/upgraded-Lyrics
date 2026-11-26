import type { GatekeepTrack, RepeatMode } from '../types';
import { AudiusProvider } from './AudiusProvider';

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const MODIFIERS = ['instrumental', 'karaoke', 'slowed', 'reverb', '8d', 'nightcore', 'sped up'];

function hasUnexpectedModifier(sourceTitle: string, candidateTitle: string): boolean {
  const src = sourceTitle.toLowerCase();
  const cand = candidateTitle.toLowerCase();
  return MODIFIERS.some((mod) => cand.includes(mod) && !src.includes(mod));
}

/**
 * Resolves the single next track in the queue for gentle background preloading.
 */
export function resolveNextPreloadTrack(
  queue: readonly GatekeepTrack[],
  queueIndex: number,
  repeatMode: RepeatMode
): GatekeepTrack | null {
  if (!queue.length) return null;
  if (repeatMode === 'track') return null;
  const nextIndex = queueIndex + 1;
  if (nextIndex < queue.length) return queue[nextIndex] ?? null;
  if (repeatMode === 'queue' && queue.length > 1) return queue[0] ?? null;
  return null;
}

const audiusFallback = new AudiusProvider();

/**
 * Searches Audius (320 kbps MP3) for an exact title+artist+duration match
 * when the primary stream fails or rate-limits.
 */
export async function findExactAudiusFallback(
  track: { title: string; artist: string; durationMs?: number },
  signal?: AbortSignal
): Promise<string | null> {
  const cleanTitle = normalize(track.title);
  const primaryArtist = normalize(track.artist.split(/[,&]/)[0] || track.artist);
  if (!cleanTitle || !primaryArtist) return null;

  try {
    const res = await audiusFallback.search({ query: `${cleanTitle} ${primaryArtist}`, limit: 6, signal });
    for (const candidate of res.tracks) {
      const streamUrl = candidate.stream?.streamUrl || candidate.audioSrc;
      if (!streamUrl) continue;
      if (hasUnexpectedModifier(track.title, candidate.title)) continue;

      const candTitle = normalize(candidate.title);
      const candArtist = normalize(candidate.artist);
      const titleMatch = candTitle === cleanTitle || candTitle.startsWith(cleanTitle) || cleanTitle.startsWith(candTitle);
      const artistMatch = candArtist.includes(primaryArtist) || primaryArtist.includes(candArtist);
      if (!titleMatch || !artistMatch) continue;

      if (track.durationMs && candidate.durationMs && Math.abs(track.durationMs - candidate.durationMs) > 20_000) {
        continue;
      }
      return streamUrl;
    }
  } catch {
    // Fallback lookup is best-effort
  }
  return null;
}
