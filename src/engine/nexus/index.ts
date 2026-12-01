import { DiagnosticsStore, type NexusDiagnosticsSnapshot } from './diagnostics/DiagnosticsStore';
import { DiscoveryEngine } from './discovery/DiscoveryEngine';
import { HealthMonitor } from './health/HealthMonitor';
import { FailoverController } from './playback/FailoverController';
import { createDefaultNexusRegistry, type NexusProviderRegistry } from './providers/registry';
import { SourceResolver } from './resolver/SourceResolver';

export type {
  INexusProviderAdapter,
  NexusApprovalStatus,
  NexusAvailabilityStatus,
  NexusCapabilityProfile,
  NexusCircuitState,
  NexusFailureCategory,
  NexusProviderDescriptor,
  NexusProviderRole,
  NexusRateLimitBudget,
  NexusResolutionFailure,
  NexusResolutionOutcome,
  NexusResolvedStream,
  NexusResolveRequirements,
  NexusSearchOptions,
} from './core/types';
export type { NexusPolicyConfig } from './core/policy';
export {
  DEFAULT_NEXUS_POLICY,
  describeApprovalStatus,
  isProviderApprovedForRole,
  meetsCapabilityRequirements,
} from './core/policy';
export type { CanonicalTrack, ExternalTrackIds, RecordingVersionType, SourceBinding } from './identity/types';
export {
  buildCanonicalKey,
  cleanTrackTitle,
  computeTokenSimilarity,
  normalizeTrackText,
  phoneticLatinKey,
  splitArtistCredits,
} from './identity/normalize';
export { checkVersionCompatibility, classifyRecordingVersion } from './identity/versionClassifier';
export { extractExternalIds, toCanonicalTrack } from './identity/mapper';
export { RecordingMatcher } from './matching/RecordingMatcher';
export type { MatchQueryTarget, RecordingMatchResult } from './matching/RecordingMatcher';
export { HealthMonitor } from './health/HealthMonitor';
export type { ProviderHealthRecord, HealthMonitorOptions } from './health/HealthMonitor';
export { SourceRanker } from './quality/SourceRanker';
export { BoundedCache, computeSafeStreamTtlMs } from './cache/BoundedCache';
export { validateExternalMediaUrl } from './security/urlValidator';
export { redactSecretValues, sanitizeMetadataText } from './security/sanitizer';
export {
  AudiusNexusAdapter,
  DemoNexusAdapter,
  JamendoNexusAdapter,
  MonochromeQuarantinedAdapter,
  NexusProviderError,
  PENDING_AUTHORIZATION_DESCRIPTORS,
} from './providers/adapters';
export { NexusProviderRegistry, createDefaultNexusRegistry } from './providers/registry';
export { DiscoveryEngine } from './discovery/DiscoveryEngine';
export type { DiscoverySearchResult } from './discovery/DiscoveryEngine';
export { SourceResolver } from './resolver/SourceResolver';
export { FailoverController } from './playback/FailoverController';
export { PlaylistMigrator } from './migration/PlaylistMigrator';
export type {
  LegacyPlaylistRecord,
  LegacyTrackRecord,
  MigrationInput,
  MigrationReport,
  MigrationResult,
  MigrationSnapshot,
} from './migration/PlaylistMigrator';
export { FlowPlanner, extractFlowProfile } from './recommendations/FlowPlanner';
export type { FlowMusicalProfile, FlowTransitionMode, FlowTransitionPlan } from './recommendations/FlowPlanner';
export { DiagnosticsStore } from './diagnostics/DiagnosticsStore';
export type { NexusDiagnosticEvent, NexusDiagnosticsSnapshot } from './diagnostics/DiagnosticsStore';

/** Singleton runtime orchestrator shared safely across browser/client modules. */
export class NexusRuntime {
  readonly healthMonitor: HealthMonitor;
  readonly diagnostics: DiagnosticsStore;
  readonly registry: NexusProviderRegistry;
  readonly discovery: DiscoveryEngine;
  readonly resolver: SourceResolver;
  readonly failover: FailoverController;

  constructor(options: { jamendoClientId?: string } = {}) {
    this.healthMonitor = new HealthMonitor();
    this.diagnostics = new DiagnosticsStore();
    this.registry = createDefaultNexusRegistry(this.healthMonitor, {
      jamendoClientId:
        options.jamendoClientId ??
        (typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_JAMENDO_CLIENT_ID : undefined),
    });
    this.discovery = new DiscoveryEngine(this.registry, this.healthMonitor, this.diagnostics);
    this.resolver = new SourceResolver(this.registry, this.healthMonitor, this.diagnostics);
    this.failover = new FailoverController();
  }

  getDiagnosticsSnapshot(): NexusDiagnosticsSnapshot {
    return this.diagnostics.buildSnapshot(this.healthMonitor.snapshot(), {
      discoveryCache: this.discovery.cacheStats(),
      streamCache: this.resolver.cacheStats(),
    });
  }
}

let sharedRuntime: NexusRuntime | null = null;

export function getNexusRuntime(): NexusRuntime {
  if (!sharedRuntime) {
    sharedRuntime = new NexusRuntime();
  }
  return sharedRuntime;
}
