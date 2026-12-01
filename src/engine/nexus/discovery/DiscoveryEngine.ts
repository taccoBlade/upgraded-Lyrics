import type { GatekeepTrack } from '../../types/track';
import type { NexusAvailabilityStatus, NexusFailureCategory } from '../core/types';
import { BoundedCache } from '../cache/BoundedCache';
import { DiagnosticsStore } from '../diagnostics/DiagnosticsStore';
import type { HealthMonitor } from '../health/HealthMonitor';
import { buildCanonicalKey, cleanTrackTitle, splitArtistCredits } from '../identity/normalize';
import { classifyRecordingVersion } from '../identity/versionClassifier';
import { NexusProviderError } from '../providers/adapters';
import type { NexusProviderRegistry } from '../providers/registry';

export interface DiscoverySearchResult {
  readonly query: string;
  readonly tracks: readonly GatekeepTrack[];
  readonly total: number;
  readonly activeProviders: readonly string[];
  readonly unavailableProviders: readonly string[];
  readonly availabilityStatus: NexusAvailabilityStatus;
  readonly degradedMessage?: string;
}

function classifyCaughtError(err: unknown): {
  category: NexusFailureCategory;
  message: string;
  retryAfterMs?: number;
} {
  if (err instanceof NexusProviderError) {
    return {
      category: err.category,
      message: err.message,
      retryAfterMs: err.retryAfterMs,
    };
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/429|quota|rate limit/i.test(msg)) return { category: 'rate_limited', message: msg };
  if (/401|403|invalid client/i.test(msg)) return { category: 'auth_revoked', message: msg };
  if (/timeout|abort|enotfound|fetch failed/i.test(msg)) return { category: 'transient_timeout', message: msg };
  return { category: 'upstream_down', message: msg };
}

/**
 * Federated discovery orchestrator coalescing duplicate requests, deduplicating
 * across approved catalogs, and separating searchable tracks from playback assurance.
 */
export class DiscoveryEngine {
  private readonly cache = new BoundedCache<string, DiscoverySearchResult>(150, 3 * 60_000);
  private readonly inflight = new Map<string, Promise<DiscoverySearchResult>>();

  constructor(
    private readonly registry: NexusProviderRegistry,
    private readonly healthMonitor: HealthMonitor,
    private readonly diagnostics?: DiagnosticsStore
  ) {}

  async search(query: string, options: { limit?: number; offset?: number; signal?: AbortSignal } = {}): Promise<DiscoverySearchResult> {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const cleanQuery = (query || '').trim();
    const limit = options.limit ?? 20;
    const offset = options.offset ?? 0;
    const cacheKey = `${cleanQuery.toLowerCase()}::${limit}::${offset}`;

    const cached = this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    // Coalesce identical un-aborted queries cleanly while respecting caller signal
    const pending = this.inflight.get(cacheKey);
    if (pending && !options.signal) {
      return pending;
    }

    const job = this.executeFederatedSearch(cleanQuery, limit, offset, options.signal)
      .then((res) => {
        if (res.tracks.length > 0) {
          this.cache.set(cacheKey, res);
        }
        return res;
      })
      .finally(() => {
        this.inflight.delete(cacheKey);
      });

    if (!options.signal) {
      this.inflight.set(cacheKey, job);
    }
    return job;
  }

  private async executeFederatedSearch(
    query: string,
    limit: number,
    offset: number,
    signal?: AbortSignal
  ): Promise<DiscoverySearchResult> {
    const eligibleAdapters = this.registry
      .getApprovedForRole('discovery')
      .filter((adapter) => this.healthMonitor.tryBeginAttempt(adapter.descriptor.id));

    const activeProviders: string[] = [];
    const unavailableProviders: string[] = [];
    const dedupMap = new Map<string, GatekeepTrack>();

    // Record any blocked/quarantined providers for transparent status telemetry
    for (const adapter of this.registry.listAdapters()) {
      if (!eligibleAdapters.includes(adapter)) {
        unavailableProviders.push(adapter.descriptor.id);
      }
    }

    await Promise.allSettled(
      eligibleAdapters.map(async (adapter) => {
        const providerId = adapter.descriptor.id;
        const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        try {
          const tracks = await adapter.search({ query, limit, offset, signal });
          const latencyMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
          this.healthMonitor.recordSuccess(providerId, latencyMs);
          activeProviders.push(providerId);
          this.diagnostics?.recordEvent({
            timestamp: Date.now(),
            kind: 'search',
            providerId,
            outcome: 'ok',
            latencyMs,
            detail: `Query "${query.slice(0, 48)}" -> ${tracks.length} tracks`,
          });

          for (const track of tracks) {
            if (!track.audioSrc && !track.stream?.streamUrl) continue;
            const { cleanTitle } = cleanTrackTitle(track.title);
            const primaryArtist = splitArtistCredits(track.artist)[0] || track.artist;
            const version = classifyRecordingVersion(track.title, track.album).versionType;
            const key = buildCanonicalKey(cleanTitle, primaryArtist, version);
            if (!dedupMap.has(key)) {
              dedupMap.set(key, track);
            }
          }
        } catch (err: unknown) {
          if ((err as { name?: string })?.name === 'AbortError') throw err;
          const info = classifyCaughtError(err);
          this.healthMonitor.recordFailure(providerId, info);
          unavailableProviders.push(providerId);
          this.diagnostics?.recordEvent({
            timestamp: Date.now(),
            kind: 'search',
            providerId,
            outcome: 'failed',
            detail: info.message,
          });
        }
      })
    );

    const tracks = Array.from(dedupMap.values());
    const availabilityStatus: NexusAvailabilityStatus =
      tracks.length > 0
        ? 'playable'
        : activeProviders.length > 0
          ? 'playable'
          : 'provider_unavailable';

    return {
      query,
      tracks,
      total: tracks.length,
      activeProviders,
      unavailableProviders,
      availabilityStatus,
      degradedMessage:
        activeProviders.length === 0
          ? 'Upstream streaming catalogs are temporarily unavailable — your saved library remains intact.'
          : undefined,
    };
  }

  cacheStats() {
    return this.cache.stats();
  }
}
