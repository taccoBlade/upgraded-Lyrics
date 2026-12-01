import type { INexusProviderAdapter, NexusProviderDescriptor, NexusProviderRole } from '../core/types';
import { DEFAULT_NEXUS_POLICY, isProviderApprovedForRole, type NexusPolicyConfig } from '../core/policy';
import type { HealthMonitor } from '../health/HealthMonitor';
import {
  AudiusNexusAdapter,
  DemoNexusAdapter,
  JamendoNexusAdapter,
  MonochromeQuarantinedAdapter,
  PENDING_AUTHORIZATION_DESCRIPTORS,
} from './adapters';

/**
 * Central governance registry maintaining capability descriptors, active adapters,
 * and health state initialization across discovery and playback roles.
 */
export class NexusProviderRegistry {
  private readonly adapters = new Map<string, INexusProviderAdapter>();
  private readonly policy: NexusPolicyConfig;

  constructor(
    private readonly healthMonitor: HealthMonitor,
    policy: NexusPolicyConfig = DEFAULT_NEXUS_POLICY
  ) {
    this.policy = policy;
  }

  registerAdapter(adapter: INexusProviderAdapter): void {
    const { descriptor } = adapter;
    this.adapters.set(descriptor.id, adapter);

    if (this.policy.quarantinedIds.includes(descriptor.id) || descriptor.approvalStatus === 'UNAVAILABLE') {
      this.healthMonitor.register(descriptor.id, 'OPEN', 'Quarantined legacy provider');
    } else if (!adapter.isConfigured() || descriptor.approvalStatus !== 'APPROVED') {
      this.healthMonitor.register(descriptor.id, 'DISABLED', `Status: ${descriptor.approvalStatus}`);
    } else {
      this.healthMonitor.register(descriptor.id, 'HEALTHY');
    }
  }

  getAdapter(id: string): INexusProviderAdapter | undefined {
    return this.adapters.get(id);
  }

  listAdapters(): INexusProviderAdapter[] {
    return Array.from(this.adapters.values());
  }

  listAllDescriptors(): NexusProviderDescriptor[] {
    const live = this.listAdapters().map((a) => a.descriptor);
    const liveIds = new Set(live.map((d) => d.id));
    const stubs = PENDING_AUTHORIZATION_DESCRIPTORS.filter((d) => !liveIds.has(d.id));
    return [...live, ...stubs];
  }

  getApprovedForRole(role: NexusProviderRole): INexusProviderAdapter[] {
    return this.listAdapters().filter(
      (adapter) =>
        adapter.isConfigured() && isProviderApprovedForRole(adapter.descriptor, role, this.policy)
    );
  }
}

export function createDefaultNexusRegistry(
  healthMonitor: HealthMonitor,
  options: { jamendoClientId?: string; policy?: NexusPolicyConfig } = {}
): NexusProviderRegistry {
  const registry = new NexusProviderRegistry(healthMonitor, options.policy ?? DEFAULT_NEXUS_POLICY);
  registry.registerAdapter(new AudiusNexusAdapter());
  registry.registerAdapter(new DemoNexusAdapter());
  registry.registerAdapter(new JamendoNexusAdapter(options.jamendoClientId));
  registry.registerAdapter(new MonochromeQuarantinedAdapter());
  return registry;
}
