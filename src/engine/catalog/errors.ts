/**
 * GATEKEEPENGINE V2 - Layer 1: Catalog Subsystem Error Models
 * Leaf module with zero imports so providers and catalog/index.ts
 * share error classes with zero circular dependencies.
 */

/**
 * Thrown when a music provider fails to resolve a stream or returns an unplayable asset.
 */
export class StreamResolutionError extends Error {
  public readonly providerId: string;
  public readonly trackId: string;
  public readonly isRecoverable: boolean;

  constructor(providerId: string, trackId: string, message: string, isRecoverable = false) {
    super(`[${providerId}] Failed to resolve stream for track '${trackId}': ${message}`);
    this.name = 'StreamResolutionError';
    this.providerId = providerId;
    this.trackId = trackId;
    this.isRecoverable = isRecoverable;
    Object.setPrototypeOf(this, StreamResolutionError.prototype);
  }
}

/**
 * Thrown when an external provider's API quota or rate limit is exhausted.
 */
export class ProviderQuotaExceededError extends Error {
  public readonly providerId: string;
  public readonly retryAfterSeconds?: number;

  constructor(providerId: string, retryAfterSeconds?: number) {
    super(`[${providerId}] API rate limit or request quota exceeded.`);
    this.name = 'ProviderQuotaExceededError';
    this.providerId = providerId;
    this.retryAfterSeconds = retryAfterSeconds;
    Object.setPrototypeOf(this, ProviderQuotaExceededError.prototype);
  }
}

/**
 * Thrown when a stream fails CORS preflight checks and cannot be routed to Web Audio DSP.
 */
export class CORSVerificationError extends Error {
  public readonly streamUrl: string;

  constructor(streamUrl: string, message = 'Audio stream endpoint does not provide Access-Control-Allow-Origin: * headers.') {
    super(`CORS Verification Failed: ${message} (URL: ${streamUrl})`);
    this.name = 'CORSVerificationError';
    this.streamUrl = streamUrl;
    Object.setPrototypeOf(this, CORSVerificationError.prototype);
  }
}
