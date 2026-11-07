# Scope: VibeSync Milestones 5-7

## Architecture
Extending VibeSync with three production-grade modules:
1. **Kinetic Typography & Visualizer Engine**: `VideoEditLyrics.tsx`, `CyberpunkLyrics.tsx`, master `KineticLyrics.tsx` switcher (mode: `video-edit` | `apple-spatial` | `cyberpunk`), 3D perspective fly-in, keyword punching, camera beat bounce, video overlays, shortcut `V`.
2. **NextAuth 1-Click Spotify Integration**: `next-auth` dependency, `/api/auth/[...nextauth]/route.ts`, `AuthProvider.tsx` wrapping `layout.tsx`, `SpotifyLoginButton.tsx`, store token synchronization in `useSpotifyStore.ts`, hybrid resilience fallback for client PKCE and demo mode.
3. **Zen Study HUD & Document PiP & Hardened Verification**: Completed `StudyHUD.tsx`, `canvas-confetti` Pomodoro trigger, Web Audio procedural sound generators (crackle, rain, brown noise), `useDocumentPip.ts` portal with cloned styles, comprehensive unit/integration tests for all new features, full regression pass (`npm test` 100%), and clean `npm run build`.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 49 | 3D Flying Word Kinetic Typography | 3D perspective tilt (preserve-3d, perspective: 1200px, rotateX/Y, scale 0.4->1.1->1) | M5 | R1 |
| 50 | Multi-Angle Kinetic Composition | Sideways words (-rotate-90, rotate-90, writing-mode: vertical-rl, rotate-[-6deg] badges) | M5 | R1 |
| 51 | Intelligent Keyword Punching | Dynamic keyword extraction, scale up to text-9xl, neon glow, chromatic split borders | M5 | R1 |
| 52 | Camera Shake & Beat Bounce | 120ms spring camera jitter and micro-zoom (scale 1.025) on lyric line transitions | M5 | R1 |
| 53 | Video Edit Viewfinder Overlays | Blinking [● REC], running timecode, crosshair grids, audio level meter bars | M5 | R1 |
| 54 | Visualizer Mode Switcher | HUD toggle button + 'V' keyboard shortcut cycling Video Edit, Apple Spatial, Cyberpunk | M5 | R1 |
| 55 | Cyberpunk Glitch Visualizer | CRT scanlines, RGB chromatic displacement, monospace cyber typography | M5 | R1 |
| 56 | NextAuth Spotify Provider Route | /api/auth/[...nextauth]/route.ts with Spotify provider, scopes, JWT/session callbacks | M6 | R2 |
| 57 | SessionProvider Shell Integration | NextAuth SessionProvider in src/app/layout.tsx via AuthProvider wrapper | M6 | R2 |
| 58 | 1-Click SpotifyLoginButton | Calling signIn("spotify"), showing session state, user avatar, disconnect option | M6 | R2 |
| 59 | NextAuth Store Token Auto-Sync | useSpotifyStore automatically synchronizes accessToken and starts currently-playing tracking | M6 | R2 |
| 60 | Hybrid Auth Resilience | Zero-Config Demo Mode and Client PKCE fallback operate cleanly when env vars unset | M6 | R2 |
| 61 | Complete Study HUD Pomodoro Confetti | Full Pomodoro completion triggering celebratory canvas-confetti fireworks animation | M7 | R3 |
| 62 | Procedural Ambient Sound Generators | Web Audio API procedural crackle, rain, brown noise with independent volume sliders | M7 | R3 |
| 63 | Native Document PiP with Cloned Styles | window.documentPictureInPicture with deep cloned stylesheets and React portal | M7 | R3 |
| 64 | New Feature Unit & Integration Tests | Comprehensive automated tests for visualizer modes, NextAuth route/sync, Study HUD | M7 | R3 |
| 65 | Full Regression & Production Build | 100% test pass on entire test suite and zero-error clean npm run build | M7 | R3 |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M5 | Crazy Video Edit Kinetic Visualizer | Features 49–55: VideoEditLyrics, CyberpunkLyrics, KineticLyrics mode switcher ('V' shortcut + HUD button), 3D perspective, keyword punching, camera beat bounce, overlays | none (M1-M4 done) | IN_PROGRESS |
| M6 | 1-Click Spotify Auth with NextAuth.js | Features 56–60: NextAuth Spotify Provider, /api/auth/[...nextauth], AuthProvider in layout.tsx, SpotifyLoginButton, useSpotifyStore sync, hybrid resilience | none (M1-M4 done) | PLANNED |
| M7 | Study HUD, Document PiP & Verification | Features 61–65: StudyHUD confetti, procedural sounds, useDocumentPip portal, new unit/integration tests, full test suite pass, clean production build | M5, M6 | PLANNED |

## Interface Contracts
### M5 ↔ App Viewport
- `KineticLyrics`:
  - `mode: 'video-edit' | 'apple-spatial' | 'cyberpunk'`
  - Shortcut `V` cycles mode
  - `usePlayerStore.lyrics` and `currentTimeMs` drive active line, keyword extraction, and spring bounce
### M6 ↔ Player & Spotify Store
- NextAuth Session `data.accessToken` -> `useSpotifyStore.setToken(accessToken)`
- Hybrid fallback: if server credentials absent, NextAuth logs error gracefully without unhandled exception, and Client PKCE / Demo Mode continue functioning.
### M7 ↔ App & Verification
- `useStudyStore` controls Pomodoro & sound sliders
- `useDocumentPip` opens floating window with cloned styles
- Test Runner: `npm test` runs both legacy 525+ tests and new test suites.

## Code Layout
- `src/components/visualizer/VideoEditLyrics.tsx` (M5)
- `src/components/visualizer/CyberpunkLyrics.tsx` (M5)
- `src/components/visualizer/KineticLyrics.tsx` (M5 refactor to master switcher)
- `src/app/api/auth/[...nextauth]/route.ts` (M6)
- `src/components/auth/AuthProvider.tsx` (M6)
- `src/components/auth/SpotifyLoginButton.tsx` (M6)
- `src/app/layout.tsx` (M6 wrap with AuthProvider)
- `src/stores/useSpotifyStore.ts` (M6 sync session)
- `src/components/player/SpotifySetupModal.tsx` (M6 add 1-click button)
- `src/components/study/StudyHUD.tsx` (M7 confetti & sliders)
- `src/hooks/useDocumentPip.ts` (M7 PiP verification)
- `tests/tier1/` & `tests/` (M7 new tests)
