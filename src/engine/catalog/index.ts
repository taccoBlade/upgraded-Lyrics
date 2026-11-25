/**
 * GATEKEEPENGINE V2 - Layer 1: Catalog Subsystem Contracts & Provider Registry
 * Multi-provider registry, zero-proxy direct streaming, and provider error models.
 * Strictly depends ONLY on Layer 0 (types).
 */

import type {
  GatekeepTrack,
  StreamDescriptor,
  CatalogSearchResult,
  CatalogSearchQuery,
  ProviderCapabilities,
  ICatalogProvider,
  IProviderRegistry,
} from '../types/index';

export type {
  GatekeepTrack,
  StreamDescriptor,
  CatalogSearchResult,
  CatalogSearchQuery,
  ProviderCapabilities,
  ICatalogProvider,
  IProviderRegistry,
};

import {
  StreamResolutionError,
  ProviderQuotaExceededError,
  CORSVerificationError,
} from './errors';

export {
  StreamResolutionError,
  ProviderQuotaExceededError,
  CORSVerificationError,
};

/**
 * In-memory registry managing heterogeneous music catalog providers.
 */
export class ProviderRegistry implements IProviderRegistry {
  private readonly providers = new Map<string, ICatalogProvider>();

  public registerProvider(provider: ICatalogProvider): void {
    if (!provider || !provider.id) {
      throw new Error('Invalid provider: Must have a valid id.');
    }
    this.providers.set(provider.id, provider);
  }

  public unregisterProvider(providerId: string): boolean {
    const existing = this.providers.get(providerId);
    if (!existing) return false;
    if (typeof existing.dispose === 'function') {
      existing.dispose();
    }
    return this.providers.delete(providerId);
  }

  public getProvider(providerId: string): ICatalogProvider | undefined {
    return this.providers.get(providerId);
  }

  public getAllProviders(): readonly ICatalogProvider[] {
    return Array.from(this.providers.values());
  }

  public async search(
    query: CatalogSearchQuery,
    preferredProviderId?: string
  ): Promise<CatalogSearchResult> {
    if (query.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    if (preferredProviderId && preferredProviderId !== 'all') {
      const provider = this.providers.get(preferredProviderId);
      if (provider) {
        return provider.search(query);
      }
    }

    const searchProviders = Array.from(this.providers.values()).filter(
      (p) => p.capabilities.supportsSearch
    );

    if (searchProviders.length === 0) {
      return {
        tracks: [],
        total: 0,
        offset: query.offset ?? 0,
        limit: query.limit ?? 20,
        providerId: 'none',
        latencyMs: 0,
      };
    }

    if (searchProviders.length === 1 && (!preferredProviderId || preferredProviderId === 'all')) {
      return searchProviders[0].search(query);
    }

    // Federated search across all search-capable providers using Promise.allSettled()
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const results = await Promise.allSettled(
      searchProviders.map((p) => p.search(query))
    );

    if (query.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const seenTracks = new Set<string>();
    const mergedTracks: GatekeepTrack[] = [];
    let aggregatedTotal = 0;
    let maxLatency = 0;

    for (const res of results) {
      if (res.status === 'fulfilled') {
        const result = res.value;
        aggregatedTotal += result.total;
        maxLatency = Math.max(maxLatency, result.latencyMs || 0);
        for (const track of result.tracks) {
          const key = `${track.title.toLowerCase().trim()}::${track.artist.toLowerCase().trim()}`;
          if (!seenTracks.has(key)) {
            seenTracks.add(key);
            mergedTracks.push(track);
          }
        }
      }
    }

    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const paginated = mergedTracks.slice(offset, offset + limit);
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();

    return {
      tracks: paginated,
      total: Math.max(mergedTracks.length, aggregatedTotal),
      offset,
      limit,
      providerId: preferredProviderId || 'all',
      latencyMs: maxLatency > 0 ? maxLatency : Math.round(end - start),
    };
  }

  public async resolveStream(track: GatekeepTrack): Promise<StreamDescriptor> {
    if (track.stream) {
      return track.stream;
    }

    const provider = this.providers.get(track.provider);
    if (!provider) {
      throw new StreamResolutionError(
        track.provider,
        track.id,
        `No registered provider found with id '${track.provider}'`
      );
    }

    return provider.resolveStream(track);
  }
}

export { DemoProvider } from './DemoProvider';
export { AudiusProvider } from './AudiusProvider';
export { JamendoProvider } from './JamendoProvider';
export { MonochromeProvider } from './MonochromeProvider';

