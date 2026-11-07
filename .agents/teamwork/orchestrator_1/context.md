# Project Context — VibeSync

## Environment
- OS: Windows
- Framework: Next.js 15 (App Router, React 19)
- Styling: Tailwind CSS
- State Management: Zustand
- Motion: Framer Motion
- Icons: Lucide React
- Export: html-to-image
- Audio: HTML5 Audio & Web Audio API
- Visuals: WebGL Fragment Shader

## User Requirements Summary
- Dual-Mode Playback Engine: Demo mode (3 preloaded tracks with audio, lyrics, palettes) & Spotify PKCE Live Sync.
- LRC Synced Lyrics Pipeline: LRCLIB parser, [mm:ss.xx] and [mm:ss.xxx], metadata ignore, sorting, -500ms to +500ms manual offset, Framer Motion spring physics (stiffness 180, damping 25), active glow, inactive progressive blur, click-to-seek.
- WebGL Ambient Fluid Shader: Fullscreen quad fragment shader, preserveDrawingBuffer: true, low-res internal rendering, bilinear stretch, procedural GLSL film grain / dither, liquid LERP color morphing.
- 9:16 "Story Flex" Social Export: 3 layouts (Glassmorphic Apple, Brutalist Swiss Poster, Vinyl Receipt), 1080x1920 PNG export via html-to-image at pixelRatio: 3, snapshot bridge via WebGL .toDataURL() and base64 proxy API route, document.fonts.ready, explicit icon sizes.
- Study HUD Mode & Native Document PiP: Shortcut 'S', spinning vinyl/cassette, Pomodoro (25/5, 50/10) with confetti, procedural sound generators (vinyl crackle, rain, brown noise) with volume controls, Chromium window.documentPictureInPicture with stylesheet cloning, audio NotAllowedError catch with unmute pill.
