interface CacheEntry<V> {
  readonly value: V;
  readonly expiresAt: number;
}

/** Compute bounded stream URL cache TTL ensuring signed URLs never live past expiration. */
export function computeSafeStreamTtlMs(
  expiresAtMs: number | null | undefined,
  maxUrlCacheTtlMs = 4 * 60_000,
  safetyMarginMs = 30_000,
  now = Date.now()
): number {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs)) {
    return maxUrlCacheTtlMs;
  }
  const remaining = expiresAtMs - now - safetyMarginMs;
  return Math.max(0, Math.min(maxUrlCacheTtlMs, remaining));
}

/**
 * Bounded LRU + TTL cache keeping memory overhead constant over long sessions.
 */
export class BoundedCache<K, V> {
  private readonly store = new Map<K, CacheEntry<V>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private hits = 0;
  private misses = 0;

  constructor(maxEntries = 300, defaultTtlMs = 5 * 60_000) {
    this.maxEntries = Math.max(1, maxEntries);
    this.defaultTtlMs = Math.max(100, defaultTtlMs);
  }

  get(key: K, now = Date.now()): V | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses++;
      return undefined;
    }
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      this.misses++;
      return undefined;
    }
    // Refresh recency for LRU
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits++;
    return entry.value;
  }

  set(key: K, value: V, ttlMs = this.defaultTtlMs, now = Date.now()): void {
    if (ttlMs <= 0) return;
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: now + ttlMs });
  }

  delete(key: K): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  pruneExpired(now = Date.now()): number {
    let removed = 0;
    for (const [k, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(k);
        removed++;
      }
    }
    return removed;
  }

  stats(): { size: number; maxEntries: number; hits: number; misses: number } {
    return {
      size: this.store.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
    };
  }
}
