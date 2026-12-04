# PROJECT VAULT — Architecture

## 1. Existing GATEKEEP Subsystems (Inspected)

| Subsystem | Current Implementation | Vault Integration Strategy |
|---|---|---|
| **Catalog & Providers (NEXUS)** | `ICatalogProvider` & `ProviderRegistry` in `src/engine/catalog/index.ts`; `MonochromeProvider.ts`, `jiosaavnFallback.ts`, `streamFallback.ts` | Add `VaultProvider` implementing `ICatalogProvider` with `id = 'vault'`. Replace Monochrome as primary catalog without breaking `GatekeepTrack` or `StreamDescriptor`. |
| **Search API** | `src/app/api/catalog/search/route.ts` (currently has broken uncommitted edits; `main` queries `tracks.monochrome.st`) | Query Supabase `vault_tracks` (FTS + trigram/transliteration normalization) first. Zero Google Drive API calls on keystrokes. |
| **Audio Player & Seeking** | `src/components/player/AudioController.tsx`, `src/engine/sound/SoundCore.ts`, `src/stores/usePlayerStore.ts` | Player requests permanent `vault:<track_id>` → `/api/vault/stream/[trackId]` streams from storage adapter with HTTP `Range` (`206 Partial Content`) and `Accept-Ranges: bytes`. |
| **Preloading** | `scheduleNextTrackPreload` in `AudioController.tsx` (single next track via `preloadAudioRef`) | Reuse as-is; ensure `/api/vault/stream/[trackId]` handles abort/cancellation cleanly and respects `Vault` rate/budget guards. |
| **Supabase Database** | `gk_library_records`, `gk_library_versions`, `gk_profiles` (`supabase/migrations/202611260001_private_library.sql`) | Add `vault_tracks`, `vault_artists`, `vault_albums`, `vault_sync_state`, `vault_audio_analysis` tables. Keep `gk_library_records` playlists/saved tracks intact. |
| **Lyrics & Word Sync** | `src/lib/lrclib.ts`, `src/lib/wordSyncEngine.ts`, `src/lib/krcParser.ts`, `/api/lyrics/*` | Preserve completely. Pass `vault_tracks` metadata (title, artist, album, duration, ISRC, recording version) so incompatible versions don't share mismatched timestamps. |
| **FLOW & THE MOMENT** | `src/engine/director/` (`DropAnticipationEngine`, `TrackOutroEngine`), `src/engine/moments/` (`MomentAnalyzer`, worker) | Cache compact analysis in `vault_audio_analysis`. Analyze upcoming queue tracks sequentially (Track 02 → 03 → 04). Prioritize genre/language/mood context before BPM. |
| **Visualizers** | `src/components/visualizer/themes/` (`ThemeRegistry.ts`, 11 themes incl. Constellation, Overworld, Void, SwissEditorial, etc.) | Zero changes needed; themes consume player clock & Web Audio/DSP metrics agnostically. |
| **Auth & Security** | `requireAccount.ts` (Supabase JWT `getClaims`), `session.ts`, `next-auth` (Spotify) | Reuse `requireAccount` for user playback/search; add `requireVaultOwner` for indexing, sync, metadata edits, and diagnostics. |
| **Service Worker** | `public/sw.js` (`gatekeep-assets-v3`) | Already skips `Range` requests, `Authorization` headers, and query strings. No interference with `/api/vault/stream/*`. |

---

## 2. Replaceable Storage Adapter Pattern

```
[AudioController] ──► GET /api/vault/stream/[trackId] (Range: bytes=...)
                              │
                              ▼
                    [VaultStorageAdapter]  (interface)
                      ├── GoogleDriveAdapter (Drive API v3, drive.readonly)
                      └── FutureS3/R2Adapter (drop-in replacement)
```

- **Permanent Identity:** `vault_tracks.id` (UUID / `vault:<id>`) is the permanent GATEKEEP track ID.
- **Replaceable Reference:** `storage_provider = 'google_drive'` and `storage_file_id = '<driveFileId>'` live in `vault_tracks` and can be swapped to R2/S3/B2 without touching playlists, lyrics, or FLOW profiles.
