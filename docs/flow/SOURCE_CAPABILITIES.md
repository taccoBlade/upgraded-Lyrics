# GATEKEEP. FLOW — Source Capability Matrix (Phase 0)

**Branch**: `feature/flow-engine` (branched from `fix/precise-playback-seeking` `383c6a0`)  
**Prerequisite Gate**: `SeekTransactionController` + `AudioController` single clock authority (`f90_precise_playback_seeking.test.mjs` — 8/8 passing in mock harness).

## Provider Capability Matrix

| Provider | Tier | Ordinary Playback | Dual-Deck Crossfade | Byte-Range Seek (`206`) | CORS / Web Audio PCM | Rate Control | Notes & Evidence |
|---|---|---|---|---|---|---|---|
| **Demo** (`/demo/*.mp3`) | **T2 / T3** | VERIFIED | VERIFIED (Web Audio Gain) | VERIFIED (Same-origin `206`) | VERIFIED (`crossOrigin="anonymous"`) | VERIFIED (`preservesPitch`) | Bundled local MP3 assets; full `SoundCore` 10-band EQ & FFT. |
| **Drive Vault** (`/api/vault/stream/[id]`) | **T2 / T3** | VERIFIED | VERIFIED (Web Audio Gain) | VERIFIED (Proxies `Range` -> `206`) | VERIFIED (Same-origin auth) | VERIFIED (`preservesPitch`) | Authenticated Google Drive stream via `/api/vault/stream/[trackId]`. |
| **Monochrome** (`tracks.monochrome.st`) | **T0** | VERIFIED | BLOCKED (Web Audio) / T0 Cut | VERIFIED (`206 Accept-Ranges: bytes`) | BLOCKED (`CORS_RESTRICTION` -> `nativeAudio`) | NOT TESTED | Live probe `2026-12-04`: `206` on `Range: bytes=0-1023`, but `SoundCore` routes to unattached `nativeAudio` to avoid Web Audio zeroing. Must use `clean_sequenced_cut` or `clean_sequenced_gapless` (no Web Audio crossfade). |
| **Audius** (`discoveryprovider.audius.co`) | **T1 / T2** | VERIFIED | VERIFIED (CORS `*`) | FAILED (`200` without `Content-Range`) | VERIFIED (`supportsDirectCORS: true`) | NOT TESTED | Unbuffered distant forward seeks clamp to `seekable.end(0)`. |
| **Jamendo** | **T0 / Pending** | NOT TESTED | BLOCKED | NOT TESTED | NOT TESTED | NOT TESTED | Requires `JAMENDO_CLIENT_ID` configuration; disabled by default. |
| **Spotify** (SDK / Observer) | **T0** | VERIFIED (External / SDK) | BLOCKED | SDK API only | BLOCKED (DRM / EME) | BLOCKED | No PCM access; standard play/pause/seek/skip via Spotify API. |

## Safety Rules Derived from Matrix

1. **Never attach non-CORS streams (`tracks.monochrome.st`) to `MediaElementAudioSourceNode`**: `SoundCore` routes them to `nativeAudio`; `FlowPlanner` / `DualDeckEngine` must downgrade transitions involving any non-PCM source to `clean_sequenced_cut` (or `clean_sequenced_gapless` where supported).
2. **Respect `seekable` bounds on progressive (`200`) streams**: `clampSeekSeconds` in `SeekTransactionController` clamps forward seeks to `seekable.end(0)` when full duration is not range-seekable.
3. **Service Worker (`public/sw.js`)**: Verified lines 21–28 bypass `Range` requests and cross-origin URLs without interference.
