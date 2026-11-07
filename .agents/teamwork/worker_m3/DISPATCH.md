# Dispatch: Worker — Milestone 3 (WebGL Ambient Fluid Shader)

## Context & Objectives
You are the implementation Worker for Milestone 3 (M3) of VibeSync.
Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m3\
Original Request path: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Reference Plan path: C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_implementation_plan.md
Project specification: c:\Users\saumy\Downloads\IDEA03\PROJECT.md
Explorer 2 Handoff report: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_survey_2\handoff.md
Project root: c:\Users\saumy\Downloads\IDEA03

## Mandatory Integrity Warning
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Write Ownership (Exclusively Owned Files)
- `src/components/visualizer/AmbientShader.tsx`
- `src/lib/colorExtractor.ts`
- `src/app/page.tsx` (mounting AmbientShader as background)

## Detailed Implementation Tasks
1. **`src/components/visualizer/AmbientShader.tsx` (Features 19–24)**:
   - Fullscreen WebGL quad fragment shader. Context initialized with:
     ```typescript
     canvas.getContext('webgl', {
       preserveDrawingBuffer: true, // CRITICAL: Retains buffer for R4 social export .toDataURL()
       alpha: false,
       antialias: false,
       depth: false,
       stencil: false,
       powerPreference: 'high-performance',
     });
     ```
   - **Low-res internal buffer with bilinear CSS stretch**:
     Set internal canvas width/height to $0.25\times$ resolution (or width 320, height 180 base) with CSS `width: 100vw; height: 100vh; image-rendering: auto;` for high performance and organic optical blur.
   - **Procedural GLSL fragment shader**:
     Use the Ashima simplex noise + FBM domain-warped shader specified in Explorer 2 handoff (`explorer_survey_2/handoff.md § 2.2.D`).
     Blend the 4 palette colors (`u_color0`, `u_color1`, `u_color2`, `u_color3`).
   - **Procedural GLSL Film Grain / Dither**:
     Incorporate pseudo-random dither hash `(hash(v_uv * u_resolution + fract(u_time * 0.73)) - 0.5) * 0.032` to eliminate 8-bit banding.
   - **Liquid LERP Color Morphing**:
     On every animation frame, interpolate:
     `currentRGB += (targetRGB - currentRGB) * 0.05`
     Subscribe to `usePlayerStore.getState().currentTrack.palette` to smoothly transition colors on track change.
   - **Snapshot Bridge Readiness**:
     Export `captureVisualizerSnapshot(): string | null` returning `canvas.toDataURL('image/png')` for Milestone 4 Story Flex card generation.
   - **Context Loss & CSS Fallback**:
     Listen to `webglcontextlost` and `webglcontextrestored`. If WebGL is unavailable, render an animated CSS radial gradient fallback.
2. **Mount in `src/app/page.tsx`**:
   - Mount `<AmbientShader />` behind all UI elements (`fixed inset-0 -z-10 pointer-events-none`).
3. **Verification**:
   - Run `npx tsc --noEmit`
   - Run `npm run build`
   - Run `node tests/run-all.mjs`
   All must pass with 0 errors. Document results in `handoff.md` and notify orchestrator when done.

## 2026-11-06T20:39:26Z
[Message] timestamp=2026-11-06T20:39:26Z sender=f16027b6-c3b9-4b72-9fd7-730a326e2eca priority=MESSAGE_PRIORITY_HIGH content=You are the implementation Worker for Milestone 3 (WebGL Ambient Fluid Shader) of VibeSync.
Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m3\
Read your dispatch file at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m3\DISPATCH.md
Read the original request at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Read the project specifications at c:\Users\saumy\Downloads\IDEA03\PROJECT.md
Read the Explorer 2 handoff at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_survey_2\handoff.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Implement Milestone 3:
1. In src/components/visualizer/AmbientShader.tsx:
   - Fullscreen quad fragment shader with preserveDrawingBuffer: true
   - Low-res internal rendering (0.25x scale) with bilinear CSS stretch
   - Procedural GLSL simplex/FBM domain-warped noise
   - Procedural GLSL film grain / dither hash eliminating gradient banding
   - Liquid LERP color morphing: currentRGB += (targetRGB - currentRGB) * 0.05
   - Snapshot bridge function: captureVisualizerSnapshot() returning canvas.toDataURL('image/png')
   - WebGL context loss recovery and CSS radial animated gradient fallback
2. Mount AmbientShader in src/app/page.tsx as fixed background (-z-10).
3. Verify npx tsc --noEmit, npm run build, and node tests/run-all.mjs all pass cleanly with 0 errors.

Write handoff report to c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m3\handoff.md and notify orchestrator when finished.
