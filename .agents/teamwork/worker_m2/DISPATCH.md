# Dispatch: Worker — Milestone 2 (LRC Synced Lyrics & Kinetic Typography Viewport)

## Context & Objectives
You are the implementation Worker for Milestone 2 (M2) of VibeSync.
Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m2\
Original Request path: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Reference Plan path: C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_implementation_plan.md
Project specification: c:\Users\saumy\Downloads\IDEA03\PROJECT.md
Explorer 2 Handoff: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_survey_2\handoff.md
Project root: c:\Users\saumy\Downloads\IDEA03

## Mandatory Integrity Warning
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Write Ownership (Exclusively Owned Files)
- `src/lib/lrclib.ts`
- `src/components/visualizer/KineticLyrics.tsx`
- `src/app/page.tsx` (updating to mount KineticLyrics in the viewport)

## Detailed Implementation Tasks
1. **`src/lib/lrclib.ts` (Features 11 & 12)**:
   - Enhance `parseLrc` to handle multi-timestamp lines (e.g. `[00:12.34][00:45.67]Lyric text`), expanding all timestamp tags on a line into separate `LyricLine` objects.
   - Accurately parse `[mm:ss.xx]` (centiseconds $\times 10$) and `[mm:ss.xxx]` (milliseconds), ignore metadata tags (`[ar:...]`, `[al:...]`, `[ti:...]`, etc.), and sort lines ascending.
   - Implement `findActiveLyricIndex(lyrics: LyricLine[], effectiveTimeMs: number): number` with $O(\log N)$ binary search, where `effectiveTimeMs = currentTimeMs + syncOffsetMs`.
2. **`src/components/visualizer/KineticLyrics.tsx` (Features 13–18)**:
   - Render kinetic typography using Framer Motion spring physics:
     `{ type: 'spring', stiffness: 180, damping: 25, mass: 1 }`.
   - **Active Line Styling**: `scale: 1.04`, `opacity: 1.0`, `filter: blur(0px)`, text glow (`drop-shadow-[0_0_25px_rgba(255,255,255,0.7)]`), `font-extrabold text-3xl md:text-5xl text-white`.
   - **Progressive Blur on Inactive Lines**:
     - Immediate neighbors ($|d|=1$): `scale: 0.98`, `opacity: 0.55`, `filter: blur(1px)`.
     - Secondary neighbors ($|d|=2$): `scale: 0.95`, `opacity: 0.35`, `filter: blur(3px)` (`blur-sm`).
     - Distant lines ($|d| \ge 3$): `scale: 0.92`, `opacity: 0.15`, `filter: blur(6px)` (`blur-md`).
   - **Click-to-Seek**: Clicking any lyric line calls `seekTo(line.timeMs)`.
   - **Auto-Centering Scroll Engine**: Smoothly scrolls the active line to the vertical center of the viewport (`scrollIntoView({ behavior: 'smooth', block: 'center' })`).
   - **User Scroll Interruption**: When user scrolls/wheels manually, pause auto-scrolling for 3.5 seconds, then resume auto-scroll. Show a floating "Sync to Playhead" pill during the pause that immediately resumes auto-scroll on click.
   - **Mobile Viewport**: Use `h-[100dvh]` to prevent mobile browser URL bar jumps.
3. **Mount in `src/app/page.tsx`**:
   - Mount `<KineticLyrics />` in the center of the visualizer viewport.

## Verification Requirements
You MUST run:
```bash
npx tsc --noEmit
npm run build
node tests/run-all.mjs
```
All must pass with 0 errors. Document the results in `handoff.md` and notify orchestrator when done.

## 2026-11-06T20:17:18Z
You are the implementation Worker for Milestone 2 (LRC Synced Lyrics & Kinetic Typography Viewport) of VibeSync.
Working directory is: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m2\
Read your dispatch file at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m2\DISPATCH.md
Read the original request at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Read the project specifications at c:\Users\saumy\Downloads\IDEA03\PROJECT.md
Read the Explorer 2 handoff at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_survey_2\handoff.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Implement Milestone 2:
1. In src/lib/lrclib.ts: enhance parseLrc for multi-timestamp lines, robust [mm:ss.xx] and [mm:ss.xxx], metadata ignore, and implement findActiveLyricIndex with binary search and syncOffsetMs.
2. In src/components/visualizer/KineticLyrics.tsx: implement Framer Motion spring typography (stiffness: 180, damping: 25), active glow, distance-based progressive blur (blur-sm to blur-md, opacity decay), click-to-seek, auto-centering scroll with 3.5s pause on manual scroll and "Sync to Playhead" pill.
3. In src/app/page.tsx: mount KineticLyrics.
4. Verify npx tsc --noEmit, npm run build, and node tests/run-all.mjs pass cleanly with 0 errors.

Write handoff to c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m2\handoff.md and notify orchestrator.
