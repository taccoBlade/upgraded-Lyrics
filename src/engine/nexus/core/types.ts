import type { GatekeepTrack, StreamDescriptor } from '../../types/track';

/** Official NEXUS classification for an upstream catalog or audio provider. */
export type NexusApprovalStatus =
  | 'APPROVED'
  | 'RESEARCH_ONLY'
  | 'REQUIRES_AUTHORIZATION'
  | 'INCOMPATIBLE'
  | 'UNAVAILABLE';

/** Functional role separation enforced across discovery, identity, and playback. */
export type NexusProviderRole =
  | 'discovery'
  | 'identity'
  | 'metadata'
  | 'artwork'
  | 'lyrics'
  | 'audio'
  | 'recommendation';

/** Structured failure reason taxonomy used by health monitoring and backoff. */
export type NexusFailureCategory =
  | 'transient_timeout'
  | 'rate_limited'
  | 'auth_revoked'
  | 'cors_blocked'
  | 'geo_blocked'
  | 'upstream_down'
  | 'schema_changed'
  | 'policy_blocked'
  | 'invalid_url';

/** Finite-state circuit breaker states tracked per provider. */
export type NexusCircuitState =
  | 'HEALTHY'
  | 'DEGRADED'
  | 'OPEN'
  | 'HALF_OPEN'
  | 'DISABLED';

/** Playback availability outcome for a track after filtering capabilities & policy. */
export type NexusAvailabilityStatus =
  | 'playable'
  | 'metadata_only'
  | 'provider_unavailable'
  | 'auth_required';

/** Explicit capability profile required for every NEXUS provider adapter. */
export interface NexusCapabilityProfile {
  readonly supportsSearch: boolean;
  readonly permitsFullStreaming: boolean;
  readonly permitsBackgroundPlayback: boolean;
  readonly permitsSeeking: boolean;
  readonly permitsPreloading: boolean;
  readonly permitsCrossfade: boolean;
  readonly permitsGapless: boolean;
  readonly permitsWebAudioPCM: boolean;
  readonly supportsDirectCORS: boolean;
  readonly supportsByteRangeSeeking: boolean;
  readonly requiresVisibleMediaElement: boolean;
  readonly requiresUserAuth: boolean;
  readonly requiresAppCredentials: boolean;
  readonly allowsCommercialUse: boolean;
  readonly maxDurationSec: number | null;
  readonly supportedFormats: readonly string[];
  readonly maxBitrateKbps: number;
  readonly expiresAfterMs: number | null;
}

/** Quota budget declaration used by rate limiters and cost audits. */
export interface NexusRateLimitBudget {
  readonly requestsPerMinute: number;
  readonly dailyQuota: number | null;
  readonly minSpacingMs?: number;
}

/** Static provider governance descriptor separating upstream identity from UI. */
export interface NexusProviderDescriptor {
  readonly id: string;
  readonly name: string;
  readonly roles: readonly NexusProviderRole[];
  readonly approvalStatus: NexusApprovalStatus;
  readonly upstreamDependency: string;
  readonly licenseClass: string;
  readonly allowedMediaHosts: readonly string[];
  readonly capabilities: NexusCapabilityProfile;
  readonly rateLimit: NexusRateLimitBudget;
  readonly enabledByDefault: boolean;
  readonly regions?: readonly string[];
}

export interface NexusSearchOptions {
  readonly query: string;
  readonly limit?: number;
  readonly offset?: number;
  readonly signal?: AbortSignal;
  readonly requirePlayable?: boolean;
}

export interface NexusResolveRequirements {
  readonly requireFullTrack?: boolean;
  readonly requireCORSForWebAudio?: boolean;
  readonly requireSeeking?: boolean;
  readonly requireFlowCrossfade?: boolean;
  readonly maxAttempts?: number;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export interface NexusResolvedStream {
  readonly ok: true;
  readonly providerId: string;
  readonly track: GatekeepTrack;
  readonly stream: StreamDescriptor;
  readonly capabilities: NexusCapabilityProfile;
  readonly fallbackUsed: boolean;
  readonly attempts: number;
  readonly resolutionMs: number;
}

export interface NexusResolutionFailure {
  readonly ok: false;
  readonly reasonCode:
    | 'PROVIDER_UNAVAILABLE'
    | 'AUTH_REQUIRED'
    | 'POLICY_BLOCKED'
    | 'METADATA_ONLY'
    | 'SECURITY_REJECTED';
  readonly message: string;
  readonly attempts: number;
  readonly providerStates: Readonly<Record<string, NexusCircuitState>>;
}

export type NexusResolutionOutcome = NexusResolvedStream | NexusResolutionFailure;

/** Runtime contract implemented by every NEXUS provider adapter. */
export interface INexusProviderAdapter {
  readonly descriptor: NexusProviderDescriptor;
  isConfigured(): boolean;
  search(options: NexusSearchOptions): Promise<readonly GatekeepTrack[]>;
  resolveStream?(
    track: GatekeepTrack,
    signal?: AbortSignal
  ): Promise<StreamDescriptor | null>;
}
