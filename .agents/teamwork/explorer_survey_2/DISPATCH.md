# Dispatch: Survey Phase — Explorer 2 (LRC Synced Lyrics & WebGL Fluid Shader)

## Context & Objectives
You are Explorer 2 investigating the technical requirements and architecture for VibeSync's lyrics engine and visualizer.
Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_survey_2\
Original Request path: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Reference Plan path: C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_implementation_plan.md
Project root: c:\Users\saumy\Downloads\IDEA03

## Scope of Investigation
1. Investigate Requirement R2 (LRC Synced Lyrics Pipeline & Kinetic Typography Viewport):
   - Robust LRCLIB parser in `src/lib/lrclib.ts` handling `[mm:ss.xx]` and `[mm:ss.xxx]` timestamps, ignoring metadata tags (`[ar:...]`, `[al:...]`), sorting lines ascending.
   - Manual sync offset control (-500ms to +500ms).
   - Kinetic typography rendering with Framer Motion spring physics (stiffness: 180, damping: 25), active line glow, inactive progressive blur (`blur-sm` to `blur-md`, `opacity-30`), click-to-seek functionality.
2. Investigate Requirement R3 (WebGL Ambient Fluid Shader):
   - Fullscreen WebGL quad fragment shader with `preserveDrawingBuffer: true`.
   - Low-res internal rendering with bilinear CSS stretch for high performance.
   - Procedural GLSL film grain / dither.
   - Liquid LERP color morphing interpolating current RGB towards target palette RGB (`currentRGB += (targetRGB - currentRGB) * 0.05`).
   - Snapshot bridge readiness (ability to capture canvas for social export via `.toDataURL()`).
3. Determine exact features, constraints, mathematical formulas, GLSL shaders, dependencies, and interface contracts needed for R2 & R3.

## Deliverables
Write your comprehensive findings and recommendations to:
`c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_survey_2\handoff.md`
Include:
- Detailed technical breakdown of LRCLIB parsing, timestamp matching, and spring animation parameters
- WebGL pipeline setup, GLSL shader structure, and LERP color crossfading implementation details
- File paths, exports, and interfaces
- Potential pitfalls (e.g. React 19 / Framer Motion compatibility, WebGL context loss, canvas sizing)
Update `progress.md` with your progress and timestamp. When finished, send a message to orchestrator with your summary.
