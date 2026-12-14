import type { GatekeepTrack } from '@/engine/types';
import type { MonochromeRelease } from '@/engine/catalog/MonochromeProvider';
import { enrichTracksClientFallback } from './officialArtwork';

export const videoIdPattern = /^[\w-]{11}$/;
export function youtubeVideoId(id?: string): string | undefined {
  const raw = id?.startsWith('ytmusic:') ? id.slice(8) : '';
  return videoIdPattern.test(raw) ? raw : undefined;
}

export interface MusicPage {
  tracks: GatekeepTrack[];
  albums: MonochromeRelease[];
  continuation?: string;
}

export async function getMusicPage(params: Record<string, string>, signal?: AbortSignal): Promise<MusicPage> {
  const { musicRequestHeaders } = await import('./account/client');
  const response = await fetch('/api/music?' + new URLSearchParams(params), { signal, headers: await musicRequestHeaders(), cache: 'no-store' });
  if (!response.ok) throw new Error('YouTube Music is unavailable. Try again.');
  const page = (await response.json()) as MusicPage;
  if (page.tracks?.length) {
    page.tracks = await enrichTracksClientFallback(page.tracks, signal);
  }
  return page;
}
