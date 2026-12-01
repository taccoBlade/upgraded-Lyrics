# NEXUS — Provider Evaluation Matrix & Capability Contracts

**Status**: `Verified` & `Implemented` (capability types in `src/engine/nexus/core/types.ts`)  
**Rule**: Metadata discovery capability NEVER grants audio playback permission. Capabilities are enforced explicitly at resolution and playback routing boundaries.

---

## 1. Capability Profile Contract (`NexusCapabilityProfile`)

Every registered NEXUS adapter declares an explicit immutable capability contract:

| Field | Type | Description |
|---|---|---|
| `supportsSearch` | `boolean` | Supports track search queries |
| `permitsFullStreaming` | `boolean` | Legally permits full-duration track streaming (false for metadata-only or 30s previews) |
| `permitsBackgroundPlayback` | `boolean` | Permits background / audio-only playback without mandatory video viewport |
| `permitsSeeking` | `boolean` | Supports timeline seeking (`Range` or buffered seek) |
| `permitsPreloading` | `boolean` | Allows preloading the upcoming queue track without triggering anti-abuse throttles |
| `permitsCrossfade` | `boolean` | Allows dual-deck Web Audio gain crossfading |
| `permitsGapless` | `boolean` | Supports near-zero-gap transition scheduling |
| `permitsWebAudioPCM` | `boolean` | Stream allows CORS-clean `AudioContext.createMediaElementSource` FFT/EQ/Moment analysis |
| `supportsDirectCORS` | `boolean` | Stream endpoint emits `Access-Control-Allow-Origin` permitting browser XHR/Audio CORS |
| `supportsByteRangeSeeking` | `boolean` | Server responds with HTTP `206 Partial Content` / `Content-Range` |
| `requiresVisibleMediaElement` | `boolean` | ToS requires a visible video viewport (e.g., YouTube IFrame Player API) |
| `requiresUserAuth` | `boolean` | Requires end-user OAuth or server login |
| `requiresAppCredentials` | `boolean` | Requires developer client ID / API key |
| `allowsCommercialUse` | `boolean` | License permits commercial deployment without separate enterprise agreement |
| `maxDurationSec` | `number \| null` | Maximum permitted playback seconds (`30` for preview APIs, `null` for full tracks) |
| `supportedFormats` | `readonly string[]` | MIME types or container codecs (`audio/mpeg`, `audio/flac`, `audio/mp4`, etc.) |
| `maxBitrateKbps` | `number` | Verified maximum native bitrate without fake upsampling |
| `expiresAfterMs` | `number \| null` | Stream URL validity TTL (enforces bounded metadata cache expiry) |

---

## 2. Full Section 6 Evaluation Matrix

Legend for Classification:
- `APPROVED` — Currently active in GATEKEEP under verified permissions.
- `REQUIRES_AUTHORIZATION` — Legally/technically feasible only after owner credentials, quota review, ToS acceptance, or explicit feature enablement.
- `RESEARCH_ONLY` — Studied for architectural patterns or metadata reference only; never active audio source.
- `INCOMPATIBLE` — Violates Zero-Proxy, \$0 budget, ToS/copyright, DRM/timeline constraints, or cannot run natively in GATEKEEP.
- `UNAVAILABLE` — Upstream infrastructure dead, origin-locked, or unreachable (`tracks.monochrome.st`, HiFi mirrors).

| Provider / Reference | Roles | Mainstream | Indie | Indian / Regional | Auth / App Creds | Public API | Commercial | Streaming Perm. | PCM / WebAudio | CORS (`acao`) | Rate Limits | Format / Bitrate | Cost | Seeking / 206 | Concurrent Playback | FLOW Compat. | Maintenance | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Demo Local** (`DemoProvider`) | Audio, Meta | No (excerpts) | Curated local | Minimal | None | Built-in static | Own demo assets | Yes | **Yes** | Same-origin | None | MP3 | \$0 | Yes | Single/Dual | Full | Active | `APPROVED` |
| **Audius** (`discoveryprovider.audius.co`) | Discovery, Audio | Low (1/8 strict) | High | Weak regional (0/1 Gujarati) | `app_name` | Yes (REST) | Mixed artist licenses | Yes | **Yes** | `acao=*` | 500k/mo, 10 req/s | MP3 320k | \$0 | Buffered only (`200` on Range GET) | Client limit | Full (buffered) | Active | `APPROVED` |
| **Jamendo** (`api.jamendo.com/v3.0`) | Discovery, Audio | None | High (CC) | Minimal | App `client_id` | Yes (REST) | Paid license req. for commercial | Non-comm CC free | Yes | `acao=*` | 35k/mo | MP3 192k | \$0 non-comm | Yes (documented) | Client limit | Full | Active | `REQUIRES_AUTHORIZATION` |
| **Spotify Web API + SDK** | User Meta, Audio (SDK) | Excellent | Good | Excellent | PKCE User + App ID | Yes | Partner/Extended review req. | Premium SDK only | **No (EME DRM)** | SDK internal | Dynamic | Ogg/AAC DRM | \$0 infra | SDK seek | 1 device/acct | **No DSP crossfade** | Active | `REQUIRES_AUTHORIZATION` |
| **YouTube Data v3 + IFrame** | Discovery, Video Player | Excellent | Excellent | Excellent | API Key (Google) | Yes | Allowed w/ ToS compliance | Visible IFrame only | **No (Iframe)** | No CORS audio | 10,000 units/day (**100 search/day**) | Adaptive Opus/AAC | \$0 | IFrame seekTo | 1 player | **Reduced** (no PCM) | Active | `REQUIRES_AUTHORIZATION` |
| **MusicBrainz + CAA** | Identity, Artwork | High (6/8 + 5/8 ISRC) | Good | Good | `User-Agent` | Yes (WS/2) | CC0 core data | **No Audio** | N/A | `acao=*` | `<=1 req/s` (`503` burst) | N/A | \$0 | N/A | N/A | Identity aid | Active | `REQUIRES_AUTHORIZATION` |
| **iTunes Search API** | Meta, 30s Preview | **8/8 exact** | Good | **8/8 exact** | None | Yes | Meta OK; no full play | **30s preview ONLY** | No full play | `acao=*` | ~20 req/min | AAC 256k 30s | \$0 | 30s only | N/A | Meta aid only | Active | `REQUIRES_AUTHORIZATION` |
| **Navidrome / Jellyfin (BYOS)** | Audio, Library Meta | User library | User library | User library | User URL + Creds | OpenSubsonic / JF | Self-hosted | User's own media | **Yes** | Configurable | Server-bound | FLAC/Opus/MP3 | \$0 for GK | HTTP 206 | Multi | Full | Active | `REQUIRES_AUTHORIZATION` |
| **Apple MusicKit JS** | User Meta, Audio | Excellent | Good | Excellent | \$99/yr Dev + Sub | Yes | Apple terms | Apple Music sub only | **No (FairPlay)** | DRM | Dynamic | AAC DRM | **\$99/yr+** | Yes | 1 | Reduced | Active | `INCOMPATIBLE` |
| **Deezer Public API** | Meta only | Good | Moderate | Moderate | Token for full | Limited | Blocked | **30s preview ONLY** | No | `acao=none` | Tight/Captcha | MP3 30s | \$0 | No | No | Incompatible | Active | `INCOMPATIBLE` |
| **SoundCloud API** | Discovery, Widget | Low | High | Low-Mod | OAuth 2.1 app approval | Gated | Terms restricted | Widget/API gated | No (Widget) | Limited | Tight | MP3/Opus | \$0 | Limited | Limited | Reduced | Restricted | `REQUIRES_AUTHORIZATION` |
| **Internet Archive** | Discovery, Audio | Very Low | Historical/Live | Minimal | None | Yes | Public domain / CC | Yes (open items) | Yes | `acao=*` | Polite | FLAC/MP3/OGG | \$0 | Mostly Yes | Unbounded | Limited (var metadata) | Active | `RESEARCH_ONLY` |
| **Radio Browser** | Live Directory | Stations | Stations | Live stations | None | Yes | CC0 | Live stream | Variable | Variable | Polite | Icecast MP3/AAC | \$0 | **None** | Live | Incompatible | Active | `INCOMPATIBLE` |
| **Monochrome + HiFi Mirrors** | Legacy Catalog | Unofficial | Unofficial | Unofficial | None / Turnstile | Unofficial | Unauthorized | **Unauthorized** | **Dead/403** | Dead/Error | Broken | FLAC (former) | Unauthorized | Dead | Dead | Broken | Broken | `UNAVAILABLE` |
| **JioSaavn Undoc. API** (`api.php`) | Legacy Fallback | Low | Low | **Dominant** | Hardcoded DES key | Undocumented | **Unauthorized** | **Unauthorized** | No (`acao=none` meta) | `acao=none` (meta) | Undocumented | MP4 AAC 320k | Unauthorized | CDN dependent | N/A | Unverified | Unofficial | `RESEARCH_ONLY` |
| **Nicotine+ (Soulseek)** | P2P Client | P2P | P2P | P2P | Soulseek account | TCP P2P | Unauthorized | Unauthorized | No browser | N/A | N/A | Mixed | N/A | No | N/A | Incompatible | Active | `INCOMPATIBLE` |
| **MusicGrabber / Spotishit / SpotUI / Prism / Rezonance / Mornye** | Client Apps | Aggregates | Aggregates | Aggregates | Varies | No upstream API | Reference only | Reference only | N/A | N/A | N/A | Reference | Reference | N/A | N/A | Reference | Varies | `RESEARCH_ONLY` / `INCOMPATIBLE` |

---

## 3. Verified Live Benchmark Evidence (2026-12-01)

Benchmark across 8 canonical genre queries (`Blinding Lights`, `SICKO MODE`, `Tum Hi Ho`, `295`, `Afsanay`, `Khalasi`, `Avril 14th`, `Clair de Lune`):
- **Audius**: `6/8` non-empty responses, **`1/8` exact studio artist+title match**, `0/1` Gujarati (`Khalasi`), `medianMs = 956ms`, `p95Ms = 1027ms`, `acao=*`, `Range GET` returned HTTP `200` (`content-range=null`).
- **iTunes Search**: **`8/8` exact hits**, `medianMs = 436ms`, `p95Ms = 552ms`, `acao=*` (**30s preview only**).
- **MusicBrainz**: **`6/8` exact hits (`5/8` ISRCs)**, 2 HTTP `503` service busy responses even at `1.1s` spacing, `medianMs = 185ms`, `p95Ms = 507ms`, `acao=*` (**metadata/ISRC only**).
- **Internet Archive**: `8/8` keyword doc hits (`medianMs = 395ms`, `p95Ms = 942ms`, `acao=*`) — historical/community items rather than official pop releases.
- **Jamendo (`demo_client_id`)**: HTTP `200` returning JSON error code `5` (`Invalid Client Id Error`).
- **Monochrome & Legacy Mirrors (`task-172` & `task-180`)**: All probed endpoints failed (`tracks.monochrome.st`, `api.monochrome.tf`, `arran.monochrome.tf`, `triton.squid.wtf`, `wolf.qqdl.site`, `hifi.p1nkhamster.xyz`, `sc.monochrome.tf`, `tidal.kinoplus.online`, `maus/vogel/katze/hund.qqdl.site`).
