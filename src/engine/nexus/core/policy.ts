import type {
  NexusApprovalStatus,
  NexusCapabilityProfile,
  NexusProviderDescriptor,
  NexusProviderRole,
  NexusResolveRequirements,
} from './types';

/** Policy knobs governing which provider classes are permitted in runtime execution. */
export interface NexusPolicyConfig {
  readonly allowZeroProxyDirectOnly: boolean;
  readonly allowUnofficialFallbacks: boolean;
  readonly allowMetadataOnlyAsAudio: boolean;
  readonly explicitlyAuthorizedIds: readonly string[];
  readonly quarantinedIds: readonly string[];
}

export const DEFAULT_NEXUS_POLICY: NexusPolicyConfig = Object.freeze({
  allowZeroProxyDirectOnly: true,
  allowUnofficialFallbacks: false,
  allowMetadataOnlyAsAudio: false,
  explicitlyAuthorizedIds: [],
  quarantinedIds: ['monochrome', 'jiosaavn'],
});

/** Check whether a provider descriptor has a role and is operationally approved under policy. */
export function isProviderApprovedForRole(
  descriptor: NexusProviderDescriptor,
  role: NexusProviderRole,
  policy: NexusPolicyConfig = DEFAULT_NEXUS_POLICY
): boolean {
  if (!descriptor.roles.includes(role)) {
    return false;
  }
  if (policy.quarantinedIds.includes(descriptor.id)) {
    return false;
  }
  if (descriptor.approvalStatus === 'INCOMPATIBLE' || descriptor.approvalStatus === 'UNAVAILABLE') {
    return false;
  }
  if (descriptor.approvalStatus === 'RESEARCH_ONLY' && !policy.allowUnofficialFallbacks) {
    return false;
  }
  if (descriptor.approvalStatus === 'REQUIRES_AUTHORIZATION') {
    return policy.explicitlyAuthorizedIds.includes(descriptor.id);
  }
  if (role === 'audio' && !descriptor.capabilities.permitsFullStreaming && !policy.allowMetadataOnlyAsAudio) {
    return false;
  }
  return descriptor.approvalStatus === 'APPROVED';
}

/** Verify whether capability flags satisfy requested playback/DSP/FLOW constraints. */
export function meetsCapabilityRequirements(
  capabilities: NexusCapabilityProfile,
  requirements: NexusResolveRequirements
): { eligible: boolean; reason?: string } {
  if (requirements.requireFullTrack !== false && !capabilities.permitsFullStreaming) {
    return { eligible: false, reason: 'Provider does not permit full-length audio streaming' };
  }
  if (requirements.requireCORSForWebAudio && !capabilities.permitsWebAudioPCM) {
    return { eligible: false, reason: 'Provider lacks CORS Web Audio PCM access' };
  }
  if (requirements.requireSeeking && !capabilities.permitsSeeking) {
    return { eligible: false, reason: 'Provider does not support timeline seeking' };
  }
  if (requirements.requireFlowCrossfade && !capabilities.permitsCrossfade) {
    return { eligible: false, reason: 'Provider does not support FLOW gain crossfading' };
  }
  return { eligible: true };
}

/** Map raw approval classes to consistent human-safe labels for owner diagnostics. */
export function describeApprovalStatus(status: NexusApprovalStatus): string {
  switch (status) {
    case 'APPROVED':
      return 'Approved & active';
    case 'RESEARCH_ONLY':
      return 'Research only (quarantined)';
    case 'REQUIRES_AUTHORIZATION':
      return 'Awaiting owner authorization / credentials';
    case 'INCOMPATIBLE':
      return 'Incompatible with GATEKEEP constraints';
    case 'UNAVAILABLE':
      return 'Upstream unavailable / offline';
  }
}
