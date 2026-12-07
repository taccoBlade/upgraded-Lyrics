/**
 * GATEKEEPENGINE V2 - Domain Types: Catalog & Music Provider Registry
 * Layer 0: Core Types
 */

import type { GatekeepTrack, StreamDescriptor, CatalogSearchResult } from './track';

export type { CatalogSearchResult };


/**
 * Parameter payload for music catalog searches.
 */
export interface CatalogSearchQuery {
  /** Search text string (artist, title, keywords) */
  readonly query: string;
  /** Maximum items to return (default 20, max 100) */
  readonly limit?: number;
  /** Result offset for pagination */
  readonly offset?: number;
  /** Optional genre/tag filter */
  readonly genre?: string;
  /** Optional language or locale code */
  readonly locale?: string;
  /** Optional catalog source override ('monochrome' strict library or owner-only 'vault' mode) */
  readonly source?: 'auto' | 'monochrome' | 'vault';
  /** Optional AbortSignal for in-flight request cancellation */
  readonly signal?: AbortSignal;
}

/**
 * Capability flags for a music catalog provider.
 */
export interface ProviderCapabilities {
  /** Supports text search for tracks */
  readonly supportsSearch: boolean;
  /** Provides permitted full-track streaming (rejects 30s clips) */
  readonly permitsFullStreaming: boolean;
  /** CDN endpoints provide direct Access-Control-Allow-Origin: * */
  readonly supportsDirectCORS: boolean;
  /** Requires user authentication token (e.g. Spotify OAuth) */
  readonly requiresAuthentication: boolean;
  /** Supports byte-range seeking (HTTP 206 Partial Content) */
  readonly supportsByteRangeSeeking: boolean;
}

/**
 * Contract for a pluggable music catalog provider.
 */
export interface ICatalogProvider {
  /** Unique provider identifier (e.g. 'demo', 'audius', 'jamendo', 'spotify') */
  readonly id: string;
  /** Human-readable display name */
  readonly name: string;
  /** Capability flags */
  readonly capabilities: ProviderCapabilities;

  /** Search the provider's catalog */
  search(query: CatalogSearchQuery): Promise<CatalogSearchResult>;

  /** Fetch track metadata by ID */
  getTrack(trackId: string): Promise<GatekeepTrack | null>;

  /**
   * Resolve direct playable stream descriptor for the specified track.
   * Throws StreamResolutionError if track is unplayable or violates the Zero-Proxy Mandate.
   */
  resolveStream(track: GatekeepTrack): Promise<StreamDescriptor>;

  /** Optional cleanup on unregister */
  dispose?(): void;
}

/**
 * Central registry managing multiple heterogeneous music catalog providers.
 */
export interface IProviderRegistry {
  /** Register a new provider */
  registerProvider(provider: ICatalogProvider): void;

  /** Unregister an existing provider */
  unregisterProvider(providerId: string): boolean;

  /** Retrieve a provider by ID */
  getProvider(providerId: string): ICatalogProvider | undefined;

  /** List all registered providers */
  getAllProviders(): readonly ICatalogProvider[];

  /**
   * Search across all registered providers or a preferred provider,
   * returning normalized, deduplicated results.
   */
  search(query: CatalogSearchQuery, preferredProviderId?: string): Promise<CatalogSearchResult>;

  /**
   * Resolve a track's audio stream by delegating to its originating provider.
   */
  resolveStream(track: GatekeepTrack): Promise<StreamDescriptor>;
}
