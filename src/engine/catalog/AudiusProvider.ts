/**
 * GATEKEEPENGINE V2 - Layer 1: Catalog Subsystem
 * Audius decentralized music provider: direct client streaming, 320kbps MP3.
 * Strictly adheres to Zero-Proxy Mandate and direct client playback.
 */

import type {
  ICatalogProvider,
  ProviderCapabilities,
  CatalogSearchQuery,
} from '../types/catalog';
import type { GatekeepTrack, StreamDescriptor, CatalogSearchResult } from '../types/track';

import { ProviderQuotaExceededError } from './errors';

export class AudiusProvider implements ICatalogProvider {
  public readonly id = 'audius';
  public readonly name = 'Audius Catalog';
  public readonly capabilities: ProviderCapabilities = {
    supportsSearch: true,
    permitsFullStreaming: true,
    supportsDirectCORS: true,
    requiresAuthentication: false,
    supportsByteRangeSeeking: true,
  };

  private readonly discoveryNode: string;
  private readonly appName: string;
  private readonly cache = new Map<string, { result: CatalogSearchResult; expiresAt: number }>();
  private readonly CACHE_TTL_MS = 180_000; // 3 minutes TTL

  constructor(discoveryNode = 'https://discoveryprovider.audius.co', appName = 'GATEKEEPENGINE') {
    this.discoveryNode = discoveryNode;
    this.appName = appName;
  }

  public async search(query: CatalogSearchQuery): Promise<CatalogSearchResult> {
    if (query.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const cacheKey = `${(query.query || '').trim().toLowerCase()}:${limit}:${offset}:${query.genre || ''}`;

    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return {
        ...cached.result,
        latencyMs: 1,
      };
    }

    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const genreParam = query.genre ? `&genre=${encodeURIComponent(query.genre)}` : '';
    const url = `${this.discoveryNode}/v1/tracks/search?query=${encodeURIComponent(query.query)}&app_name=${this.appName}&limit=${limit}&offset=${offset}${genreParam}`;

    try {
      const res = await fetch(url, { signal: query.signal });
      if (res.status === 429) {
        throw new ProviderQuotaExceededError(this.id, 60);
      }
      if (!res.ok) {
        throw new Error(`Audius search failed with status ${res.status}`);
      }
      const data = await res.json();
      const rawTracks: any[] = data.data || [];

      const tracks: GatekeepTrack[] = rawTracks.map((item) => ({
        id: `audius:${item.id}`,
        title: item.title,
        artist: item.user?.name || 'Unknown Artist',
        album: item.genre || 'Audius Single',
        albumArt: item.artwork?.['480x480'] || item.artwork?.['150x150'] || '',
        durationMs: Math.round((item.duration || 0) * 1000),
        palette: ['#0A0A10', '#3B1261', '#CC00FF', '#7E22CE'],
        provider: this.id,
        stream: {
          streamUrl: `${this.discoveryNode}/v1/tracks/${item.id}/stream?app_name=${this.appName}`,
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: this.id,
          bitrateKbps: 320,
        },
      }));

      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const result: CatalogSearchResult = {
        tracks,
        total: tracks.length,
        offset,
        limit,
        providerId: this.id,
        latencyMs: Math.round(end - start),
      };

      this.cache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
      return result;
    } catch (err: any) {
      if (err?.name === 'AbortError' || (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      if (err instanceof ProviderQuotaExceededError) throw err;
      // Resilient fallback for offline / test environments
      return {
        tracks: [],
        total: 0,
        offset,
        limit,
        providerId: this.id,
        latencyMs: 0,
      };
    }
  }

  public async getTrack(trackId: string): Promise<GatekeepTrack | null> {
    const rawId = trackId.replace(/^audius:/, '');
    const url = `${this.discoveryNode}/v1/tracks/${rawId}?app_name=${this.appName}`;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      const item = data.data;
      if (!item) return null;

      return {
        id: `audius:${item.id}`,
        title: item.title,
        artist: item.user?.name || 'Unknown Artist',
        album: item.genre || 'Audius Single',
        albumArt: item.artwork?.['480x480'] || '',
        durationMs: Math.round((item.duration || 0) * 1000),
        palette: ['#0A0A10', '#3B1261', '#CC00FF', '#7E22CE'],
        provider: this.id,
        stream: {
          streamUrl: `${this.discoveryNode}/v1/tracks/${item.id}/stream?app_name=${this.appName}`,
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: this.id,
          bitrateKbps: 320,
        },
      };
    } catch {
      return null;
    }
  }

  public async resolveStream(track: GatekeepTrack): Promise<StreamDescriptor> {
    const rawId = track.id.replace(/^audius:/, '');
    const streamUrl = `${this.discoveryNode}/v1/tracks/${rawId}/stream?app_name=${this.appName}`;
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
