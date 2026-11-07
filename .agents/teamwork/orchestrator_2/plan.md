# Execution Plan: VibeSync Milestones 5 to 7

## Milestone Decomposition

### Milestone 5: Crazy "Video Edit" Kinetic Visualizer Engine
- **Objectives**:
  - `VideoEditLyrics.tsx`: 3D perspective fly-in (`perspective: 1200px`, `preserve-3d`, `rotateX`, `rotateY`, `scale(0.4) -> scale(1.1) -> scale(1)`).
  - Multi-angle kinetic composition: sideways words (`-rotate-90`, `rotate-90`, `writing-mode: vertical-rl`), angled tags (`rotate-[-6deg]`).
  - Intelligent Keyword Punching: dynamic identification of impact words (longest, uppercase, or emotional), scaling to `text-6xl` through `text-9xl font-black uppercase tracking-tighter`, radiant glow, chromatic split borders.
  - Camera Shake & Beat Bounce: 120ms spring camera jitter / micro-zoom (`scale(1.025)`) on lyric line changes.
  - Video edit overlays: blinking `[● REC]` indicator, running timecode `00:01:42:19`, viewfinder crosshairs, audio level meter bars.
  - `CyberpunkLyrics.tsx`: CRT scanlines, RGB chromatic split, monospace cyber typography.
  - `KineticLyrics.tsx`: Master switcher with floating HUD button and 'V' keyboard shortcut.
- **Cycle**:
  1. 3 Explorers: analyze existing `KineticLyrics.tsx`, Tailwind config, Framer Motion springs, font styles, and recommend implementation.
  2. 1 Worker: implement `VideoEditLyrics.tsx`, `CyberpunkLyrics.tsx`, and update `KineticLyrics.tsx`.
  3. 2 Reviewers: verify visualizer modes, animations, props, and type safety.
  4. 2 Challengers: test responsiveness, line transition bounce, keyword punching heuristics, hotkey cycling.
  5. 1 Forensic Auditor: integrity check against dummy/mock cheating.
  6. Gate check.

### Milestone 6: 1-Click Spotify Authentication via NextAuth.js
- **Objectives**:
  - Install `next-auth`.
  - `/api/auth/[...nextauth]/route.ts`: Spotify provider configuration with scopes, token refresh, and session callbacks.
  - `src/components/auth/AuthProvider.tsx`: Wrap app in `SessionProvider`.
  - `src/app/layout.tsx`: Mount `AuthProvider`.
  - `src/components/auth/SpotifyLoginButton.tsx`: 1-Click button invoking `signIn("spotify")`.
  - `src/stores/useSpotifyStore.ts`: Auto-synchronize token from NextAuth session into Zustand store.
  - `src/components/player/SpotifySetupModal.tsx`: Integrate 1-click button alongside PKCE fallback.
  - Hybrid resilience: Ensure Demo Mode and PKCE work seamlessly even without server env vars.
- **Cycle**:
  1. 3 Explorers: inspect Next.js App Router NextAuth patterns, existing `useSpotifyStore.ts` and `spotifyAuth.ts`.
  2. 1 Worker: install dependencies, write NextAuth route, AuthProvider, SpotifyLoginButton, store sync, and tests.
  3. 2 Reviewers: verify OAuth flow, token refresh, store sync, and fallback handling.
  4. 2 Challengers: test missing env var behavior, session sync edge cases, zero-config demo mode preservation.
  5. 1 Forensic Auditor: verify genuine OAuth integration.
  6. Gate check.

### Milestone 7: Zen Study HUD, Native Document PiP & Verification
- **Objectives**:
  - `StudyHUD.tsx`: Verify/wire Pomodoro completion with `canvas-confetti` fireworks.
  - Procedural sound synthesis: vinyl crackle, rain on window, brown noise with individual volume sliders.
  - `useDocumentPip.ts`: Deep stylesheet cloning and React 19 portal rendering in floating PiP window.
  - Automated tests: New unit & integration tests covering M5 (visualizer modes, hotkeys, keywords), M6 (NextAuth route & store sync), and M7 (Study HUD & PiP).
  - Regression verification: All existing 525+ tests and new tests passing (`npm test`).
  - Production build: Clean `npm run build` with zero TypeScript errors or missing exports.
- **Cycle**:
  1. 3 Explorers: check existing StudyHUD, AmbientAudioEngine, useDocumentPip, test harness.
  2. 1 Worker: complete components, wire confetti, write new tests, run test runner and build.
  3. 2 Reviewers: review code quality, test coverage, and build output.
  4. 2 Challengers: stress test PiP, Pomodoro timer drift, audio generator lifecycles.
  5. 1 Forensic Auditor: final full-system integrity audit.
  6. Gate check.
