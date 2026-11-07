# Milestone 1 Independent Review & Adversarial Challenge Report

**Reviewer**: Reviewer 2 (`reviewer_m1_2`)  
**Target Milestone**: Milestone 1 (Playback Engine & Architecture)  
**Verdict**: **APPROVE**  
**Date**: 2026-11-06T19:58:00Z  

---

## 1. Observation

### 1.1 Verbatim Commands and Build Verification
1. **TypeScript Typecheck (`npx tsc --noEmit`)**:
   ```
   Command: npx tsc --noEmit
   Exit Code: 0
   Output: (zero type errors)
   ```
2. **Production Build (`npm run build`)**:
   ```
   > vibesync@1.0.0 build
   > next build

      ▲ Next.js 15.5.29

      Creating an optimized production build ...
    ✓ Compiled successfully in 2.4s
      Linting and checking validity of types ...
      Collecting page data ...
      Generating static pages (0/5) ...
      Generating static pages (1/5) 
      Generating static pages (2/5) 
      Generating static pages (3/5) 
    ✓ Generating static pages (5/5)
      Finalizing page optimization ...
      Collecting build traces ...

   Route (app)                                 Size  First Load JS
   ┌ ○ /                                    10.6 kB         118 kB
   ├ ○ /_not-found                            994 B         104 kB
   └ ○ /callback                             3.2 kB         111 kB
   + First Load JS shared by all             103 kB
     ├ chunks/255-73938ce8a8eac1ad.js       46.6 kB
     ├ chunks/4bd1b696-c023c6e3521b1417.js  54.2 kB
     └ other shared chunks (total)          1.96 kB

   ○  (Static)  prerendered as static content
   Exit Code: 0
   ```

### 1.2 Inspection of Implemented Components and Assets
- **Demo Assets in `public/demo/`**:
  - `public/demo/apatheia.mp3` & `apatheia.wav` (12,524,444 bytes, 142s stereo audio)
  - `public/demo/solaris.mp3` & `solaris.wav` (13,935,644 bytes, 158s stereo audio)
  - `public/demo/supernova.mp3` & `supernova.wav` (11,907,044 bytes, 135s stereo audio)
  - `public/demo/covers/neo-tokyo.svg` (4,414 bytes)
  - `public/demo/covers/solaris.svg` (3,959 bytes)
  - `public/demo/covers/supernova.svg` (3,970 bytes)
  - Verified genuine procedural audio synthesizer in `scripts/generate_demo_audio.js` with harmonic overtones, FM pads, and chord progressions matching track themes.
- **`src/stores/usePlayerStore.ts`**:
  - `findActiveLineIndex` (`lines 21–40`): O(log N) binary search returning highest line index with `timeMs <= effectiveTimeMs`.
  - State fields: `mode`, `isPlaying`, `currentTimeMs`, `durationMs`, `volume`, `isMuted`, `syncOffsetMs` (-500 to +500ms), `isAutoplayBlocked`, `seekTarget`, `currentTrack`, `demoTrackIndex`, `lyrics`, `activeLineIndex`.
  - Actions: `setMode`, `setIsPlaying`, `togglePlay`, `setCurrentTimeMs`, `setDurationMs`, `setVolume`, `toggleMute`, `setSyncOffsetMs`, `setIsAutoplayBlocked`, `setTrack`, `setLyrics`, `selectDemoTrack`, `nextTrack`, `prevTrack`, `seekTo`, `clearSeekTarget`.
- **`src/components/player/AudioController.tsx`**:
  - 60fps rAF Loop (`lines 95–126`): `syncLoop` calls `usePlayerStore.getState().setCurrentTimeMs(timeMs)` in Demo mode and applies linear elapsed-time interpolation in Spotify observer mode.
  - Autoplay Resilience (`lines 54–67, 76–89, 158–168`): Catches `NotAllowedError` on `audio.play()`, activates `isAutoplayBlocked`, and renders a floating unmute pill with click-to-play recovery.
- **`src/lib/spotifyAuth.ts`**:
  - PKCE Code Verifier (`lines 33–46`): 64-char cryptographically random string via `window.crypto.getRandomValues`.
  - PKCE Code Challenge (`lines 48–58`): SHA-256 digest via `window.crypto.subtle.digest('SHA-256', ...)` base64url-encoded.
  - Token Exchange & Refresh (`lines 95–183`): Authorization code exchange directly with `https://accounts.spotify.com/api/token` using public PKCE parameters (zero client secrets).
- **`src/stores/useSpotifyStore.ts`**:
  - Polling Engine (`lines 115–226`): 2500ms `setInterval` fetching `/v1/me/player/currently-playing`, proactive token refresh (60s prior to expiry), and fallback to passive observer mode on 403 status.
- **`src/components/player/FloatingPlayerBar.tsx`**:
  - Glassmorphic bottom dock with scrub bar, live time counter, track metadata, play/pause, volume slider, mode toggle, and sync offset popover (-50ms/+50ms steppers with 0ms reset).
- **`src/app/callback/page.tsx`**:
  - Wrapped in `<Suspense>` boundary to ensure clean Next.js 15 App Router static pre-rendering, extracts authorization code, exchanges tokens, and redirects to `/`.

---

## 2. Logic Chain

1. **Downstream Contract Conformance (M1 ↔ M2, M3, M4, M5)**:
   - *Observation*: `PROJECT.md` specifies required interfaces for M2 (Kinetic Lyrics), M3 (Ambient Shader), M4 (Story Flex), and M5 (Study HUD).
   - *Reasoning*:
     - **M1 ↔ M2**: `currentTimeMs`, `syncOffsetMs`, `lyrics`, `activeLineIndex`, `seekTo`, `setSyncOffsetMs` are all implemented and reactive in `usePlayerStore`. `findActiveLineIndex` applies `currentTimeMs + syncOffsetMs` and only updates `activeLineIndex` on index boundary changes.
     - **M1 ↔ M3**: `currentTrack.palette` is a strictly typed 4-tuple `[string, string, string, string]` on every track in `demoTracks.ts` and in `currentTrack`. Subscribing to `state.currentTrack.palette` works directly.
     - **M1 ↔ M4**: `CurrentTrack` contains `title`, `artist`, `album`, `albumArt`, `vibeTag`, `storyQuote`, `palette`, satisfying card layout props.
     - **M1 ↔ M5**: `usePlayerStore` exposes `isPlaying`, `togglePlay`, `currentTimeMs`, and `HomePage` binds Space keyboard shortcut without conflict.
2. **High-Frequency Synchronization Architecture**:
   - *Observation*: 60fps rAF loop in `AudioController.tsx` calls `playerState.setCurrentTimeMs(timeMs)`.
   - *Reasoning*: `HomePage` does NOT subscribe to `currentTimeMs`; it only subscribes to `activeLineIndex` (which changes every few seconds). Only `FloatingPlayerBar` subscribes to `currentTimeMs` to advance its scrub bar and time display. This decouples the 60fps tick from heavy DOM visualizer trees, avoiding unnecessary React re-renders.
3. **Autoplay Policy Handling**:
   - *Observation*: Browsers block unprompted audio autoplay with `NotAllowedError`.
   - *Reasoning*: In `AudioController.tsx`, `audio.play().catch(err => { if (err.name === 'NotAllowedError') setIsAutoplayBlocked(true); })` cleanly catches the policy error and surfaces a high-contrast floating button. Clicking it executes `audio.play()` from a genuine user gesture, satisfying browser security policies and resuming playback.
4. **Spotify PKCE Security Architecture**:
   - *Observation*: Client-side SPA needs OAuth without exposing backend secrets.
   - *Reasoning*: `spotifyAuth.ts` generates a 64-character unreserved code verifier and computes its SHA-256 digest using native `window.crypto.subtle`. The authorization request uses `code_challenge_method: 'S256'`. The token exchange passes `code_verifier` directly to Spotify's `/api/token` endpoint without client secrets. All tokens are persisted in `localStorage`.
5. **Zero Integrity Violations**:
   - *Observation*: No fake implementations, no hardcoded test mocks, and no dummy audio files.
   - *Reasoning*: The demo audio files are genuine full-duration synthesized stereo audio files generated via procedural synthesis; the stores handle real state transitions; and `npm run build` and `npx tsc --noEmit` pass with zero warnings or errors.

---

## 3. Adversarial Challenges & Findings

### Challenge 1: State Parameter CSRF Validation in OAuth Callback [Minor / Informational]
- **Scenario**: `src/lib/spotifyAuth.ts` generates a random 16-character `state` parameter and stores it in `localStorage.setItem('spotify_auth_state', state)`. It sends `state` in the authorization request to Spotify.
- **Finding**: In `src/app/callback/page.tsx`, `searchParams.get('code')` is read and exchanged for tokens without comparing `searchParams.get('state')` against the stored `spotify_auth_state`.
- **Blast Radius**: Low. In PKCE flows, the authorization code can only be exchanged by the party that possesses the original `code_verifier` (stored in the victim's `localStorage`). Thus, code injection by an attacker is inherently blocked by the token endpoint.
- **Recommendation**: In a future enhancement or M6 hardening, add `const state = searchParams.get('state'); if (state !== localStorage.getItem('spotify_auth_state')) throw new Error('State mismatch')` for defense-in-depth CSRF verification.

### Challenge 2: LRC Multi-Timestamp Lines Support [Pre-planned for M2]
- **Scenario**: An LRC file contains repeated lines with multiple timestamps on a single line (e.g., `[01:10.00][02:20.00]Chorus line`).
- **Finding**: `src/lib/lrclib.ts` currently uses a single regex `^\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\](.*)$`, which matches the first timestamp and treats the second as lyric text.
- **Blast Radius**: Zero for M1. As documented in `PROJECT.md` (Feature 11), multi-timestamp line expansion is explicitly scheduled for Milestone 2 (`M2: LRC Synced Lyrics & Kinetic Viewport`). The M1 parser fully satisfies all M1 requirements and all demo tracks.
- **Recommendation**: Implement regex splitting/expansion when implementing Feature 11 in Milestone 2.

---

## 4. Verified Claims

| # | Claim | Verification Method | Result |
|---|-------|---------------------|--------|
| 1 | `npm run build` succeeds with zero errors | Executed `npm run build` twice | **PASS** (5/5 static routes compiled in 2.4s) |
| 2 | `npx tsc --noEmit` clean compile | Executed `npx tsc --noEmit` | **PASS** (Exit code 0, 0 errors) |
| 3 | Demo audio assets exist and are standalone | Inspected `public/demo/` (3 MP3s + 3 WAVs, 11-13MB each) | **PASS** (Real stereo audio files) |
| 4 | SVG cover artwork renders | Inspected `public/demo/covers/*.svg` | **PASS** (3 aesthetic 800x800 SVGs) |
| 5 | M1 ↔ M2 interface contracts in store | Verified `currentTimeMs`, `syncOffsetMs`, `lyrics`, `activeLineIndex`, `seekTo` in `usePlayerStore.ts` | **PASS** |
| 6 | M1 ↔ M3 palette contract in store | Verified 4-tuple hex `palette` in `CurrentTrack` and `demoTracks.ts` | **PASS** |
| 7 | 60fps rAF loop operational | Inspected `AudioController.tsx` lines 95–126 | **PASS** |
| 8 | Autoplay resilience with `NotAllowedError` | Inspected `AudioController.tsx` lines 61, 83, 158–168 | **PASS** |
| 9 | PKCE Web Crypto SHA-256 implementation | Inspected `spotifyAuth.ts` lines 33–58 | **PASS** |
| 10 | Next.js 15 App Router structure | Inspected `layout.tsx`, `page.tsx`, `globals.css`, `callback/page.tsx` | **PASS** |

---

## 5. Conclusion

Milestone 1 (Playback Engine & Architecture) is thoroughly implemented, architecturally sound, verified via production build and type checking, and provides complete interface conformance for downstream Milestones M2 through M5.

**Verdict**: **APPROVE**

---

## 6. Verification Method

To independently reproduce this verification:
1. Run TypeScript check:
   ```bash
   npx tsc --noEmit
   ```
   *Expected: Exit code 0.*
2. Run production build:
   ```bash
   npm run build
   ```
   *Expected: Exit code 0, 5/5 static pages generated.*
3. Verify demo assets:
   ```bash
   ls -la public/demo public/demo/covers
   ```
   *Expected: 3 MP3 files (~12-14MB), 3 WAV files (~12-14MB), 3 SVG files in covers/.*
