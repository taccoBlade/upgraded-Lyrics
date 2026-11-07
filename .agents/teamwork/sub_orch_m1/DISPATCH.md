# Dispatch: Milestone 1 — Playback Engine & Architecture

## Context & Objectives
You are the Sub-Orchestrator for Milestone 1 (M1) of VibeSync.
Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\sub_orch_m1\
Scope Document: c:\Users\saumy\Downloads\IDEA03\PROJECT.md
Original Request: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Reference Plan: C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_implementation_plan.md
Project Root: c:\Users\saumy\Downloads\IDEA03

## Assigned Scope (M1: Features 1–10)
1. **Next.js 15 App Router Scaffolding**:
   - `src/app/globals.css`: Tailwind directives, dark theme styles (`bg-[#05050A] text-white`), custom scrollbars, typography.
   - `src/app/layout.tsx`: Root HTML shell, metadata, viewport settings.
   - `src/app/page.tsx`: Main page layout coordinating visualizer, floating dock, and modals.
2. **Demo Assets Generation**:
   - Create `/public/demo/`:
     - Standalone audio files: `apatheia.mp3` (or `.wav`), `solaris.mp3`, `supernova.mp3`. Synthesize harmonic loopable ambient music matching each track's mood and duration.
     - Aesthetic SVG covers in `/public/demo/covers/`: `neo-tokyo.svg`, `solaris.svg`, `supernova.svg`.
3. **Store Architecture**:
   - `src/stores/usePlayerStore.ts`: Complete playback state, track data, volume, mute, 60fps time, lyrics, manual offset [-500ms, +500ms], seekTo, next/prev.
   - `src/stores/useSpotifyStore.ts`: Authentication state, localStorage persistence for Client ID, polling loop, device status, active playback controls vs passive observer mode.
4. **Spotify PKCE & Auth**:
   - `src/lib/spotifyAuth.ts`: In-browser Web Crypto PKCE (code verifier, code challenge), authorization URL with scopes, token exchange, refresh token handler.
   - `src/app/callback/page.tsx`: Callback exchange route saving tokens to localStorage and redirecting to root.
5. **Player Components**:
   - `src/components/player/AudioController.tsx`: HTML5 audio wrapper, 60fps rAF loop, `NotAllowedError` catch with unmute prompt.
   - `src/components/player/FloatingPlayerBar.tsx`: Glassmorphic bottom dock, scrub bar, play/pause, volume, offset pill, mode toggle.
   - `src/components/player/CommandBar.tsx`: Cmd+K modal for Spotify URL paste and demo track jump.
   - `src/components/player/SpotifySetupModal.tsx`: In-app Client ID configuration with redirect URI copy button.

## Execution Rules
- Run the 2B Iteration Loop (Explorer -> Worker -> Reviewers -> Challengers -> Forensic Auditor).
- Maintain `progress.md`, `SCOPE.md`, and `GATE_STATUS.md` in your working directory.
- Verify `npm run build` succeeds cleanly before gate pass.
- When all gate criteria pass, notify the parent orchestrator via `send_message`.
