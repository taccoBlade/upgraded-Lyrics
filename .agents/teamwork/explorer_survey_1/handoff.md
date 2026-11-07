# Handoff Report: Survey of Requirement R1 (Dual-Mode Playback Engine & Architecture)

**Explorer**: Explorer 1  
**Date**: 2026-11-06T19:40:00Z  
**Target Milestone**: M1 (Architecture, App Scaffolding, Store & Dual-Mode Playback Engine)  
**Status**: Complete  

---

## 1. Observation

### 1.1 Existing Codebase & Environment Telemetry
- **Node.js & npm runtime**: Node.js `v26.5.0`, npm `11.17.0` (verified via `node -v; npm -v`).
- **Dependencies (`package.json`)**:
  - `next`: `15.1.7` (installed `15.5.29`)
  - `react` / `react-dom`: `19.0.0` (installed `19.3.1`)
  - `zustand`: `5.0.3` (installed `5.1.0`)
  - `framer-motion`: `12.4.7` (installed `12.43.0`)
  - `lucide-react`: `1.16.0` (installed `1.70.0`)
  - `html-to-image`: `1.11.11` (installed `1.11.13`)
  - `canvas-confetti`: `1.9.4`
  - `clsx`: `2.1.1`
  - `tailwind-merge`: `3.0.2` (installed `3.7.0`)
  - `tailwindcss`: `3.4.17` (installed `3.4.19`)
  - `typescript`: `5.7.3` (installed `5.9.3`)
- **TypeScript Configuration (`tsconfig.json`)**:
  - Strict mode enabled (`"strict": true`).
  - Path alias configured: `"@/*": ["./src/*"]`.
  - Target: `"ES2022"`, moduleResolution: `"bundler"`.
  - `npx tsc --noEmit` exited cleanly with code `0`.
- **Next.js & Styling Configuration**:
  - `next.config.mjs` configures remote image domains for Spotify (`i.scdn.co`, `mosaic.scdn.co`, `wrapped-images.spotifycdn.com`, `images.unsplash.com`).
  - `tailwind.config.ts` extends font families (`sans`, `mono`, `serif`, `display`), adds animations (`spin-slow`, `pulse-subtle`, `float`), and enables class-based dark mode (`darkMode: 'class'`).
  - `.env.example` defines `NEXT_PUBLIC_SPOTIFY_CLIENT_ID` and `NEXT_PUBLIC_REDIRECT_URI=http://localhost:3000/callback`.
- **Existing Files in `src/`**:
  - `src/data/demoTracks.ts`: Defines `DemoTrack` interface and `DEMO_TRACKS` array with 3 curated tracks:
    1. `demo-1`: "Apatheia (3 AM Drift)" by Kuro & The Ghost Circuit (theme: `neo-tokyo`, duration: 142000ms, palette: `['#05050A', '#0F172A', '#7C3AED', '#06B6D4']`, audio: `/demo/apatheia.mp3`, cover: `/demo/covers/neo-tokyo.svg`).
    2. `demo-2`: "Honey on the Tape" by Solaris Quintet (theme: `solaris-74`, duration: 158000ms, palette: `['#1A0F0D', '#C2410C', '#D97706', '#FDBA74']`, audio: `/demo/solaris.mp3`, cover: `/demo/covers/solaris.svg`).
    3. `demo-3`: "Collapsed Universe" by AURA 00 (theme: `supernova-zero`, duration: 135000ms, palette: `['#0F1117', '#4338CA', '#D946EF', '#84CC16']`, audio: `/demo/supernova.mp3`, cover: `/demo/covers/supernova.svg`).
  - `src/lib/lrclib.ts`: Fully implemented LRCLIB parser handling `[mm:ss.xx]` and `[mm:ss.xxx]` timestamps, metadata tag stripping, and ascending sort, plus `fetchLyricsFromLrclib()`.
  - `src/lib/utils.ts`: Contains `cn()` (clsx + twMerge), `formatTime(ms)`, and `hexToRgb(hex)`.

### 1.2 Missing Files & Current Gaps
- **Build status (`npm run build`)**: Exited with code 1:
  ```
  [Error: > Couldn't find any `pages` or `app` directory. Please create one under the project root]
  ```
- **Missing App Router Structure**:
  - `src/app/layout.tsx` (Root HTML shell, fonts, providers)
  - `src/app/page.tsx` (Main visualizer page, viewport mounting)
  - `src/app/globals.css` (Tailwind directives, base typography, scrollbar styling)
  - `src/app/callback/page.tsx` (Spotify OAuth 2.0 PKCE token exchange route)
- **Missing State Management**:
  - `src/stores/usePlayerStore.ts` (Unified playback state, mode toggle, 60fps time, lyrics alignment, manual offset)
  - `src/stores/useSpotifyStore.ts` (Spotify authentication state, active devices, polling loop, observer vs active control)
- **Missing Player Components**:
  - `src/components/player/AudioController.tsx` (Hidden HTML5 `<audio>` element with 60fps rAF loop, autoplay error handling)
  - `src/components/player/FloatingPlayerBar.tsx` (Glassmorphic floating control bar, scrub slider, track info, mode switcher, play/pause, seek offset pill)
  - `src/components/player/CommandBar.tsx` (Cmd+K / Ctrl+K modal for Spotify URL pasting, demo track jumping, and mode switching)
  - `src/components/player/SpotifySetupModal.tsx` (In-app Client ID configuration with localStorage persistence and redirect URI copy button)
- **Missing Audio & Visual Demo Assets**:
  - Directory `/public/demo/` does not exist.
  - Audio files `/public/demo/apatheia.mp3` (or `.wav`), `/public/demo/solaris.mp3`, `/public/demo/supernova.mp3` are not present.
  - Cover vector art `/public/demo/covers/neo-tokyo.svg`, `/public/demo/covers/solaris.svg`, `/public/demo/covers/supernova.svg` are not present.

---

## 2. Logic Chain

### 2.1 Decoupling High-Frequency 60fps Loop from Heavy React Rerenders
- **Observation**: Requirement R1 mandates a 60fps `requestAnimationFrame` sync loop. If `currentTimeMs` triggers full React component tree re-renders at 60Hz, heavy components (lyrics list, shader quad, SVG renders) will suffer frame drops.
- **Deduction**:
  1. Zustand store should manage `currentTimeMs` and compute `activeLineIndex` via binary search (`findActiveLyricIndex`).
  2. Components that only care about the active line (like `KineticLyrics`) must subscribe strictly to `state.activeLineIndex` (using Zustand selective subscription `usePlayerStore(state => state.activeLineIndex)`), preventing re-renders except when the line index actually increments.
  3. Progress bars or scrub heads can subscribe directly to `state.currentTimeMs` or use a ref-driven animation frame loop for GPU-accelerated CSS transforms.
  4. In Demo Mode, the rAF loop samples `audio.currentTime * 1000 + syncOffsetMs` on each frame, bypassing the coarse 250ms HTML5 `timeupdate` event.
  5. In Spotify Mode, the rAF loop calculates:
     $$\text{interpolatedTimeMs} = \text{spotifyProgressMs} + (\text{performance.now()} - \text{pollTimestamp}) + \text{syncOffsetMs}$$
     clamped to $[0, \text{durationMs}]$. When paused, it freezes progress at $\text{spotifyProgressMs} + \text{syncOffsetMs}$.

### 2.2 Autoplay Resilience Pattern
- **Observation**: Modern browsers (Chrome, Edge, Safari) reject unprompted `audio.play()` with `NotAllowedError: play() failed because the user didn't interact with the document first`.
- **Deduction**:
  1. Wrap `audio.play()` in a `try/catch` block.
  2. If error name is `'NotAllowedError'`, set `isAutoplayBlocked: true` in `usePlayerStore`.
  3. Render a non-intrusive floating pill at the top of the viewport: `"Click to Unmute / Play Audio"`.
  4. On user click anywhere on this pill or the viewport, invoke `audio.play()` and clear `isAutoplayBlocked: false`.

### 2.3 Spotify PKCE Live Sync Architecture (Passive Observer vs Active Control)
- **Observation**: Users can have either Free Spotify accounts (which cannot receive Web API remote playback commands like `/v1/me/player/play`) or Premium accounts with active/inactive devices. Additionally, users often run the app without setting up server-side environment variables.
- **Deduction**:
  1. **Client ID resolution order**:
     `localStorage.getItem('vibesync_spotify_client_id')` $\rightarrow$ `process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID` $\rightarrow$ Empty (triggers setup modal).
  2. **Zero-backend PKCE Flow**:
     Uses Web Crypto API (`window.crypto.subtle.digest('SHA-256')` and `getRandomValues`) to generate code verifier and code challenge completely in the browser. Stored in `localStorage` under `spotify_code_verifier`.
  3. **Callback Handler (`src/app/callback/page.tsx`)**:
     Extracts `code` from URL search parameters, POSTs directly to `https://accounts.spotify.com/api/token` with `grant_type=authorization_code`, stores `access_token`, `refresh_token`, and calculated expiry in `localStorage`, then redirects back to root `/`.
  4. **Polling Engine**:
     Polls `GET https://api.spotify.com/v1/me/player/currently-playing` every 2500ms.
     - If response is `204 No Content` or `item === null`: `hasActiveDevice = false`. Render Wake-Up Overlay ("No active Spotify playback detected. Open Spotify on any device or paste a URL").
     - If response is `200 OK`: `hasActiveDevice = true`. If track ID changed, automatically query `fetchLyricsFromLrclib(title, artist, duration)` and extract album art palette.
  5. **Free vs Premium Branching**:
     Remote playback commands (`PUT /v1/me/player/play`, `seek`, `next`, `pause`) are attempted when user clicks controls. If Spotify returns `403 Forbidden` (`PREMIUM_REQUIRED`), gracefully toast/notify: *"Passive Observer Mode active — playback controlled from your Spotify app, lyrics live-synced here."*
  6. **Command Bar URL Paste**:
     Parses `spotify.com/track/{id}` or `spotify:track:{id}`. If active Spotify device exists, plays it directly; if passive or unauthenticated, fetches track metadata from Spotify and synced lyrics from LRCLIB.

### 2.4 Standalone Demo Audio & Visual Asset Generation
- **Observation**: Missing audio files in `/public/demo/` would cause `<audio>` load errors and visualizer lockups in Zero-Config Demo Mode.
- **Deduction**:
  1. For the 3 demo tracks, synthesize rich, harmonic ambient audio files (RIFF PCM WAV formatted or MP3) with melodic chord progressions, bass, and pads corresponding to the mood of each track.
  2. Place files in `/public/demo/apatheia.mp3` (or `.wav`), `/public/demo/solaris.mp3`, `/public/demo/supernova.mp3`.
  3. Create matching high-fidelity SVG cover art in `/public/demo/covers/neo-tokyo.svg`, `solaris.svg`, `supernova.svg`.
  4. Ensure all `<img crossOrigin="anonymous">` attributes are set as mandated by `.antigravity/rules.md`.

---

## 3. Detailed Specifications for Milestone 1 Implementation

### 3.1 Store Contracts & State Models

#### `src/stores/usePlayerStore.ts`
```typescript
import { create } from 'zustand';
import { DemoTrack, DEMO_TRACKS } from '@/data/demoTracks';
import { LyricLine } from '@/lib/lrclib';

export type PlaybackMode = 'demo' | 'spotify';

export interface CurrentTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  durationMs: number;
  palette: [string, string, string, string];
  vibeTag?: string;
  storyQuote?: string;
}

interface PlayerState {
  mode: PlaybackMode;
  isPlaying: boolean;
  currentTimeMs: number;
  durationMs: number;
  volume: number;
  isMuted: boolean;
  syncOffsetMs: number; // Range: -500 to +500
  isAutoplayBlocked: boolean;
  
  // Track & Lyrics
  currentTrack: CurrentTrack;
  demoTrackIndex: number;
  lyrics: LyricLine[];
  activeLineIndex: number;
  
  // Actions
  setMode: (mode: PlaybackMode) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setCurrentTimeMs: (ms: number) => void;
  setDurationMs: (ms: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  setSyncOffsetMs: (offset: number) => void;
  setIsAutoplayBlocked: (blocked: boolean) => void;
  setTrack: (track: CurrentTrack) => void;
  setLyrics: (lyrics: LyricLine[]) => void;
  selectDemoTrack: (index: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (timeMs: number) => void;
}
```

#### `src/stores/useSpotifyStore.ts`
```typescript
export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  volumePercent: number;
}

interface SpotifyState {
  clientId: string;
  accessToken: string | null;
  refreshToken: string | null;
  tokenExpiry: number | null;
  isAuthenticated: boolean;
  isPolling: boolean;
  hasActiveDevice: boolean;
  currentDevice: SpotifyDevice | null;
  isPremium: boolean;
  
  // Actions
  initAuth: () => void;
  saveClientId: (id: string) => void;
  setTokens: (accessToken: string, refreshToken: string, expiresIn: number) => void;
  logout: () => void;
  startPolling: () => void;
  stopPolling: () => void;
  executePlaybackCommand: (action: 'play' | 'pause' | 'next' | 'previous' | 'seek', param?: any) => Promise<boolean>;
  playTrackUri: (spotifyUri: string) => Promise<boolean>;
}
```

### 3.2 Spotify PKCE Utilities (`src/lib/spotifyAuth.ts`)
- `getStoredClientId()`: Priority check `localStorage` $\rightarrow$ `NEXT_PUBLIC_SPOTIFY_CLIENT_ID`.
- `setStoredClientId(clientId: string)`: Writes to `localStorage.setItem('vibesync_spotify_client_id', clientId)`.
- `generateCodeVerifier(length = 64)`: Cryptographic random bytes mapped to `[A-Za-z0-9-._~]`.
- `generateCodeChallenge(verifier: string)`: SHA-256 digest encoded to Base64URL (no padding).
- `initiateSpotifyLogin(clientId?: string)`: Generates state & verifier, builds URL with scopes `user-read-currently-playing user-read-playback-state user-modify-playback-state`, redirects window.
- `exchangeCodeForTokens(code: string)`: POST to `https://accounts.spotify.com/api/token`.
- `refreshSpotifyToken()`: Uses refresh token to retrieve fresh access token without user interaction.

### 3.3 Components Needed for R1
1. **`src/components/player/AudioController.tsx`**:
   - Houses `<audio ref={audioRef} />` for demo mode.
   - Sets up the 60fps `requestAnimationFrame` loop.
   - Listens to `play`, `pause`, `timeupdate`, `ended` (auto-advances track), `error`.
   - Handles `NotAllowedError` with `setIsAutoplayBlocked(true)`.
2. **`src/components/player/FloatingPlayerBar.tsx`**:
   - Floating glassmorphic dock (`backdrop-blur-xl bg-black/40 border border-white/10`).
   - Track thumbnail, title, artist, theme badge.
   - Progress bar with scrub handle and time display (`formatTime(currentTimeMs)` / `formatTime(durationMs)`).
   - Play/Pause, Next, Previous buttons.
   - Sync offset adjuster pill: `-500ms` to `+500ms` with `-50ms` / `+50ms` stepper buttons and reset to `0ms`.
   - Mode switcher pill (Demo vs Spotify).
   - Volume slider with mute toggle.
   - Shortcut badges (`Space` to play/pause, `K` for command bar, `S` for study HUD).
3. **`src/components/player/CommandBar.tsx`**:
   - Triggered via `Cmd+K` / `Ctrl+K` or search button.
   - Input for Spotify URLs (`https://open.spotify.com/track/...`).
   - Quick jump list for Demo tracks (Apatheia, Honey on the Tape, Collapsed Universe).
   - Direct button to open Spotify Client ID configuration.
4. **`src/components/player/SpotifySetupModal.tsx`**:
   - Client ID input form with persistence to `localStorage`.
   - 1-click "Copy Redirect URI" (`window.location.origin + '/callback'`).
   - Step-by-step instructions with direct link to Spotify Developer Dashboard.
   - "Connect Spotify" button or "Disconnect" if currently logged in.

---

## 4. Caveats & Assumptions

1. **Spotify Web API Rate Limits**:
   - Polling interval is set to 2500ms as required by the specification. This stays well within Spotify's rate limits (~10 requests per second per user). Local 60fps rAF interpolation bridges the gap smoothly.
2. **Spotify Free Accounts**:
   - Web API endpoints for playback control (`PUT /v1/me/player/play`, etc.) are restricted by Spotify to Premium users. For Free users, VibeSync functions as a 100% functional "Passive Observer": it reads `/currently-playing`, pulls synced lyrics from LRCLIB, and animates lyrics and WebGL shaders synchronously at 60fps.
3. **Audio File Formats**:
   - Demo tracks specify `.mp3` extension in `demoTracks.ts`. For generated audio assets in `/public/demo/`, synthesized WAV or MP3 files should be placed and verified to play across all desktop browsers.

---

## 5. Conclusion & Actionable Next Steps

The repository has all foundational dependencies installed (`next@15.5.29`, `react@19.3.1`, `zustand@5.1.0`, `framer-motion@12.43.0`, `tailwindcss@3.4.19`, `typescript@5.9.3`). The base files `demoTracks.ts`, `lrclib.ts`, and `utils.ts` compile with zero TypeScript errors.

To implement Milestone 1:
1. **Asset Generation**: Create `/public/demo/` with 3 playable audio files (`apatheia.mp3`, `solaris.mp3`, `supernova.mp3`) and 3 aesthetic SVG covers (`neo-tokyo.svg`, `solaris.svg`, `supernova.svg`).
2. **App Shell**: Create `src/app/globals.css`, `src/app/layout.tsx`, and `src/app/page.tsx`.
3. **Stores**: Implement `src/stores/usePlayerStore.ts` and `src/stores/useSpotifyStore.ts`.
4. **Auth**: Implement `src/lib/spotifyAuth.ts` and `src/app/callback/page.tsx`.
5. **Player UI**: Implement `AudioController.tsx`, `FloatingPlayerBar.tsx`, `CommandBar.tsx`, and `SpotifySetupModal.tsx`.
6. **Verify**: Ensure `npm run build` succeeds cleanly.

---

## 6. Verification Method

To independently verify Requirement R1 once implemented:
1. **Build Verification**:
   ```bash
   npm run build
   ```
   Must succeed with zero TypeScript or Next.js build errors.
2. **Demo Playback & Sync Loop Verification**:
   - Open browser at `http://localhost:3000`.
   - Verify Track 1 ("Apatheia") loads automatically.
   - Click Play; verify audio plays and timer increments smoothly at 60fps.
   - Adjust Sync Offset to `+200ms` and `-200ms`; verify offset affects timestamp alignment.
   - Click Next track; verify "Honey on the Tape" plays and cover art updates.
3. **Spotify OAuth Verification**:
   - Open Spotify Setup Modal (`Cmd+K` $\rightarrow$ Spotify Settings).
   - Verify Client ID is saved to `localStorage.getItem('vibesync_spotify_client_id')`.
   - Verify redirect URI matches `http://localhost:3000/callback`.
