# GATEKEEP. FLOW — Source Capability Matrix (Phase 0 & Current Runtime)

**Active Branch**: `feature/flow-engine`  
**Prerequisite Gate**: `SeekTransactionController` + `AudioController` single clock authority (`f90_precise_playback_seeking.test.mjs` — passing).

## Provider Capability Matrix

| Provider | Tier | Ordinary Playback | Dual-Deck Crossfade | Byte-Range Seek (`206`) | CORS / Web Audio PCM | Rate Control | Notes & Evidence |
|---|---|---|---|---|---|---|---|
| **Demo** (`/demo/*.mp3`) | **T2 / T3** | VERIFIED | VERIFIED (Web Audio Gain) | VERIFIED (Same-origin `206`) | VERIFIED (`crossOrigin="anonymous"`) | VERIFIED (`preservesPitch`) | Bundled local MP3 assets; full `SoundCore` 10-band EQ & FFT. |
| **Drive Vault** (`/api/vault/stream/[id]`) | **T2 / T3** | VERIFIED | VERIFIED (Web Audio Gain) | VERIFIED (Proxies `Range` -> `206`) | VERIFIED (Same-origin auth) | VERIFIED (`preservesPitch`) | Authenticated Google Drive stream via `/api/vault/stream/[trackId]`. |
| **JioSaavn Direct AAC Fallback** (`aac.saavncdn.com`) | **T2** | VERIFIED | VERIFIED (Web Audio Gain) | VERIFIED (`Range` AAC MP4) | VERIFIED (`crossOrigin="anonymous"`) | VERIFIED (`preservesPitch`) | Direct studio AAC resolved via `/api/catalog/fallback-stream`; full CORS & `probeTrackAudioCues`. |
| **YouTube Music Segmented Audio** (`/api/music/stream`) | **T1 / T2** | VERIFIED (Local/Cookie Auth) | VERIFIED (`audio`/HLS deck) | VERIFIED (Proxy `MAX_CHUNK` 512KB) | VERIFIED (Same-origin proxy) | VERIFIED (`preservesPitch`) | Returns `502`/`404` on some serverless environments; falls back cleanly to `yt-embed` or `fallback-stream`. |
| **YouTube IFrame Fallback** (`yt-embed`) | **T0 / T1** | VERIFIED | LIMITED (Volume Duck Only) | IFrame API seek | BLOCKED (Cross-origin IFrame) | N/A | Zero Web Audio PCM access; `clean_sequenced_cut` or scalar volume envelope only; no fake MIR descriptors. |
| **Monochrome** (`tracks.monochrome.st`) | **T0 / Legacy** | VERIFIED | BLOCKED without CORS / Verified `fallback-stream` | VERIFIED (`206 Accept-Ranges: bytes`) | CONDITIONAL (`nativeAudio` fallback on `CORS_RESTRICTION`) | NOT TESTED | Downgrades non-CORS targets to `clean_sequenced_cut`; promotes via JioSaavn fallback when permitted. |
| **Audius** (`discoveryprovider.audius.co`) | **T1 / T2** | VERIFIED | VERIFIED (CORS `*`) | FAILED (`200` without `Content-Range`) | VERIFIED (`supportsDirectCORS: true`) | NOT TESTED | Unbuffered distant forward seeks clamp to `seekable.end(0)`. |
| **Jamendo** | **T0 / Pending** | NOT TESTED | BLOCKED | NOT TESTED | NOT TESTED | NOT TESTED | Requires `JAMENDO_CLIENT_ID` configuration; disabled by default. |
| **Spotify** (SDK / Observer) | **T0** | VERIFIED (External / SDK) | BLOCKED | SDK API only | BLOCKED (DRM / EME) | BLOCKED | No PCM access; standard play/pause/seek/skip via Spotify API. |

## Safety Rules Derived from Matrix

1. **Never attach non-CORS / sandboxed streams to `MediaElementAudioSourceNode`**: `SoundCore` routes non-CORS streams to `nativeAudio`; `FlowPlanner` / `DualDeckEngine` downgrade non-PCM transitions to `clean_sequenced_cut` (or scalar ducking when `yt-embed`).
2. **Never fake audio descriptors from metadata when PCM is unavailable**: Mark unavailable MIR estimates `unknown` (`confidence: 0`) rather than synthetic zeros.
3. **Respect `seekable` bounds on progressive (`200`) streams**: `clampSeekSeconds` in `SeekTransactionController` clamps forward seeks to `seekable.end(0)`.
4. **Service Worker (`public/sw.js`)**: Verified bypass for `Range` requests and cross-origin URLs.
