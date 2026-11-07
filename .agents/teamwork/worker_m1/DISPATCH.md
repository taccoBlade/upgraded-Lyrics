# Dispatch: Worker — Milestone 1 (Playback Engine & Architecture)

## Context & Objectives
You are the implementation Worker for Milestone 1 of VibeSync.
Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m1\
Original Request path: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Reference Plan path: C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_implementation_plan.md
Project specification: c:\Users\saumy\Downloads\IDEA03\PROJECT.md
Explorer 1 Handoff report: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_survey_1\handoff.md
Project root: c:\Users\saumy\Downloads\IDEA03

## Mandatory Integrity Warning
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Write Ownership (Exclusively Owned Files)
You own the following files:
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/app/page.tsx`
- `src/app/callback/page.tsx`
- `src/stores/usePlayerStore.ts`
- `src/stores/useSpotifyStore.ts`
- `src/lib/spotifyAuth.ts`
- `src/components/player/AudioController.tsx`
- `src/components/player/FloatingPlayerBar.tsx`
- `src/components/player/CommandBar.tsx`
- `src/components/player/SpotifySetupModal.tsx`
- `public/demo/apatheia.mp3` (or `.wav`)
- `public/demo/solaris.mp3` (or `.wav`)
- `public/demo/supernova.mp3` (or `.wav`)
- `public/demo/covers/neo-tokyo.svg`
- `public/demo/covers/solaris.svg`
- `public/demo/covers/supernova.svg`

## Detailed Implementation Tasks
1. **Public Demo Assets**:
   - Synthesize or generate standalone playable audio files (WAV or MP3 format) for the 3 demo tracks in `public/demo/` matching `demoTracks.ts`: `apatheia.mp3`, `solaris.mp3`, `supernova.mp3`.
   - Create aesthetic SVG vector covers in `public/demo/covers/`: `neo-tokyo.svg`, `solaris.svg`, `supernova.svg`. Ensure all `<img crossOrigin="anonymous">` can load them.
2. **App Shell**:
   - `src/app/globals.css`: Base Tailwind directives, dark theme styles (`bg-[#05050A] text-white`), clean scrollbars, smooth transitions.
   - `src/app/layout.tsx`: Root HTML layout with viewport, metadata, fonts, and dark mode class.
   - `src/app/page.tsx`: Main page mounting `AudioController`, `FloatingPlayerBar`, `CommandBar`, and `SpotifySetupModal` (with placeholder containers for lyrics and shader to be added in M2/M3).
3. **Zustand State Stores**:
   - `src/stores/usePlayerStore.ts`: Full playback state matching Explorer 1 specs (mode, track, isPlaying, currentTimeMs, durationMs, volume, isMuted, syncOffsetMs, isAutoplayBlocked, lyrics, activeLineIndex, seekTo, togglePlay, nextTrack, prevTrack, setSyncOffsetMs).
   - `src/stores/useSpotifyStore.ts`: Authentication state, clientId with localStorage persistence, accessToken, polling state (2500ms loop), active device detection, observer mode flag, executePlaybackCommand, playTrackUri.
4. **Spotify PKCE & Auth**:
   - `src/lib/spotifyAuth.ts`: In-browser Web Crypto PKCE (code verifier, code challenge), authorization URL with scopes, token exchange with `https://accounts.spotify.com/api/token`, refresh token handler.
   - `src/app/callback/page.tsx`: Callback exchange route handling `code` query param, saving tokens to localStorage, redirecting to `/`.
5. **Player Components**:
   - `src/components/player/AudioController.tsx`: HTML5 `<audio>` element with 60fps `requestAnimationFrame` sync loop. Catches `NotAllowedError` on `audio.play()` and sets `isAutoplayBlocked: true`.
   - `src/components/player/FloatingPlayerBar.tsx`: Glassmorphic bottom dock (`backdrop-blur-xl bg-black/40 border border-white/10`), track info, scrub progress bar with time display, play/pause, volume slider, sync offset pill (-500ms to +500ms), mode toggle.
   - `src/components/player/CommandBar.tsx`: Cmd+K / search modal for Spotify URL pasting and quick track switching.
   - `src/components/player/SpotifySetupModal.tsx`: In-app Client ID configuration with localStorage persistence and redirect URI copy button.

## Verification Requirements
You MUST run:
```bash
npm run build
```
Verify the build succeeds with 0 errors. Document the build command and test results in your handoff report:
`c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m1\handoff.md`.
Update `progress.md` with timestamps and notify orchestrator when done.


## 2026-11-06T19:41:28Z
Implement Milestone 1 (Playback Engine & Architecture) of VibeSync:
1. Synthesize playable audio loops and SVG cover artwork for the 3 demo tracks in public/demo/.
2. Implement app shell: src/app/globals.css, src/app/layout.tsx, src/app/page.tsx.
3. Implement Zustand stores: src/stores/usePlayerStore.ts and src/stores/useSpotifyStore.ts.
4. Implement Spotify PKCE auth: src/lib/spotifyAuth.ts and src/app/callback/page.tsx.
5. Implement player components: src/components/player/AudioController.tsx (with 60fps rAF loop and NotAllowedError catch), FloatingPlayerBar.tsx, CommandBar.tsx, SpotifySetupModal.tsx.
6. Verify npm run build succeeds cleanly with 0 errors.
Write report to c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m1\handoff.md and notify orchestrator when finished.
