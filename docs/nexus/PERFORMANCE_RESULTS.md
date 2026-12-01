# NEXUS — Empirical Performance, Coverage & Verification Results

**Status**: `Tested` & `Verified` (empirical benchmarks & post-NEXUS verification runs completed 2026-12-01)

---

## 1. Baseline Repository Verification (`main` SHA `1c55262`, pre-NEXUS)
- `npm test` (`node tests/run-all.mjs`): **`442 / 442` passed**, `0` failed, `0` skipped, duration `2553.63 ms`.
- `npx tsc --noEmit`: exit `0` (`0` TypeScript errors).

---

## 2. Live Upstream Probe & Coverage Benchmark (2026-12-01)

### 2.1 Monochrome & Legacy HiFi Mirror Reachability (`task-172` & `task-180`)
- `https://tracks.monochrome.st`: `TimeoutError` / unreachable (`Failed`)
- `https://api.monochrome.tf`, `arran.monochrome.tf`, `triton.squid.wtf`, `wolf.qqdl.site`, `hifi.p1nkhamster.xyz`, `monochrome.tf`, `sc.monochrome.tf`: timeout / connection failure (`Failed`)
- `https://maus.qqdl.site`, `vogel.qqdl.site`, `katze.qqdl.site`, `hund.qqdl.site`: `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` (`Failed`)
- `https://tidal.kinoplus.online`: `ENOTFOUND` (`Failed`)

### 2.2 Official / Research API 8-Bucket Genre Benchmark (`task-196`)
Buckets tested sequentially (with 1.1s MusicBrainz throttle spacing):
1. Western Pop / R&B (`Blinding Lights The Weeknd`)
2. UK / US Hip-Hop (`SICKO MODE Travis Scott`)
3. Indian Mainstream Bollywood (`Tum Hi Ho Arijit Singh`)
4. Punjabi / South Asian Pop (`295 Sidhu Moose Wala`)
5. Indie Indian / Desi Hip-Hop (`Afsanay Young Stunners`)
6. Gujarati / Regional Indian (`Khalasi Aditya Gadhvi`)
7. Electronic / Ambient (`Avril 14th Aphex Twin`)
8. Classical / Instrumental (`Clair de Lune Claude Debussy`)

| Provider | Role Tested | Hits (8) | Exact Studio Match | Median Latency | p95 Latency | CORS (`acao`) | Notes |
|---|---|---|---|---|---|---|---|
| **Audius** | Search + Full MP3 | `6 / 8` | **`1 / 8`** | **`956 ms`** | **`1027 ms`** | `*` | 0 Gujarati hits; mainstream queries yielded covers/remixes/re-uploads; `Range GET` on creatornode returned `200` (`content-range=null`) |
| **iTunes Search** | Meta + 30s Preview ONLY | `8 / 8` | `8 / 8` | `436 ms` | `552 ms` | `*` | 30s AAC preview only (NOT full playback) |
| **MusicBrainz** | Recording Identity + ISRC | `6 / 8` | `6 / 8` (`5/8` ISRC) | `185 ms` | `507 ms` | `*` | 2/8 queries hit HTTP `503` even at 1.1s gap -> requires `>=1.5s` token bucket & exponential retry |
| **Internet Archive** | Public Domain / Live Audio | `8 / 8` docs | Archive items | `395 ms` | `942 ms` | `*` | Non-mainstream community/live archives |
| **Jamendo (`demo_client_id`)** | Free CC API | `0 / 8` | `0 / 8` | N/A | N/A | N/A | Live error code `5`: `Invalid Client Id Error` (`Awaiting authorization`) |

---

## 3. Post-NEXUS Implementation Verification

### 3.1 Runtime Micro-Benchmark (`scratch/nexus_perf_probe.mjs`)
- **`RecordingMatcher.evaluate` (1,000 evaluations)**: `median = 0.007 ms`, `p95 = 0.013 ms` (`Tested`)
- **`PlaylistMigrator.migrate` dry-run (500 Monochrome tracks)**: `7.5 ms`, `deletedTracks = 0` (`Tested`)
- **Quarantined Monochrome fail-fast (`MonochromeQuarantinedAdapter` x 50)**: `median = 0.002 ms`, `p95 = 0.02 ms` (eliminating 8,000 ms server search timeouts and 16.2 s audio retry loops) (`Tested`)
- **`DiscoveryEngine` live Audius + Demo search**: `median = 1467 ms`, `p95 = 1477 ms` (`Tested`)
- **`DiscoveryEngine` bounded LRU cache hit**: `median = 0.01 ms`, `p95 = 0.014 ms` (`Tested`)

### 3.2 Final Branch Gate Summary (to match latest verification run)
- `npx tsc --noEmit`: `0` errors
- `npm test` (`node tests/run-all.mjs`): `467 / 467` passed (`442` baseline + `25` NEXUS scenarios in `tests/tier1/f86_nexus_infrastructure.test.mjs`), `0` failed, `0` skipped
- `npm run lint` (`next lint`): `0` errors
- `npm run build` (`next build`): `0` errors, production bundle & `/api/nexus/diagnostics` compiled cleanly
