import type { NexusCircuitState, NexusFailureCategory } from '../core/types';

export interface ProviderHealthRecord {
  readonly providerId: string;
  readonly state: NexusCircuitState;
  readonly consecutiveFailures: number;
  readonly successCount: number;
  readonly failureCount: number;
  readonly lastLatencyMs: number | null;
  readonly avgLatencyMs: number | null;
  readonly lastErrorCategory?: NexusFailureCategory;
  readonly lastErrorMessage?: string;
  readonly cooldownUntil: number | null;
}

export interface HealthMonitorOptions {
  readonly failureThreshold?: number;
  readonly baseCooldownMs?: number;
  readonly maxCooldownMs?: number;
  readonly authRevokedCooldownMs?: number;
}

const DEFAULT_OPTIONS: Required<HealthMonitorOptions> = {
  failureThreshold: 3,
  baseCooldownMs: 30_000,
  maxCooldownMs: 300_000,
  authRevokedCooldownMs: 300_000,
};

interface MutableHealthState {
  state: NexusCircuitState;
  consecutiveFailures: number;
  openTrips: number;
  successCount: number;
  failureCount: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  lastErrorCategory?: NexusFailureCategory;
  lastErrorMessage?: string;
  cooldownUntil: number | null;
  halfOpenProbeInFlight: boolean;
}

/**
 * Passive telemetry & finite-state circuit breaker preventing broken upstream
 * providers from hanging playback, preloading, or catalog discovery.
 */
export class HealthMonitor {
  private readonly records = new Map<string, MutableHealthState>();
  private readonly options: Required<HealthMonitorOptions>;

  constructor(options: HealthMonitorOptions = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  register(providerId: string, initialState: NexusCircuitState = 'HEALTHY', reason?: string): void {
    if (this.records.has(providerId)) return;
    this.records.set(providerId, {
      state: initialState,
      consecutiveFailures: initialState === 'OPEN' ? this.options.failureThreshold : 0,
      openTrips: initialState === 'OPEN' ? 1 : 0,
      successCount: 0,
      failureCount: 0,
      lastLatencyMs: null,
      avgLatencyMs: null,
      lastErrorMessage: reason,
      cooldownUntil: initialState === 'OPEN' ? Date.now() + this.options.maxCooldownMs : null,
      halfOpenProbeInFlight: false,
    });
  }

  private ensure(providerId: string): MutableHealthState {
    if (!this.records.has(providerId)) {
      this.register(providerId);
    }
    return this.records.get(providerId)!;
  }

  disable(providerId: string, reason = 'Disabled by policy'): void {
    const rec = this.ensure(providerId);
    rec.state = 'DISABLED';
    rec.lastErrorMessage = reason;
    rec.halfOpenProbeInFlight = false;
  }

  enable(providerId: string): void {
    const rec = this.ensure(providerId);
    rec.state = 'HEALTHY';
    rec.consecutiveFailures = 0;
    rec.openTrips = 0;
    rec.cooldownUntil = null;
    rec.halfOpenProbeInFlight = false;
  }

  canAttempt(providerId: string, now = Date.now()): boolean {
    const rec = this.ensure(providerId);
    if (rec.state === 'DISABLED') return false;
    if (rec.state === 'HEALTHY' || rec.state === 'DEGRADED') return true;
    if (rec.state === 'OPEN') {
      if (rec.cooldownUntil !== null && now >= rec.cooldownUntil) {
        rec.state = 'HALF_OPEN';
        rec.halfOpenProbeInFlight = false;
        return true;
      }
      return false;
    }
    // HALF_OPEN permits a single concurrent probe before deciding recovery
    return !rec.halfOpenProbeInFlight;
  }

  tryBeginAttempt(providerId: string, now = Date.now()): boolean {
    if (!this.canAttempt(providerId, now)) return false;
    const rec = this.ensure(providerId);
    if (rec.state === 'HALF_OPEN') {
      rec.halfOpenProbeInFlight = true;
    }
    return true;
  }

  recordSuccess(providerId: string, latencyMs = 0): void {
    const rec = this.ensure(providerId);
    if (rec.state === 'DISABLED') return;
    rec.state = 'HEALTHY';
    rec.consecutiveFailures = 0;
    rec.openTrips = 0;
    rec.successCount++;
    rec.cooldownUntil = null;
    rec.halfOpenProbeInFlight = false;
    rec.lastErrorCategory = undefined;
    rec.lastErrorMessage = undefined;
    if (Number.isFinite(latencyMs) && latencyMs >= 0) {
      rec.lastLatencyMs = Math.round(latencyMs);
      rec.avgLatencyMs =
        rec.avgLatencyMs === null
          ? rec.lastLatencyMs
          : Math.round(rec.avgLatencyMs * 0.7 + rec.lastLatencyMs * 0.3);
    }
  }

  recordFailure(
    providerId: string,
    info: { category: NexusFailureCategory; message?: string; retryAfterMs?: number },
    now = Date.now()
  ): void {
    const rec = this.ensure(providerId);
    if (rec.state === 'DISABLED') return;
    rec.failureCount++;
    rec.consecutiveFailures++;
    rec.lastErrorCategory = info.category;
    rec.lastErrorMessage = info.message;
    rec.halfOpenProbeInFlight = false;

    const immediateOpen =
      info.category === 'auth_revoked' ||
      info.category === 'policy_blocked' ||
      rec.state === 'HALF_OPEN' ||
      rec.consecutiveFailures >= this.options.failureThreshold;

    if (immediateOpen) {
      rec.state = 'OPEN';
      rec.openTrips++;
      const expCooldown = Math.min(
        this.options.maxCooldownMs,
        this.options.baseCooldownMs * Math.pow(2, Math.max(0, rec.openTrips - 1))
      );
      const baseWait =
        info.category === 'auth_revoked'
          ? Math.max(this.options.authRevokedCooldownMs, expCooldown)
          : info.retryAfterMs && info.retryAfterMs > 0
            ? Math.min(this.options.maxCooldownMs, Math.max(5_000, info.retryAfterMs))
            : expCooldown;
      rec.cooldownUntil = now + baseWait;
    } else {
      rec.state = 'DEGRADED';
    }
  }

  getState(providerId: string, now = Date.now()): ProviderHealthRecord {
    this.canAttempt(providerId, now); // Advance expired OPEN -> HALF_OPEN cleanly
    const rec = this.ensure(providerId);
    return {
      providerId,
      state: rec.state,
      consecutiveFailures: rec.consecutiveFailures,
      successCount: rec.successCount,
      failureCount: rec.failureCount,
      lastLatencyMs: rec.lastLatencyMs,
      avgLatencyMs: rec.avgLatencyMs,
      lastErrorCategory: rec.lastErrorCategory,
      lastErrorMessage: rec.lastErrorMessage,
      cooldownUntil: rec.cooldownUntil,
    };
  }

  snapshot(now = Date.now()): ProviderHealthRecord[] {
    return Array.from(this.records.keys()).map((id) => this.getState(id, now));
  }
}
