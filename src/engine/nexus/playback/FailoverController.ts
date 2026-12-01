import type { NexusFailureCategory } from '../core/types';

export interface PlaybackContinuationState {
  readonly canonicalId: string;
  readonly resumePositionMs: number;
  readonly wasPlaying: boolean;
  readonly failedProviders: readonly string[];
  readonly attemptCount: number;
}

export interface RetryDecision {
  readonly shouldRetry: boolean;
  readonly delayMs: number;
  readonly reason: string;
}

/**
 * Coordinates track continuity, bounded jittered exponential backoff,
 * and anti-infinite-loop termination during upstream stream disruptions.
 */
export class FailoverController {
  private readonly maxRetriesPerTrack: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;

  constructor(options: { maxRetriesPerTrack?: number; baseDelayMs?: number; maxDelayMs?: number } = {}) {
    this.maxRetriesPerTrack = options.maxRetriesPerTrack ?? 3;
    this.baseDelayMs = options.baseDelayMs ?? 1200;
    this.maxDelayMs = options.maxDelayMs ?? 8000;
  }

  captureState(params: {
    canonicalId: string;
    currentTimeMs: number;
    isPlaying: boolean;
    failedProviders?: readonly string[];
    attemptCount?: number;
  }): PlaybackContinuationState {
    return {
      canonicalId: params.canonicalId,
      resumePositionMs: Number.isFinite(params.currentTimeMs) ? Math.max(0, params.currentTimeMs) : 0,
      wasPlaying: Boolean(params.isPlaying),
      failedProviders: [...(params.failedProviders ?? [])],
      attemptCount: params.attemptCount ?? 0,
    };
  }

  computeNextRetry(
    attemptCount: number,
    category: NexusFailureCategory,
    retryAfterMs?: number,
    jitterFactor = Math.random()
  ): RetryDecision {
    if (category === 'auth_revoked' || category === 'policy_blocked' || category === 'invalid_url') {
      return {
        shouldRetry: false,
        delayMs: 0,
        reason: `Non-retryable failure category: ${category}`,
      };
    }

    if (attemptCount >= this.maxRetriesPerTrack) {
      return {
        shouldRetry: false,
        delayMs: 0,
        reason: `Exceeded bounded retry limit (${this.maxRetriesPerTrack})`,
      };
    }

    if (retryAfterMs && retryAfterMs > 0) {
      return {
        shouldRetry: true,
        delayMs: Math.min(this.maxDelayMs, Math.max(500, retryAfterMs)),
        reason: `Honoring upstream Retry-After (${retryAfterMs}ms)`,
      };
    }

    const exp = Math.min(this.maxDelayMs, this.baseDelayMs * Math.pow(2, Math.max(0, attemptCount)));
    const clampedJitter = Math.max(0, Math.min(1, jitterFactor));
    // Full jitter within [0.75 * exp, 1.0 * exp] keeps delays predictable yet spread
    const delayMs = Math.round(exp * (0.75 + 0.25 * clampedJitter));

    return {
      shouldRetry: true,
      delayMs,
      reason: `Bounded retry ${attemptCount + 1}/${this.maxRetriesPerTrack}`,
    };
  }
}
