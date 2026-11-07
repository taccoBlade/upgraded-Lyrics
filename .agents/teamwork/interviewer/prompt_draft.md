Extend VibeSync with production-grade Milestones 5 through 7: a crazy kinetic video-edit visualizer engine, 1-click Spotify authentication via NextAuth.js, and Study HUD with native Document Picture-in-Picture.

Working directory: c:\Users\saumy\Downloads\IDEA03
Integrity mode: development

Reference plan: C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_video_edit_and_auth_plan.md

## Requirements

### R1. Crazy "Video Edit" Kinetic Visualizer Engine
Build a kinetic video-edit visualizer experience inspired by AMVs, TikTok / Reel lyric edits, and hype music video typography:
- 3D flying words with perspective tilt (`preserve-3d`, `perspective: 1200px`, `rotateX`, `rotateY`, `scale(0.4) -> scale(1.1) -> scale(1)`).
- Multi-angle kinetic composition: key sub-words rotated sideways (`-rotate-90`, `rotate-90`, `writing-mode: vertical-rl`, angled dynamic tags `rotate-[-6deg]`, distressed stamp badges).
- Intelligent Keyword Punching: dynamically identify key impact words (capitalized, longest, or emotionally charged words) and scale them up dramatically (`text-6xl` to `text-9xl font-black uppercase tracking-tighter`) with radiant neon glow, chromatic aberration borders (cyan/magenta split), and text stroke outlines.
- Camera Shake & Beat Bounce: a subtle 120ms spring camera jitter / micro-zoom (`scale(1.025)`) on lyric changes to simulate a heavy bass kick.
- Video edit overlays: blinking `[● REC]` indicator, running timecode `00:01:42:19`, viewfinder crosshairs, audio level meter bars.
- Visualizer Mode Switcher (HUD button + keyboard shortcut `V`):
  1. "Reel / Video Edit FX" (Default - crazy kinetic 3D edit mode)
  2. "Apple Music Spatial" (refined smooth vertical blur scroller)
  3. "Cyberpunk Glitch" (CRT scanlines, RGB chromatic split, monospace cyber typography).

### R2. 1-Click Spotify Auth with NextAuth.js (Auth.js)
Integrate NextAuth.js with Spotify Provider:
- Install and configure NextAuth with Spotify Provider and `useSession()`.
- 1-Click `<SpotifyLoginButton />` calling `signIn("spotify")` with automatic session token cookies and silent refresh.
- API route `/api/auth/[...nextauth]/route.ts` with Spotify scopes (`user-read-playback-state`, `user-modify-playback-state`, `user-read-currently-playing`).
- NextAuth `SessionProvider` in `src/app/layout.tsx`.
- Auto-sync session token with `useSpotifyStore` so currently-playing tracking starts immediately.
- Hybrid resilience: keep Zero-Config Demo Mode and client PKCE fully operational even if server env vars are not set.

### R3. Study HUD, Native Document PiP & Verification
- Complete Study HUD Mode with Pomodoro timer triggering `canvas-confetti` fireworks upon completion.
- Procedural Web Audio API sound generators (vinyl crackle, rain on window, brown noise with individual volume sliders).
- Native Chromium Document Picture-in-Picture (`window.documentPictureInPicture`) using React portal with cloned styles.
- Write new automated unit and integration tests covering the new visualizer modes, NextAuth route and store synchronization, and Study HUD components.
- Maintain existing test suite passing and ensure clean production build.

## Acceptance Criteria

### Build & Type Safety
- [ ] `npm run build` succeeds cleanly without TypeScript errors, lint errors, or missing exports
- [ ] Application starts cleanly in production mode with zero runtime console exceptions on initial load in both demo and authenticated modes

### Kinetic Visualizer Engine
- [ ] Visualizer renders 3D flying words with perspective tilt, multi-angle typography, and giant punchy keywords
- [ ] Dynamic keyword identification scales impact words up to `text-9xl` with radiant glow and text stroke outlines
- [ ] Camera shake / beat bounce triggers on lyric line transitions
- [ ] Viewfinder overlays (blinking `[● REC]`, running timecode, crosshairs, audio meter bars) render in video edit mode
- [ ] Pressing `V` or clicking the HUD button cycles smoothly between "Reel / Video Edit FX", "Apple Music Spatial", and "Cyberpunk Glitch" modes

### Spotify Authentication
- [ ] 1-Click `<SpotifyLoginButton />` initiates NextAuth Spotify OAuth sign-in flow
- [ ] Session tokens automatically synchronize with `useSpotifyStore` to initiate currently-playing tracking
- [ ] Zero-Config Demo Mode and client PKCE fallback remain fully operational when server Spotify credentials are unset

### Study HUD & Document PiP
- [ ] Study HUD opens and controls procedural vinyl crackle, rain, and brown noise with independent volume sliders
- [ ] Pomodoro timer completes and triggers `canvas-confetti` fireworks animation
- [ ] Document PiP opens floating detached window with cloned stylesheets on supported browsers

### Test Suite & Verification
- [ ] New automated unit and integration tests written and passing for visualizer modes, NextAuth route/store integration, and Study HUD
- [ ] All existing automated tests continue to pass (`npm test` passes 100%)
