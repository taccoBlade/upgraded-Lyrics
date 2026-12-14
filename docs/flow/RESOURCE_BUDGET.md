# GATEKEEP. FLOW — Resource Budget & Bounded Analysis Cache

**Modules**:
- [`src/engine/flow/cache/AnalysisProfileCache.ts`](../../src/engine/flow/cache/AnalysisProfileCache.ts)
- [`src/engine/library/db.ts`](../../src/engine/library/db.ts) (Dexie Schema v2 `flowAnalysisProfiles`)
- [`src/engine/library/types.ts`](../../src/engine/library/types.ts) (`DbFlowAnalysisProfile`)
- [`src/engine/flow/scheduler/SessionSchedulerBridge.ts`](../../src/engine/flow/scheduler/SessionSchedulerBridge.ts)

---

## 1. Storage & Memory Caps

| Budget Dimension | Hard Limit | Enforcement |
|---|---|---|
| IndexedDB + L1 Profile Cache | **`20 MB`** (`MAX_ANALYSIS_CACHE_BYTES = 20 * 1024 * 1024`) | UTF-8 JSON size accounting (`byteSize`); rejects single entries `> maxBytes`; evicts least-recently-used rows (`lastAccessedAt`) before persistence |
| Stored Payload Class | Compact metadata & MIR descriptors only | Raw decoded PCM buffers and audio stems are **never** persisted |
| Cache Key | Composite `${trackId}::${sourceVersion}` | `resolveTrackSourceVersion()` binds provider, track ID, duration, and normalized source path |
| Entry Lifetime | **30 days** (`DEFAULT_ANALYSIS_CACHE_TTL_MS`) | Purged on access/hydration when `nowMs >= expiresAtMs` |
| Version Invalidation | `extractorVersion` + `policyVersion` | Any upgrade to `ANALYSIS_EXTRACTOR_VERSION` or `FLOW_CONFIG_VERSION` invalidates mismatched entries on read/hydrate |

---

## 2. Scheduler Compute Governance

Wired in `SessionSchedulerBridge.ts`:
- **Strict Serial Execution (`maxConcurrency = 1`)**: Queue positions `1 -> 2 -> 3 -> 4` are processed strictly one at a time.
- **Speculative Restraint**: Positions `3` and `4` (`lookaheadOffset >= 2`) only extract text/context metadata without triggering CORS Range PCM fetches or `AudioContext` decoding, and abort immediately on `hiddenTab` / resource pressure.
- **Deadlines**: Per-job abort timeout `6,000 ms`; short-track (`< 30 s`) and near-handover (`<= 14 s` remaining) tracks bypass heavy analysis.
- **Cache-First Hit Advancement**: `isCached` checks `AnalysisProfileCache.hasValidSync(trackId, sourceVersion)` and `getCachedTrackAudioCues(trackId)?.source === 'decoded'` so previously analyzed tracks immediately advance lookahead to slots `3 -> 4`.

---

## 3. Verified Phase 3 Cache Checks (`T1.F103.4`)

- Confirmed composite `(trackId, sourceVersion)` key isolation (`tA::v1` vs `tA::v2`).
- Confirmed LRU access timestamp update keeps `tA` resident while evicting `tB` on overflow, maintaining `totalBytes <= maxBytes`.
- Confirmed `extractorVersion` mismatch invalidation and TTL expiry purge.
