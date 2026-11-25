/**
 * GATEKEEPENGINE V2 - Layer 1: Catalog Subsystem
 * Monochrome Hi-Fi Music Provider: direct client streaming (FLAC / lossless),
 * zero proxies, unrestricted CORS, massive mainstream catalog (Central Cee, Drake, etc.).
 * Strictly adheres to Zero-Proxy Mandate and direct client playback.
 */

import type {
  ICatalogProvider,
  ProviderCapabilities,
  CatalogSearchQuery,
} from '../types/catalog';
import type { GatekeepTrack, StreamDescriptor, CatalogSearchResult } from '../types/track';
import { ProviderQuotaExceededError } from './errors';

export class MonochromeProvider implements ICatalogProvider {
  public readonly id = 'monochrome';
  public readonly name = 'Monochrome Hi-Fi';
  public readonly capabilities: ProviderCapabilities = {
    supportsSearch: true,
    permitsFullStreaming: true,
    supportsDirectCORS: true,
    requiresAuthentication: false,
    supportsByteRangeSeeking: true,
  };

  private readonly apiBase: string;
  private readonly cache = new Map<string, { result: CatalogSearchResult; expiresAt: number }>();
  private readonly trackCache = new Map<string, GatekeepTrack>();
  private readonly CACHE_TTL_MS = 180_000; // 3 minutes TTL

  constructor(apiBase = 'https://tracks.monochrome.st') {
    this.apiBase = apiBase.replace(/\/+$/, '');
  }

  public async search(query: CatalogSearchQuery): Promise<CatalogSearchResult> {
    if (query.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const rawQuery = (query.query || '').trim();
    // Default to 'top' if query is blank so drawer displays popular songs immediately
    const searchTerm = rawQuery || 'top';
    const cacheKey = `${searchTerm.toLowerCase()}:${limit}:${offset}`;

    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return {
        ...cached.result,
        latencyMs: 1,
      };
    }

    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const url = `${this.apiBase}/search?q=${encodeURIComponent(searchTerm)}`;

    try {
      const res = await fetch(url, { signal: query.signal });
      if (res.status === 429) {
        throw new ProviderQuotaExceededError(this.id, 60);
      }
      if (!res.ok) {
        throw new Error(`Monochrome search failed with status ${res.status}`);
      }

      const data = await res.json();
      const rawTracks: any[] = Array.isArray(data.tracks) ? data.tracks : [];

      const tracks: GatekeepTrack[] = rawTracks.map((item) => {
        const trackId = String(item.trackId || item.id);
        const artist = Array.isArray(item.artistNames) && item.artistNames.length > 0
          ? item.artistNames.join(', ')
          : 'Unknown Artist';
        const title = item.title || 'Untitled Track';
        const album = item.releaseTitle || (item.releaseId ? `Release ${item.releaseId}` : 'Single');
        const albumArt = item.artwork || '';
        const durationMs = typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0
          ? item.duration
          : 180_000;
        const streamUrl = `${this.apiBase}/track/${trackId}`;

        const track: GatekeepTrack = {
          id: `monochrome:${trackId}`,
          title,
          artist,
          album,
          albumArt,
          durationMs,
          palette: ['#0A0A0F', '#1E1B4B', '#38BDF8', '#F8FAFC'] as [string, string, string, string],
          vibeTag: item.explicit ? 'Explicit' : 'Hi-Fi FLAC',
          provider: this.id,
          audioSrc: streamUrl,
          stream: {
            streamUrl,
            format: 'audio/flac',
            requiresCORS: true,
            isPermitted: true,
            providerId: this.id,
            bitrateKbps: 1411,
          },
        };

        this.trackCache.set(trackId, track);
        this.trackCache.set(`monochrome:${trackId}`, track);
        return track;
      });

      const sliced = tracks.slice(offset, offset + limit);
      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const result: CatalogSearchResult = {
        tracks: sliced,
        total: tracks.length,
        offset,
        limit,
        providerId: this.id,
        latencyMs: Math.round(end - start),
      };

      this.cache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
      return result;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw err;
      }
      console.warn(`[MonochromeProvider] Search error:`, err);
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
    const rawId = trackId.replace(/^monochrome:/, '');
    const cached = this.trackCache.get(rawId) || this.trackCache.get(trackId);
    if (cached) return cached;

    // Fallback: minimal valid track descriptor for direct streaming
    const streamUrl = `${this.apiBase}/track/${rawId}`;
    return {
      id: `monochrome:${rawId}`,
      title: `Hi-Fi Track ${rawId}`,
      artist: 'Monochrome Hi-Fi',
      album: 'Lossless Release',
      albumArt: '',
      durationMs: 180_000,
      palette: ['#0A0A0F', '#1E1B4B', '#38BDF8', '#F8FAFC'] as [string, string, string, string],
      vibeTag: 'Hi-Fi FLAC',
      provider: this.id,
      audioSrc: streamUrl,
      stream: {
        streamUrl,
        format: 'audio/flac',
        requiresCORS: true,
        isPermitted: true,
        providerId: this.id,
        bitrateKbps: 1411,
      },
    };
  }

  public async resolveStream(track: GatekeepTrack): Promise<StreamDescriptor> {
    if (track.stream) return track.stream;
    const bareId = track.id.replace(/^monochrome:/, '');
    const streamUrl = `${this.apiBase}/track/${bareId}`;
    return {
      streamUrl,
      format: 'audio/flac',
      requiresCORS: true,
      isPermitted: true,
      providerId: this.id,
      bitrateKbps: 1411,
    };
  }

  public clearCache(): void {
    this.cache.clear();
  }
}
