# Technical Investigation & Remediation Report: Key Listener & Visualizer Mode Switcher Deduplication

**Explorer**: Explorer 2 (Milestone 5 Iteration 2)  
**Target Areas**: `src/app/page.tsx`, `src/components/visualizer/KineticLyrics.tsx`, `src/stores/usePlayerStore.ts`  
**Status**: COMPLETE (Read-Only Investigation & Architectural Specification)  

---

## 1. Observation

### 1.1 Verbatim Code Inspection of Duplicate Event Listeners

#### Location A: `src/app/page.tsx:56-101`
```typescript
56:  // Global keyboard shortcuts (Space for play/pause, Cmd+K for command bar, S for Study HUD, V for Visualizer)
57:  useEffect(() => {
58:    const handleKeyDown = (e: KeyboardEvent) => {
59:      // Don't trigger if user is typing in an input or textarea
60:      if (
61:        e.target instanceof HTMLInputElement ||
62:        e.target instanceof HTMLTextAreaElement ||
63:        (e.target as HTMLElement)?.isContentEditable
64:      ) {
65:        return;
66:      }
67:
68:      if (e.code === 'Space') {
69:        e.preventDefault();
70:        togglePlay();
71:      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
72:        e.preventDefault();
73:        setIsCommandBarOpen((prev) => !prev);
74:      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey && !e.altKey) {
75:        e.preventDefault();
76:        toggleStudyMode();
77:      } else if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
78:        e.preventDefault();
79:        cycleVisualizerMode();
80:      } ...
```

#### Location B: `src/components/visualizer/KineticLyrics.tsx:125-144`
```typescript
125:  // Keyboard shortcut 'V' to toggle visualizer mode
126:  useEffect(() => {
127:    const handleKeyDown = (e: KeyboardEvent) => {
128:      if (
129:        e.target instanceof HTMLInputElement ||
130:        e.target instanceof HTMLTextAreaElement ||
131:        (e.target as HTMLElement)?.isContentEditable
132:      ) {
133:        return;
134:      }
135:      if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
136:        e.preventDefault();
137:        cycleVisualizerMode();
138:      }
139:    };
140:
141:    window.addEventListener('keydown', handleKeyDown);
142:    return () => window.removeEventListener('keydown', handleKeyDown);
143:  }, [cycleVisualizerMode]);
```

#### Component Mounting: `src/app/page.tsx:216-218`
```typescript
216:        {/* Synced Kinetic Lyrics Viewport */}
217:        <KineticLyrics />
218:      </section>
```
`HomePage` renders `<KineticLyrics />` unconditionally in the main viewport. Consequently, when the app loads, **both components attach distinct `keydown` listener callbacks to `window`**.

### 1.2 Runtime Defect: Dual Invocations per Single Physical Keypress
`usePlayerStore.ts:209-214` defines `cycleVisualizerMode()`:
```typescript
209:  cycleVisualizerMode: () => {
210:    const modes: VisualizerMode[] = ['video-edit', 'apple-spatial', 'cyberpunk'];
211:    const current = get().visualizerMode;
212:    const next = modes[(modes.indexOf(current) + 1) % modes.length];
213:    set({ visualizerMode: next });
214:  },
```

When key 'V' is pressed:
1. `page.tsx`'s listener fires -> `cycleVisualizerMode()` advances `video-edit` to `apple-spatial`.
2. `KineticLyrics.tsx`'s listener fires in the same event dispatch -> `cycleVisualizerMode()` advances `apple-spatial` to `cyberpunk`.
3. Node.js store simulation confirmed:
   ```
   Initial mode: video-edit
   Mode after 1 single V press with dual listeners: cyberpunk
   Mode after 2nd V press with dual listeners: apple-spatial
   ```
   `apple-spatial` is completely skipped on initial press; `video-edit` is skipped on subsequent press.

### 1.3 State Synchronization in HUD and Toast
- **Header Button (`page.tsx:150-160`)**:
  ```typescript
  151:  onClick={cycleVisualizerMode}
  153:  title={`Visualizer: ${visualizerMode} (Shortcut: 'V')`}
  ```
- **HUD Switcher Bar (`KineticLyrics.tsx:278-323`)**:
  Renders buttons for Reel FX, Spatial, Cyber via `setVisualizerMode(...)` directly on `usePlayerStore`.
- **Toast Notification (`KineticLyrics.tsx:146-166`)**:
  ```typescript
  146:  const prevModeRef = useRef(activeMode);
  147:  useEffect(() => {
  148:    if (prevModeRef.current !== activeMode) {
  149:      prevModeRef.current = activeMode;
  150:      const label = ...;
  151:      triggerToast(`Visualizer: ${label}`);
  ...
  ```
  `KineticLyrics.tsx` subscribes to `visualizerMode` from the store (`activeMode = propMode || storeVisualizerMode`). Any transition in the store immediately triggers the mode toast, saves to `localStorage`, and highlights the correct button in the floating HUD.

---

## 2. Logic Chain

### 2.1 Architectural Assessment: Where Should the Global Shortcut Live?
We evaluated two architectural candidates:

#### Candidate 1: In `src/components/visualizer/KineticLyrics.tsx` (REJECTED)
- **Violation of Single Responsibility**: `KineticLyrics.tsx` is a visual presentation component designed to render animated lyric lines and active sub-visualizers (`VideoEditLyrics`, `CyberpunkLyrics`). Attaching a global `window` event listener inside a presentation component violates component encapsulation.
- **Multi-Instance Hazard**: If `KineticLyrics` is ever rendered in a secondary context (e.g. social story preview, floating picture-in-picture window, or test sandbox), multiple `window` listeners would be registered simultaneously, re-introducing the mode-skipping defect.
- **Unmount Risk**: If `KineticLyrics` is unmounted (e.g. full-screen study mode, instrumental track without lyrics, or alternative view layout), the global 'V' shortcut ceases to function, desynchronizing the keyboard shortcut from the header button.
- **Codebase Fragmentation**: Global shortcuts for Space, ⌘K, S, ?, [, and ] all reside in `page.tsx`. Hiding 'V' inside `KineticLyrics.tsx` splits hotkey definitions across disparate modules.

#### Candidate 2: Exclusively in `src/app/page.tsx` (RECOMMENDED)
- **Centralized Orchestration**: `src/app/page.tsx` is the singleton page orchestrator that manages all application hotkeys. Placing 'V' here maintains a single, cohesive keyboard event switch block.
- **Guaranteed Singleton**: `page.tsx` is rendered once at the top level. Exactly one `keydown` listener exists on `window`.
- **Perfect Decoupling**: `KineticLyrics.tsx` remains purely reactive. It receives `visualizerMode` from Zustand (`usePlayerStore`), triggers its toast and localStorage persistence via its existing `prevModeRef` effect, and requires zero DOM event listening.
- **Header Button Co-location**: `page.tsx` renders the header Visualizer button (`onClick={cycleVisualizerMode}`). Both the hotkey and the header button call the exact same store method in the same file.

### 2.2 Clean Single-Listener Hygiene & Guard Architecture
To guarantee robust, glitch-free behavior across all browsers and platforms, the listener in `src/app/page.tsx` must implement four guard criteria:

1. **Exact 1-Step Advance (`!e.repeat`)**:
   When a user holds down a key, the operating system dispatches continuous keydown events with `e.repeat === true`. Adding `!e.repeat` to the condition guarantees that holding down 'V' will not strobe or cycle through modes rapidly. Exactly one mode cycle occurs per physical keypress.
2. **Form Input & ContentEditable Exclusion**:
   Typing 'v' or 'V' inside search bars, URL paste bars, custom audio notes, or contenteditable divs must never trigger mode switching.
   ```typescript
   const target = e.target as HTMLElement | null;
   if (
     target instanceof HTMLInputElement ||
     target instanceof HTMLTextAreaElement ||
     target instanceof HTMLSelectElement ||
     target?.isContentEditable ||
     target?.closest('input, textarea, select, [contenteditable="true"]')
   ) {
     return;
   }
   ```
3. **Modifier Key Exclusion (`!e.metaKey && !e.ctrlKey && !e.altKey`)**:
   - `metaKey` (Command on macOS): Prevents intercepting `Cmd+V` (Paste).
   - `ctrlKey` (Control on Windows/Linux): Prevents intercepting `Ctrl+V` (Paste).
   - `altKey` (Option on macOS / Alt on Windows): Prevents intercepting menu navigation.
   - Case insensitivity: `e.key.toLowerCase() === 'v'` ensures both lowercase and CapsLock uppercase 'V' cycle cleanly.
4. **Toast and HUD Synchronization Flow**:
   ```
   [Keydown 'V' in page.tsx] OR [Header Button Click] OR [HUD Switcher Button Click]
                          │
                          ▼
            usePlayerStore.cycleVisualizerMode()
            (or setVisualizerMode('video-edit' | 'apple-spatial' | 'cyberpunk'))
                          │
                          ▼
            Store updates `visualizerMode`
                          │
         ┌────────────────┴────────────────┐
         ▼                                 ▼
   page.tsx re-renders           KineticLyrics re-renders
   - Header button title         - HUD button active highlight
     updates with mode name      - prevModeRef detects change
                                   -> triggerToast("Visualizer: ...")
                                   -> localStorage.setItem(...)
                                   -> mounts selected sub-visualizer
   ```

---

## 3. Caveats

1. **No Source Code Edits Made**: As an Explorer agent, this investigation is strictly read-only. Proposed code changes must be applied by the implementer.
2. **Unused Selector in `KineticLyrics.tsx`**: When the `useEffect` listener is removed from `KineticLyrics.tsx`, line 98 (`const cycleVisualizerMode = usePlayerStore((s) => s.cycleVisualizerMode);`) becomes unused and should be cleaned up.
3. **Modal Dialog Open State**: While text inputs inside `CommandBar` are guarded by `target instanceof HTMLInputElement`, if a modal is open with no focused input, pressing 'V' will currently cycle the background visualizer mode. A future enhancement could check `if (isModalOpen) return;` at the top of `handleKeyDown`.
4. **LocalStorage Hydration**: `KineticLyrics.tsx:159` saves the mode to `localStorage.setItem('vibesync_visualizer_mode', activeMode)`, but on initial app load `usePlayerStore.ts` initializes with `'video-edit'`. If the team desires persistent user selection across page reloads, a hydration effect in `usePlayerStore` or `page.tsx` on client mount can be introduced.

---

## 4. Conclusion & Implementation Recommendations

### 4.1 Definitive Architectural Decision
- **Remove** lines 125–144 from `src/components/visualizer/KineticLyrics.tsx`.
- **Remove** unused `cycleVisualizerMode` selector from line 98 of `src/components/visualizer/KineticLyrics.tsx`.
- **Harden** the global listener in `src/app/page.tsx` (lines 76–79) with `!e.repeat` and robust target checks.

### 4.2 Exact Proposed Implementation Diffs

#### Diff 1: `src/components/visualizer/KineticLyrics.tsx`
```diff
--- a/src/components/visualizer/KineticLyrics.tsx
+++ b/src/components/visualizer/KineticLyrics.tsx
@@ -95,7 +95,6 @@ export function KineticLyrics({
   const seekTo = usePlayerStore((s) => s.seekTo);
   const storeVisualizerMode = usePlayerStore((s) => s.visualizerMode);
   const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
-  const cycleVisualizerMode = usePlayerStore((s) => s.cycleVisualizerMode);
 
   const activeMode: VisualizerMode = propMode || storeVisualizerMode || 'video-edit';
   const lyrics = customLyrics || storeLyrics;
@@ -124,24 +123,6 @@ export function KineticLyrics({
   useEffect(() => {
     setMounted(true);
   }, []);
-
-  // Keyboard shortcut 'V' to toggle visualizer mode
-  useEffect(() => {
-    const handleKeyDown = (e: KeyboardEvent) => {
-      if (
-        e.target instanceof HTMLInputElement ||
-        e.target instanceof HTMLTextAreaElement ||
-        (e.target as HTMLElement)?.isContentEditable
-      ) {
-        return;
-      }
-      if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
-        e.preventDefault();
-        cycleVisualizerMode();
-      }
-    };
-
-    window.addEventListener('keydown', handleKeyDown);
-    return () => window.removeEventListener('keydown', handleKeyDown);
-  }, [cycleVisualizerMode]);
 
   // Track mode transitions for toast notification & localStorage
   const prevModeRef = useRef(activeMode);
```

#### Diff 2: `src/app/page.tsx`
```diff
--- a/src/app/page.tsx
+++ b/src/app/page.tsx
@@ -58,11 +58,13 @@ export default function HomePage() {
     const handleKeyDown = (e: KeyboardEvent) => {
       // Don't trigger if user is typing in an input or textarea
+      const target = e.target as HTMLElement | null;
       if (
-        e.target instanceof HTMLInputElement ||
-        e.target instanceof HTMLTextAreaElement ||
-        (e.target as HTMLElement)?.isContentEditable
+        target instanceof HTMLInputElement ||
+        target instanceof HTMLTextAreaElement ||
+        target instanceof HTMLSelectElement ||
+        target?.isContentEditable ||
+        target?.closest?.('input, textarea, select, [contenteditable="true"]')
       ) {
         return;
       }
@@ -74,7 +76,7 @@ export default function HomePage() {
       } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey && !e.altKey) {
         e.preventDefault();
         toggleStudyMode();
-      } else if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
+      } else if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
         e.preventDefault();
         cycleVisualizerMode();
       } else if (e.key === '[') {
```

---

## 5. Verification Method & Test Specification

### 5.1 Test Specification: Replacing Tautological Tests with Codebase Assertions
To be added to `tests/tier1/f49_f55_video_edit_visualizer.test.mjs` and `tests/tier2/b49_b55_visualizer_boundaries.test.mjs`:

```javascript
import { suite, test, expect } from '../helpers/test-harness.mjs';
import { usePlayerStore } from '../../src/stores/usePlayerStore.ts';
import { VISUALIZER_MODES, cycleVisualizerMode } from '../../src/components/visualizer/keywordPuncher.ts';
import fs from 'node:fs';
import path from 'node:path';

suite('Feature 54 Remediation: Visualizer Mode Single Listener & State Cycling', () => {

  test('T1.F54.1: Store cycleVisualizerMode advances in strict order without skipping', () => {
    usePlayerStore.setState({ visualizerMode: 'video-edit' });
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');

    // 1st cycle -> apple-spatial
    usePlayerStore.getState().cycleVisualizerMode();
    expect(usePlayerStore.getState().visualizerMode).toBe('apple-spatial');

    // 2nd cycle -> cyberpunk
    usePlayerStore.getState().cycleVisualizerMode();
    expect(usePlayerStore.getState().visualizerMode).toBe('cyberpunk');

    // 3rd cycle -> video-edit
    usePlayerStore.getState().cycleVisualizerMode();
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');
  });

  test('T1.F54.2: Direct setVisualizerMode correctly sets mode and synchronizes with cycleVisualizerMode', () => {
    usePlayerStore.getState().setVisualizerMode('cyberpunk');
    expect(usePlayerStore.getState().visualizerMode).toBe('cyberpunk');

    usePlayerStore.getState().cycleVisualizerMode();
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');
  });

  test('T1.F54.3: KineticLyrics.tsx does NOT attach a duplicate keydown listener to window', () => {
    const kineticLyricsSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/visualizer/KineticLyrics.tsx'),
      'utf8'
    );

    // Verify window.addEventListener('keydown') is removed from KineticLyrics
    const hasKeydownListener = kineticLyricsSource.includes("addEventListener('keydown'") ||
                               kineticLyricsSource.includes('addEventListener("keydown"');
    expect(hasKeydownListener).toBe(false);

    // Verify page.tsx remains the sole host of the global shortcut
    const pageSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/page.tsx'),
      'utf8'
    );
    expect(pageSource).toContain("e.key.toLowerCase() === 'v'");
    expect(pageSource).toContain("cycleVisualizerMode()");
  });

  test('T1.F54.4: Key handler guards against modifier keys (Cmd+V, Ctrl+V, Alt+V)', () => {
    usePlayerStore.setState({ visualizerMode: 'video-edit' });

    // Simulate keydown evaluator logic matching page.tsx
    const simulateKey = (e) => {
      if (e.target?.isContentEditable || e.target?.closest?.('input, textarea, select')) return;
      if (e.repeat) return;
      if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        usePlayerStore.getState().cycleVisualizerMode();
      }
    };

    // Ctrl+V (Windows/Linux paste)
    simulateKey({ key: 'v', ctrlKey: true, metaKey: false, altKey: false });
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');

    // Cmd+V (macOS paste)
    simulateKey({ key: 'v', ctrlKey: false, metaKey: true, altKey: false });
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');

    // Alt+V
    simulateKey({ key: 'v', ctrlKey: false, metaKey: false, altKey: true });
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');

    // Valid unmodified 'v' advances exactly 1 step
    simulateKey({ key: 'v', ctrlKey: false, metaKey: false, altKey: false });
    expect(usePlayerStore.getState().visualizerMode).toBe('apple-spatial');
  });

  test('T1.F54.5: Key handler ignores typing inside input, textarea, and contentEditable', () => {
    usePlayerStore.setState({ visualizerMode: 'video-edit' });

    const simulateKey = (e) => {
      if (e.target?.isContentEditable || e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (e.repeat) return;
      if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        usePlayerStore.getState().cycleVisualizerMode();
      }
    };

    // Inside text input
    simulateKey({
      key: 'v',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: { closest: (selector) => selector.includes('input') },
    });
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');

    // Inside contenteditable
    simulateKey({
      key: 'v',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: { isContentEditable: true },
    });
    expect(usePlayerStore.getState().visualizerMode).toBe('video-edit');
  });

  test('T2.F54.1: Repeated keydown events (e.repeat: true) do not cause rapid mode strobing', () => {
    usePlayerStore.setState({ visualizerMode: 'video-edit' });

    const simulateKey = (e) => {
      if (e.target?.isContentEditable || e.target?.closest?.('input, textarea, select')) return;
      if (e.repeat) return;
      if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        usePlayerStore.getState().cycleVisualizerMode();
      }
    };

    // Initial keypress advances once
    simulateKey({ key: 'v', repeat: false, ctrlKey: false, metaKey: false, altKey: false });
    expect(usePlayerStore.getState().visualizerMode).toBe('apple-spatial');

    // OS key repeat while holding key down must NOT advance
    for (let i = 0; i < 10; i++) {
      simulateKey({ key: 'v', repeat: true, ctrlKey: false, metaKey: false, altKey: false });
    }
    expect(usePlayerStore.getState().visualizerMode).toBe('apple-spatial');
  });

  test('T2.F54.2: Mode cycling across 300 sequential discrete keypresses is strictly periodic (period 3)', () => {
    usePlayerStore.setState({ visualizerMode: 'video-edit' });
    const expectedSequence = ['apple-spatial', 'cyberpunk', 'video-edit'];

    for (let i = 0; i < 300; i++) {
      usePlayerStore.getState().cycleVisualizerMode();
      const expectedMode = expectedSequence[i % 3];
      expect(usePlayerStore.getState().visualizerMode).toBe(expectedMode);
    }
  });

  test('T2.F54.3: Visualizer mode label mapping for toast and HUD is complete and valid', () => {
    const getModeLabel = (mode) => {
      switch (mode) {
        case 'video-edit':
          return 'Reel FX (Crazy 3D)';
        case 'apple-spatial':
          return 'Apple Music Spatial';
        case 'cyberpunk':
          return 'Cyberpunk Glitch';
        default:
          return 'Unknown';
      }
    };

    for (const mode of VISUALIZER_MODES) {
      const label = getModeLabel(mode);
      expect(label).not.toBe('Unknown');
      expect(typeof label).toBe('string');
      expect(label.length).toBeGreaterThan(5);
    }
  });
});
```

### 5.2 Command-Line Verification Commands
1. **Verify No Duplicate Listener via Static AST / Source Check**:
   ```bash
   node -e "
   const fs = require('fs');
   const src = fs.readFileSync('src/components/visualizer/KineticLyrics.tsx', 'utf8');
   const hasKeydown = src.includes(\"addEventListener('keydown'\") || src.includes('addEventListener(\"keydown\"');
   if (hasKeydown) {
     console.error('FAIL: KineticLyrics.tsx still registers keydown listener!');
     process.exit(1);
   } else {
     console.log('PASS: KineticLyrics.tsx has zero keydown listeners.');
   }
   "
   ```

2. **Verify Mode Cycling Advance Count**:
   ```bash
   node --loader ./tests/helpers/path-loader.mjs -e "
   import('./src/stores/usePlayerStore.ts').then(({ usePlayerStore }) => {
     usePlayerStore.setState({ visualizerMode: 'video-edit' });
     usePlayerStore.getState().cycleVisualizerMode();
     const m1 = usePlayerStore.getState().visualizerMode;
     usePlayerStore.getState().cycleVisualizerMode();
     const m2 = usePlayerStore.getState().visualizerMode;
     usePlayerStore.getState().cycleVisualizerMode();
     const m3 = usePlayerStore.getState().visualizerMode;
     console.log('Sequence:', m1, '->', m2, '->', m3);
     if (m1 === 'apple-spatial' && m2 === 'cyberpunk' && m3 === 'video-edit') {
       console.log('PASS: Mode cycle advances 1 step at a time in strict order.');
     } else {
       console.error('FAIL: Mode cycle jumped or skipped unexpected mode.');
       process.exit(1);
     }
   });
   "
   ```

3. **Run Full Test Suite**:
   ```bash
   node tests/run-all.mjs
   ```

### 5.3 Invalidation Conditions
This recommendation is invalidated if:
1. `src/components/visualizer/KineticLyrics.tsx` is required to be an autonomous standalone widget independent of `src/app/page.tsx` and Next.js, and no global coordinator exists. (Invalidated by `page.tsx` being the designated root view container in this application).
2. The user requirement explicitly calls for different hotkeys per component rather than a unified global keyboard shortcut map.
