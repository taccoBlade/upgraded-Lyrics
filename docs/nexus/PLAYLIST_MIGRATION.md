# NEXUS — Non-Destructive Monochrome Playlist & Library Migration

**Status**: `Implemented` & `Tested` (`src/engine/nexus/migration/PlaylistMigrator.ts`)

---

## 1. Non-Destructive Guarantees

User playlists, liked tracks (`favourites`), listening history, and imported collections in Dexie (`gatekeep-library` / `gatekeep-account-*`) currently contain `monochrome:<id>` identifiers and `provider: 'monochrome'` fields. Under strict data-preservation rules:
1. **Zero Automatic Deletion**: Tracks that cannot currently resolve to an active approved stream provider MUST remain visible in playlists, favourites, and history with their original metadata intact.
2. **Legacy Provenance Preservation**: `legacyProvider: 'monochrome'` and `legacyTrackId` stay recorded alongside `canonicalId` and `matchStatus` (`matched | unresolved | ambiguous`).
3. **Full Idempotence**: Running migration 1x, 2x, or 10x produces identical counts and zero duplicate playlist entries (`PlaylistMigrator.migrate()` skips records already containing equivalent canonical migration stamps).
4. **Dry-Run & Rollback**:
   - `migrate(input, { dryRun: true })`: Computes exact report (`totalTracks`, `legacyMonochromeTracks`, `alreadyMigrated`, `reboundTracks`, `preservedUnmatchedTracks`, `conflicts`) without modifying storage.
   - Creates an explicit `MigrationSnapshot` before mutations; `PlaylistMigrator.rollback(snapshot)` restores exact pre-migration records deterministically.

---

## 2. Migration Pipeline

```
Existing DbTrack / DbPlaylistEntry (provider: 'monochrome', id: 'monochrome:123')
   │
   ▼ [1] Build MigrationSnapshot (deep clone backup for rollback)
   │
   ▼ [2] Normalize metadata & classify RecordingVersionType
   │     Preserves: originalTitle, originalArtist, originalAlbum,
   │                originalDurationMs, originalSpotifyId, originalIsrc
   │
   ▼ [3] Query Approved Catalog / Identity Candidates (if resolver provided)
   │     Run RecordingMatcher strict evaluation (no cover/remix false swaps!)
   │
   ├── Match confidence >= threshold ─► Bind canonicalId + new approved SourceBinding,
   │                                    retain legacyTrackId = 'monochrome:123', status = 'matched'
   │
   └── No approved stream available  ─► Keep canonical track metadata cleanly intact,
                                        status = 'unresolved', temporarilyUnplayable = true
```

---

## 3. Supabase Cloud Sync Compatibility

`src/lib/account/librarySync.ts` keeps canonical `id`s and legacy `monochrome:` compatibility intact for existing cloud RPC schemas while ensuring NEXUS runtime treats unverified `tracks.monochrome.st` URLs through `HealthMonitor` rather than hanging clients.
