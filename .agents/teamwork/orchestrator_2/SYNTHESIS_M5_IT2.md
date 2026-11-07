# Synthesis: Milestone 5 Iteration 2 Remediation Blueprint

## Key Remediation Tasks for Worker M5 Iteration 2

### 1. Fix Duplicate Keydown Listener ('V')
- **File**: `src/components/visualizer/KineticLyrics.tsx`
  - Remove the redundant `useEffect` keydown listener on `window` (lines ~125–144) and the unused `cycleVisualizerMode` selector.
- **File**: `src/app/page.tsx`
  - Ensure the 'V' keydown listener in `page.tsx` has `!e.repeat` to prevent key-hold strobing, and validates that the event target is not an input, textarea, or contentEditable element.
  - Test: 1 single 'V' keypress advances from `video-edit` -> `apple-spatial`, 2nd press advances to `cyberpunk`, 3rd press returns to `video-edit`.

### 2. 60fps Performance Isolation in `CyberpunkLyrics.tsx`
- **File**: `src/components/visualizer/CyberpunkLyrics.tsx`
  - Remove `const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);` from the root `CyberpunkLyrics` component.
  - Create micro-component `<CyberTerminalTimecode />` that encapsulates `usePlayerStore((s) => s.currentTimeMs)` and formats it using exported `formatTerminalTime(ms)`.
  - Convert `formatTerminalTime` to a pure module-level exported function handling boundaries, negative numbers, and `NaN`.
  - Root `CyberpunkLyrics` component subscribes strictly to `lyrics`, `activeLineIndex`, and `seekTo`.

### 3. Replace All Tautological Tests with Genuine Codebase Assertions
- **File**: `tests/tier1/f49_f55_video_edit_visualizer.test.mjs`
  - Replace all local dummy objects/variables with genuine imports and assertions:
    - Import `LINE_3D_VARIANTS` from `src/components/visualizer/VideoEditLyrics.tsx`.
    - Import `CYBER_GLITCH_VARIANTS` from `src/components/visualizer/CyberpunkLyrics.tsx`.
    - Import `usePlayerStore` and assert on real store state and actions.
    - Import `keywordPuncher` functions and assert on genuine algorithmic outputs.
- **File**: `tests/tier2/b49_b55_visualizer_boundaries.test.mjs`
  - Replace boundary dummy assertions with genuine tests against production components, variants, and store actions.
  - Use the exact blueprints prepared in `explorer_m5_it2_1/handoff.md`.

### 4. Verification Requirements
- `node tests/run-all.mjs`: All 605+ tests must pass with 100% green status.
- `node tests/challenger1_m5_stress.test.mjs`: All 48 tests pass.
- `node tests/challenger2_m5_stress.test.mjs`: All 30 tests pass.
- `npx tsc --noEmit`: 0 errors.
- `npm run build`: 0 errors (clean exit code 0).
