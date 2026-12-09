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

export interface MonochromeRelease {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly releaseType: string;
  readonly releaseDate?: string;
  readonly artwork: string;
}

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
  private readonly searchPath: string;
  private readonly cache = new Map<string, { result: CatalogSearchResult; expiresAt: number }>();
  private readonly releaseCache = new Map<string, MonochromeRelease[]>();
  private readonly trackCache = new Map<string, GatekeepTrack>();
  private readonly CACHE_TTL_MS = 180_000; // 3 minutes TTL

  constructor(apiBase?: string) {
    this.apiBase = (apiBase ?? 'https://tracks.monochrome.st').replace(/\/+$/, '');
    this.searchPath = apiBase ? `${this.apiBase}/search` : '/api/catalog/search';
  }

  public getCachedReleases(query = ''): MonochromeRelease[] {
    const key = (query || '').trim().toLowerCase() || 'top';
    return this.releaseCache.get(key) || [];
  }

  public async search(query: CatalogSearchQuery, reportErrors = false): Promise<CatalogSearchResult> {
    if (query.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const sourceMode = query.source === 'vault' ? 'vault' : query.source === 'monochrome' ? 'monochrome' : 'auto';
    const rawQuery = (query.query || '').trim();
    // Default to 'top' (or 'all' in explicit Vault library browse) if query is blank
    const searchTerm = rawQuery || (sourceMode === 'vault' ? 'all' : 'top');
    const cacheKey = `${sourceMode}:${searchTerm.toLowerCase()}:${limit}:${offset}`;

    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return {
        ...cached.result,
        latencyMs: 1,
      };
    }

    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const url =
      this.searchPath === '/api/catalog/search'
        ? `${this.searchPath}?q=${encodeURIComponent(searchTerm)}&limit=${limit}&offset=${offset}${sourceMode !== 'auto' ? `&source=${sourceMode}` : ''}`
        : `${this.searchPath}?q=${encodeURIComponent(searchTerm)}`;

    try {
      const res = await fetch(url, { signal: query.signal, headers: this.searchPath === '/api/catalog/search' ? await (await import('../../lib/account/client')).musicRequestHeaders() : undefined });
      if (res.status === 401) throw new Error('Sign in to access the music library.');
      if (res.status === 429) {
        throw new ProviderQuotaExceededError(this.id, 60);
      }
      if (!res.ok) {
        throw new Error(`Monochrome search failed with status ${res.status}`);
      }

      const data = await res.json();
      const rawTracks: any[] = Array.isArray(data.tracks) ? data.tracks : [];
      const rawReleases: any[] = Array.isArray(data.releases) ? data.releases : [];

      const releaseMap = new Map<string, any>();
      const parsedReleases: MonochromeRelease[] = [];
      for (const rel of rawReleases) {
        const rId = String(rel.id || rel.releaseId);
        releaseMap.set(rId, rel);
        parsedReleases.push({
          id: rId,
          title: rel.title || 'Untitled Release',
          artist: Array.isArray(rel.artistNames) && rel.artistNames.length > 0 ? rel.artistNames.join(', ') : 'Unknown Artist',
          releaseType: rel.releaseType || 'ALBUM',
          releaseDate: rel.releaseDate,
          artwork: rel.artwork || '',
        });
      }
      this.releaseCache.set(searchTerm.toLowerCase(), parsedReleases);

      const tracks: GatekeepTrack[] = rawTracks.map((item) => {
        const isVault = item.provider === 'vault' || String(item.id || '').startsWith('vault:');
        const trackId = String(item.trackId || item.id);
        const rel = releaseMap.get(String(item.releaseId));
        const artist =
          typeof item.artist === 'string' && item.artist.trim()
            ? item.artist
            : Array.isArray(item.artistNames) && item.artistNames.length > 0
              ? item.artistNames.join(', ')
              : rel && Array.isArray(rel.artistNames) && rel.artistNames.length > 0
                ? rel.artistNames.join(', ')
                : 'Unknown Artist';
        const title = item.title || 'Untitled Track';
        const album = item.album || item.releaseTitle || rel?.title || 'Single';
        const albumArt = item.albumArt || item.artwork || rel?.artwork || '';
        const rawDur = item.durationMs ?? item.duration;
        const durationMs =
          typeof rawDur === 'number' && Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 180_000;
        const streamUrl =
          typeof item.src === 'string' && item.src.startsWith('/')
            ? item.src
            : `${this.apiBase}/track/${trackId}`;
        const fullId = isVault ? trackId : `monochrome:${trackId}`;
        const providerId = isVault ? 'vault' : this.id;

        const flowAnalysis =
          item.flowAnalysis && typeof item.flowAnalysis === 'object' ? item.flowAnalysis : undefined;
        const vaultVibeTag =
          flowAnalysis?.bpm && (flowAnalysis.mood || flowAnalysis.genre)
            ? `${Math.round(flowAnalysis.bpm)} BPM · ${flowAnalysis.mood || flowAnalysis.genre}`
            : flowAnalysis?.genre || 'Vault';

        const track: GatekeepTrack = {
          id: fullId,
          title,
          artist,
          album,
          albumArt,
          durationMs,
          palette: ['#0A0A0F', '#1E1B4B', '#38BDF8', '#F8FAFC'] as [string, string, string, string],
          vibeTag: item.explicit ? 'Explicit' : isVault ? vaultVibeTag : 'Hi-Fi FLAC',
          ...(flowAnalysis ? { flowAnalysis } : {}),
          provider: providerId,
          audioSrc: streamUrl,
          stream: {
            streamUrl,
            format: isVault ? `audio/${item.audioFormat === 'mp3' ? 'mpeg' : 'mp4'}` : 'audio/flac',
            requiresCORS: true,
            isPermitted: true,
            providerId,
            bitrateKbps: isVault ? 256 : 1411,
          },
        };

        this.trackCache.set(trackId, track);
        this.trackCache.set(fullId, track);
        return track;
      });

      const serverTotal = typeof data.total === 'number' && Number.isFinite(data.total) ? data.total : null;
      const sliced = serverTotal !== null ? tracks : tracks.slice(offset, offset + limit);
      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const result: CatalogSearchResult = {
        tracks: sliced,
        total: serverTotal !== null ? serverTotal : tracks.length,
        offset,
        limit,
        providerId: this.id,
        latencyMs: Math.round(end - start),
      };

      this.cache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
      return result;
    } catch (err: any) {
      if (reportErrors || err?.name === 'AbortError') {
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
