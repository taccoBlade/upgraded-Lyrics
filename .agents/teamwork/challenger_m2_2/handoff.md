# Handoff Report — Challenger 2: Milestone 2 (LRC Synced Lyrics & Kinetic Typography Viewport)

## 1. Observation

Direct empirical observations from `src/components/visualizer/KineticLyrics.tsx`, `src/lib/lrclib.ts`, `src/stores/usePlayerStore.ts`, and test execution:

1. **Framer Motion Spring Physics Constants**:
   In `src/components/visualizer/KineticLyrics.tsx` (lines 9–14):
   ```ts
   export const LYRIC_SPRING_CONFIG = {
     type: 'spring' as const,
     stiffness: 180,
     damping: 25,
     mass: 1,
   };
   ```
   Both `stiffness: 180` and `damping: 25` match the exact specification from `PROJECT.md` Feature 13 and `DISPATCH.md`.

2. **Progressive Blur, Scale, and Opacity Visual Hierarchy**:
   In `src/components/visualizer/KineticLyrics.tsx` (lines 21–77), `getLyricVisualHierarchy(lineIndex, activeIndex, prefersReducedMotion)` defines:
   - $d = 0$ (active line): `scale: 1.04`, `opacity: 1.0`, `filter: 'blur(0px)'`, `isActive: true`, `drop-shadow-[0_0_25px_rgba(255,255,255,0.7)]`, `font-extrabold text-3xl md:text-5xl`.
   - $d = 1$ (adjacent neighbors): `scale: 0.98`, `opacity: 0.55`, `filter: 'blur(1px)'`, `isActive: false`, `font-semibold text-2xl md:text-4xl`.
   - $d = 2$ (secondary neighbors): `scale: 0.95`, `opacity: 0.35`, `filter: 'blur(3px)'`, `isActive: false`, `font-medium text-xl md:text-3xl`.
   - $d \ge 3$ (distant lines): `scale: 0.92`, `opacity: 0.15`, `filter: 'blur(6px)'`, `isActive: false`, `font-normal text-lg md:text-2xl`.
   - When `prefersReducedMotion = true`: `scale: 1.0` and `filter: 'blur(0px)'` across all distances, while maintaining opacity hierarchy (1.0, 0.55, 0.35, 0.15).
   - When `activeIndex = -1`: `scale: 1.0`, `opacity: 0.6`, `filter: 'blur(0px)'`, `isActive: false`.

3. **Click-to-Seek Typography**:
   In `src/components/visualizer/KineticLyrics.tsx` (lines 152–162, 212):
   ```tsx
   const handleLineClick = useCallback(
     (timeMs: number) => {
       seekTo(timeMs);
       if (scrollTimeoutRef.current) {
         clearTimeout(scrollTimeoutRef.current);
         scrollTimeoutRef.current = null;
       }
       setIsUserScrolling(false);
     },
     [seekTo]
   );
   // ...
   onClick={() => handleLineClick(line.timeMs)}
   ```
   Clicking any lyric invokes `seekTo(line.timeMs)`, clears manual scroll timeout, and immediately sets `isUserScrolling(false)` so the viewport immediately snaps and centers on the seeked line.

4. **Auto-Centering Scroll Engine & Manual Pause with Sync Pill**:
   In `src/components/visualizer/KineticLyrics.tsx` (lines 98–149, 235–249):
   - Auto-centering executes `el.scrollIntoView({ behavior: 'smooth', block: 'center' })` when `activeLineIndex` changes and `!isUserScrolling`.
   - `onWheel` and `onTouchMove` trigger `handleUserScroll()`, which sets `isUserScrolling(true)` and starts a 3500ms timeout (`setTimeout(..., 3500)`).
   - Consecutive scroll events debounce and reset the 3500ms timer.
   - When `isUserScrolling === true`, the floating `"Sync to Playhead"` button is rendered with Framer Motion `AnimatePresence`.
   - Clicking `"Sync to Playhead"` (`handleSyncToPlayhead`) clears `scrollTimeoutRef`, sets `isUserScrolling(false)`, and immediately calls `centerActiveLine(true)`.

5. **Test Executions**:
   - `node tests/challenger2_m2_stress.test.mjs`: 26 tests run, 26 passed, 0 failed (22.65ms).
   - `node tests/run-all.mjs`: 527 tests run, 527 passed, 0 failed (160.21ms).
   - `npm run build`: Production build succeeded cleanly, compiling all routes (`/`, `/_not-found`, `/callback`) with zero TypeScript errors.

## 2. Logic Chain

1. **Spring Dynamics Verification**:
   - The spring parameters $k = 180$, $c = 25$, $m = 1$ give a damping ratio:
     $$\zeta = \frac{c}{2\sqrt{km}} = \frac{25}{2\sqrt{180}} \approx 0.9317$$
   - This places the oscillator in the near-critically damped regime ($0.90 \le \zeta < 1.0$), ensuring rapid convergence with minimal overshoot ($< 5\%$).
   - A 60fps numerical Verlet simulation in `C2.M2.S01.3` confirmed that displacement settles within 1% error at $t = 483.3\text{ms}$, perfectly inside the $0.4\text{s} - 0.6\text{s}$ kinetic rhythm window specified in `PROJECT.md`.
   - Multi-step impulse tests (`C2.M2.S01.4`) with rapid 150ms transitions verified that the system remains strictly bounded without numeric divergence.

2. **Progressive Hierarchy Verification**:
   - Tested mathematical values against actual exported function `getLyricVisualHierarchy` extracted directly from `KineticLyrics.tsx`.
   - Distances $d = 0, 1, 2, 3, 4, 10, 50, 1000$ verified to match exact required scale, opacity, and blur values.
   - Symmetry property $f(\text{active} - k) = f(\text{active} + k)$ holds for all $k \ge 0$.
   - Accessibility mode (`prefersReducedMotion = true`) removes blur filters (`blur(0px)`) and sets uniform scale (`1.0`), preventing GPU compositor overhead while retaining opacity steps.

3. **Click-to-Seek & Auto-Scroll Integration**:
   - Clicking a line triggers `seekTo(line.timeMs)`, which updates `currentTimeMs`, `seekTarget`, and `activeLineIndex` in `usePlayerStore`.
   - Fuzz testing across 100 randomized seek positions verified deterministic clamping to $[0, \text{durationMs}]$ and correct active line resolution under manual sync offsets $[-500\text{ms}, +500\text{ms}]$.
   - Manual scroll pause allows users to browse distant lyrics without the viewport yanking back during live playback. The 3.5s timeout debounce prevents stuttering, and the `"Sync to Playhead"` pill provides immediate, deterministic recapture of the playhead position.

4. **Parser & High-Load Stress Resilience**:
   - In `C2.M2.S05.1` to `C2.M2.S05.5`, multi-timestamp lines (e.g. `[00:10.50][00:25.80]...`) were expanded into individual chronological lines.
   - Parsing a 5,000-line concert LRC file completed in $< 15\text{ms}$, and 10,000 binary search queries executed in $< 20\text{ms}$.

## 3. Caveats

- Browser DOM `scrollIntoView({ behavior: 'smooth', block: 'center' })` behavior relies on the browser's native layout engine. Simulated geometry tests verified the arithmetic target offsets ($174\text{px}$ from container center), but native scroll velocity smoothing is handled by the browser rendering thread.
- No other caveats; all code, types, and build scripts were verified directly.

## 4. Conclusion

**Verdict: APPROVE**

Milestone 2 (LRC Synced Lyrics & Kinetic Typography Viewport) satisfies all requirements from `ORIGINAL_REQUEST.md`, `PROJECT.md`, and `DISPATCH.md`:
1. Framer Motion spring physics constants are verified as `stiffness: 180, damping: 25`.
2. Progressive blur (0px, 1px, 3px, 6px), scale (1.04, 0.98, 0.95, 0.92), and opacity (1.0, 0.55, 0.35, 0.15) formulas are verified.
3. Click-to-seek seeking and active line detection are verified.
4. Auto-centering scroll engine, 3.5s manual scroll suspension, and "Sync to Playhead" pill interaction are verified.
5. Next.js production build (`npm run build`) and comprehensive 4-tier test suite (553 total tests) are 100% green.

## 5. Verification Method

To independently verify these results:

1. **Run Challenger 2 Milestone 2 Stress Test Suite**:
   ```powershell
   node tests/challenger2_m2_stress.test.mjs
   ```
   *Expected output*: 26 passed, 0 failed.

2. **Run Comprehensive 4-Tier Test Suite**:
   ```powershell
   node tests/run-all.mjs
   ```
   *Expected output*: 527 passed, 0 failed.

3. **Verify Next.js Production Build**:
   ```powershell
   npm run build
   ```
   *Expected output*: Compiled successfully, static pages generated (5/5), exit code 0.

4. **Inspect Source File**:
   - `src/components/visualizer/KineticLyrics.tsx` (lines 9–14 for spring constants, lines 21–77 for visual hierarchy, lines 98–162 for auto-centering and click-to-seek).
