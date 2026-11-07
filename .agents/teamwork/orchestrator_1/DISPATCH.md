## 2026-11-06T19:30:52Z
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

## 2026-11-06T21:15:08Z
Incoming user instruction from ORIGINAL_REQUEST.md:
"Low on credit. Please pause execution after Milestone 4 (M4) gate clearance and do not begin Milestone 5 (M5) or Milestone 6 (M6) until further notice."

Please finish the Milestone 4 gate verification currently underway, record all gate verdicts and state cleanly, and then PAUSE execution without dispatching Milestone 5 or 6 workers. Report the pause status back once M4 gate is cleared.
