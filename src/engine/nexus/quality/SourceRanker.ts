import type {
  INexusProviderAdapter,
  NexusResolveRequirements,
} from '../core/types';
import {
  DEFAULT_NEXUS_POLICY,
  isProviderApprovedForRole,
  meetsCapabilityRequirements,
  type NexusPolicyConfig,
} from '../core/policy';
import type { HealthMonitor, ProviderHealthRecord } from '../health/HealthMonitor';

export interface RankedSourceCandidate {
  readonly adapter: INexusProviderAdapter;
  readonly score: number;
  readonly health: ProviderHealthRecord;
  readonly scoreReasons: readonly string[];
}

export interface RankerWeights {
  readonly capabilityAndCors: number;
  readonly nativeAudioQuality: number;
  readonly latencyAndHealth: number;
  readonly seekingSupport: number;
}

const DEFAULT_WEIGHTS: RankerWeights = {
  capabilityAndCors: 0.35,
  nativeAudioQuality: 0.25,
  latencyAndHealth: 0.25,
  seekingSupport: 0.15,
};

function scoreQuality(maxBitrateKbps: number, formats: readonly string[]): number {
  const prefersModern = formats.some(
    (f) => f.includes('flac') || f.includes('mp4') || f.includes('opus') || f.includes('mpeg')
  );
  const cappedBitrate = Math.min(320, Math.max(64, maxBitrateKbps || 128));
  const base = cappedBitrate / 320;
  return prefersModern ? Math.min(1, base) : Math.max(0.4, base * 0.85);
}

function scoreHealth(health: ProviderHealthRecord): number {
  if (health.state === 'OPEN' || health.state === 'DISABLED') return 0;
  const stateFactor = health.state === 'HEALTHY' ? 1 : health.state === 'DEGRADED' ? 0.65 : 0.45;
  const latency = health.avgLatencyMs ?? 400;
  const latencyFactor = Math.max(0.2, 1 - Math.min(latency, 3000) / 3500);
  return stateFactor * 0.6 + latencyFactor * 0.4;
}

/**
 * Two-stage capability filter + multi-criteria scorer selecting eligible
 * zero-cost streaming sources without blindly preferring broken high-bitrate claims.
 */
export class SourceRanker {
  static rankAudioProviders(
    adapters: readonly INexusProviderAdapter[],
    healthMonitor: HealthMonitor,
    requirements: NexusResolveRequirements = {},
    policy: NexusPolicyConfig = DEFAULT_NEXUS_POLICY,
    weights: RankerWeights = DEFAULT_WEIGHTS,
    preferredProviderId?: string
  ): RankedSourceCandidate[] {
    const ranked: RankedSourceCandidate[] = [];

    for (const adapter of adapters) {
      const { descriptor } = adapter;
      if (!adapter.isConfigured()) continue;
      if (!isProviderApprovedForRole(descriptor, 'audio', policy)) continue;
      if (!healthMonitor.canAttempt(descriptor.id)) continue;

      const capCheck = meetsCapabilityRequirements(descriptor.capabilities, requirements);
      if (!capCheck.eligible) continue;

      const health = healthMonitor.getState(descriptor.id);
      const reasons: string[] = [];

      const corsScore =
        (descriptor.capabilities.supportsDirectCORS ? 0.6 : 0.1) +
        (descriptor.capabilities.permitsWebAudioPCM ? 0.4 : 0);
      const qualScore = scoreQuality(
        descriptor.capabilities.maxBitrateKbps,
        descriptor.capabilities.supportedFormats
      );
      const hlthScore = scoreHealth(health);
      const seekScore =
        (descriptor.capabilities.permitsSeeking ? 0.6 : 0) +
        (descriptor.capabilities.supportsByteRangeSeeking ? 0.4 : 0);

      let total =
        corsScore * weights.capabilityAndCors +
        qualScore * weights.nativeAudioQuality +
        hlthScore * weights.latencyAndHealth +
        seekScore * weights.seekingSupport;

      if (preferredProviderId && descriptor.id === preferredProviderId) {
        total += 0.08;
        reasons.push('preferred_source_bonus');
      }
      if (descriptor.capabilities.permitsWebAudioPCM) reasons.push('webaudio_pcm');
      if (descriptor.id === 'demo') reasons.push('zero_latency_local');

      ranked.push({
        adapter,
        score: Number(Math.min(1.2, total).toFixed(4)),
        health,
        scoreReasons: reasons,
      });
    }

    return ranked.sort((a, b) => b.score - a.score);
  }
}
