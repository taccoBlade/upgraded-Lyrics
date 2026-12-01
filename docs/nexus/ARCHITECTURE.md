# NEXUS — Independent Music Discovery, Resolution & Playback Architecture

**Status**: `Implemented` & `Tested` (`src/engine/nexus/...`)  
**Principle**: Clean layered directed acyclic graph (DAG) with zero React dependencies inside `src/engine/nexus/`.

---

## 1. Layered System Topology

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                       GATEKEEP UI & Store Integration                        │
│  SearchDiscoveryDrawer · MigrateView · AudioController · Flow / Moments      │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │ (uses clean service facades only)
┌───────────────────────────────▼──────────────────────────────────────────────┐
│                         NEXUS Orchestration Layer                            │
│  DiscoveryEngine · SourceResolver · FailoverController · FlowPlanner         │
│  PlaylistMigrator · DiagnosticsStore                                         │
└──────────┬───────────────────────┬──────────────────────────┬────────────────┘
           │                       │                          │
┌──────────▼─────────┐  ┌──────────▼──────────┐    ┌──────────▼────────────────┐
│ Identity & Matching│  │ Quality, Cache & Sec│    │ Health & Policy Governance│
│ - CanonicalTrack   │  │ - SourceRanker      │    │ - HealthMonitor (CB)      │
│ - VersionClassifier│  │ - BoundedCache (LRU)│    │ - PolicyConfig            │
│ - RecordingMatcher │  │ - URL/SSRF Validator│    │ - Approval Gateways       │
└──────────┬─────────┘  └──────────┬──────────┘    └──────────┬────────────────┘
           │                       │                          │
┌──────────▼───────────────────────▼──────────────────────────▼────────────────┐
│                      Separated Provider Adapter Contracts                    │
│  Audio: DemoNexusAdapter (APPROVED) · AudiusNexusAdapter (APPROVED)          │
│         JamendoNexusAdapter (REQUIRES_AUTH) · MonochromeQuarantinedAdapter   │
│  Pending Descriptors (Awaiting Auth): musicbrainz · youtube-iframe · byos    │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Module Responsibilities (`src/engine/nexus/`)

1. **`core/`** (`types.ts`, `policy.ts`): Canonical approval classes, capability contracts, failure categories, and policy defaults enforcing "metadata cannot play audio" and keeping unapproved providers off by default.
2. **`identity/`** (`types.ts`, `normalize.ts`, `versionClassifier.ts`): Distinguishes underlying Musical Work, Canonical Recording (`isrc`, `mbid`, `durationMs`, `versionType`), and Provider Source Bindings; strips marketing noise and transliterates common South Asian Romanizations without dropping edition warnings.
3. **`matching/`** (`RecordingMatcher.ts`): Deterministic multi-stage matcher evaluating ID equality, normalized title/artist, duration delta, album proximity, and hard version-conflict guards (`studio` vs `live`/`cover`/`slowed`/`remix`/`karaoke`).
4. **`health/`** (`HealthMonitor.ts`): Finite-state circuit breaker (`HEALTHY -> DEGRADED -> OPEN -> HALF_OPEN -> HEALTHY`, plus `DISABLED`), tracking failure categories (`rate_limited`, `auth_revoked`, `cors_blocked`, `upstream_down`, `transient_timeout`), honoring `Retry-After` windows, and eliminating thundering retry storms.
5. **`security/`** (`urlValidator.ts`, `sanitizer.ts`): PROJECT BLACKWALL runtime checks enforcing HTTPS/allowed relative paths, blocking SSRF loopback/RFC1918/metadata-IP destinations (`169.254.169.254`, `10.x`, `127.x`, `fc00::/7`), blocking inline JS/credentials in URLs, and redacting diagnostics.
6. **`cache/`** (`BoundedCache.ts`): Memory-capped LRU+TTL caches (`maxEntries`) preventing mobile/long-session leaks and computing safe stream-URL TTLs (`min(expiresAt - margin, maxTtl)`).
7. **`quality/`** (`SourceRanker.ts`): Hard capability/health/policy eligibility filter followed by configurable multi-factor ranking (match confidence, codec/bitrate without transcode spoofing, CORS/PCM compatibility, seeking capability, latency/reliability).
8. **`providers/`** (`adapters.ts`, `registry.ts`): Capability-isolated adapters wrapping verified existing catalogs (`DemoNexusAdapter`, `AudiusNexusAdapter`), quarantined legacy (`MonochromeQuarantinedAdapter`), and disabled `Awaiting authorization` configs/descriptors (`JamendoNexusAdapter` when configured + `PENDING_AUTHORIZATION_DESCRIPTORS` for `musicbrainz`, `youtube-iframe`, `opensubsonic-byos`).
9. **`discovery/`** (`DiscoveryEngine.ts`): Coalesced, deduplicated federated search clearly marking `availabilityStatus: 'playable' | 'metadata_only' | 'provider_unavailable' | 'auth_required'`.
10. **`resolver/`** (`SourceResolver.ts`): Bounded failover resolution across ranked eligible audio providers (`maxAttempts`, total time cap), returning structured unavailability states instead of uncaught crashes.
11. **`playback/`** (`FailoverController.ts`): Maintains track identity, play intent, and timestamp across mid-track or startup failovers with capped exponential jittered backoff.
12. **`migration/`** (`PlaylistMigrator.ts`): Idempotent non-destructive library migration with snapshot + `dryRun` + `rollback()`, keeping `legacyProvider: 'monochrome'` provenance and never removing unmatched songs.
13. **`recommendations/`** (`FlowPlanner.ts`): Language/genre/vibe/energy transition compatibility planner that downgrades cleanly from Web Audio harmonic crossfade to clean cutover when CORS/PCM is unavailable.
14. **`diagnostics/`** (`DiagnosticsStore.ts`): Bounded telemetry ring buffer (`<= 200` events) feeding owner-only diagnostics (`saumyaparekh937@gmail.com`).

---

## 3. Compatibility with Existing GATEKEEP Systems

- **11 Cinematic Visualizers & Audio DSP (`SoundCore.ts`)**: Routed dynamically by `StreamDescriptor.requiresCORS` + `SourceCapabilities.permitsWebAudioPCM` rather than hardcoded origin string assumptions; non-CORS playback falls back to unmuted hardware audio with `analysisAvailable = false` (procedural pulse visuals).
- **Lyrics Engine (`src/lib/lrclib.ts`, `/api/lyrics`)**: Unchanged. Receives cleaned title/artist/duration without modifying existing resync or word-level timing (`syncOffsetMs`).
- **THE MOMENT (`MomentAnalyzer.ts`)**: Continues operating normally on PCM-available streams and honors existing owner allowlist.
- **Playlists, History & Favourites (`db.ts`, `librarySync.ts`)**: Additive optional provenance metadata; full backward compatibility preserved for Dexie & Supabase sync.
