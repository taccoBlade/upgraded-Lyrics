# NEXUS — Release Readiness & Go/No-Go Checklist

**Branch**: `feature/nexus-music-infrastructure`  
**Target Production Deployment**: **DO NOT DEPLOY / MERGE TO `main` AUTOMATICALLY** (awaits owner review & provider decisions).

---

## 1. Readiness Criteria

| Criterion | Status | Evidence / Notes |
|---|---|---|
| Isolated on `feature/nexus-music-infrastructure` (`main` untouched) | `Verified` | Branched from `1c55262`; `main` unchanged |
| Existing user libraries, playlists, history, & preferences preserved | `Tested` | Non-destructive `PlaylistMigrator` (`deletedTracks: 0`), idempotence, dry-run, & rollback verified (`f86` scenarios 19–21) |
| Emergency Monochrome outage containment (no hang / infinite retry loop) | `Tested` | Circuit breaker fail-fast (`0.002 ms` median) & controlled `PROVIDER_UNAVAILABLE` verified (`f86` scenario 1, `/api/catalog/search`) |
| Approved audio providers (`Demo`, `Audius`) operational cleanly | `Verified` & `Tested` | Audius `acao=*` 320 kbps live search verified; Demo local verified |
| Unapproved sources disabled / awaiting explicit authorization | `Verified` & `Tested` | Jamendo (`demo_client_id`), YouTube, MusicBrainz, BYOS gated behind explicit owner flags (`f86` scenarios 5, 9) |
| Zero secret exposure & SSRF validation active | `Tested` | PROJECT BLACKWALL URL validator, redactor, & `saumyaparekh937@gmail.com` server/client gate verified (`f86` scenarios 22–23) |
| Full automated test suite, TypeScript check, lint & production build green | `Tested` | `npx tsc --noEmit`, `npm test` (`467/467`), `npm run lint`, `npm run build` executed on final code |

---

## 2. Explicit Owner Decisions Needed Before Production Expansion

1. **YouTube Data API v3 + Official IFrame Player**: Approve whether to add official YouTube API credentials (`YOUTUBE_API_KEY`) and accept the mandatory trade-off (visible video frame required per Google ToS, zero Web Audio PCM/EQ/FFT during YouTube playback, 100 searches/day free quota cap without quota grant).
2. **Jamendo API v3 Client ID**: Provide registered non-commercial `NEXT_PUBLIC_JAMENDO_CLIENT_ID` if CC indie catalog expansion is desired.
3. **MusicBrainz + iTunes Metadata Enrichment**: Approve read-only metadata/ISRC/artwork enrichment layer (`<=1 req/s` throttled, no streaming changes).
4. **Legacy JioSaavn DES Fallback (`jiosaavnFallback.ts`)**: Approve removal/discontinuation vs formal commercial licensing inquiry.
5. **BYO Personal Music Server (Navidrome / Jellyfin OpenSubsonic)**: Approve optional user settings section for users hosting personal libraries.
