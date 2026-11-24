/**
 * GATEKEEPENGINE V2 - Layer 1: Catalog Subsystem
 * Jamendo royalty-free music provider: direct client streaming, 192kbps MP3.
 * Strictly adheres to Zero-Proxy Mandate and direct client playback.
 */

import type {
  ICatalogProvider,
  ProviderCapabilities,
  CatalogSearchQuery,
} from '../types/catalog';
import type { GatekeepTrack, StreamDescriptor, CatalogSearchResult } from '../types/track';

import { ProviderQuotaExceededError } from './errors';

export class JamendoProvider implements ICatalogProvider {
  public readonly id = 'jamendo';
  public readonly name = 'Jamendo Music';
  public readonly capabilities: ProviderCapabilities = {
    supportsSearch: true,
    permitsFullStreaming: true,
    supportsDirectCORS: true,
    requiresAuthentication: false,
    supportsByteRangeSeeking: true,
  };

  private readonly clientId: string;
  private readonly baseUrl = 'https://api.jamendo.com/v3.0';
  private readonly cache = new Map<string, { result: CatalogSearchResult; expiresAt: number }>();
  private readonly CACHE_TTL_MS = 180_000; // 3 minutes TTL

  constructor(clientId = 'demo_client_id') {
    this.clientId = clientId;
  }

  public async search(query: CatalogSearchQuery): Promise<CatalogSearchResult> {
    if (query.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const genreParam = query.genre ? `&tags=${encodeURIComponent(query.genre)}` : '';
    const cacheKey = `${(query.query || '').trim().toLowerCase()}:${limit}:${offset}:${query.genre || ''}`;

    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return {
        ...cached.result,
        latencyMs: 1,
      };
    }

    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const url = `${this.baseUrl}/tracks/?client_id=${this.clientId}&format=json&search=${encodeURIComponent(query.query)}&audioformat=mp32&limit=${limit}&offset=${offset}${genreParam}&include=musicinfo`;

    try {
      const res = await fetch(url, { signal: query.signal });
      if (res.status === 429) {
        throw new ProviderQuotaExceededError(this.id, 60);
      }
      if (!res.ok) {
        throw new Error(`Jamendo search failed with status ${res.status}`);
      }
      const data = await res.json();
      const rawTracks: any[] = data.results || [];

      const tracks: GatekeepTrack[] = rawTracks.map((item) => ({
        id: `jamendo:${item.id}`,
        title: item.name,
        artist: item.artist_name,
        album: item.album_name || 'Jamendo Release',
        albumArt: item.image || item.album_image || '',
        durationMs: (item.duration || 0) * 1000,
        palette: ['#050811', '#14213D', '#FCA311', '#E5E5E5'],
        provider: this.id,
        stream: {
          streamUrl: item.audio,
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: this.id,
          bitrateKbps: 192,
        },
      }));

      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const result: CatalogSearchResult = {
        tracks,
        total: data.headers?.results_count || tracks.length,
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
    const rawId = trackId.replace(/^jamendo:/, '');
    const url = `${this.baseUrl}/tracks/?client_id=${this.clientId}&format=json&id=${rawId}&audioformat=mp32`;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      const rawTracks: any[] = data.results || [];
      if (rawTracks.length === 0) return null;
      const item = rawTracks[0];

      return {
        id: `jamendo:${item.id}`,
        title: item.name,
        artist: item.artist_name,
        album: item.album_name || 'Jamendo Release',
        albumArt: item.image || item.album_image || '',
        durationMs: (item.duration || 0) * 1000,
        palette: ['#050811', '#14213D', '#FCA311', '#E5E5E5'],
        provider: this.id,
        stream: {
          streamUrl: item.audio,
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: this.id,
          bitrateKbps: 192,
        },
      };
    } catch {
      return null;
    }
  }

  public async resolveStream(track: GatekeepTrack): Promise<StreamDescriptor> {
    return {
      streamUrl: track.stream?.streamUrl || track.audioSrc || '',
      format: 'audio/mpeg',
      requiresCORS: true,
      isPermitted: true,
      providerId: this.id,
      bitrateKbps: 192,
    };
  }
}
