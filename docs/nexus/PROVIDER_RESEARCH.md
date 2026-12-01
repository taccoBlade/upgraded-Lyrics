# NEXUS — Upstream Music Source Discovery & Reference Research

**Status**: `Verified` (empirical probes + source audits completed 2026-12-01)  
**Branch**: `feature/nexus-music-infrastructure`  
**Owner Approval Policy**: No new external audio provider may be enabled in production without explicit owner sign-off.

---

## 1. Executive Summary

Investigation of 16 requested reference applications/services plus 15 additional open-source clients/catalogs reveals a critical infrastructure truth: **apparent frontend diversity masks extreme upstream concentration**. At least four superficially distinct music apps (`Monochrome`, `MusicGrabber`, `Spotishit`, and `SpotUI`) converge on the same fragile set of unofficial TIDAL HiFi-API community mirrors, alongside unofficial YouTube `InnerTube`/`NewPipeExtractor`, undocumented JioSaavn DES-ECB endpoints, and scraped SoundCloud/Deezer gateways.

Live verification probes conducted from the target environment confirm:
- **Monochrome and every legacy HiFi mirror are currently broken/unreachable**: `tracks.monochrome.st` failed (`TimeoutError`/aborted), `api.monochrome.tf`, `arran.monochrome.tf`, `triton.squid.wtf`, `wolf.qqdl.site`, `hifi.p1nkhamster.xyz`, `sc.monochrome.tf`, and `tidal.kinoplus.online` failed with `ENOTFOUND`, `TimeoutError`, or TLS errors, and `maus/vogel/katze/hund.qqdl.site` failed with `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`.
- **Under zero-cost, Zero-Proxy, no-unauthorized-scraping rules**, **no single currently authorized free provider delivers full-length official studio mainstream coverage across Western, Hindi Bollywood, Punjabi, and Gujarati catalogs** with full browser Web Audio PCM access.
- **`Audius`** (`Verified`) provides free CORS-enabled (`Access-Control-Allow-Origin: *`) 320 kbps MP3 streaming for independent/electronic tracks, **but** scored only **1/8 exact studio matches** (and `count=0` for Gujarati `"Khalasi"` and Aphex Twin `"Avril 14th"`) on the 8-genre benchmark because mainstream pop and Bollywood queries primarily return covers, remixes, or unauthorized re-uploads.
- **`Jamendo`** (`Awaiting authorization` / currently `Failed`) returned API error code `5` (`Invalid Client Id Error`) because `src/engine/catalog/JamendoProvider.ts` ships with `demo_client_id`.
- **`iTunes Search API`** (`8/8` exact hits, `medianMs = 436ms`, `acao=*`) and **`MusicBrainz`** (`6/8` initial hits + 2 `503` load responses requiring >=1.5s throttling, `5/8` ISRCs, `acao=*`) excel at **metadata and recording identity only** (`Unsupported` for full playback: 30s previews or zero audio).
- **`YouTube Data API v3 + IFrame Player API`** (`Awaiting authorization`) and **BYO personal servers (`Navidrome` / `Jellyfin` OpenSubsonic)** (`Awaiting authorization`) represent the highest-potential future owner-approved paths, subject to explicit legal/technical trade-offs documented below.

---

## 2. Shared Upstream Dependency Map ("Source Behind the Source")

```
Frontend / Client Apps                  Intermediate Wrappers / Extractors              Actual Upstream Sources
──────────────────────                  ──────────────────────────────────              ───────────────────────
[Monochrome] ─────────────────────────► HiFi-API Mirrors (*.monochrome.tf, *.qqdl.site) ──► TIDAL (unofficial)
             ├────────────────────────► am-mint.binimum.org JWT + amp-api               ──► Apple Music (unofficial)
             ├────────────────────────► artistgrid.cx / trackerapi / pillows.su         ──► Unreleased Leaks Storage
             └────────────────────────► Deezer / MusicBrainz                            ──► Metadata & ISRC Bridge

[Spotishit] ──────────────────────────► Signed-in Spotify App + Monochrome Module       ──► Spotify + TIDAL (via Monochrome)
                                                                                         └─► Discord Octave (opt.)

[SpotUI] ─────────────────────────────► gew4-spclient / SpotifyWebPlayer                ──► Spotify (unofficial)
         ├────────────────────────────► Metrolist InnerTube + NewPipeExtractor          ──► YouTube / googlevideo.com
         ├────────────────────────────► gw-light.php / media.deezer.com                 ──► Deezer (unofficial)
         └────────────────────────────► BartolomeoRusso9 Gist (spotbye/anandserver)     ──► TIDAL + Amazon Music

[MusicGrabber] ───────────────────────► HiFi-API Mirrors / tidal.com embed / zarz.moe   ──► TIDAL (unofficial)
               ├──────────────────────► qbdlx.launchpd.cloud                            ──► Qobuz (unofficial)
               ├──────────────────────► jiosaavn.com/api.php (DES key 38346591)         ──► JioSaavn (unofficial)
               ├──────────────────────► yt-dlp + SoundCloud api-v2 / Widevine           ──► YouTube / SoundCloud
               └──────────────────────► slskd / Prowlarr / zvu4it / freemp3cloud        ──► P2P / Torrents / Scrapers

[Prism] ──────────────────────────────► InnerTube + NewPipeExtractor                    ──► YouTube Music / googlevideo
        └─────────────────────────────► iTunes Search / Spotify Web API (user key)      ──► Metadata / Canvas

[Rezonance v1] ───────────────────────► Offline rezo.db + jiosaavn.cdn.jio.com          ──► JioSaavn + Spotify Art
[Rezonance v2 / listen.rezonance.in] ─► Closed Next.js + S3/B2 + Apple motion artwork   ──► Proprietary Server + Apple Art

[Mornye / Mornye-Desktop] ────────────► Built-in Resolver (Spotify/Deezer/MB/UniTune)   ──► Metadata Only
                          ├───────────► Local FS / SMB / WebDAV / Custom HTTPS Server   ──► User-Owned Files
                          └───────────► User-Installed .spotiflac-ext JS Extensions     ──► User Extensions (TIDAL/Qobuz/etc.)

[JellyBoxPlayer / Feishin] ───────────► Jellyfin / Emby / OpenSubsonic / UPnP           ──► User Self-Hosted Server
```

**Critical Redundancy Warning**: Treating `Monochrome`, `Spotishit`, `MusicGrabber`, and `SpotUI`'s SpotiFLAC mirrors as "four backup providers" is an architectural illusion. All four fail simultaneously when upstream TIDAL token minting or Cloudflare/DNS blocks affect the shared HiFi-API mirror operator cluster.

---

## 3. Application & Candidate Investigation Findings

### 3.1 Monochrome (`monochrome-music/monochrome`)
- **Actual Upstream Provider(s)**: Unofficial TIDAL HiFi-API mirrors (`api.monochrome.tf`, `arran.monochrome.tf`, `*.qqdl.site`, `tidal.kinoplus.online`, `tracks.monochrome.st`), Turnstile-gated `unifiedPlayback`, unofficial Apple Music token mint (`am-mint.binimum.org/token`), Deezer ISRC lookup, MusicBrainz metadata, and `artistgrid.cx` sheets (`functions/unreleased/`).
- **Supporting Evidence**: Cloned repository inspection (`functions/track/[id].js`, `functions/api/apple-video-cover.js`, `functions/unreleased/[sheetId].js`, `README.md` noting origin-lock off `localhost`) plus GATEKEEP source (`src/engine/catalog/MonochromeProvider.ts`, `streamFallback.ts`).
- **API / Audio Quality / Rate Limits**: Unofficial REST endpoints (formerly FLAC/1411 kbps); Turnstile/429 aggressive throttling.
- **Authorization & Suitability**: `UNAVAILABLE` / `INCOMPATIBLE` (unlicensed upstream scraping, origin-locked, dead endpoints). **Quarantined cleanly in NEXUS; legacy user track references preserved non-destructively.**

### 3.2 MusicGrabber (`gitlab.com/g33kphr33k/musicgrabber`)
- **Actual Upstream Provider(s)**: Python downloader/aggregator routing searches via Deezer, iTunes, MusicBrainz, ListenBrainz, AcoustID, and downloading audio via TIDAL mirrors/embed tokens/Zarz, Qobuz mirrors, JioSaavn DES decryption (`38346591`), `yt-dlp` (YouTube), SoundCloud `api-v2` + Widevine helper, FreeMp3Cloud, Soulseek (`slskd`), and Prowlarr.
- **Supporting Evidence**: Cloned repository file inspection (`downloads/acquisition_cycle.py`, `downloads/audio.py`, `downloads/checks.py`, `downloads/fallback.py`, `downloads/media_servers.py`, `downloads/silence.py`).
- **API / Audio Quality**: Self-hosted FastAPI/Python tool (MP3/FLAC/M4A via local `ffmpeg`). No sanctioned public SaaS API.
- **Authorization & Suitability**: `RESEARCH_ONLY` / `INCOMPATIBLE` for direct GATEKEEP execution (relies on unauthorized downloaders/P2P/DRM circumvention). **Design patterns adopted**: strict ISRC verification, multi-source fallback separation, anti-fake-transcode validation checks (`probe_audio_quality` concept).

### 3.3 Spotishit (`obeliskbots.us/spotishit`) & SpotUI (`Spotui/Spotui`)
- **Actual Upstream Provider(s)**: Spotishit (`spotishit.html`) self-describes as an Android APK streaming from user's Spotify account + Monochrome module (hi-res FLAC) + Discord Octave (Atmos). Open-source `Spotui` (`SpotifySession.kt`, `YTPlayerUtils.kt`, `DeezerSource.kt`, `SpotiflacSessionPref.kt`) uses unofficial Spotify `spclient`, Metrolist YouTube `InnerTube`, Deezer `gw-light.php`, and encrypted community SpotiFLAC mirrors (`verify.spotbye.qzz.io`, `tidal.anandserver.cfd`, `amazon.anandserver.cfd`).
- **Authorization & Suitability**: `INCOMPATIBLE` (reverse-engineered `spclient`/InnerTube/SpotiFLAC, APK-only).

### 3.4 Prism (`Yigder/Prism`)
- **Actual Upstream Provider(s)**: Android Kotlin client sourcing audio from YouTube Music via `InnerTube.kt` + `NewPipeExtractor`, genre/release enrichment from iTunes Search API, lyrics from LRCLIB/Genius, and optional Spotify Web API/Canvas (`Spotify.kt`, `SpotifyCanvasSource.kt`).
- **Authorization & Suitability**: `RESEARCH_ONLY` (audio path relies on unofficial `InnerTube` stream extraction; no browser-safe legal audio API). **Pattern adopted**: conservative label/edition suffix cleanup and external metadata enrichment decoupled from playback.

### 3.5 Rezonance (`rezonance.in`, `listen.rezonance.in`, `rezonance-india/*`)
- **Actual Upstream Provider(s)**: Historical open repositories (`rezonance-app`, `rezonance-backend`, `rezonance-engine` `src/scripts/*.py`) used a pre-scraped SQLite DB (`rezo.db`) pointing to JioSaavn CDN streams (`jiosaavn.cdn.jio.com` 96 kbps MP4) and Spotify artwork. Live v2 (`rezonance.in` / `listen.rezonance.in`, `rezonance.html`, `rezonance_chunks.txt`) is closed-source Next.js + Clerk loading Apple Music cover previews (`mzstatic.com`, `mvod.itunes.apple.com`) while gating server-backed S3/B2 playback behind sign-in.
- **Authorization & Suitability**: `INCOMPATIBLE` (closed-source proprietary app / v1 unofficial JioSaavn scraping).

### 3.6 Mornye (`desktop.mornye.com`, `mornyeapp/Mornye`, `mornyeapp/Mornye-Desktop`)
- **Actual Upstream Provider(s)**: Built-in local file/SMB/WebDAV/custom HTTPS server manager plus metadata resolution (`MusicServices`, MusicBrainz, Spotify, Deezer, UniTune). All third-party streaming/downloading (TIDAL/Qobuz/Amazon/etc.) is externalized into user-supplied `.spotiflac-ext` JS extensions (`extension.dart`) with declarative host allowlists and PKCE OAuth.
- **Authorization & Suitability**: `RESEARCH_ONLY` (desktop/mobile architecture; browser cannot execute untrusted remote extensions safely under PROJECT BLACKWALL, nor assume third-party extension legality). **Architecture adopted**: canonical external ID registry, domain-allowlisted capabilities, explicit permission separation.

### 3.7 JellyBoxPlayer (`avdept/JellyBoxPlayer`), Jellyfin (`jellyfin.org`), Navidrome (`navidrome.org`), Feishin (`jeffvli/feishin`)
- **Actual Upstream Provider(s)**: User-owned media libraries accessed via Jellyfin REST API, Emby API, or Navidrome / OpenSubsonic API (`subsonic_api.dart`, `jellyfin_api.dart`, `musicbrainz_client.dart`, `lrclib_client.dart`). Zero bundled catalog.
- **Catalog / Quality / Rate Limits / CORS**: Depends 100% on user's server (`FLAC`, `Opus`, `AAC`, `MP3`; lossless/original supported; Navidrome & Jellyfin support user-configurable HTTPS + CORS + byte-range seeking; zero GATEKEEP hosting cost).
- **Authorization & Suitability**: `REQUIRES_AUTHORIZATION` / `RESEARCH_ONLY` (**Bring-Your-Own-Server BYOS option**, awaiting explicit owner approval before UI settings/adapter activation).

### 3.8 Nicotine+ (`nicotine-plus.org`)
- **Actual Upstream Provider(s)**: P2P Soulseek binary TCP network.
- **Authorization & Suitability**: `INCOMPATIBLE` (impossible in static browser/serverless architecture without relay, severe copyright/malware risk).

### 3.9 Official & Community Catalog APIs Investigated

| Candidate | Role | Upstream Catalog | Catalog Coverage (Western / Hindi / Punjabi / Gujarati / Indie) | Audio Quality & Format | Free Tier Cost & Limits | CORS (`acao`) & Byte-Range | Authorization Verdict |
|---|---|---|---|---|---|---|---|
| **Bundled Demo Assets** (`src/data/demoTracks.ts`) | Audio + Meta | Same-origin `/demo/...` MP3s | Excerpts/local demos only (~8-10 curated clips) | MP3 same-origin (100% PCM/FFT) | `$0`, infinite local | Same-origin (`full`) | `APPROVED` (Active fallback) |
| **Audius API** (`docs.audius.co`) | Discovery + Audio | Decentralized artist uploads | **1/8 strict studio match** on benchmark; decent indie/EDM/hip-hop remixes; poor official Bollywood & `0` Gujarati hits | 320 kbps MP3 (creator node) | `$0`, 500k req/mo, 10 req/s | `acao=*` verified; `Range GET` returned HTTP `200` (`content-range=null`) | `APPROVED` (Active baseline; weak mainstream coverage) |
| **Jamendo API v3** (`api.jamendo.com`) | Discovery + Audio | Independent CC artists | Strong instrumental/ambient/indie; minimal Hindi/Punjabi/Western chart hits | 192 kbps MP3 (free API tier) | `$0`, 35k req/mo non-commercial | `acao=*` (documented) | `REQUIRES_AUTHORIZATION` (Currently returns err `5` on `demo_client_id`) |
| **Spotify Web API + SDK** | User Meta + Premium Audio | Spotify licensed catalog | Excellent Western, Hindi, Punjabi, Gujarati, Indie | Ogg Vorbis / AAC inside EME DRM (SDK) | `$0`, PKCE user token; Dev Mode strictly capped (Premium owner + allowlist); Extended Quota needs org review | SDK uses EME (zero Web Audio PCM/FFT) | `REQUIRES_AUTHORIZATION` (Existing user PKCE/observer flow preserved) |
| **YouTube Data API v3 + IFrame API** | Search + Video Player | YouTube global catalog | **Excellent** Western, Hindi, Punjabi, Gujarati, Indie | Adaptive Opus/AAC inside YouTube iframe | `$0`, 10,000 units/day (`search.list` = **100 units**, i.e., **100 searches/day** without quota grant) | Iframe sandboxed: **ZERO Web Audio PCM/FFT/EQ**, must keep visible video element per ToS | `REQUIRES_AUTHORIZATION` (Pending owner decision on ToS/DSP trade-off & quota) |
| **Apple MusicKit JS** | User Auth Streaming | Apple Music | Excellent global & Indian | FairPlay DRM HLS | **\$99/yr Developer Program** + user paid Apple Music sub | DRM blocks raw PCM/FFT | `INCOMPATIBLE` with strict \$0 infra constraint |
| **iTunes Search API** (`itunes.apple.com`) | Discovery / Meta / 30s Preview | Apple catalog index | **8/8 exact benchmark hits** (all genres incl. Gujarati & Bollywood) | **30s AAC preview ONLY** | `$0`, documented ~20 calls/min | `acao=*` verified (`436ms` median) | `REQUIRES_AUTHORIZATION` (`METADATA` / identity enrichment only — NEVER full audio) |
| **MusicBrainz + Cover Art Archive** (`musicbrainz.org`) | Identity (`MBID`/`ISRC`) + Artwork | Open community encyclopedia | **6/8 immediate hits (5/8 ISRCs)** + 2 HTTP `503` requiring throttle/retry | **Zero audio** | `$0` (strict `<=1 req/s` + mandatory `User-Agent`) | `acao=*` verified (`185ms` median) | `REQUIRES_AUTHORIZATION` (Identity layer only, pending owner approval) |
| **Deezer Public API** | Meta / 30s Preview | Deezer index | Broad Western/global; incomplete regional vs JioSaavn/YouTube | **30s MP3 preview ONLY** | `$0` (rate-limited/captcha-gated) | `acao=none` verified (`task-196`) | `INCOMPATIBLE` for browser full streaming |
| **Internet Archive** (`archive.org`) | Discovery + Audio | Public domain / live shows / community | Historical/live/CC only (unusable for official pop/Bollywood) | MP3 / OGG / FLAC (heterogeneous) | `$0`, polite rate limit | `acao=*` verified | `RESEARCH_ONLY` |
| **Radio Browser** (`radio-browser.info`) | Live Radio Directory | Global Icecast/Shoutcast streams | Live stations only (non-on-demand) | MP3 / AAC live stream | `$0` (CC0 directory) | Unseekable; CORS varies per station | `INCOMPATIBLE` (Breaks track seeking, lyrics sync, THE MOMENT, FLOW queue) |
| **SoundCloud API** (`developers.soundcloud.com`) | Scoped Discovery + Widget | Indie / electronic / remix uploads | Good indie/remix; inconsistent official major labels | MP3/Opus in Widget | OAuth 2.1 PKCE app approval required (historically closed/gated) | Widget iframe blocks Web Audio PCM | `REQUIRES_AUTHORIZATION` |
| **Navidrome / Jellyfin / Funkwhale (BYO)** | Personal Streaming | User-uploaded library (plus pod federation for Funkwhale) | 100% user-provided | Original FLAC/Opus/MP3 | `$0` for GATEKEEP (user self-hosts) | Configurable CORS + `206` byte-range | `REQUIRES_AUTHORIZATION` (High-value BYOS candidate) |
| **PeerTube** (`joinpeertube.org`) | Federated A/V | Independent federated instances | Niche indie / tech / creative only | WebM/MP4/HLS | `$0` | Varies per instance | `RESEARCH_ONLY` |
| **Expanded FOSS Aggregators** (`Metrolist`, `InnerTune`, `RiMusic`, `SimpMusic`, `Nuclear`, `BlackHole`) | Client Patterns Only | `InnerTube`/`NewPipe` (YT) + unofficial `JioSaavn` (`BlackHole`) + `Piped`/`Invidious` | Broad via unofficial YT/JioSaavn scraping | Unofficial stream extraction | Unofficial scraping | Frequent IP/PoToken breaks | `INCOMPATIBLE` (Do NOT replicate scraping) |
| **JioSaavn Undocumented API** (`www.jiosaavn.com/api.php`) | Legacy Fallback (in repo) | JioSaavn India | **Dominant** Hindi, Punjabi, Gujarati | 96–320 kbps AAC (DES key `38346591`) | Undocumented endpoint (no ToS permission) | `acao=none` on search API | `RESEARCH_ONLY` / Quarantined in policy (`Awaiting removal/authorization`) |

---

## 4. Ranking of Authorized / Potentially Authorizable Sources

Ranked strictly on **authorization legitimacy, reliability, catalog coverage, audio quality, GATEKEEP feature compatibility, and \$0 operating cost**:

1. **Tier 1 (Currently Approved & Active)**:
   - **Local Bundled Demo Catalog** (`DemoProvider`): \$0, 100% reliability, full PCM/DSP, zero external network dependency — tiny demo catalog (~8 clips).
   - **Audius API (`discoveryprovider.audius.co`)**: \$0, `acao=*`, 320 kbps MP3, full playback — best legal open indie stream source currently configured, **weak mainstream Western/Indian studio accuracy** and `creatornode.audius.co` returned `200` without `Content-Range` on `Range` GET.
2. **Tier 2 (High-Value Metadata/Identity & Free CC Pending Owner Authorization)**:
   - **MusicBrainz + Cover Art Archive** (`identity` + `artwork` only): \$0, CC0 core IDs/ISRCs, `acao=*` — essential canonical identity backbone once approved with `>= 1.5s` token bucket & caching.
   - **Jamendo API v3** (`audio` + `discovery`, needs valid non-demo `NEXT_PUBLIC_JAMENDO_CLIENT_ID`): \$0, 35k/mo, `acao=*`, 192 kbps MP3, Creative Commons independent/instrumental music.
3. **Tier 3 (User-Authenticated / BYO Legal Mainstream Paths Pending Owner Decision)**:
   - **Navidrome / Jellyfin / OpenSubsonic BYOS**: \$0 hosting, full FLAC/Opus/MP3 + PCM/DSP + full FLOW/EQ compatibility — requires users to run their own media server.
   - **Spotify Web Playback SDK (existing PKCE observer/Premium path)**: \$0 hosting, full mainstream catalog for Spotify Premium users — blocked for non-Premium/unallowlisted users under 2025/2026 Dev Mode rules, no PCM/DSP.
   - **YouTube Data API v3 + Official IFrame Player API**: \$0 up to 10k quota units/day (**100 searches/day cap!**), widest free legal Western/Hindi/Punjabi/Gujarati catalog — **cannot feed Web Audio EQ/FFT** and mandates a **visible video frame**.

**Honest Gap Statement**: No \$0 open public streaming API today legally provides unencumbered, CORS-enabled, full-track studio audio for mainstream Bollywood, Punjabi, Gujarati, and Western Billboard releases with raw PCM Web Audio access. NEXUS solves the **architecture, resilience, non-destructive migration, and honest capability degradation** cleanly while keeping unauthorized sources disabled/quarantined until explicit owner policy is set.
