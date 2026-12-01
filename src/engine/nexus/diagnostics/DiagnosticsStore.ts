import type { ProviderHealthRecord } from '../health/HealthMonitor';
import { redactSecretValues } from '../security/sanitizer';

export interface NexusDiagnosticEvent {
  readonly timestamp: number;
  readonly kind: 'search' | 'resolve' | 'failover' | 'health' | 'migration' | 'security';
  readonly providerId?: string;
  readonly outcome: 'ok' | 'degraded' | 'failed' | 'blocked';
  readonly latencyMs?: number;
  readonly detail: string;
}

export interface NexusDiagnosticsSnapshot {
  readonly generatedAt: number;
  readonly providerHealth: readonly ProviderHealthRecord[];
  readonly recentEvents: readonly NexusDiagnosticEvent[];
  readonly latencySummary: Readonly<Record<string, { count: number; medianMs: number; p95Ms: number }>>;
  readonly cacheStats: Readonly<Record<string, { size: number; maxEntries: number; hits: number; misses: number }>>;
}

function percentile(sorted: readonly number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx];
}

/**
 * Bounded telemetry store powering owner-only diagnostics (`saumyaparekh937@gmail.com`).
 */
export class DiagnosticsStore {
  private readonly events: NexusDiagnosticEvent[] = [];
  private readonly latencies = new Map<string, number[]>();
  private readonly maxEvents: number;
  private readonly maxLatenciesPerProvider: number;

  constructor(maxEvents = 200, maxLatenciesPerProvider = 100) {
    this.maxEvents = maxEvents;
    this.maxLatenciesPerProvider = maxLatenciesPerProvider;
  }

  recordEvent(event: NexusDiagnosticEvent): void {
    const safeEvent = redactSecretValues({
      ...event,
      timestamp: event.timestamp || Date.now(),
    });
    this.events.push(safeEvent);
    if (this.events.length > this.maxEvents) {
      this.events.shift();
    }
    if (event.providerId && typeof event.latencyMs === 'number' && Number.isFinite(event.latencyMs)) {
      const arr = this.latencies.get(event.providerId) || [];
      arr.push(Math.round(event.latencyMs));
      if (arr.length > this.maxLatenciesPerProvider) {
        arr.shift();
      }
      this.latencies.set(event.providerId, arr);
    }
  }

  buildSnapshot(
    providerHealth: readonly ProviderHealthRecord[],
    cacheStats: Readonly<Record<string, { size: number; maxEntries: number; hits: number; misses: number }>> = {}
  ): NexusDiagnosticsSnapshot {
    const latencySummary: Record<string, { count: number; medianMs: number; p95Ms: number }> = {};
    for (const [providerId, samples] of this.latencies.entries()) {
      const sorted = [...samples].sort((a, b) => a - b);
      latencySummary[providerId] = {
        count: sorted.length,
        medianMs: percentile(sorted, 0.5),
        p95Ms: percentile(sorted, 0.95),
      };
    }

    return redactSecretValues({
      generatedAt: Date.now(),
      providerHealth,
      recentEvents: [...this.events].reverse(),
      latencySummary,
      cacheStats,
    });
  }

  clear(): void {
    this.events.length = 0;
    this.latencies.clear();
  }
}
