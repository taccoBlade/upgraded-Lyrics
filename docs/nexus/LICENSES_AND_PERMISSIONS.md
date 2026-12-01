# NEXUS — Licenses, Authorization & Legal Compliance Registry

**Status**: `Verified` & `Implemented` (enforced via `src/engine/nexus/core/policy.ts`)

---

## 1. Zero-Proxy & Authorization Principles

GATEKEEP is free of advertisements and mandatory user subscriptions. Under this constraint:
1. **Strict Origin Authorization**: Only providers with explicit public API documentation, valid free-tier client keys or user-authenticated OAuth sessions, and permissive ToS may be enabled in production.
2. **Metadata != Streaming Rights**: Searching a song or fetching artwork/ISRC from MusicBrainz, iTunes Search, or Spotify Web API does NOT grant permission to stream audio from unverified third-party mirrors.
3. **Zero Server Audio Relay**: Audio bytes MUST flow directly between the authorized upstream media origin and the user's browser `<audio>` or authorized player SDK (never proxied through `/api/*` serverless routes).
4. **DRM & Anti-Bot Integrity**: NEXUS never circumvents Turnstile, Cloudflare anti-bot challenges, FairPlay, Widevine, or proprietary token mints.

---

## 2. Classification & Authorization Registry

### A. Active / Approved Without Additional Credentials
| Component / Source | Scope | License / Terms | Required Attribution / Attribution Duty | Status |
|---|---|---|---|---|
| **DemoProvider** (`src/engine/catalog/DemoProvider.ts`) | Bundled `/demo/` excerpts | Local repository bundled assets | Included local track metadata | `APPROVED` |
| **AudiusProvider** (`discoveryprovider.audius.co`) | Independent artist discovery + 320 kbps MP3 streaming | Audius API Terms (`app_name=GATEKEEPENGINE`); tracks carry uploader license tags (`CC`, `All Rights Reserved`) | Preserve artist/uploader attribution & external link; respect creator takedowns/rate limits | `APPROVED` |

### B. Existing Legacy Code Requiring Owner Review / Containment
| Component / Route | Current State in `main` | Legal / ToS Concern | NEXUS Phase I Action | Status |
|---|---|---|---|---|
| **MonochromeProvider & `HIFI_STREAMING_MIRRORS`** | Hardcoded `tracks.monochrome.st` + 8 mirror domains (`arran`, `qqdl.site`, `squid.wtf`, etc.) | Unauthorized third-party TIDAL/Apple Music scraping mirrors; origin-locked; all probed mirrors offline/erroring | **Circuit pre-quarantined (`UNAVAILABLE`)** in NEXUS runtime; legacy unit exports kept strictly for backwards test compatibility; user playlists preserved intact | `UNAVAILABLE` |
| **JioSaavn DES Fallback** (`/api/catalog/fallback-stream`, `jiosaavnFallback.ts`) | Hardcoded DES-ECB key `'38346591'` against undocumented `jiosaavn.com/api.php` | Undocumented reverse-engineered API (`acao=none`); no commercial/public developer agreement | Disabled in default NEXUS approved provider policy (`allowUnofficialFallbacks: false`) pending removal or authorized licensing | `RESEARCH_ONLY` (`Quarantined`) |
| **Unreleased Vault** (`/api/unreleased`, `artistgrid.cx`) | Scrapes Google Sheets/tracker links (`sc.monochrome.tf/_/restream`, `pillows.su`) | Unofficial leak aggregators; `sc.monochrome.tf` dead | Isolated behind existing feature drawer; zero promotion into NEXUS approved catalog | `RESEARCH_ONLY` |
| **Spotify User OAuth (`useSpotifyStore`)** | User PKCE login (observer/playback state) | Spotify Developer Terms: 2025/2026 Dev Mode strictly caps test users unless Extended Quota approved; SDK restricted to Premium accounts | Retained strictly as opt-in user-authenticated integration | `REQUIRES_AUTHORIZATION` |

### C. Awaiting Explicit Owner Approval Before Enabling
No adapter in this section may be activated automatically without explicit owner approval and required configuration:

1. **Jamendo API v3 (`audio` + `discovery`)** — `Awaiting authorization`: Requires owner-registered `NEXT_PUBLIC_JAMENDO_CLIENT_ID` (non-commercial Creative Commons scope only unless commercial Jamendo agreement purchased).
2. **MusicBrainz WS/2 + Cover Art Archive (`identity` + `artwork` only)** — `Awaiting authorization`: Free CC0 core metadata, **strict `<= 1 req/s`** client/server rate limit + descriptive `User-Agent` contact URI required; zero audio capability.
3. **YouTube Data API v3 + Official IFrame Player API (`discovery` + `visible_player`)** — `Awaiting authorization`: Requires Google Cloud project API key (`YOUTUBE_API_KEY`), strict quota management (10,000 units/day = 100 searches/day free), visible iframe UI compliance (cannot hide video pane), and explicit acceptance that Web Audio EQ / FFT / AudioContext crossfade are disabled (`permitsWebAudioPCM: false`) during YouTube playback.
4. **Navidrome / Jellyfin OpenSubsonic (`BYOS` personal server)** — `Awaiting authorization`: Zero GATEKEEP hosting or licensing burden; requires opt-in server URL + credential settings (with strict SSRF prevention and encrypted local storage) for users who operate personal music servers.
5. **Lyrics Providers (`LRCLIB`, `Kugou`, `Netease`, `lyrics.ovh` via existing `/api/lyrics`)** — `Verified Existing`: Left untouched per directive ("Do not introduce a second independent lyrics engine").

---

## 3. Privacy & Security Obligations

- No client-exposed provider secrets (`YOUTUBE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, etc. never prefixed with `NEXT_PUBLIC_` unless explicitly safe public OAuth client IDs).
- Diagnostics views (`src/app/api/nexus/diagnostics/route.ts` and owner settings panel) are restricted strictly to authenticated owner email `saumyaparekh937@gmail.com` and strip cookies, tokens, and PII.
