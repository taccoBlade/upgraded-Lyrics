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

/**
 * Thrown when a music provider fails to resolve a stream or returns an unplayable asset.
 */
export class StreamResolutionError extends Error {
  public readonly providerId: string;
  public readonly trackId: string;
  public readonly isRecoverable: boolean;

  constructor(providerId: string, trackId: string, message: string, isRecoverable = false) {
    super(`[${providerId}] Failed to resolve stream for track '${trackId}': ${message}`);
    this.name = 'StreamResolutionError';
    this.providerId = providerId;
    this.trackId = trackId;
    this.isRecoverable = isRecoverable;
    Object.setPrototypeOf(this, StreamResolutionError.prototype);
  }
}

/**
 * Thrown when an external provider's API quota or rate limit is exhausted.
 */
export class ProviderQuotaExceededError extends Error {
  public readonly providerId: string;
  public readonly retryAfterSeconds?: number;

  constructor(providerId: string, retryAfterSeconds?: number) {
    super(`[${providerId}] API rate limit or request quota exceeded.`);
    this.name = 'ProviderQuotaExceededError';
    this.providerId = providerId;
    this.retryAfterSeconds = retryAfterSeconds;
    Object.setPrototypeOf(this, ProviderQuotaExceededError.prototype);
  }
}

/**
 * Thrown when a stream fails CORS preflight checks and cannot be routed to Web Audio DSP.
 */
export class CORSVerificationError extends Error {
  public readonly streamUrl: string;

  constructor(streamUrl: string, message = 'Audio stream endpoint does not provide Access-Control-Allow-Origin: * headers.') {
    super(`CORS Verification Failed: ${message} (URL: ${streamUrl})`);
    this.name = 'CORSVerificationError';
    this.streamUrl = streamUrl;
    Object.setPrototypeOf(this, CORSVerificationError.prototype);
  }
}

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
    if (preferredProviderId) {
      const provider = this.providers.get(preferredProviderId);
      if (provider) {
        return provider.search(query);
      }
    }

    // Default to the first registered provider that supports search
    for (const provider of this.providers.values()) {
      if (provider.capabilities.supportsSearch) {
        return provider.search(query);
      }
    }

    return {
      tracks: [],
      total: 0,
      offset: query.offset ?? 0,
      limit: query.limit ?? 20,
      providerId: 'none',
      latencyMs: 0,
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

