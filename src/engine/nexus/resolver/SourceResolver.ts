import type { GatekeepTrack, StreamDescriptor } from '../../types/track';
import type {
  NexusFailureCategory,
  NexusResolutionOutcome,
  NexusResolveRequirements,
} from '../core/types';
import { computeSafeStreamTtlMs, BoundedCache } from '../cache/BoundedCache';
import { DiagnosticsStore } from '../diagnostics/DiagnosticsStore';
import type { HealthMonitor } from '../health/HealthMonitor';
import { RecordingMatcher } from '../matching/RecordingMatcher';
import { SourceRanker } from '../quality/SourceRanker';
import { validateExternalMediaUrl } from '../security/urlValidator';
import { NexusProviderError } from '../providers/adapters';
import type { NexusProviderRegistry } from '../providers/registry';

function parseRetryAfter(err: unknown): number | undefined {
  return err instanceof NexusProviderError ? err.retryAfterMs : undefined;
}

function inferFailureCategory(err: unknown): NexusFailureCategory {
  if (err instanceof NexusProviderError) return err.category;
  const msg = err instanceof Error ? err.message : String(err);
  if (/429|quota/i.test(msg)) return 'rate_limited';
  if (/401|403|auth/i.test(msg)) return 'auth_revoked';
  if (/cors/i.test(msg)) return 'cors_blocked';
  return 'transient_timeout';
}

/**
 * Resolves a track to an authorized, SSRF-validated, health-verified audio stream
 * across ranked providers under strict attempt & timeout budgets.
 */
export class SourceResolver {
  private readonly streamCache = new BoundedCache<string, { stream: StreamDescriptor; track: GatekeepTrack }>(200, 180_000);

  constructor(
    private readonly registry: NexusProviderRegistry,
    private readonly healthMonitor: HealthMonitor,
    private readonly diagnostics?: DiagnosticsStore
  ) {}

  async resolvePlayableStream(
    track: GatekeepTrack,
    requirements: NexusResolveRequirements = {}
  ): Promise<NexusResolutionOutcome> {
    const startMs = Date.now();
    const maxAttempts = Math.max(1, Math.min(4, requirements.maxAttempts ?? 3));
    const budgetMs = Math.max(1000, requirements.timeoutMs ?? 4500);
    const cacheKey = `${track.id}::${Boolean(requirements.requireCORSForWebAudio)}`;

    const cached = this.streamCache.get(cacheKey);
    if (cached && this.healthMonitor.canAttempt(cached.stream.providerId)) {
      const adapter = this.registry.getAdapter(cached.stream.providerId);
      if (adapter) {
        return {
          ok: true,
          providerId: cached.stream.providerId,
          track: cached.track,
          stream: cached.stream,
          capabilities: adapter.descriptor.capabilities,
          fallbackUsed: cached.stream.providerId !== track.provider,
          attempts: 0,
          resolutionMs: 0,
        };
      }
    }

    const ranked = SourceRanker.rankAudioProviders(
      this.registry.listAdapters(),
      this.healthMonitor,
      requirements,
      undefined,
      undefined,
      track.provider
    );

    let attempts = 0;
    for (const candidate of ranked) {
      if (attempts >= maxAttempts || Date.now() - startMs >= budgetMs) {
        break;
      }

      const { adapter } = candidate;
      const providerId = adapter.descriptor.id;
      if (!this.healthMonitor.tryBeginAttempt(providerId)) continue;
      attempts++;

      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      try {
        let matchedTrack: GatekeepTrack | null = null;
        let stream: StreamDescriptor | null = null;

        if (track.provider === providerId && adapter.resolveStream) {
          stream = await adapter.resolveStream(track, requirements.signal);
          matchedTrack = track;
        } else {
          const searchHits = await adapter.search({
            query: `${track.title} ${track.artist}`.trim(),
            limit: 6,
            signal: requirements.signal,
          });
          let bestConfidence = 0;
          for (const cand of searchHits) {
            const evalRes = RecordingMatcher.evaluate(
              {
                title: track.title,
                artist: track.artist,
                album: track.album,
                durationMs: track.durationMs,
                spotifyId: track.spotifyUri?.replace('spotify:track:', ''),
              },
              cand
            );
            if (evalRes.accepted && evalRes.confidence > bestConfidence) {
              bestConfidence = evalRes.confidence;
              matchedTrack = cand;
            }
          }
          if (matchedTrack && adapter.resolveStream) {
            stream = await adapter.resolveStream(matchedTrack, requirements.signal);
          } else if (matchedTrack?.stream) {
            stream = matchedTrack.stream;
          } else if (matchedTrack?.audioSrc) {
            stream = {
              streamUrl: matchedTrack.audioSrc,
              format: 'audio/mpeg',
              requiresCORS: adapter.descriptor.capabilities.supportsDirectCORS,
              isPermitted: true,
              providerId,
              bitrateKbps: adapter.descriptor.capabilities.maxBitrateKbps,
            };
          }
        }

        if (!stream || !matchedTrack) {
          continue;
        }

        const allowRelative = providerId === 'demo';
        const allowRelativeVault =
          (providerId === 'vault' || track.provider === 'vault' || providerId === 'monochrome') &&
          stream.streamUrl.startsWith('/api/vault/');
        const securityCheck = validateExternalMediaUrl(
          stream.streamUrl,
          adapter.descriptor.allowedMediaHosts,
          { allowRelativeDemo: allowRelative, allowRelativeVault }
        );
        if (!securityCheck.valid) {
          this.diagnostics?.recordEvent({
            timestamp: Date.now(),
            kind: 'security',
            providerId,
            outcome: 'blocked',
            detail: securityCheck.reason || 'Stream URL validation failed',
          });
          continue;
        }

        const latencyMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
        this.healthMonitor.recordSuccess(providerId, latencyMs);

        const safeStream: StreamDescriptor = {
          ...stream,
          streamUrl: securityCheck.normalizedUrl!,
        };
        const ttl = computeSafeStreamTtlMs(
          adapter.descriptor.capabilities.expiresAfterMs
            ? Date.now() + adapter.descriptor.capabilities.expiresAfterMs
            : safeStream.expiresAt
        );
        this.streamCache.set(cacheKey, { stream: safeStream, track: matchedTrack }, ttl);

        this.diagnostics?.recordEvent({
          timestamp: Date.now(),
          kind: 'resolve',
          providerId,
          outcome: 'ok',
          latencyMs,
          detail: `Resolved "${track.title.slice(0, 42)}" via ${providerId}`,
        });

        return {
          ok: true,
          providerId,
          track: matchedTrack,
          stream: safeStream,
          capabilities: adapter.descriptor.capabilities,
          fallbackUsed: providerId !== track.provider,
          attempts,
          resolutionMs: Date.now() - startMs,
        };
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') throw err;
        const category = inferFailureCategory(err);
        this.healthMonitor.recordFailure(providerId, {
          category,
          message: err instanceof Error ? err.message : String(err),
          retryAfterMs: parseRetryAfter(err),
        });
        this.diagnostics?.recordEvent({
          timestamp: Date.now(),
          kind: 'failover',
          providerId,
          outcome: 'failed',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const providerStates: Record<string, ReturnType<HealthMonitor['getState']>['state']> = {};
    for (const h of this.healthMonitor.snapshot()) {
      providerStates[h.providerId] = h.state;
    }

    return {
      ok: false,
      reasonCode: 'PROVIDER_UNAVAILABLE',
      message:
        track.provider === 'monochrome'
          ? 'Upstream Monochrome catalog is unavailable — your track and playlists remain safely preserved.'
          : 'No authorized streaming provider could resolve this track right now.',
      attempts,
      providerStates,
    };
  }

  cacheStats() {
    return this.streamCache.stats();
  }
}
