import { getLibraryDb } from '../../library/db';
import type { DbFlowAnalysisProfile } from '../../library/types';
import type { GatekeepTrack } from '../../types/track';
import { ANALYSIS_EXTRACTOR_VERSION, type TrackAnalysisProfile } from '../analysis/TrackAnalysisProfile';
import { FLOW_CONFIG_VERSION } from '../config/defaults';

export const MAX_ANALYSIS_CACHE_BYTES = 20 * 1024 * 1024; // 20 MB strict budget (Spec Page 12)
export const DEFAULT_ANALYSIS_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface AnalysisProfileCacheStats {
  readonly entryCount: number;
  readonly totalBytes: number;
  readonly maxBytes: number;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly invalidations: number;
}

export interface AnalysisProfileCacheOptions {
  readonly maxBytes?: number;
  readonly ttlMs?: number;
  readonly extractorVersion?: string;
  readonly policyVersion?: string;
  readonly useIndexedDb?: boolean;
  readonly now?: () => number;
}

export function buildAnalysisCacheKey(trackId: string, sourceVersion: string): string {
  return `${trackId}::${sourceVersion}`;
}

export function resolveTrackSourceVersion(
  track: Pick<GatekeepTrack, 'id' | 'provider' | 'durationMs' | 'audioSrc' | 'stream'>
): string {
  const provider = track.provider || 'unknown';
  const pid = track.stream?.providerId || track.id;
  const dur = Number.isFinite(track.durationMs) ? Math.round(track.durationMs) : 0;
  const rawSrc = track.stream?.streamUrl || track.audioSrc || '';
  let stablePath = '';
  if (rawSrc) {
    try {
      const parsed = rawSrc.startsWith('http') ? new URL(rawSrc) : new URL(rawSrc, 'https://gatekeep.local');
      stablePath = `${parsed.hostname}${parsed.pathname}`.slice(-64);
    } catch {
      stablePath = rawSrc.split('?')[0].slice(-64);
    }
  }
  return `${provider}:${pid}:${dur}:${stablePath}`;
}

function measureUtf8Bytes(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  return str.length * 2;
}

interface CacheSlot {
  row: DbFlowAnalysisProfile;
  profile: TrackAnalysisProfile;
}

/**
 * Bounded (20 MB) LRU cache for compact TrackAnalysisProfile objects.
 * Never stores raw PCM waveforms or decoded stems; enforces extractorVersion + policyVersion + TTL invalidation.
 */
export class AnalysisProfileCache {
  private readonly maxBytes: number;
  private readonly ttlMs: number;
  private readonly extractorVersion: string;
  private readonly policyVersion: string;
  private readonly useIndexedDb: boolean;
  private readonly now: () => number;

  private readonly memory = new Map<string, CacheSlot>();
  private accessSeq = 0;
  private totalBytes = 0;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private invalidations = 0;
  private hydrated = false;
  private hydrating: Promise<void> | null = null;

  constructor(options: AnalysisProfileCacheOptions = {}) {
    this.maxBytes = Math.max(1024, options.maxBytes ?? MAX_ANALYSIS_CACHE_BYTES);
    this.ttlMs = Math.max(1000, options.ttlMs ?? DEFAULT_ANALYSIS_CACHE_TTL_MS);
    this.extractorVersion = options.extractorVersion ?? ANALYSIS_EXTRACTOR_VERSION;
    this.policyVersion = options.policyVersion ?? FLOW_CONFIG_VERSION;
    this.useIndexedDb =
      options.useIndexedDb ?? (typeof window !== 'undefined' && typeof indexedDB !== 'undefined');
    this.now = options.now ?? (() => Date.now());
  }

  private nextTouchTimestamp(): number {
    // Ensure strictly monotonic ordering even when multiple ops happen inside the same millisecond.
    this.accessSeq = (this.accessSeq + 1) % 10_000;
    return this.now() * 10_000 + this.accessSeq;
  }

  private isRowValid(row: DbFlowAnalysisProfile, nowMs: number): boolean {
    if (row.extractorVersion !== this.extractorVersion) return false;
    if (row.policyVersion !== this.policyVersion) return false;
    if (nowMs >= row.expiresAtMs) return false;
    return true;
  }

  private async persistRow(row: DbFlowAnalysisProfile): Promise<void> {
    if (!this.useIndexedDb) return;
    try {
      await getLibraryDb().flowAnalysisProfiles.put(row);
    } catch {
      // Fail open on storage quota/private browsing issues; L1 memory still functions.
    }
  }

  private async deleteRows(keys: string[]): Promise<void> {
    if (!this.useIndexedDb || keys.length === 0) return;
    try {
      await getLibraryDb().flowAnalysisProfiles.bulkDelete(keys);
    } catch {
      // Ignore IndexedDB cleanup errors in ephemeral/private tabs.
    }
  }

  async hydrate(): Promise<void> {
    if (this.hydrated || !this.useIndexedDb) {
      this.hydrated = true;
      return;
    }
    if (this.hydrating) return this.hydrating;

    this.hydrating = (async () => {
      try {
        const rows = await getLibraryDb().flowAnalysisProfiles.orderBy('lastAccessedAt').reverse().toArray();
        const nowMs = this.now();
        const toDelete: string[] = [];

        for (const row of rows) {
          if (!this.isRowValid(row, nowMs)) {
            toDelete.push(row.cacheKey);
            this.invalidations++;
            continue;
          }
          if (this.totalBytes + row.byteSize > this.maxBytes) {
            toDelete.push(row.cacheKey);
            this.evictions++;
            continue;
          }
          try {
            const parsed = JSON.parse(row.profileJson) as TrackAnalysisProfile;
            if (!parsed || typeof parsed.trackId !== 'string') {
              toDelete.push(row.cacheKey);
              this.invalidations++;
              continue;
            }
            this.memory.set(row.cacheKey, { row, profile: parsed });
            this.totalBytes += row.byteSize;
          } catch {
            toDelete.push(row.cacheKey);
            this.invalidations++;
          }
        }
        if (toDelete.length > 0) {
          await this.deleteRows(toDelete);
        }
      } catch {
        // Private browsing or Dexie unavailable; continue in memory-only mode.
      } finally {
        this.hydrated = true;
        this.hydrating = null;
      }
    })();

    return this.hydrating;
  }

  private lookupMemory(trackId: string, sourceVersion: string, recordStats: boolean): TrackAnalysisProfile | null {
    const key = buildAnalysisCacheKey(trackId, sourceVersion);
    const slot = this.memory.get(key);
    if (!slot) {
      if (recordStats) this.misses++;
      return null;
    }
    const nowMs = this.now();
    if (!this.isRowValid(slot.row, nowMs)) {
      this.memory.delete(key);
      this.totalBytes = Math.max(0, this.totalBytes - slot.row.byteSize);
      this.invalidations++;
      if (recordStats) this.misses++;
      void this.deleteRows([key]);
      return null;
    }

    // Refresh LRU order (delete + re-insert keeps Map ordered oldest -> newest)
    const touchedRow: DbFlowAnalysisProfile = {
      ...slot.row,
      lastAccessedAt: this.nextTouchTimestamp(),
    };
    this.memory.delete(key);
    this.memory.set(key, { row: touchedRow, profile: slot.profile });
    if (recordStats) this.hits++;
    return slot.profile;
  }

  getSync(trackId: string, sourceVersion: string): TrackAnalysisProfile | null {
    return this.lookupMemory(trackId, sourceVersion, true);
  }

  hasValidSync(trackId: string, sourceVersion: string): boolean {
    const key = buildAnalysisCacheKey(trackId, sourceVersion);
    const slot = this.memory.get(key);
    if (!slot) return false;
    return this.isRowValid(slot.row, this.now());
  }

  async get(trackId: string, sourceVersion: string): Promise<TrackAnalysisProfile | null> {
    if (!this.hydrated && this.useIndexedDb) {
      await this.hydrate();
    }
    const memHit = this.lookupMemory(trackId, sourceVersion, false);
    if (memHit) {
      this.hits++;
      return memHit;
    }

    if (!this.useIndexedDb) {
      this.misses++;
      return null;
    }
    const key = buildAnalysisCacheKey(trackId, sourceVersion);
    try {
      const row = await getLibraryDb().flowAnalysisProfiles.get(key);
      if (!row) {
        this.misses++;
        return null;
      }
      const nowMs = this.now();
      if (!this.isRowValid(row, nowMs)) {
        this.invalidations++;
        this.misses++;
        await this.deleteRows([key]);
        return null;
      }
      const profile = JSON.parse(row.profileJson) as TrackAnalysisProfile;
      await this.set(profile, { ttlMs: Math.max(1000, row.expiresAtMs - nowMs) });
      this.hits++;
      return profile;
    } catch {
      this.misses++;
      return null;
    }
  }

  async set(
    profile: TrackAnalysisProfile,
    options: { ttlMs?: number } = {}
  ): Promise<{ stored: boolean; byteSize: number; evictedKeys: string[] }> {
    const key = buildAnalysisCacheKey(profile.trackId, profile.sourceVersion);
    const serialized = JSON.stringify(profile);
    const byteSize = measureUtf8Bytes(serialized);

    // Reject records larger than the entire cache budget (protects against accidental raw PCM blobs).
    if (byteSize > this.maxBytes) {
      return { stored: false, byteSize, evictedKeys: [] };
    }

    const existing = this.memory.get(key);
    if (existing) {
      this.memory.delete(key);
      this.totalBytes = Math.max(0, this.totalBytes - existing.row.byteSize);
    }

    const evictedKeys: string[] = [];
    while (this.totalBytes + byteSize > this.maxBytes && this.memory.size > 0) {
      const lruKey = this.memory.keys().next().value;
      if (!lruKey) break;
      const lruSlot = this.memory.get(lruKey);
      this.memory.delete(lruKey);
      if (lruSlot) {
        this.totalBytes = Math.max(0, this.totalBytes - lruSlot.row.byteSize);
      }
      evictedKeys.push(lruKey);
      this.evictions++;
    }

    if (evictedKeys.length > 0) {
      await this.deleteRows(evictedKeys);
    }

    const nowMs = this.now();
    const row: DbFlowAnalysisProfile = {
      cacheKey: key,
      trackId: profile.trackId,
      sourceVersion: profile.sourceVersion,
      extractorVersion: profile.extractorVersion,
      policyVersion: profile.policyVersion,
      byteSize,
      lastAccessedAt: this.nextTouchTimestamp(),
      createdAtMs: nowMs,
      expiresAtMs: nowMs + Math.max(1000, options.ttlMs ?? this.ttlMs),
      profileJson: serialized,
    };

    this.memory.set(key, { row, profile });
    this.totalBytes += byteSize;
    await this.persistRow(row);
    return { stored: true, byteSize, evictedKeys };
  }

  async invalidateByTrack(trackId: string): Promise<number> {
    const keys: string[] = [];
    for (const [k, slot] of this.memory.entries()) {
      if (slot.row.trackId === trackId) {
        keys.push(k);
        this.totalBytes = Math.max(0, this.totalBytes - slot.row.byteSize);
      }
    }
    for (const k of keys) {
      this.memory.delete(k);
      this.invalidations++;
    }
    await this.deleteRows(keys);
    return keys.length;
  }

  async purgeExpired(): Promise<number> {
    const nowMs = this.now();
    const expired: string[] = [];
    for (const [k, slot] of this.memory.entries()) {
      if (!this.isRowValid(slot.row, nowMs)) {
        expired.push(k);
        this.totalBytes = Math.max(0, this.totalBytes - slot.row.byteSize);
      }
    }
    for (const k of expired) {
      this.memory.delete(k);
      this.invalidations++;
    }
    await this.deleteRows(expired);
    return expired.length;
  }

  async clear(): Promise<void> {
    this.memory.clear();
    this.totalBytes = 0;
    if (this.useIndexedDb) {
      try {
        await getLibraryDb().flowAnalysisProfiles.clear();
      } catch {
        // Ignore clear errors in private tabs.
      }
    }
  }

  getStats(): AnalysisProfileCacheStats {
    return {
      entryCount: this.memory.size,
      totalBytes: this.totalBytes,
      maxBytes: this.maxBytes,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      invalidations: this.invalidations,
    };
  }

  getLruOrderedKeys(): string[] {
    return Array.from(this.memory.keys());
  }
}

let sharedProfileCache: AnalysisProfileCache | null = null;

export function getSharedAnalysisProfileCache(): AnalysisProfileCache {
  if (!sharedProfileCache) {
    sharedProfileCache = new AnalysisProfileCache();
  }
  return sharedProfileCache;
}

export function resetSharedAnalysisProfileCacheForTest(options?: AnalysisProfileCacheOptions): AnalysisProfileCache {
  sharedProfileCache = new AnalysisProfileCache({ useIndexedDb: false, ...options });
  return sharedProfileCache;
}
