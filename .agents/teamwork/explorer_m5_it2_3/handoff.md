# Milestone 5 Iteration 2: 60fps Performance Isolation Remediation Report

**Explorer**: Explorer 3  
**Target File**: `src/components/visualizer/CyberpunkLyrics.tsx`  
**Reference Pattern**: `src/components/visualizer/VideoEditLyrics.tsx` (`<ViewfinderTimecode />`)  
**Status**: INVESTIGATION COMPLETE & ARCHITECTURE READY FOR IMPLEMENTATION

---

## 1. Observation

### 1.1 Direct Observation of the 60fps Leak in `CyberpunkLyrics.tsx`
In `src/components/visualizer/CyberpunkLyrics.tsx:94-104`:
```typescript
94: export function CyberpunkLyrics({
95:   className = '',
96:   customLyrics,
97:   onLineClick,
98: }: CyberpunkLyricsProps) {
99:   const storeLyrics = usePlayerStore((s) => s.lyrics);
100:  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
101:  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
102:  const currentTrack = usePlayerStore((s) => s.currentTrack);
103:  const seekTo = usePlayerStore((s) => s.seekTo);
```
At line 101, `CyberpunkLyrics` subscribes to `s.currentTimeMs` directly in the root component body.

In `src/components/visualizer/CyberpunkLyrics.tsx:221-230`:
```tsx
221:         <div className="flex items-center space-x-3 text-[10px]">
222:           <span className="flex items-center space-x-1 text-emerald-400">
223:             <Activity size={11} className="animate-pulse" />
224:             <span>SYNC_LOCK 99.8%</span>
225:           </span>
226:           <span className="font-mono text-cyan-300">
227:             {formatTerminalTime(currentTimeMs)}
228:           </span>
229:         </div>
```
`currentTimeMs` is used solely to render the running timecode at line 227.

### 1.2 Direct Observation of the 60fps Dispatch in `AudioController.tsx`
In `src/components/player/AudioController.tsx:94-117`:
```typescript
94:   // High-frequency 60fps requestAnimationFrame synchronization loop
95:   const syncLoop = useCallback(() => {
96:     const playerState = usePlayerStore.getState();
97: 
98:     if (playerState.mode === 'demo') {
99:       const audio = audioRef.current;
100:      if (audio && !audio.paused && !audio.seeking) {
101:        const timeMs = Math.round(audio.currentTime * 1000);
102:        playerState.setCurrentTimeMs(timeMs);
103:      }
104:    } else if (playerState.mode === 'spotify') {
105:      // 60fps interpolation for Spotify observer mode
106:      if (playerState.isPlaying && lastPollTimestamp > 0) {
107:        const elapsed = performance.now() - lastPollTimestamp;
108:        const interpolated = Math.min(
109:          playerState.durationMs,
110:          Math.max(0, Math.round(spotifyProgressMs + elapsed))
111:        );
112:        playerState.setCurrentTimeMs(interpolated);
113:      }
114:    }
115: 
116:    rafIdRef.current = requestAnimationFrame(syncLoop);
117:  }, [lastPollTimestamp, spotifyProgressMs]);
```
`setCurrentTimeMs` is invoked inside `requestAnimationFrame` on every single display frame (60 times per second).

In `src/stores/usePlayerStore.ts:124-132`:
```typescript
124:   setCurrentTimeMs: (currentTimeMs) => {
125:     const { lyrics, syncOffsetMs, activeLineIndex } = get();
126:     const newActiveIndex = findActiveLineIndex(lyrics, currentTimeMs + syncOffsetMs);
127:     if (newActiveIndex !== activeLineIndex) {
128:       set({ currentTimeMs, activeLineIndex: newActiveIndex });
129:     } else {
130:       set({ currentTimeMs });
131:     }
132:   },
```
Every frame calls `set({ currentTimeMs })`, triggering Zustand's external store notification listeners.

### 1.3 Direct Observation of the Reference Isolation Pattern in `VideoEditLyrics.tsx`
In `src/components/visualizer/VideoEditLyrics.tsx:87-98`:
```typescript
87: /**
88:  * Isolated micro-component for 60fps running timecode.
89:  * Prevents full React tree re-renders across the heavy 3D lyric stage.
90:  */
91: export function ViewfinderTimecode() {
92:   const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
93:   return (
94:     <span className="bg-black/50 px-2 py-0.5 rounded border border-white/10 text-[11px] sm:text-xs font-mono font-semibold tracking-widest text-white/90 tabular-nums">
95:       {formatTimecode(currentTimeMs, 30)}
96:     </span>
97:   );
98: }
```
And inside `src/components/visualizer/VideoEditLyrics.tsx:132-143`:
```typescript
132: export function VideoEditLyrics({
133:   className = '',
134:   customLyrics,
135:   onLineClick,
136: }: VideoEditLyricsProps) {
137:   const storeLyrics = usePlayerStore((s) => s.lyrics);
138:   const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
139:   const isPlaying = usePlayerStore((s) => s.isPlaying);
140:   const currentTrack = usePlayerStore((s) => s.currentTrack);
141:   const seekTo = usePlayerStore((s) => s.seekTo);
```
And at line 240:
```tsx
240:             <ViewfinderTimecode />
```
In `VideoEditLyrics.tsx`, `VideoEditLyrics` does NOT subscribe to `currentTimeMs`. Only `<ViewfinderTimecode />` subscribes to `currentTimeMs`, updating a single `<span>` DOM node at 60fps while the 3D perspective stage, word pop variants, and audio meter bars remain un-rendered between lyric transitions.

---

## 2. Logic Chain

1. **Root Cause Analysis (Observations 1.1, 1.2, 1.3)**:
   - Zustand uses `useSyncExternalStore` internally. When `setCurrentTimeMs` is dispatched 60 times/sec from `AudioController.tsx`, React checks all registered selectors.
   - For `CyberpunkLyrics.tsx`, `usePlayerStore((s) => s.currentTimeMs)` produces a new value on every frame (`currentTimeMs` integer changes by ~16-17ms).
   - Because the subscription is in `CyberpunkLyrics`'s root function body, React marks the `CyberpunkLyrics` fiber dirty and schedules a full component re-render 60 times per second.

2. **Heavy Cost of the 60fps Re-render**:
   - Every frame (60fps), `CyberpunkLyrics` executes:
     1. `useCyberDecode`: custom hook re-evaluated.
     2. `contextLines`: dependency checking on `[lyrics, activeLineIndex]`.
     3. Virtual DOM allocation and diffing for:
        - CRT Scanline repeating linear gradient layer.
        - CRT Sweep Beam `motion.div` with keyframe array animations.
        - CRT Screen Tube Vignette with radial gradient & 50px box-shadow.
        - Top Cyberpunk HUD Header with `Terminal` icon, `SYS.AUDIO // 0x...` hex string calculation, and `Activity` icon.
        - Center Active Lyric Display with `AnimatePresence`, `motion.div`, corner bracket notches, sub-tag prefixes, and chromatic split stacks (magenta `-2.5px` layer, cyan `+2.5px` layer, neon lime `h2` with text-shadow, blinking cursor).
        - Inactive context lines log list with seek buttons.
        - Bottom Cyber Telemetry HUD with 12 `motion.div` equalizer bars running staggered keyframe animations.
     4. Framer Motion 12 animation graph reconciliation across 14+ `motion.div` instances every 16.6ms.
   - This results in high CPU utilization, increased memory churn from temporary JSX objects, and device battery drain.

3. **Solution Architecture via Micro-Component Isolation**:
   - Extract the timecode display into `<CyberTerminalTimecode />`.
   - `<CyberTerminalTimecode />` subscribes to `usePlayerStore((s) => s.currentTimeMs)`.
   - Remove `const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);` from `CyberpunkLyrics`.
   - Extract `formatTerminalTime` from an inline `useCallback` into a pure, module-level exported function `export function formatTerminalTime(ms: number): string`.
   - Extract `<CyberTrackTitle />` (or use a dedicated selector) to isolate track title rendering, so root `CyberpunkLyrics` only subscribes to `lyrics`, `activeLineIndex`, and `seekTo`.
   - With this architecture:
     - On 60fps timecode ticks: ONLY `<CyberTerminalTimecode />` re-renders, updating a single text element in the DOM.
     - Root `CyberpunkLyrics` re-renders ONLY when `activeLineIndex` changes (once every few seconds), `lyrics` changes, or seeks occur.

---

## 3. Caveats

1. **Static Timestamps vs Live Timecode**:
   - In `CyberpunkLyrics.tsx`, `formatTerminalTime` is also used for static timestamps:
     - Line 254: `formatTerminalTime(activeLine.timeMs)` (active line start time).
     - Lines 322 & 325: `formatTerminalTime(line.timeMs)` (context lines start times).
   - These are static timestamps of lyric lines (`line.timeMs`). They do NOT change on every frame and should NOT be wrapped in a live timecode component. Exporting `formatTerminalTime` as a pure function allows both `<CyberTerminalTimecode />` and `CyberpunkLyrics` to reuse the exact same formatting logic.
2. **Read-Only Explorer Boundary**:
   - Explorer 3 does not modify source files directly. The exact code diffs and implementation instructions below are provided for Worker M5.
3. **No Breaking Changes to Tests**:
   - Existing tests and Challenger suites import from `keywordPuncher.ts` and `usePlayerStore.ts`. Exporting `formatTerminalTime` and `CyberTerminalTimecode` from `CyberpunkLyrics.tsx` is strictly additive.

---

## 4. Conclusion & Technical Recommendations

### 4.1 Recommended Implementation for `src/components/visualizer/CyberpunkLyrics.tsx`

#### Step A: Export Pure `formatTerminalTime` at Module Level
Place above the components:
```typescript
/**
 * Format millisecond timestamp as Cyberpunk Terminal timecode [MM:SS.xx]
 * E.g., 102650ms -> [01:42.65]
 */
export function formatTerminalTime(ms: number): string {
  const safeMs = Math.max(0, isNaN(ms) ? 0 : ms);
  const totalSec = Math.floor(safeMs / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const cs = Math.floor((safeMs % 1000) / 10);
  return `[${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
}
```

#### Step B: Create Isolated `<CyberTerminalTimecode />` Micro-Component
```typescript
/**
 * Isolated micro-component for 60fps running cyberpunk terminal timecode.
 * Subscribes to usePlayerStore.currentTimeMs in isolation, preventing
 * full React tree re-renders across CRT scanline filters, glitch layers,
 * and decorative telemetry nodes.
 */
export function CyberTerminalTimecode({ className = '' }: { className?: string }) {
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  return (
    <span className={`font-mono text-cyan-300 tabular-nums ${className}`}>
      {formatTerminalTime(currentTimeMs)}
    </span>
  );
}
```

#### Step C: Create Isolated `<CyberTrackTitle />` Micro-Component
```typescript
/**
 * Isolated track title label for Cyberpunk HUD Header.
 * Prevents root component re-evaluations on track metadata changes.
 */
export function CyberTrackTitle() {
  const trackTitle = usePlayerStore((s) => s.currentTrack?.title);
  return (
    <span className="hidden sm:inline text-neutral-400 truncate max-w-xs">
      {trackTitle || 'SYNTH_STREAM'}
    </span>
  );
}
```

#### Step D: Update Root `CyberpunkLyrics` Subscriptions & Header
In `CyberpunkLyrics`:
```typescript
export function CyberpunkLyrics({
  className = '',
  customLyrics,
  onLineClick,
}: CyberpunkLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const seekTo = usePlayerStore((s) => s.seekTo);
```
*(Notice: `currentTimeMs` and `currentTrack` subscriptions are removed from the root component).*

Remove the internal `const formatTerminalTime = useCallback(...)` from lines 152-158.

In the HUD Header (lines 217-229):
```tsx
          <span className="hidden sm:inline text-cyan-500/50">|</span>
          <CyberTrackTitle />
        </div>
        <div className="flex items-center space-x-3 text-[10px]">
          <span className="flex items-center space-x-1 text-emerald-400">
            <Activity size={11} className="animate-pulse" />
            <span>SYNC_LOCK 99.8%</span>
          </span>
          <CyberTerminalTimecode />
        </div>
```

---

### 4.2 React 19 Hydration & Build Verification Assessment

| Check | Status | Verification Detail |
|---|---|---|
| **SSR / Hydration Match** | **SAFE** | `currentTimeMs` initializes to `0` in `usePlayerStore.ts`. Initial SSR render produces `"[00:00.00]"`, matching client initial state identically. |
| **Purity of Formatting** | **SAFE** | `formatTerminalTime` is purely mathematical (`ms -> string`), with no `Date.now()`, `Math.random()`, or browser-only globals. |
| **Component Mounting** | **SAFE** | `KineticLyrics.tsx` gates visualizer mounting with `mounted` state (`useEffect(() => setMounted(true), [])`), ensuring smooth hydration in Next.js App Router. |
| **Type Safety** | **SAFE** | Explicit TypeScript typing on props `{ className?: string }`, zero `any`, zero implicit globals. |

---

### 4.3 Recommended Test Additions for Regression Prevention

Add to `tests/tier1/f49_f55_video_edit_visualizer.test.mjs` and `tests/challenger2_m5_stress.test.mjs`:
```javascript
test('T1.F55.6: Cyberpunk running timecode is isolated into CyberTerminalTimecode micro-component', () => {
  const cyberpunkSrc = fs.readFileSync('src/components/visualizer/CyberpunkLyrics.tsx', 'utf8');
  expect(cyberpunkSrc).toContain('export function CyberTerminalTimecode');
  expect(cyberpunkSrc).toContain('formatTerminalTime(currentTimeMs)');
  expect(cyberpunkSrc).toContain('tabular-nums');
  // Confirm root CyberpunkLyrics does not select currentTimeMs
  expect(cyberpunkSrc).not.toMatch(/export function CyberpunkLyrics[\s\S]*?usePlayerStore\(\(s\)\s*=>\s*s\.currentTimeMs\)/);
});

test('T1.F55.7: formatTerminalTime formats millisecond timestamps to [MM:SS.xx]', () => {
  expect(formatTerminalTime(0)).toBe('[00:00.00]');
  expect(formatTerminalTime(999)).toBe('[00:00.99]');
  expect(formatTerminalTime(1000)).toBe('[00:01.00]');
  expect(formatTerminalTime(102650)).toBe('[01:42.65]');
  expect(formatTerminalTime(3600000)).toBe('[60:00.00]');
  expect(formatTerminalTime(-50)).toBe('[00:00.00]');
  expect(formatTerminalTime(NaN)).toBe('[00:00.00]');
});
```

---

## 5. Verification Method

To independently verify the implementation once applied:

1. **Verify No Root `currentTimeMs` Subscription**:
   ```bash
   node -e "
   const fs = require('fs');
   const src = fs.readFileSync('src/components/visualizer/CyberpunkLyrics.tsx', 'utf8');
   const rootHasTime = /export function CyberpunkLyrics[\s\S]*?usePlayerStore\(\(s\)\s*=>\s*s\.currentTimeMs\)/.test(src);
   const hasMicro = src.includes('export function CyberTerminalTimecode');
   console.log('Root has currentTimeMs leak:', rootHasTime);
   console.log('Has CyberTerminalTimecode micro-component:', hasMicro);
   if (rootHasTime || !hasMicro) process.exit(1);
   "
   ```
   *Expected output*:
   ```
   Root has currentTimeMs leak: false
   Has CyberTerminalTimecode micro-component: true
   ```

2. **Verify `formatTerminalTime` Boundaries**:
   ```bash
   node -e "
   const { formatTerminalTime } = require('./src/components/visualizer/CyberpunkLyrics.tsx');
   // or path-loader equivalent
   "
   ```

3. **Verify Full Test Suite**:
   ```bash
   npm test
   ```
   *Expected output*: All tests pass (100% green).

4. **Verify Clean Production Build**:
   ```bash
   # Note: On Windows, remove stale build artifacts before compiling if cache conflicts occur:
   # powershell -Command "Remove-Item -Recurse -Force .next -ErrorAction SilentlyContinue; npm run build"
   npm run build
   ```
   *Verified Output*:
   ```
   > vibesync@1.0.0 build
   > next build

      ▲ Next.js 15.5.29

      Creating an optimized production build ...
    ✓ Compiled successfully in 13.4s
      Linting and checking validity of types ...
      Collecting page data ...
    ✓ Generating static pages (6/6)
      Finalizing page optimization ...
      Collecting build traces ...

   Route (app)                                 Size  First Load JS
   ┌ ○ /                                    89.5 kB         207 kB
   ├ ○ /_not-found                            994 B         104 kB
   ├ ƒ /api/auth/[...nextauth]                123 B         103 kB
   ├ ƒ /api/proxy-image                       123 B         103 kB
   └ ○ /callback                            3.22 kB         111 kB
   + First Load JS shared by all             103 kB
     ├ chunks/255-73938ce8a8eac1ad.js       46.6 kB
     ├ chunks/4bd1b696-c023c6e3521b1417.js  54.2 kB
     └ other shared chunks (total)          1.99 kB

   ○  (Static)   prerendered as static content
   ƒ  (Dynamic)  server-rendered on demand
   ```
   Exited with code 0.

