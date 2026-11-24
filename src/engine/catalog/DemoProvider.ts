/**
 * GATEKEEPENGINE V2 - Layer 1: Catalog Subsystem
 * Bundled local demo track provider with static assets and offline playback.
 * Strictly adheres to Zero-Proxy Mandate and direct client playback.
 */

import type {
  ICatalogProvider,
  ProviderCapabilities,
  CatalogSearchQuery,
} from '../types/catalog';
import type { GatekeepTrack, StreamDescriptor, CatalogSearchResult } from '../types/track';


const DEFAULT_DEMO_TRACKS: readonly GatekeepTrack[] = [
  {
    id: 'demo-under-water',
    title: 'Under Water',
    artist: 'VibeSync Collective',
    album: 'Deep Pelagic',
    albumArt: '/demo/covers/under-water.svg',
    durationMs: 142000,
    palette: ['#0A1128', '#001F54', '#034078', '#1282A2'],
    provider: 'demo',
    audioSrc: '/demo/tracks/under-water-loop.mp3',
    vibeTag: 'Deep Sea Ambient',
  },
  {
    id: 'demo-somebody-else',
    title: 'Somebody Else',
    artist: 'The 1975',
    album: 'bathroom vibes',
    albumArt: '/demo/covers/somebody-else.jpg',
    durationMs: 347520,
    palette: ['#05050A', '#1E1B4B', '#4F46E5', '#06B6D4'],
    provider: 'demo',
    audioSrc: '/demo/bathroom-vibes/somebody-else.mp3',
    vibeTag: 'Bathroom Vibes Playlist',
  },
];

export class DemoProvider implements ICatalogProvider {
  public readonly id = 'demo';
  public readonly name = 'Local Demo Catalog';
  public readonly capabilities: ProviderCapabilities = {
    supportsSearch: true,
    permitsFullStreaming: true,
    supportsDirectCORS: true,
    requiresAuthentication: false,
    supportsByteRangeSeeking: true,
  };

  private readonly tracks: GatekeepTrack[];

  constructor(initialTracks?: readonly GatekeepTrack[]) {
    if (initialTracks && initialTracks.length > 0) {
      this.tracks = [...initialTracks];
    } else {
      this.tracks = [...DEFAULT_DEMO_TRACKS];
    }
  }

  public async search(query: CatalogSearchQuery): Promise<CatalogSearchResult> {
    if (query.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const q = (query.query || '').trim().toLowerCase();
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;

    const filtered = this.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        (t.vibeTag && t.vibeTag.toLowerCase().includes(q))
    );

    const paginated = filtered.slice(offset, offset + limit);
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();

    return {
      tracks: paginated,
      total: filtered.length,
      offset,
      limit,
      providerId: this.id,
      latencyMs: Math.round(end - start),
    };
  }

  public async getTrack(trackId: string): Promise<GatekeepTrack | null> {
    return this.tracks.find((t) => t.id === trackId) || null;
  }

  public async resolveStream(track: GatekeepTrack): Promise<StreamDescriptor> {
    const streamUrl = track.audioSrc || track.stream?.streamUrl || '';
    return {
      streamUrl,
      format: 'audio/mpeg',
      requiresCORS: true,
      isPermitted: true,
      providerId: this.id,
      bitrateKbps: 320,
    };
  }
}
