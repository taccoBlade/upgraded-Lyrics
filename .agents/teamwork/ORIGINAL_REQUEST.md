# Original User Request

## Approved Task Prompt — 2026-11-06T19:29:52Z

Build VibeSync, a production-ready aesthetic synced lyrics visualizer, study HUD, and social card exporter web application.

Working directory: c:\Users\saumy\Downloads\IDEA03
Integrity mode: development

Reference plan: C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_implementation_plan.md

## Requirements

### R1. Architecture & Dual-Mode Playback Engine
Build a Next.js 15 (App Router, React 19) web application with Tailwind CSS, Zustand, Framer Motion, and Lucide React. Support two playback modes:
- Zero-Config Demo Mode (default): 3 preloaded aesthetic tracks in `src/data/demoTracks.ts` with audio files or synthesized loops in `/public/demo/`, accurate `.lrc` lyrics, custom palettes, and a 60fps `requestAnimationFrame` sync loop.
- Spotify PKCE Live Sync Mode: Passive observer mode for free accounts via `/v1/me/player/currently-playing` polling every 2500ms + local 60fps interpolation; full bidirectional controls for active premium devices; wake-up overlay when no active device is found; Spotify URL paste command bar; and in-app modal to configure Client ID into localStorage.

### R2. LRC Synced Lyrics Pipeline & Kinetic Typography Viewport
Implement a robust LRCLIB parser in `src/lib/lrclib.ts` handling `[mm:ss.xx]` and `[mm:ss.xxx]` timestamps, ignoring metadata tags, and sorting lines ascending, with manual sync offset control (-500ms to +500ms). Render kinetic typography with Framer Motion spring physics (stiffness: 180, damping: 25), active line glow, inactive progressive blur (`blur-sm` to `blur-md`, `opacity-30`), and click-to-seek functionality.

### R3. WebGL Ambient Fluid Shader
Render a fullscreen WebGL quad fragment shader with `preserveDrawingBuffer: true`, low-res internal rendering with bilinear CSS stretch, procedural GLSL film grain / dither, and liquid LERP color morphing interpolating current RGB towards target palette RGB (`currentRGB += (targetRGB - currentRGB) * 0.05`).

### R4. 9:16 "Story Flex" Social Export Card Generator
Generate 9:16 social share cards in 3 layouts (Glassmorphic Apple, Brutalist Swiss Poster, Vinyl Receipt) exporting crisp 1080x1920 PNGs via `html-to-image` at `pixelRatio: 3`. Implement snapshot bridge pattern via WebGL `.toDataURL()` and a base64 image proxy API route (`src/app/api/proxy-image/route.ts`) to prevent CORS canvas taints. Guard export with `await document.fonts.ready;` and provide explicit pixel `size` props on all Lucide icons.

### R5. Study HUD Mode & Native Document Picture-in-Picture
Provide a Zen Study HUD (toggled via shortcut 'S' or button) featuring spinning vinyl/cassette visualization, customizable Pomodoro timer (25/5, 50/10) with celebratory confetti, and Web Audio API procedural sound generators for vinyl crackle, rain on window, and brown noise with individual volume controls. Support native Chromium Document Picture-in-Picture (`window.documentPictureInPicture`) using React portal, cloning all `link[rel="stylesheet"]` and `style` nodes to the PiP window head. Catch `NotAllowedError` on `audio.play()` and show a pulsing unmute/play pill.

## Acceptance Criteria

### Build & Type Safety
- [ ] `npm run build` succeeds without TypeScript errors, lint errors, or missing exports
- [ ] Next.js app starts cleanly in production mode with zero runtime console exceptions on initial load

### Dual-Mode Playback
- [ ] Demo Mode plays all 3 tracks with synchronized kinetic lyrics advancing at 60fps
- [ ] Manual lyric offset adjusts sync timing accurately between -500ms and +500ms
- [ ] Clicking a lyric line seeks playback to that line's timestamp
- [ ] Audio autoplay failures (`NotAllowedError`) are caught and display an unblock/unmute prompt

### Visualizer & Shader
- [ ] WebGL background shader renders procedural noise/grain and smoothly transitions palette colors on track change
- [ ] Kinetic lyrics display active glow and progressive blur on inactive lines with smooth spring animations

### Story Flex Export
- [ ] Generates 1080x1920 PNG export across all 3 card templates without CORS tainting or collapsed icons

### Study HUD & PiP
- [ ] Study HUD opens on pressing 'S' or clicking HUD toggle
- [ ] Ambient sound generators produce audible vinyl crackle, rain, and brown noise controllable via volume sliders
- [ ] Pomodoro timer counts down accurately and triggers confetti upon completion
- [ ] Document PiP opens on supported browsers with styles preserved


## Follow-up — 2026-11-06T21:14:47Z

Low on credit. Please pause execution after Milestone 4 (M4) gate clearance and do not begin Milestone 5 (M5) or Milestone 6 (M6) until further notice.


## Approved Task Prompt — 2026-11-07T04:37:49Z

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
