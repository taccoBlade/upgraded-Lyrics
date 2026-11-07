## 2026-11-07T05:05:46Z
You are Worker for Milestone 5: Crazy "Video Edit" Kinetic Visualizer Engine.

Working Directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m5\
Original Request File: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Scope Document: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\orchestrator_2\SCOPE.md
Synthesis Document: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\orchestrator_2\SYNTHESIS_M5.md
Explorer Reports:
- c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_m5_1\handoff.md
- c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_m5_2\handoff.md
- c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_m5_3\handoff.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Your Exclusive Write Ownership:
- `src/components/visualizer/keywordPuncher.ts` (NEW)
- `src/components/visualizer/VideoEditLyrics.tsx` (NEW)
- `src/components/visualizer/CyberpunkLyrics.tsx` (NEW)
- `src/components/visualizer/KineticLyrics.tsx` (MODIFY - master switcher; MUST PRESERVE LYRIC_SPRING_CONFIG and getLyricVisualHierarchy exports)
- `src/stores/usePlayerStore.ts` (MODIFY - add visualizerMode: 'video-edit' | 'apple-spatial' | 'cyberpunk', setVisualizerMode, cycleVisualizerMode)
- `src/app/page.tsx` (MODIFY - register 'V' shortcut, add visualizer switcher HUD trigger)
- `src/components/player/ShortcutsModal.tsx` (MODIFY - add 'V' visualizer mode shortcut)
- `tests/tier1/f49_f55_video_edit_visualizer.test.mjs` (NEW)
- `tests/tier2/b49_b55_visualizer_boundaries.test.mjs` (NEW)
- `tests/run-all.mjs` (MODIFY - register new test suites)

Objectives:
1. Implement `keywordPuncher.ts`:
   - Pure utility for keyword tokenization, impact scoring, role tagging ('punch', 'sideways', 'badge', 'standard', 'stage_direction'), Unicode regex support, and SMPTE 30fps timecode formatting (e.g. 102650ms -> 00:01:42:19).
2. Implement `VideoEditLyrics.tsx`:
   - 3D perspective fly-in with Framer Motion 12 (`perspective: 1200px`, `preserve-3d`, `rotateX: 35deg`, `scale: 0.4 -> 1.12 -> 1.0`, `z: -600`).
   - Keyword punching: scale impact words up to `text-6xl sm:text-7xl md:text-8xl lg:text-9xl font-black uppercase tracking-tighter` with neon glow, chromatic split borders (cyan/magenta split), and text stroke outlines (`-webkit-text-stroke: 2px white`).
   - Multi-angle kinetic composition: key sub-words rotated sideways (`-rotate-90`, `rotate-90`, `[writing-mode:vertical-rl]`), angled dynamic tags (`rotate-[-6deg]`), distressed stamp badges.
   - Camera Shake & Beat Bounce: 120ms spring camera jitter / micro-zoom (`scale(1.025)`) on lyric changes to simulate heavy bass kick.
   - Video edit overlays: blinking `[● REC]` indicator with red ping, running timecode `00:01:42:19` (isolated micro-component preventing 60fps full-tree re-renders), viewfinder crosshairs, animated 16-band audio level meter bars.
   - Click-to-seek support on lines.
3. Implement `CyberpunkLyrics.tsx`:
   - High-performance CRT scanlines overlay via CSS repeating linear gradient with animated beam sweep and CRT screen tube vignette.
   - Dual-layer RGB chromatic displacement (magenta -2.5px / cyan +2.5px) over `#00ff88` neon lime primary typography with radiant glow.
   - Monospace cyber typography (`font-mono`, hex counters e.g. `[0x04]`, terminal prompt `>>`, blinking block cursor `_`, corner bracket notches).
   - Cyberpunk glitch animation variants and digital character decryption hook (`useCyberDecode`) for active lines.
   - Inactive terminal context log lines with click-to-seek playback integration.
4. Refactor `KineticLyrics.tsx` into master switcher:
   - Support modes: `'video-edit' | 'apple-spatial' | 'cyberpunk'`, defaulting to `'video-edit'`.
   - Keyboard shortcut `V` cycles modes with strict input/textarea/contentEditable exclusion and modifier key safety (`!metaKey && !ctrlKey && !altKey`).
   - Floating HUD pill in top-right with sliding highlight, 1-click mode selection, and 1.5s toast notification.
   - PRESERVE 100% of Apple Spatial vertical scroller, including all exports (`export const LYRIC_SPRING_CONFIG = { type: 'spring', stiffness: 180, damping: 25, mass: 1 }` and `export function getLyricVisualHierarchy(...)`) and exact styling required by legacy tests.
5. Create comprehensive tests:
   - `tests/tier1/f49_f55_video_edit_visualizer.test.mjs` (>=35 Tier 1 tests)
   - `tests/tier2/b49_b55_visualizer_boundaries.test.mjs` (>=35 Tier 2 tests)
   - Register in `tests/run-all.mjs`.
6. Run Verification:
   - Run `node tests/run-all.mjs` — verify 100% passing tests (all 527 existing + new visualizer tests).
   - Run `npx tsc --noEmit` and `npm run build` — verify zero TypeScript or Next.js build errors.
7. Deliverable:
   - Write full implementation report with exact commands and test/build outputs to `c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m5\handoff.md`. Send completion message when done.
