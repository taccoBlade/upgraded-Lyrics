# Handoff Report: Crazy "Video Edit" Kinetic Visualizer Engine (Milestone 5)

## 1. Observation

### Codebase & Dependency Baseline
1. **Dependencies (`package.json`)**:
   - `framer-motion`: `^12.4.7` (lines 14: `"framer-motion": "^12.4.7"`). Full support for hardware-accelerated 3D transforms (`transformStyle: 'preserve-3d'`, `perspective: 1200`, `rotateX`, `rotateY`, `z`), spring physics, and `AnimatePresence`.
   - `tailwindcss`: `^3.4.17` (line 30). Supports arbitrary CSS properties (e.g., `[perspective:1200px]`, `[transform-style:preserve-3d]`, `[writing-mode:vertical-rl]`, `[-webkit-text-stroke:2.5px_white]`).
   - `next`: `^15.1.7`, `react`: `^19.0.0`, `zustand`: `^5.0.3`, `lucide-react`: `^1.16.0`.

2. **Existing Lyrics Implementation (`src/components/visualizer/KineticLyrics.tsx`)**:
   - Lines 9–14: Configures `LYRIC_SPRING_CONFIG = { type: 'spring', stiffness: 180, damping: 25, mass: 1 }`.
   - Lines 21–77: Implements `getLyricVisualHierarchy(lineIndex, activeIndex, prefersReducedMotion)` calculating scale (`1.04` down to `0.92`), opacity (`1.0` down to `0.15`), and blur (`0px` to `6px`).
   - Lines 80–83: Directly reads from Zustand `usePlayerStore`: `lyrics`, `activeLineIndex`, `seekTo`.
   - Lines 187–232: Renders a scrollable container with vertical gradient mask:
     `maskImage: 'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)'`.
   - Currently, there is only one visualizer mode ("Apple Music Spatial" vertical blur scroller). No master mode switcher exists.

3. **Store State & Sync Loop (`src/stores/usePlayerStore.ts`)**:
   - Lines 57–91: `PlayerState` defines `currentTimeMs`, `durationMs`, `lyrics: LyricLine[]`, `activeLineIndex`, `currentTrack: CurrentTrack` (with `palette: [string, string, string, string]`).
   - Lines 21–40: `findActiveLineIndex(lyrics, effectiveTimeMs)` binary searches for active lyric line index based on `currentTimeMs + syncOffsetMs`.
   - Lines 117–125: `setCurrentTimeMs` detects when `newActiveIndex !== activeLineIndex` and updates `activeLineIndex`.

4. **App Mount & Viewport Constraints (`src/app/page.tsx`)**:
   - Lines 76–80: Root container `<main className="relative min-h-screen h-[100dvh] w-full overflow-hidden bg-[#05050A] ...">` hosts `<AmbientShader />` at z-index 0.
   - Lines 151–170: Viewport is wrapped in:
     `<section id="lyrics-viewport" className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center max-w-4xl mx-auto px-6 py-4 w-full text-center overflow-hidden">`
   - Lines 46–73: Global keyboard shortcuts handle `Space` (play/pause), `⌘K` (command bar), `S` (study HUD), `?` (shortcuts modal). Shortcut `V` is currently unassigned.

5. **Test Runner Health (`tests/run-all.mjs`)**:
   - Command `node tests/run-all.mjs` executed cleanly:
     `Total Tests Run: 527 | Passed: 527 ✔ | Failed: 0 ✖ | Total Duration: 202.25 ms`.
   - Command `npx tsc --noEmit` executed cleanly with 0 TypeScript compilation errors.

---

## 2. Logic Chain

1. **Need for Modular Visualizer Architecture**:
   - `KineticLyrics.tsx` currently houses the M2 Apple Spatial scroller directly. To support Requirement R1 (Features 49–55), `KineticLyrics.tsx` should become the master switcher routing between:
     - `'video-edit'` (Default: Crazy Video Edit kinetic 3D engine)
     - `'apple-spatial'` (M2 vertical smooth spring scroller)
     - `'cyberpunk'` (CRT scanlines, RGB chromatic displacement, monospace cyber typography)
   - Storing `visualizerMode: 'video-edit' | 'apple-spatial' | 'cyberpunk'` in `usePlayerStore.ts` allows synchronization across viewport buttons, header badges, the `V` hotkey, and automated tests.

2. **Decoupling Word Analysis from Rendering (`keywordPuncher.ts`)**:
   - Rather than embedding parsing logic directly in the React rendering tree, an isolated, pure module `src/components/visualizer/keywordPuncher.ts` ensures:
     - Deterministic tokenization and scoring.
     - Fast unit testing in headless Node.js environments (`tests/tier1/`).
     - Zero performance overhead (lines can be memoized by `line.timeMs` or `line.text`).
   - The tokenization algorithm scores words by length, emotion/energy dictionary matches, capitalization, and stopword exclusion, assigning roles: `'punch'`, `'sideways'`, `'badge'`, and `'standard'`.
   - Parenthetical lines like `"(rain hitting the windshield)"` are cleanly classified as `isStageDirection: true` and mapped to audio cue stamps.

3. **3D Perspective & Motion Performance (`VideoEditLyrics.tsx`)**:
   - Framer Motion 12 hardware acceleration utilizes `preserve-3d` and `perspective: 1200px`.
   - The active line bursts in along the Z-axis (`translateZ(-600px) scale(0.4) rotateX(35deg) -> translateZ(0) scale(1) rotateX(0deg)`), overshoot-bouncing to `1.12` before settling.
   - `AnimatePresence mode="wait"` prevents collision between outgoing and incoming lines.
   - Individual words use spring physics (`stiffness: 260, damping: 16`) staggered by `index * 0.045s`.

4. **Camera Recoil / Beat Bounce Mechanism**:
   - Music video edits sync camera shakes to lyric hits.
   - Using Framer Motion's `useAnimation()` hook listening to `activeLineIndex`, whenever `activeLineIndex` changes, a 120ms spring camera punch is triggered:
     `scale: [1.028, 0.998, 1.0]`, with micro-jitter `x: [-2px, 0]`, `y: [-2px, 0]`, `rotateZ: [-0.4deg, 0]`.
   - When `useReducedMotion()` is active, the camera recoil is safely bypassed.

5. **Aesthetic Viewfinder Overlays**:
   - Video edit aesthetics require retro viewfinder UI:
     - Blinking `[● REC]` with red pinging radar badge.
     - Running timecode derived from `currentTimeMs` in `HH:MM:SS:FF` (at 60fps: `frames = Math.floor((ms % 1000) / 16.666)`).
     - Framing corner tick marks (`border-t-2 border-l-2`, etc.) and center crosshair `+`.
     - Real-time animated audio VU meter bars pulsing dynamically during playback.
   - All overlay layers use `pointer-events-none select-none` so seeking via click remains 100% interactive.

---

## 3. Caveats

1. **Perspective Clipping**:
   - `page.tsx` has `overflow-hidden` on both `<main>` and `<section id="lyrics-viewport">`. While this is essential to prevent horizontal scrollbars on mobile devices during 3D rotations, extreme rotation angles (`rotateY > 45deg`) or scales (`> scale(2.0)`) could get clipped. The designed variants keep scale <= 1.15 and angles <= 35deg to stay safely within viewport bounds.
2. **Text Stroke Support Across Browsers**:
   - `-webkit-text-stroke` is universally supported in modern Chromium, WebKit, and Firefox, but some older mobile browsers may render it poorly without a fallback. The design pairs `WebkitTextStroke` with solid `text-white` and high-contrast drop-shadows to ensure legibility even if text-stroke is omitted.
3. **Reduced Motion Accessibility**:
   - Users with vestibular sensitivities can enable "reduce motion" in OS settings. The engine must strictly respect `useReducedMotion()`: bypass camera shake, flatten 3D perspective to 2D opacity transitions, and remove rotation tilts.

---

## 4. Conclusion & Technical Architecture Specification

### 4.1 File Layout & Changes Summary
| File | Action | Purpose |
|------|--------|---------|
| `src/components/visualizer/keywordPuncher.ts` | **NEW** | Pure utility for keyword extraction, impact scoring, and word role classification. |
| `src/components/visualizer/VideoEditLyrics.tsx` | **NEW** | 3D kinetic video edit visualizer with perspective tilt, punch keywords, camera bounce, and viewfinder overlays. |
| `src/components/visualizer/CyberpunkLyrics.tsx` | **NEW** | Cyberpunk visualizer mode with CRT scanlines, RGB chromatic split, and monospace cyber typography. |
| `src/components/visualizer/KineticLyrics.tsx` | **MODIFY** | Refactor into master visualizer switcher supporting `'video-edit' \| 'apple-spatial' \| 'cyberpunk'`. |
| `src/stores/usePlayerStore.ts` | **MODIFY** | Add `visualizerMode`, `setVisualizerMode`, `cycleVisualizerMode`. |
| `src/app/page.tsx` | **MODIFY** | Register global shortcut `V` to cycle visualizer modes; add visualizer mode HUD button. |
| `src/components/player/ShortcutsModal.tsx` | **MODIFY** | Add `V` shortcut entry for visualizer mode cycling. |
| `tests/tier1/f49_f55_video_edit_visualizer.test.mjs` | **NEW** | Automated test suite verifying keyword punching, timecode generation, and visualizer mode state. |

---

### 4.2 Module 1: `src/components/visualizer/keywordPuncher.ts`

```typescript
/**
 * Keyword Punching & Typographic Composition Engine
 * Analyzes lyric lines to generate AMV / Video Edit kinetic typography metadata.
 */

export type WordRole = 'punch' | 'sideways' | 'badge' | 'standard';

export interface TokenizedWord {
  id: string;
  raw: string;
  cleaned: string;
  role: WordRole;
  scaleClass: string;
  rotationDeg: number;
  writingMode?: 'vertical-rl' | 'horizontal-tb';
  isPunch: boolean;
  isBadge: boolean;
  staggerDelay: number;
}

export interface AnalyzedLine {
  originalText: string;
  isStageDirection: boolean;
  stageCueText?: string;
  words: TokenizedWord[];
  punchWord?: TokenizedWord;
  hasPunchedKeyword: boolean;
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'for', 'nor', 'on', 'at', 'to', 'from',
  'by', 'with', 'in', 'out', 'over', 'of', 'into', 'that', 'this', 'these',
  'those', 'it', 'its', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'i', 'you', 'he', 'she', 'we',
  'they', 'me', 'him', 'her', 'us', 'them', 'my', 'your', 'his', 'our', 'their',
  'all', 'any', 'both', 'each', 'few', 'more', 'most', 'some', 'such', 'no',
  'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 's', 't',
  'can', 'will', 'just', 'don', 'should', 'now'
]);

const HIGH_ENERGY_PUNCH_TERMS = new Set([
  'burned', 'burning', 'burn', 'skyline', 'ghost', 'city', 'heat', 'forever',
  'voice', 'station', 'neon', 'reflections', 'rear-view', 'exits', 'dawn',
  'honey', 'tape', 'deck', 'summers', 'youth', 'fire', 'sunlight', 'magnetic',
  'amber', 'wine', 'gravity', 'universe', 'collapsed', 'blink', 'loop',
  'frequency', 'photons', 'void', 'hyper-speed', 'drop', 'silence', 'sub-bass',
  'flame', 'spark', 'electric', 'stars', 'infinity', 'shatter', 'drift', 'light'
]);

export function calculateWordImpactScore(word: string, isLastWord: boolean): number {
  const cleaned = word.replace(/[^a-zA-Z0-9'-]/g, '').toLowerCase();
  if (!cleaned || cleaned.length <= 1) return 0;
  if (STOP_WORDS.has(cleaned)) return 1;

  let score = 2; // Baseline for non-stopword

  // Length weight
  if (cleaned.length >= 8) score += 5;
  else if (cleaned.length >= 6) score += 3;
  else if (cleaned.length >= 4) score += 1;

  // Curated punch dictionary match
  if (HIGH_ENERGY_PUNCH_TERMS.has(cleaned)) score += 5;

  // Uppercase detection (e.g., "AURA", "AMV")
  if (word.length > 1 && word === word.toUpperCase() && /[A-Z]/.test(word)) {
    score += 4;
  }

  // End of phrase cadence
  if (isLastWord) score += 1;

  return score;
}

export function analyzeLyricLine(text: string): AnalyzedLine {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      originalText: text,
      isStageDirection: false,
      words: [],
      hasPunchedKeyword: false,
    };
  }

  // Stage direction detection: e.g. "(needle drops on warm vinyl)"
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    const cueContent = trimmed.slice(1, -1).trim();
    return {
      originalText: text,
      isStageDirection: true,
      stageCueText: `AUDIO CUE // ${cueContent.toUpperCase()}`,
      words: [],
      hasPunchedKeyword: false,
    };
  }

  const rawTokens = trimmed.split(/\s+/);
  const scoredTokens = rawTokens.map((raw, idx) => {
    const isLast = idx === rawTokens.length - 1;
    const cleaned = raw.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
    const score = calculateWordImpactScore(cleaned, isLast);
    return { raw, cleaned: cleaned || raw, score, index: idx };
  });

  // Find the single highest scoring word to be the primary punch keyword
  let maxScore = -1;
  let punchIdx = -1;
  scoredTokens.forEach((t) => {
    if (t.score > maxScore) {
      maxScore = t.score;
      punchIdx = t.index;
    }
  });

  // If no word achieves high score (score < 4), default to longest word
  if (maxScore < 4 && scoredTokens.length > 0) {
    let longestLen = 0;
    scoredTokens.forEach((t) => {
      if (t.cleaned.length > longestLen) {
        longestLen = t.cleaned.length;
        punchIdx = t.index;
      }
    });
  }

  // Construct tokenized words
  const words: TokenizedWord[] = scoredTokens.map((t) => {
    const isPunch = t.index === punchIdx;

    let role: WordRole = 'standard';
    let scaleClass = 'text-2xl sm:text-3xl md:text-4xl font-extrabold uppercase tracking-tight text-white/90 drop-shadow-md';
    let rotationDeg = 0;
    let writingMode: 'vertical-rl' | 'horizontal-tb' = 'horizontal-tb';
    let isBadge = false;

    if (isPunch) {
      role = 'punch';
      scaleClass = 'text-6xl sm:text-7xl md:text-8xl lg:text-9xl font-black uppercase tracking-tighter text-white';
      rotationDeg = 0;
    } else if (t.cleaned.length <= 4 && !STOP_WORDS.has(t.cleaned.toLowerCase()) && Math.abs(t.index - punchIdx) === 1) {
      // Adjacent short tag becomes a sideways vertical word or badge
      if (t.index < punchIdx) {
        role = 'sideways';
        rotationDeg = -90;
        scaleClass = 'text-[10px] sm:text-xs font-mono font-bold tracking-widest text-cyan-300 uppercase px-2 py-0.5 rounded bg-cyan-950/50 border border-cyan-400/40 shadow-sm';
      } else {
        role = 'badge';
        isBadge = true;
        rotationDeg = -6;
        scaleClass = 'text-sm sm:text-base font-black uppercase tracking-wider px-3 py-1 bg-gradient-to-r from-violet-600/40 to-fuchsia-600/40 border-2 border-fuchsia-400/60 text-fuchsia-200 rounded-lg shadow-lg';
      }
    } else if (t.score >= 5 && t.index !== punchIdx) {
      // Secondary highlight word
      role = 'badge';
      isBadge = true;
      rotationDeg = 4;
      scaleClass = 'text-lg sm:text-xl font-bold uppercase tracking-wide px-2.5 py-0.5 bg-white/10 border border-white/20 text-white rounded-md';
    }

    return {
      id: `w-${t.index}-${t.cleaned}`,
      raw: t.raw,
      cleaned: t.cleaned,
      role,
      scaleClass,
      rotationDeg,
      writingMode,
      isPunch,
      isBadge,
      staggerDelay: t.index * 0.045,
    };
  });

  const punchWord = words.find((w) => w.role === 'punch');

  return {
    originalText: text,
    isStageDirection: false,
    words,
    punchWord,
    hasPunchedKeyword: !!punchWord,
  };
}
```

---

### 4.3 Module 2: `src/components/visualizer/VideoEditLyrics.tsx`

```tsx
'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence, useAnimation, useReducedMotion, Variants } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { analyzeLyricLine } from './keywordPuncher';
import { Radio, Music2, Eye, EyeOff } from 'lucide-react';

export interface VideoEditLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
}

// 3D Perspective Line Variants
export const LINE_3D_VARIANTS: Variants = {
  initial: {
    opacity: 0,
    scale: 0.4,
    z: -600,
    rotateX: 35,
    rotateY: -10,
    filter: 'blur(12px)',
  },
  animate: {
    opacity: 1,
    scale: [0.4, 1.12, 1.0],
    z: 0,
    rotateX: 0,
    rotateY: 0,
    filter: 'blur(0px)',
    transition: {
      duration: 0.52,
      ease: [0.22, 1, 0.36, 1],
      times: [0, 0.72, 1],
    },
  },
  exit: {
    opacity: 0,
    scale: 1.35,
    z: 350,
    rotateX: -20,
    filter: 'blur(16px)',
    transition: {
      duration: 0.3,
      ease: 'easeIn',
    },
  },
};

// Word Pop Variants
export const WORD_3D_VARIANTS: Variants = {
  initial: (custom: { index: number; isPunch: boolean }) => ({
    opacity: 0,
    scale: custom.isPunch ? 0.3 : 0.6,
    y: custom.isPunch ? 30 : 15,
    filter: 'blur(8px)',
  }),
  animate: (custom: { index: number; isPunch: boolean }) => ({
    opacity: 1,
    scale: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: {
      type: 'spring',
      stiffness: custom.isPunch ? 280 : 200,
      damping: custom.isPunch ? 16 : 22,
      mass: 0.7,
      delay: custom.index * 0.045,
    },
  }),
  exit: {
    opacity: 0,
    scale: 0.85,
    filter: 'blur(6px)',
    transition: { duration: 0.18 },
  },
};

export function formatTimecode(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSec = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSec / 3600).toString().padStart(2, '0');
  const mins = Math.floor((totalSec % 3600) / 60).toString().padStart(2, '0');
  const secs = (totalSec % 60).toString().padStart(2, '0');
  const frames = Math.floor((safeMs % 1000) / (1000 / 60)).toString().padStart(2, '0');
  return `${hours}:${mins}:${secs}:${frames}`;
}

export function VideoEditLyrics({ className = '', customLyrics }: VideoEditLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const lyrics = customLyrics || storeLyrics;
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [showOverlays, setShowOverlays] = useState(true);

  // Camera recoil control
  const cameraControls = useAnimation();

  useEffect(() => {
    if (prefersReducedMotion || activeLineIndex < 0) return;

    // 120ms spring camera jitter / beat bounce
    cameraControls.start({
      scale: [1.028, 0.998, 1.0],
      x: [(Math.random() - 0.5) * 5, 0],
      y: [(Math.random() - 0.5) * 5, 0],
      rotateZ: [(Math.random() - 0.5) * 0.6, 0],
      transition: {
        duration: 0.12,
        ease: [0.25, 1, 0.5, 1],
      },
    });
  }, [activeLineIndex, cameraControls, prefersReducedMotion]);

  const activeLine = lyrics && activeLineIndex >= 0 && activeLineIndex < lyrics.length
    ? lyrics[activeLineIndex]
    : null;

  const prevLine = lyrics && activeLineIndex > 0 ? lyrics[activeLineIndex - 1] : null;
  const nextLine = lyrics && activeLineIndex >= 0 && activeLineIndex < lyrics.length - 1
    ? lyrics[activeLineIndex + 1]
    : null;

  const analyzed = useMemo(() => {
    return activeLine ? analyzeLyricLine(activeLine.text) : null;
  }, [activeLine]);

  const glowColor = currentTrack.palette?.[2] || '#7c3aed';
  const accentColor = currentTrack.palette?.[3] || '#06b6d4';

  if (!lyrics || lyrics.length === 0) {
    return (
      <div className={`relative w-full flex-1 flex flex-col items-center justify-center p-8 text-neutral-400 space-y-3 ${className}`}>
        <Music2 size={40} className="text-neutral-600 animate-pulse" />
        <p className="text-lg font-bold text-neutral-300 uppercase tracking-widest font-mono">
          [NO SYNCHRONIZED LYRICS]
        </p>
        <p className="text-xs text-neutral-500 font-mono">STANDBY FOR AUDIO CUES</p>
      </div>
    );
  }

  return (
    <div className={`relative w-full flex-1 h-[100dvh] max-h-[58vh] md:max-h-[64vh] overflow-hidden flex flex-col items-center justify-center select-none ${className}`}>
      {/* Viewfinder Overlays */}
      {showOverlays && (
        <div className="absolute inset-0 pointer-events-none z-20">
          {/* Top-left [● REC] */}
          <div className="absolute top-3 left-4 flex items-center space-x-2 font-mono text-xs">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
            </span>
            <span className="text-red-500 font-bold tracking-widest text-[11px] sm:text-xs">● REC</span>
            <span className="hidden sm:inline text-neutral-500 text-[10px] tracking-wider">
              RAW 4K 60FPS
            </span>
          </div>

          {/* Top-right Running Timecode */}
          <div className="absolute top-3 right-4 font-mono text-xs text-white/80 tracking-widest tabular-nums flex items-center space-x-1.5">
            <span className="text-cyan-400 text-[10px] font-bold">TC</span>
            <span className="bg-black/50 px-2 py-0.5 rounded border border-white/10 text-[11px] sm:text-xs">
              {formatTimecode(currentTimeMs)}
            </span>
          </div>

          {/* Frame Corner Brackets & Center Crosshair */}
          <div className="absolute inset-3 border border-white/10 rounded-2xl">
            <div className="absolute -top-1 -left-1 w-3.5 h-3.5 border-t-2 border-l-2 border-white/60" />
            <div className="absolute -top-1 -right-1 w-3.5 h-3.5 border-t-2 border-r-2 border-white/60" />
            <div className="absolute -bottom-1 -left-1 w-3.5 h-3.5 border-b-2 border-l-2 border-white/60" />
            <div className="absolute -bottom-1 -right-1 w-3.5 h-3.5 border-b-2 border-r-2 border-white/60" />

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 pointer-events-none opacity-25 flex items-center justify-center">
              <div className="w-full h-[1px] bg-white absolute" />
              <div className="h-full w-[1px] bg-white absolute" />
            </div>
          </div>

          {/* Bottom-left Audio Level VU Meter */}
          <div className="absolute bottom-3 left-4 flex items-end space-x-1">
            <span className="font-mono text-[9px] text-neutral-500 mr-1.5 self-center">AUDIO CH1/2</span>
            {[0.8, 0.4, 0.9, 0.6, 0.7, 0.3, 0.85, 0.5, 0.95, 0.4].map((baseHeight, i) => {
              const dynamicHeight = isPlaying
                ? Math.min(100, Math.max(15, baseHeight * 100 * (0.6 + 0.4 * Math.sin(currentTimeMs / 80 + i))))
                : 12;
              return (
                <div
                  key={i}
                  className="w-1 rounded-t-sm transition-all duration-75"
                  style={{
                    height: `${dynamicHeight * 0.22}px`,
                    backgroundColor: i >= 8 ? '#ef4444' : i >= 6 ? '#eab308' : '#10b981',
                  }}
                />
              );
            })}
          </div>

          {/* Bottom-right Scene Tag */}
          <div className="absolute bottom-3 right-4 font-mono text-[10px] text-neutral-500 uppercase tracking-widest hidden sm:block">
            SCENE {String(Math.max(1, activeLineIndex + 1)).padStart(2, '0')} // KINETIC 3D
          </div>
        </div>
      )}

      {/* Overlay Toggle Button */}
      <button
        onClick={() => setShowOverlays(!showOverlays)}
        className="absolute top-3 left-1/2 -translate-x-1/2 z-30 p-1 rounded-full bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white border border-white/10 text-[10px] font-mono flex items-center space-x-1 px-2.5 transition-colors cursor-pointer"
        title="Toggle Viewfinder Overlays"
      >
        {showOverlays ? <EyeOff size={11} /> : <Eye size={11} />}
        <span>{showOverlays ? 'HUD OFF' : 'HUD ON'}</span>
      </button>

      {/* Camera Jitter Stage with 3D Perspective */}
      <motion.div
        animate={cameraControls}
        className="relative w-full h-full flex flex-col items-center justify-center [perspective:1200px] [transform-style:preserve-3d] px-4"
      >
        {/* Previous Line (Floating context above) */}
        {prevLine && (
          <div
            onClick={() => seekTo(prevLine.timeMs)}
            className="mb-3 text-xs sm:text-sm font-bold uppercase tracking-wider text-white/30 hover:text-white/60 transition-colors cursor-pointer max-w-xl truncate filter blur-[1px]"
          >
            {prevLine.text}
          </div>
        )}

        {/* Active Kinetic 3D Line */}
        <AnimatePresence mode="wait">
          {analyzed && (
            <motion.div
              key={`line-${activeLineIndex}-${activeLine?.timeMs}`}
              variants={prefersReducedMotion ? undefined : LINE_3D_VARIANTS}
              initial={prefersReducedMotion ? false : "initial"}
              animate="animate"
              exit={prefersReducedMotion ? undefined : "exit"}
              className="relative z-10 flex flex-wrap items-center justify-center gap-x-3.5 sm:gap-x-5 gap-y-2.5 sm:gap-y-4 px-4 max-w-4xl [transform-style:preserve-3d]"
            >
              {analyzed.isStageDirection ? (
                /* Sound Effect / Instrument Solo Cue */
                <motion.div
                  variants={WORD_3D_VARIANTS}
                  custom={{ index: 0, isPunch: true }}
                  className="flex items-center space-x-2.5 px-4 py-2 rounded-xl bg-cyan-950/40 border border-cyan-400/40 text-cyan-300 font-mono text-xs sm:text-sm tracking-widest uppercase shadow-lg shadow-cyan-500/10"
                >
                  <Radio size={14} className="animate-pulse text-cyan-400" />
                  <span>{analyzed.stageCueText}</span>
                </motion.div>
              ) : (
                /* Kinetic Typography Tokens */
                analyzed.words.map((word, wIdx) => {
                  if (word.role === 'punch') {
                    return (
                      <motion.div
                        key={word.id}
                        custom={{ index: wIdx, isPunch: true }}
                        variants={prefersReducedMotion ? undefined : WORD_3D_VARIANTS}
                        className="relative my-1 sm:my-2 select-none"
                      >
                        <h1
                          className={word.scaleClass}
                          style={{
                            WebkitTextStroke: '2.5px rgba(255, 255, 255, 0.95)',
                            textShadow: `
                              -3px 0 0 rgba(6, 182, 212, 0.9),
                              3px 0 0 rgba(244, 63, 94, 0.9),
                              0 0 40px ${glowColor}
                            `,
                          }}
                        >
                          {word.cleaned}
                        </h1>
                      </motion.div>
                    );
                  }

                  if (word.role === 'sideways') {
                    return (
                      <motion.div
                        key={word.id}
                        custom={{ index: wIdx, isPunch: false }}
                        variants={prefersReducedMotion ? undefined : WORD_3D_VARIANTS}
                        className="self-center flex items-center justify-center my-1"
                      >
                        <span className="inline-block transform -rotate-90 origin-center text-[10px] sm:text-xs font-mono font-bold tracking-widest text-cyan-300 uppercase px-2 py-0.5 rounded bg-cyan-950/50 border border-cyan-400/40 shadow-sm">
                          {word.cleaned}
                        </span>
                      </motion.div>
                    );
                  }

                  if (word.role === 'badge') {
                    return (
                      <motion.div
                        key={word.id}
                        custom={{ index: wIdx, isPunch: false }}
                        variants={prefersReducedMotion ? undefined : WORD_3D_VARIANTS}
                        className="self-center transform rotate-[-6deg] my-1"
                      >
                        <span className="inline-block px-3 py-1 rounded-lg bg-gradient-to-r from-violet-600/40 to-fuchsia-600/40 border-2 border-fuchsia-400/60 text-fuchsia-200 text-sm sm:text-base font-black uppercase tracking-wider shadow-lg shadow-fuchsia-500/20">
                          {word.cleaned}
                        </span>
                      </motion.div>
                    );
                  }

                  return (
                    <motion.span
                      key={word.id}
                      custom={{ index: wIdx, isPunch: false }}
                      variants={prefersReducedMotion ? undefined : WORD_3D_VARIANTS}
                      className={word.scaleClass}
                    >
                      {word.cleaned}
                    </motion.span>
                  );
                })
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Next Line (Upcoming preview below) */}
        {nextLine && (
          <div
            onClick={() => seekTo(nextLine.timeMs)}
            className="mt-3 text-[11px] sm:text-xs font-mono uppercase tracking-widest text-cyan-300/40 hover:text-cyan-300 transition-colors cursor-pointer max-w-xl truncate filter blur-[0.8px] flex items-center space-x-1"
          >
            <span>NEXT ❯</span>
            <span>{nextLine.text}</span>
          </div>
        )}
      </motion.div>
    </div>
  );
}

export default VideoEditLyrics;
```

---

### 4.4 Module 3: `src/components/visualizer/CyberpunkLyrics.tsx`

```tsx
'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { Terminal, Cpu } from 'lucide-react';

export interface CyberpunkLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
}

export function CyberpunkLyrics({ className = '', customLyrics }: CyberpunkLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const lyrics = customLyrics || storeLyrics;
  const activeLine = lyrics && activeLineIndex >= 0 ? lyrics[activeLineIndex] : null;

  return (
    <div className={`relative w-full flex-1 h-[100dvh] max-h-[58vh] md:max-h-[64vh] overflow-hidden flex flex-col items-center justify-center select-none font-mono ${className}`}>
      {/* CRT Scanline Overlay */}
      <div
        className="absolute inset-0 pointer-events-none z-20 opacity-30"
        style={{
          background: 'linear-gradient(rgba(18, 16, 16, 0) 50%, rgba(0, 0, 0, 0.45) 50%), linear-gradient(90deg, rgba(255, 0, 0, 0.05), rgba(0, 255, 0, 0.02), rgba(0, 0, 255, 0.05))',
          backgroundSize: '100% 3px, 6px 100%',
        }}
      />

      {/* Cyber Grid Lines */}
      <div className="absolute inset-4 border border-emerald-500/20 rounded-xl pointer-events-none flex flex-col justify-between p-3 text-[10px] text-emerald-400/60">
        <div className="flex justify-between items-center">
          <div className="flex items-center space-x-1.5">
            <Terminal size={12} className="text-emerald-400" />
            <span>TERMINAL_VIBE // CYBER_SYNC_V1</span>
          </div>
          <span>HEX: {((currentTimeMs * 1337) % 0xffff).toString(16).toUpperCase()}</span>
        </div>
        <div className="flex justify-between items-center">
          <span>LINE_INDEX: #{String(activeLineIndex).padStart(3, '0')}</span>
          <div className="flex items-center space-x-1">
            <Cpu size={12} className="text-emerald-400" />
            <span>NEURAL_LINK: STABLE</span>
          </div>
        </div>
      </div>

      {/* Active Line Display with RGB Split */}
      <AnimatePresence mode="wait">
        {activeLine && (
          <motion.div
            key={`cyber-${activeLineIndex}`}
            initial={{ opacity: 0, x: -20, filter: 'blur(8px)' }}
            animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, x: 20, filter: 'blur(8px)' }}
            transition={{ duration: 0.2 }}
            className="relative z-10 px-6 max-w-3xl text-center"
          >
            <span className="text-[11px] text-emerald-500 tracking-widest block mb-2">
              &gt; EXECUTING_LYRIC_BUFFER...
            </span>
            <p
              className="text-3xl sm:text-5xl font-black uppercase tracking-wider text-emerald-300 drop-shadow-[0_0_15px_rgba(16,185,129,0.7)]"
              style={{
                textShadow: '-2px 0 0 #00ffff, 2px 0 0 #ff0055, 0 0 20px #10b981',
              }}
            >
              {activeLine.text}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default CyberpunkLyrics;
```

---

### 4.5 Module 4: Refactor `src/components/visualizer/KineticLyrics.tsx` (Master Switcher)

```tsx
'use client';

import React, { useEffect } from 'react';
import { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { VideoEditLyrics } from './VideoEditLyrics';
import { CyberpunkLyrics } from './CyberpunkLyrics';
import { AppleSpatialLyrics } from './AppleSpatialLyrics'; // (or original implementation preserved inline)
import { Sparkles, Layers, Terminal } from 'lucide-react';

export interface KineticLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
}

export function KineticLyrics({ className = '', customLyrics }: KineticLyricsProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode) || 'video-edit';
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);

  return (
    <div className={`relative w-full flex-1 flex flex-col items-center justify-center ${className}`}>
      {/* Mode Switcher Pill */}
      <div className="absolute top-2 right-4 z-30 flex items-center space-x-1 p-1 rounded-full bg-black/60 border border-white/10 backdrop-blur-xl text-[11px] font-mono select-none">
        <button
          onClick={() => setVisualizerMode('video-edit')}
          className={`px-2.5 py-1 rounded-full transition-all flex items-center space-x-1 ${
            visualizerMode === 'video-edit'
              ? 'bg-violet-600 text-white font-bold shadow-md shadow-violet-500/30'
              : 'text-neutral-400 hover:text-white'
          }`}
          title="Crazy Video Edit FX (Reel AMV style)"
        >
          <Sparkles size={11} />
          <span>Reel FX</span>
        </button>
        <button
          onClick={() => setVisualizerMode('apple-spatial')}
          className={`px-2.5 py-1 rounded-full transition-all flex items-center space-x-1 ${
            visualizerMode === 'apple-spatial'
              ? 'bg-cyan-600 text-white font-bold shadow-md shadow-cyan-500/30'
              : 'text-neutral-400 hover:text-white'
          }`}
          title="Apple Music Spatial vertical blur scroller"
        >
          <Layers size={11} />
          <span>Spatial</span>
        </button>
        <button
          onClick={() => setVisualizerMode('cyberpunk')}
          className={`px-2.5 py-1 rounded-full transition-all flex items-center space-x-1 ${
            visualizerMode === 'cyberpunk'
              ? 'bg-emerald-600 text-white font-bold shadow-md shadow-emerald-500/30'
              : 'text-neutral-400 hover:text-white'
          }`}
          title="Cyberpunk Glitch CRT scanlines"
        >
          <Terminal size={11} />
          <span>Cyber</span>
        </button>
      </div>

      {/* Mode Rendering */}
      {visualizerMode === 'video-edit' && (
        <VideoEditLyrics customLyrics={customLyrics} />
      )}
      {visualizerMode === 'apple-spatial' && (
        <AppleSpatialLyrics customLyrics={customLyrics} />
      )}
      {visualizerMode === 'cyberpunk' && (
        <CyberpunkLyrics customLyrics={customLyrics} />
      )}
    </div>
  );
}

export default KineticLyrics;
```

---

### 4.6 Updates to Store (`src/stores/usePlayerStore.ts`)
Add:
```typescript
export type VisualizerMode = 'video-edit' | 'apple-spatial' | 'cyberpunk';

// in PlayerState:
visualizerMode: VisualizerMode;
setVisualizerMode: (mode: VisualizerMode) => void;
cycleVisualizerMode: () => void;

// in create<PlayerState>:
visualizerMode: 'video-edit',
setVisualizerMode: (visualizerMode) => set({ visualizerMode }),
cycleVisualizerMode: () => {
  const modes: VisualizerMode[] = ['video-edit', 'apple-spatial', 'cyberpunk'];
  const current = get().visualizerMode || 'video-edit';
  const nextIdx = (modes.indexOf(current) + 1) % modes.length;
  set({ visualizerMode: modes[nextIdx] });
},
```

---

### 4.7 Updates to Global Hotkeys (`src/app/page.tsx`)
In `handleKeyDown`:
```typescript
if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey) {
  e.preventDefault();
  usePlayerStore.getState().cycleVisualizerMode();
}
```

In header bar:
Add a mode toggle button next to `Study HUD` and `Story Flex`:
```tsx
<button
  onClick={() => usePlayerStore.getState().cycleVisualizerMode()}
  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/30 text-xs text-violet-200 hover:text-white transition-all shadow-sm"
  title="Cycle Visualizer Mode (Shortcut: 'V')"
>
  <Sparkles size={13} className="text-violet-300" />
  <span className="capitalize">{visualizerMode === 'video-edit' ? 'Reel FX' : visualizerMode === 'apple-spatial' ? 'Spatial' : 'Cyber'}</span>
  <span className="hidden sm:inline font-mono text-[9px] bg-violet-900/60 px-1 py-0.2 rounded text-violet-200">
    V
  </span>
</button>
```

---

## 5. Verification Method

### 5.1 Automated Unit Tests (`tests/tier1/f49_f55_video_edit_visualizer.test.mjs`)
Implement a comprehensive test suite with >= 5 tests per feature:
1. **Keyword Extraction & Tokenization (`analyzeLyricLine`)**:
   - `test('correctly identifies stage direction audio cues like (needle drops on warm vinyl)')`
   - `test('filters out stopwords from receiving punch role')`
   - `test('boosts high energy terms like burned, skyline, collapsed, universe to punch role')`
   - `test('assigns sideways orientation to adjacent short words')`
   - `test('assigns badge styling with rotation to secondary keywords')`
   - `test('handles empty strings and punctuation cleanly without NaN or undefined')`
2. **Timecode & Frame Calculation (`formatTimecode`)**:
   - `test('formats 0ms as 00:00:00:00')`
   - `test('formats 102319ms accurately into HH:MM:SS:FF at 60fps')`
   - `test('clamps negative values to 00:00:00:00 safely')`
3. **Visualizer Mode Store State**:
   - `test('defaults visualizerMode to video-edit')`
   - `test('setVisualizerMode updates state cleanly')`
   - `test('cycleVisualizerMode iterates: video-edit -> apple-spatial -> cyberpunk -> video-edit')`

### 5.2 Verification Commands
Run the verification commands:
```bash
# 1. TypeScript compilation check
npx tsc --noEmit

# 2. Run comprehensive 4-Tier test harness
node tests/run-all.mjs

# 3. Next.js production build test
npm run build
```

### 5.3 Invalidation Conditions
The design is invalidated if:
1. `npx tsc --noEmit` reports missing type definitions or syntax errors.
2. Framer Motion 12 throws a runtime warning regarding 3D perspective or CSS transform syntax.
3. Word tokenization fails on edge-case lyrics (e.g. non-ASCII characters, symbols, or all-stopword lines).
4. Any of the existing 527 tests in `tests/run-all.mjs` regress or fail.
