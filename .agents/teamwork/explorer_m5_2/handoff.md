# Milestone 5 Explorer 2 Technical Report & Handoff

**Component Scope**: `CyberpunkLyrics.tsx` (CRT scanlines, RGB chromatic displacement, monospace cyber typography, glitch animations, neon cyber lime/cyan styling) and Master Switcher in `KineticLyrics.tsx` (modes `'video-edit' | 'apple-spatial' | 'cyberpunk'`, hotkey `V`, floating HUD pill, preserving Apple Spatial physics).

---

## 1. Observation

1. **Existing `KineticLyrics.tsx` Architecture**:
   - Located at `src/components/visualizer/KineticLyrics.tsx` (255 lines).
   - Currently exports:
     - Line 9: `export const LYRIC_SPRING_CONFIG = { type: 'spring' as const, stiffness: 180, damping: 25, mass: 1 };`
     - Line 21: `export function getLyricVisualHierarchy(lineIndex: number, activeIndex: number, prefersReducedMotion = false) { ... }`
     - Line 79: `export function KineticLyrics({ className = '', customLyrics }: KineticLyricsProps)`
     - Line 254: `export default KineticLyrics;`
   - Uses `maskImage` and `WebkitMaskImage` with `'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)'`.
   - Uses a floating button with text `"Sync to Playhead"` and `RefreshCw` icon when `isUserScrolling` is true.

2. **Test Suite Dependencies & Constraints**:
   - `tests/challenger2_m2_stress.test.mjs` (lines 17–65 and 454–458) reads `KineticLyrics.tsx` via `fs.readFileSync` and asserts statically:
     - `expect(actualSpringConfig.stiffness).toBe(180)`
     - `expect(actualSpringConfig.damping).toBe(25)`
     - `expect(kineticLyricsSrc).toContain('stiffness: 180')`
     - `expect(kineticLyricsSrc).toContain('damping: 25')`
     - `expect(kineticLyricsSrc).toContain('linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)')`
     - `expect(kineticLyricsSrc).toContain('WebkitMaskImage')`
     - `expect(kineticLyricsSrc).toContain('Sync to Playhead')`
     - Regular expression matches on `export const LYRIC_SPRING_CONFIG` and `export function getLyricVisualHierarchy`.
   - Running `node tests/challenger2_m2_stress.test.mjs` executes 26 tests, all currently passing (35.81ms).
   - Running `node tests/run-all.mjs` executes 527 tests across 4 tiers, all currently passing (174.81ms).

3. **Requirement Specifications**:
   - **`ORIGINAL_REQUEST.md` (lines 80-84)**:
     - "Visualizer Mode Switcher (HUD button + keyboard shortcut `V`):
       1. "Reel / Video Edit FX" (Default - crazy kinetic 3D edit mode)
       2. "Apple Music Spatial" (refined smooth vertical blur scroller)
       3. "Cyberpunk Glitch" (CRT scanlines, RGB chromatic split, monospace cyber typography)."
   - **`SCOPE.md` (lines 38-42)**:
     - `KineticLyrics`:
       - `mode: 'video-edit' | 'apple-spatial' | 'cyberpunk'`
       - Shortcut `V` cycles mode
       - `usePlayerStore.lyrics` and `currentTimeMs` drive active line, keyword extraction, and spring bounce
   - **`vibesync_video_edit_and_auth_plan.md` (lines 76-84)**:
     - `KineticLyrics.tsx`: Refactor to act as master switcher supporting `mode: 'video-edit' | 'apple-spatial' | 'cyberpunk'`, shortcut `V`, and floating mode switcher pill.
     - `CyberpunkLyrics.tsx`: CRT scanline grid, RGB split chromatic displacement, monospace hacker typography, and neon cyber lime/cyan styling for dark synthwave tracks.

4. **Framework & Package Environment**:
   - `package.json`: Next.js 15.1.7, React 19.0.0, Framer Motion 12.4.7, Tailwind CSS 3.4.17, Zustand 5.0.3, Lucide React 1.16.0.
   - `tailwind.config.ts`: defines `font-mono: ['var(--font-mono)', 'monospace']`, `font-sans`, and animations.

5. **Track Alignment**:
   - `src/data/demoTracks.ts`: Demo Track 1 *"Apatheia (3 AM Drift)"* has `themeSlug: 'neo-tokyo'`, palette `['#05050A', '#0F172A', '#7C3AED', '#06B6D4']`, vibe *"Late Night Rainy Highway"*, and lyrics about burning skylines and neon reflections. Perfect match for Cyberpunk/Synthwave visualizer.

---

## 2. Logic Chain

1. **Safety & Zero-Regression Rule**:
   - Because existing test suites (`challenger2_m2_stress.test.mjs`) inspect the raw text of `KineticLyrics.tsx` for specific tokens (`stiffness: 180`, `damping: 25`, `linear-gradient(...)`, `WebkitMaskImage`, `Sync to Playhead`), we MUST keep `LYRIC_SPRING_CONFIG` and `getLyricVisualHierarchy` as named exports in `KineticLyrics.tsx`.
   - The Apple Spatial mode implementation (the vertical scroller with blur and auto-centering) must be preserved intact within `KineticLyrics.tsx` and rendered when `activeMode === 'apple-spatial'`.

2. **Master Mode Switcher Logic in `KineticLyrics.tsx`**:
   - Mode state management:
     - State variable: `const [activeMode, setActiveMode] = useState<VisualizerMode>(initialMode || 'video-edit');`
     - Also persist to `localStorage.getItem('vibesync_visualizer_mode')` on client mount and save on change.
     - Allow optional controlled mode via prop `mode?: VisualizerMode`.
   - Cycle sequence: `'video-edit'` -> `'apple-spatial'` -> `'cyberpunk'` -> `'video-edit'`.
   - Global Hotkey `V`:
     - Must safely check:
       - `e.key.toLowerCase() === 'v'`
       - Not in input (`HTMLInputElement`, `HTMLTextAreaElement`, `isContentEditable`)
       - Not a modifier key combination (`!e.metaKey && !e.ctrlKey && !e.altKey`, preventing interference with paste `Ctrl+V` / `Cmd+V`).
     - Triggers mode cycling and displays a 1.5-second HUD Toast notification: e.g. `Mode: Cyberpunk Glitch`.
   - Floating HUD Switcher Pill:
     - Located at `absolute top-2 right-4 z-40` within the visualizer container.
     - Segmented glassmorphic pill showing:
       - 🎬 Reel FX (`video-edit`)
       - 🍏 Spatial (`apple-spatial`)
       - ⚡ Cyberpunk (`cyberpunk`)
       - Keyboard badge `[V]`
     - Animated sliding highlight via Framer Motion `layoutId="visualizer-mode-pill"`.
   - Smooth transitions between modes:
     - Wrapped in Framer Motion `<AnimatePresence mode="wait">` to transition smoothly with crossfade/subtle scale without layout jumps.

3. **`CyberpunkLyrics.tsx` Engineering Design**:
   - **CRT Scanlines & Beam Sweep**:
     - High-performance, pure GPU-accelerated CSS `repeating-linear-gradient`:
       `repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0, 0, 0, 0.45) 2px, rgba(0, 0, 0, 0.45) 4px)`
     - Animated vertical sweep beam (`motion.div` sweeping `translateY(-100%)` to `translateY(800%)` over 7 seconds).
     - Radial vignette overlay for CRT cathode curvature simulation.
   - **RGB Chromatic Split / Displacement**:
     - Three-layer text stack:
       1. Base Magenta layer: `text-rose-500 opacity-70` offset `[-2.5px, 0]` with micro-jitter keyframes on line change.
       2. Base Cyan layer: `text-cyan-400 opacity-70` offset `[+2.5px, 0]` with inverse micro-jitter keyframes.
       3. Foreground Neon Cyber Lime: `text-[#00ff88]` or `text-lime-400 font-black drop-shadow-[0_0_15px_rgba(0,255,136,0.8)]`.
     - Additional CSS `text-shadow`: `-2px 0 0 rgba(0, 240, 255, 0.8), 2px 0 0 rgba(255, 0, 85, 0.8), 0 0 18px rgba(0, 255, 136, 0.7)`.
     - `aria-hidden="true"` on the two offset shadow layers for accessibility.
   - **Monospace Cyber Typography**:
     - Monospace font `font-mono uppercase tracking-wider`.
     - Hex line counter prefix: `[0x04]` or `[00:18.20] >>`.
     - Blinking terminal prompt cursor: `_` or `■` with `animate-pulse`.
     - Notched terminal frame border: `border border-lime-500/40 bg-lime-950/20 px-6 py-4 rounded-xl backdrop-blur-md shadow-[0_0_25px_rgba(0,255,136,0.15)]`.
   - **Cyber Glitch Animation Variants**:
     - Entry: dramatic horizontal displacement `x: -14, skewX: -6, filter: 'blur(4px)'` settling smoothly to `x: 0, skewX: 0, filter: 'blur(0px)'` with spring stiffness 350, damping 22.
     - Glitch burst on line change: micro jitter `x: [-3, 4, -4, 2, 0]` over 200ms.
     - Optional digital character decode: first 120ms cycles through cyber glyphs before revealing plain text.
   - **Context Terminal Log (Inactive Lines)**:
     - Shows preceding and upcoming lines formatted as a cyberpunk terminal stream.
     - Inactive lines in subdued cyan: `text-cyan-400/35 hover:text-cyan-300 font-mono text-xs sm:text-sm`.
     - Full click-to-seek functionality: clicking any log line calls `seekTo(line.timeMs)`.
   - **HUD Telemetry Status Overlays**:
     - Header HUD: `SYS.ID // NEURAL_SYNC_03`, `STATUS: LOCKED [44.1kHz / 24-BIT]`.
     - Footer Telemetry: 16-band animated audio meter bars and `BUFFER: 100% • DECRYPTION: OK • VIBE: SYNTHWAVE`.

---

## 3. Caveats

1. **`VideoEditLyrics.tsx` Dependency**:
   - `KineticLyrics.tsx` will import `VideoEditLyrics` from `./VideoEditLyrics`.
   - Explorer 1 is designing `VideoEditLyrics.tsx`. If `VideoEditLyrics.tsx` is being authored at the same time, `KineticLyrics.tsx` can either directly import it or provide a clean fallback if not yet committed.
2. **Keyboard Focus & Input Exclusion**:
   - The shortcut `V` handler must strictly filter out all text inputs (`input`, `textarea`, `isContentEditable`) and modifier combinations (`metaKey`, `ctrlKey`, `altKey`) to avoid hijacking paste commands.
3. **Reduced Motion Accessibility**:
   - Users with `prefers-reduced-motion: reduce` must receive static, non-jittering chromatic text and no animated scanline sweep. Both components should query `useReducedMotion()`.

---

## 4. Conclusion & Complete Implementation Blueprint

Below are the complete, production-ready implementation blueprints for both files.

### Blueprint 1: `src/components/visualizer/CyberpunkLyrics.tsx`

```tsx
'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { Terminal, Cpu, Zap, Activity } from 'lucide-react';

export interface CyberpunkLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
}

// Glitch displacement variants for the active cyberpunk lyric
export const CYBER_GLITCH_VARIANTS = {
  initial: {
    opacity: 0,
    x: -12,
    skewX: -8,
    filter: 'blur(4px)',
  },
  animate: {
    opacity: 1,
    x: 0,
    skewX: 0,
    filter: 'blur(0px)',
    transition: {
      type: 'spring',
      stiffness: 350,
      damping: 22,
    },
  },
  glitchBurst: {
    x: [-3, 4, -4, 2, 0],
    y: [1, -2, 1, 0],
    skewX: [-4, 6, -2, 0],
    transition: {
      duration: 0.22,
      ease: 'easeInOut',
    },
  },
  exit: {
    opacity: 0,
    x: 12,
    skewX: 6,
    filter: 'blur(4px)',
    transition: { duration: 0.15 },
  },
};

// Character scramble decoding hook for active line
function useCyberDecode(text: string, active: boolean, prefersReducedMotion: boolean) {
  const [displayText, setDisplayText] = useState(text);

  useEffect(() => {
    if (!active || prefersReducedMotion || !text) {
      setDisplayText(text);
      return;
    }

    const glyphs = '01XZ#$@!?%&><~/';
    let iteration = 0;
    const maxIterations = Math.min(text.length, 8);

    const interval = setInterval(() => {
      setDisplayText(
        text
          .split('')
          .map((char, index) => {
            if (char === ' ') return ' ';
            if (index < iteration) return text[index];
            return glyphs[Math.floor(Math.random() * glyphs.length)];
          })
          .join('')
      );

      iteration += 1;
      if (iteration > maxIterations) {
        clearInterval(interval);
        setDisplayText(text);
      }
    }, 20);

    return () => clearInterval(interval);
  }, [text, active, prefersReducedMotion]);

  return displayText;
}

export function CyberpunkLyrics({ className = '', customLyrics }: CyberpunkLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const lyrics = customLyrics || storeLyrics;
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [isGlitching, setIsGlitching] = useState(false);

  // Trigger glitch burst whenever activeLineIndex changes
  useEffect(() => {
    if (prefersReducedMotion) return;
    setIsGlitching(true);
    const t = setTimeout(() => setIsGlitching(false), 240);
    return () => clearTimeout(t);
  }, [activeLineIndex, prefersReducedMotion]);

  const activeLine = lyrics && activeLineIndex >= 0 ? lyrics[activeLineIndex] : null;
  const decodedActiveText = useCyberDecode(
    activeLine ? activeLine.text : '',
    true,
    prefersReducedMotion
  );

  // Terminal context window: 2 previous lines and 2 upcoming lines
  const contextLines = useMemo(() => {
    if (!lyrics || lyrics.length === 0) return [];
    const start = Math.max(0, activeLineIndex - 2);
    const end = Math.min(lyrics.length, activeLineIndex + 3);
    return lyrics.slice(start, end).map((l, i) => ({
      ...l,
      originalIndex: start + i,
      isActive: start + i === activeLineIndex,
    }));
  }, [lyrics, activeLineIndex]);

  // Format millisecond timestamp as [MM:SS.xx]
  const formatTimecode = useCallback((ms: number) => {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    const cs = Math.floor((ms % 1000) / 10);
    return `[${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
  }, []);

  if (!lyrics || lyrics.length === 0) {
    return (
      <div
        className={`relative w-full flex-1 flex flex-col items-center justify-center p-8 font-mono text-cyan-400 space-y-3 ${className}`}
      >
        <Terminal size={36} className="text-lime-400 animate-pulse" />
        <p className="text-sm font-bold tracking-widest text-[#00ff88]">
          &gt; SYSTEM_IDLE // NO_LYRICS_STREAM
        </p>
        <p className="text-xs text-cyan-500/70">AWAITING_SYNTH_CARRIER_SIGNAL...</p>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full flex-1 h-[100dvh] max-h-[55vh] md:max-h-[62vh] overflow-hidden flex flex-col items-center justify-between p-4 font-mono select-none ${className}`}
    >
      {/* 1. CRT Scanlines Overlay */}
      <div
        className="pointer-events-none absolute inset-0 z-20"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0, 0, 0, 0.42) 2px, rgba(0, 0, 0, 0.42) 4px)',
        }}
      />

      {/* 2. CRT Sweep Beam */}
      {!prefersReducedMotion && (
        <motion.div
          className="pointer-events-none absolute inset-x-0 h-20 z-20 opacity-15 bg-gradient-to-b from-transparent via-cyan-400 to-transparent"
          animate={{ y: ['-100%', '800%'] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
        />
      )}

      {/* 3. CRT Screen Tube Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-20"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 65%, rgba(5, 5, 10, 0.85) 100%)',
          boxShadow: 'inset 0 0 50px rgba(0, 240, 255, 0.08)',
        }}
      />

      {/* 4. Top Cyberpunk HUD Header */}
      <div className="relative z-10 w-full flex items-center justify-between px-3 py-1 text-[11px] text-cyan-400/80 border-b border-cyan-500/20 bg-cyan-950/20 rounded-t-lg backdrop-blur-sm">
        <div className="flex items-center space-x-2">
          <Terminal size={13} className="text-lime-400" />
          <span className="font-bold text-lime-400 tracking-wider">
            SYS.AUDIO // 0x{(activeLineIndex >= 0 ? activeLineIndex : 0).toString(16).toUpperCase().padStart(2, '0')}
          </span>
          <span className="hidden sm:inline text-cyan-500/50">|</span>
          <span className="hidden sm:inline text-neutral-400 truncate max-w-xs">
            {currentTrack.title}
          </span>
        </div>
        <div className="flex items-center space-x-3 text-[10px]">
          <span className="flex items-center space-x-1 text-emerald-400">
            <Activity size={11} className="animate-pulse" />
            <span>SYNC_LOCK 99.8%</span>
          </span>
          <span className="font-mono text-cyan-300">
            {formatTimecode(currentTimeMs)}
          </span>
        </div>
      </div>

      {/* 5. Center Active Lyric Display with RGB Chromatic Split */}
      <div className="relative z-10 flex-1 w-full max-w-3xl flex flex-col items-center justify-center py-6 px-4">
        <AnimatePresence mode="wait">
          {activeLine ? (
            <motion.div
              key={activeLineIndex}
              variants={CYBER_GLITCH_VARIANTS}
              initial="initial"
              animate={isGlitching ? 'glitchBurst' : 'animate'}
              exit="exit"
              className="relative w-full text-center px-6 py-5 rounded-xl border border-lime-500/40 bg-lime-950/20 shadow-[0_0_35px_rgba(0,255,136,0.15)] backdrop-blur-md"
            >
              {/* Corner Notches */}
              <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-lime-400" />
              <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-lime-400" />
              <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-lime-400" />
              <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-lime-400" />

              {/* Sub-tag prefix */}
              <div className="mb-2 text-[10px] font-mono tracking-widest text-cyan-400/70 flex items-center justify-center space-x-2">
                <span>[0x{activeLineIndex.toString(16).toUpperCase().padStart(2, '0')}]</span>
                <span className="text-lime-400">&gt;&gt; ACTIVE_VOX &lt;&lt;</span>
                <span>{formatTimecode(activeLine.timeMs)}</span>
              </div>

              {/* RGB Split Chromatic Text Stack */}
              <div className="relative inline-block select-none max-w-full">
                {/* Red/Magenta Layer */}
                {!prefersReducedMotion && (
                  <span
                    className="absolute inset-0 text-rose-500 opacity-70 pointer-events-none select-none -translate-x-[2.5px] translate-y-[0.5px] blur-[0.5px] font-black text-2xl sm:text-4xl md:text-5xl uppercase tracking-wider leading-tight"
                    aria-hidden="true"
                  >
                    {activeLine.text}
                  </span>
                )}

                {/* Cyan Layer */}
                {!prefersReducedMotion && (
                  <span
                    className="absolute inset-0 text-cyan-400 opacity-70 pointer-events-none select-none translate-x-[2.5px] -translate-y-[0.5px] blur-[0.5px] font-black text-2xl sm:text-4xl md:text-5xl uppercase tracking-wider leading-tight"
                    aria-hidden="true"
                  >
                    {activeLine.text}
                  </span>
                )}

                {/* Primary Neon Cyber Lime Front Layer */}
                <h2
                  className="relative z-10 font-black text-2xl sm:text-4xl md:text-5xl uppercase tracking-wider text-[#00ff88] drop-shadow-[0_0_20px_rgba(0,255,136,0.85)] leading-tight"
                  style={{
                    textShadow:
                      '-2px 0 0 rgba(0, 240, 255, 0.8), 2px 0 0 rgba(255, 0, 85, 0.8), 0 0 20px rgba(0, 255, 136, 0.7)',
                  }}
                >
                  {decodedActiveText}
                  <span className="inline-block w-2.5 h-6 sm:h-8 ml-2 bg-[#00ff88] animate-pulse align-middle" />
                </h2>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="standby"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-center text-cyan-400/60 text-sm font-mono"
            >
              &gt; STANDBY // SCANNING AUDIO FREQUENCIES...
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 6. Inactive Terminal Context Log Lines (Click to Seek) */}
      <div className="relative z-10 w-full max-w-2xl px-2 py-2 flex flex-col items-center space-y-1.5">
        {contextLines
          .filter((l) => !l.isActive)
          .map((line) => {
            const distance = Math.abs(line.originalIndex - activeLineIndex);
            const opacityClass =
              distance === 1
                ? 'opacity-40 hover:opacity-90 text-cyan-300'
                : 'opacity-20 hover:opacity-70 text-cyan-500';

            return (
              <button
                key={`${line.timeMs}-${line.originalIndex}`}
                onClick={() => seekTo(line.timeMs)}
                className={`w-full text-center sm:text-left flex items-center justify-center sm:justify-start space-x-2 text-xs truncate transition-all cursor-pointer ${opacityClass}`}
                title={`Seek to ${formatTimecode(line.timeMs)}`}
              >
                <span className="text-[10px] text-cyan-600 font-mono">
                  {formatTimecode(line.timeMs)} &gt;
                </span>
                <span className="truncate">{line.text}</span>
              </button>
            );
          })}
      </div>

      {/* 7. Bottom Cyber Telemetry HUD */}
      <div className="relative z-10 w-full flex items-center justify-between px-3 py-1.5 text-[9px] text-neutral-400 border-t border-cyan-500/20 bg-cyan-950/20 rounded-b-lg backdrop-blur-sm">
        <div className="flex items-center space-x-2 text-cyan-400">
          <Zap size={11} className="text-lime-400" />
          <span className="hidden sm:inline">BUFFER: 100%</span>
          <span>DECODE: OK</span>
          <span>LATENCY: 0.12ms</span>
        </div>

        {/* Simulated Equalizer Meter */}
        <div className="flex items-end space-x-0.5 h-3">
          {[40, 75, 55, 90, 30, 85, 65, 45, 95, 60, 80, 50].map((h, i) => (
            <motion.div
              key={i}
              className="w-1 bg-gradient-to-t from-cyan-500 to-lime-400 rounded-xs"
              animate={
                prefersReducedMotion
                  ? { height: `${h * 0.5}%` }
                  : { height: [`${h * 0.3}%`, `${h}%`, `${h * 0.5}%`] }
              }
              transition={{
                duration: 0.6 + (i % 3) * 0.2,
                repeat: Infinity,
                repeatType: 'reverse',
                ease: 'easeInOut',
              }}
            />
          ))}
        </div>

        <div className="text-lime-400 font-mono">
          MODE: CYBERPUNK_GLITCH
        </div>
      </div>
    </div>
  );
}

export default CyberpunkLyrics;
```

---

### Blueprint 2: Refactored `src/components/visualizer/KineticLyrics.tsx`

```tsx
'use client';

import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { RefreshCw, Music2, Film, Apple, Terminal } from 'lucide-react';
import { VideoEditLyrics } from './VideoEditLyrics';
import { CyberpunkLyrics } from './CyberpunkLyrics';

// =========================================================================
// PRESERVED EXPORTS FOR TEST HARNESS COMPATIBILITY (tests/challenger2_m2_stress)
// DO NOT MODIFY OR REMOVE THESE SIGNATURES
// =========================================================================
export const LYRIC_SPRING_CONFIG = {
  type: 'spring' as const,
  stiffness: 180,
  damping: 25,
  mass: 1,
};

export function getLyricVisualHierarchy(
  lineIndex: number,
  activeIndex: number,
  prefersReducedMotion = false
) {
  if (activeIndex === -1) {
    return {
      scale: 1.0,
      opacity: 0.6,
      filter: 'blur(0px)',
      typographyClass: 'font-medium text-xl md:text-3xl text-white/60',
      isActive: false,
    };
  }

  const distance = Math.abs(lineIndex - activeIndex);

  if (distance === 0) {
    return {
      scale: prefersReducedMotion ? 1.0 : 1.04,
      opacity: 1.0,
      filter: 'blur(0px)',
      typographyClass:
        'font-extrabold text-3xl md:text-5xl text-white tracking-tight drop-shadow-[0_0_25px_rgba(255,255,255,0.7)]',
      isActive: true,
    };
  }

  if (distance === 1) {
    return {
      scale: prefersReducedMotion ? 1.0 : 0.98,
      opacity: 0.55,
      filter: prefersReducedMotion ? 'blur(0px)' : 'blur(1px)',
      typographyClass: 'font-semibold text-2xl md:text-4xl text-white/70',
      isActive: false,
    };
  }

  if (distance === 2) {
    return {
      scale: prefersReducedMotion ? 1.0 : 0.95,
      opacity: 0.35,
      filter: prefersReducedMotion ? 'blur(0px)' : 'blur(3px)',
      typographyClass: 'font-medium text-xl md:text-3xl text-white/40',
      isActive: false,
    };
  }

  // Distance >= 3
  return {
    scale: prefersReducedMotion ? 1.0 : 0.92,
    opacity: 0.15,
    filter: prefersReducedMotion ? 'blur(0px)' : 'blur(6px)',
    typographyClass: 'font-normal text-lg md:text-2xl text-white/20',
    isActive: false,
  };
}

// Visualizer Modes Definition
export type VisualizerMode = 'video-edit' | 'apple-spatial' | 'cyberpunk';

export const VISUALIZER_MODES: {
  id: VisualizerMode;
  label: string;
  badge: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { id: 'video-edit', label: 'Reel FX', badge: '3D HYPE', icon: Film },
  { id: 'apple-spatial', label: 'Spatial', badge: 'SMOOTH', icon: Apple },
  { id: 'cyberpunk', label: 'Cyberpunk', badge: 'GLITCH', icon: Terminal },
];

const MODE_CYCLE_ORDER: VisualizerMode[] = ['video-edit', 'apple-spatial', 'cyberpunk'];

export interface KineticLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
  mode?: VisualizerMode;
  initialMode?: VisualizerMode;
  onModeChange?: (mode: VisualizerMode) => void;
  showModeSwitcher?: boolean;
}

export function KineticLyrics({
  className = '',
  customLyrics,
  mode: controlledMode,
  initialMode = 'video-edit',
  onModeChange,
  showModeSwitcher = true,
}: KineticLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const lyrics = customLyrics || storeLyrics;
  const prefersReducedMotion = useReducedMotion() ?? false;

  // Mode state management
  const [internalMode, setInternalMode] = useState<VisualizerMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('vibesync_visualizer_mode') as VisualizerMode;
      if (saved && MODE_CYCLE_ORDER.includes(saved)) {
        return saved;
      }
    }
    return initialMode;
  });

  const activeMode = controlledMode || internalMode;

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const triggerToast = useCallback((msg: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 1500);
  }, []);

  const changeMode = useCallback(
    (newMode: VisualizerMode) => {
      setInternalMode(newMode);
      if (typeof window !== 'undefined') {
        localStorage.setItem('vibesync_visualizer_mode', newMode);
      }
      if (onModeChange) onModeChange(newMode);

      const config = VISUALIZER_MODES.find((m) => m.id === newMode);
      triggerToast(`Mode: ${config?.label || newMode} (${config?.badge || ''})`);
    },
    [onModeChange, triggerToast]
  );

  const cycleMode = useCallback(() => {
    const currentIndex = MODE_CYCLE_ORDER.indexOf(activeMode);
    const nextIndex = (currentIndex + 1) % MODE_CYCLE_ORDER.length;
    changeMode(MODE_CYCLE_ORDER[nextIndex]);
  }, [activeMode, changeMode]);

  // Keyboard shortcut 'V' listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }

      if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        cycleMode();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cycleMode]);

  // Clean up toast timeout
  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  // Apple Spatial vertical scroller refs & manual scroll logic
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [isUserScrolling, setIsUserScrolling] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Center active lyric into viewport in Apple Spatial mode
  const centerActiveLine = useCallback((smooth = true) => {
    if (activeLineIndex < 0 || !lineRefs.current[activeLineIndex]) return;
    const el = lineRefs.current[activeLineIndex];
    if (el) {
      el.scrollIntoView({
        behavior: smooth ? 'smooth' : 'auto',
        block: 'center',
      });
    }
  }, [activeLineIndex]);

  useEffect(() => {
    if (activeMode === 'apple-spatial' && !isUserScrolling) {
      centerActiveLine(true);
    }
  }, [activeLineIndex, isUserScrolling, centerActiveLine, activeMode]);

  const handleUserScroll = useCallback(() => {
    setIsUserScrolling(true);
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      setIsUserScrolling(false);
    }, 3500);
  }, []);

  const handleSyncToPlayhead = useCallback(() => {
    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
      scrollTimeoutRef.current = null;
    }
    setIsUserScrolling(false);
    centerActiveLine(true);
  }, [centerActiveLine]);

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

  if (!mounted) {
    return (
      <div className={`relative w-full flex-1 flex items-center justify-center ${className}`}>
        <div className="text-neutral-500 text-sm">Loading lyrics...</div>
      </div>
    );
  }

  return (
    <div className={`relative w-full flex-1 flex flex-col items-center ${className}`}>
      {/* Floating HUD Mode Switcher Pill */}
      {showModeSwitcher && (
        <div className="absolute top-1 right-2 sm:right-4 z-40 flex items-center p-1 rounded-full bg-neutral-900/80 backdrop-blur-xl border border-white/10 shadow-2xl space-x-1 select-none">
          {VISUALIZER_MODES.map((item) => {
            const isSelected = activeMode === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => changeMode(item.id)}
                className={`relative px-2.5 sm:px-3 py-1 rounded-full text-xs font-medium transition-colors flex items-center space-x-1.5 cursor-pointer ${
                  isSelected ? 'text-white' : 'text-neutral-400 hover:text-white'
                }`}
                title={`${item.label} - ${item.badge} (Press 'V' to cycle)`}
              >
                {isSelected && (
                  <motion.div
                    layoutId="visualizer-mode-pill"
                    className="absolute inset-0 bg-white/15 rounded-full border border-white/20 shadow-inner"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                )}
                <span className="relative z-10 flex items-center space-x-1">
                  <Icon size={12} className={isSelected ? 'text-cyan-300' : ''} />
                  <span className="hidden sm:inline">{item.label}</span>
                </span>
              </button>
            );
          })}

          {/* Quick cycle button badge */}
          <button
            onClick={cycleMode}
            className="hidden md:flex items-center px-1.5 py-0.5 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-neutral-400 hover:text-white cursor-pointer transition-colors"
            title="Press 'V' to cycle mode"
          >
            V
          </button>
        </div>
      )}

      {/* Floating Toast Notification on Mode Change */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 z-50 flex items-center space-x-2 px-4 py-1.5 rounded-full bg-neutral-900/95 backdrop-blur-xl border border-white/20 text-white text-xs font-semibold shadow-2xl"
          >
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mode Viewport Switcher */}
      <AnimatePresence mode="wait">
        {activeMode === 'video-edit' && (
          <motion.div
            key="video-edit"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.02 }}
            transition={{ duration: 0.2 }}
            className="w-full flex-1 flex flex-col items-center"
          >
            <VideoEditLyrics customLyrics={lyrics} />
          </motion.div>
        )}

        {activeMode === 'cyberpunk' && (
          <motion.div
            key="cyberpunk"
            initial={{ opacity: 0, filter: 'blur(3px)' }}
            animate={{ opacity: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, filter: 'blur(3px)' }}
            transition={{ duration: 0.2 }}
            className="w-full flex-1 flex flex-col items-center"
          >
            <CyberpunkLyrics customLyrics={lyrics} />
          </motion.div>
        )}

        {activeMode === 'apple-spatial' && (
          <motion.div
            key="apple-spatial"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="w-full flex-1 flex flex-col items-center"
          >
            {/* Preserved Apple Spatial Vertical Scroller */}
            {(!lyrics || lyrics.length === 0) ? (
              <div className="relative w-full flex-1 flex flex-col items-center justify-center p-8 text-neutral-400 space-y-3">
                <Music2 size={36} className="text-neutral-600 animate-pulse" />
                <p className="text-base font-medium text-neutral-300">
                  Instrumental / No synced lyrics available
                </p>
                <p className="text-xs text-neutral-500">Immerse in the soundscape</p>
              </div>
            ) : (
              <div className="relative w-full flex-1 h-[100dvh] max-h-[55vh] md:max-h-[62vh] overflow-hidden flex flex-col items-center">
                <div
                  ref={containerRef}
                  onWheel={handleUserScroll}
                  onTouchMove={handleUserScroll}
                  className="w-full h-full overflow-y-auto overflow-x-hidden no-scrollbar px-4 py-[28vh] space-y-6 md:space-y-8 select-none"
                  style={{
                    maskImage:
                      'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
                  }}
                >
                  {lyrics.map((line, idx) => {
                    const visual = getLyricVisualHierarchy(idx, activeLineIndex, prefersReducedMotion);
                    return (
                      <motion.div
                        key={`${line.timeMs}-${idx}`}
                        ref={(el) => {
                          lineRefs.current[idx] = el;
                        }}
                        onClick={() => handleLineClick(line.timeMs)}
                        initial={false}
                        animate={{
                          scale: visual.scale,
                          opacity: visual.opacity,
                          filter: visual.filter,
                        }}
                        transition={
                          prefersReducedMotion ? { duration: 0.1 } : LYRIC_SPRING_CONFIG
                        }
                        className={`cursor-pointer transition-colors duration-300 px-4 py-2 rounded-2xl mx-auto max-w-3xl text-center break-words leading-relaxed text-balance ${
                          visual.isActive
                            ? 'bg-white/5 border border-white/10'
                            : 'hover:opacity-80 hover:bg-white/[0.02]'
                        }`}
                      >
                        <p className={visual.typographyClass}>{line.text}</p>
                      </motion.div>
                    );
                  })}
                </div>

                {/* Floating "Sync to Playhead" pill during manual scroll pause */}
                <AnimatePresence>
                  {isUserScrolling && (
                    <motion.button
                      initial={{ opacity: 0, y: 16, scale: 0.92 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 16, scale: 0.92 }}
                      transition={{ duration: 0.2 }}
                      onClick={handleSyncToPlayhead}
                      className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center space-x-2 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 backdrop-blur-xl border border-white/20 text-white text-xs font-semibold shadow-2xl transition-all cursor-pointer"
                    >
                      <RefreshCw size={12} className="animate-spin text-cyan-300" />
                      <span>Sync to Playhead</span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default KineticLyrics;
```

---

## 5. Verification Method

To independently verify the implementation when landed:

1. **Static Test Suite Compliance (Zero Regressions)**:
   - Run: `node tests/challenger2_m2_stress.test.mjs`
   - Expected Output: All 26 tests pass cleanly. Verifies that `LYRIC_SPRING_CONFIG`, `getLyricVisualHierarchy`, `linear-gradient(...)`, `WebkitMaskImage`, and `Sync to Playhead` remain present in `KineticLyrics.tsx`.
2. **Unified Test Suite Compliance**:
   - Run: `node tests/run-all.mjs`
   - Expected Output: 527 tests run and 527 pass.
3. **TypeScript Typecheck**:
   - Run: `npx tsc --noEmit`
   - Expected Output: 0 errors across all routes and components.
4. **Visual & Interaction Invalidation Criteria**:
   - Invalidation 1: Pressing `V` while typing in an input field triggers mode switch (must be prevented).
   - Invalidation 2: Pressing `Ctrl+V` (paste) switches visualizer mode (must be prevented).
   - Invalidation 3: Switching to Cyberpunk mode fails to render CRT scanlines or RGB chromatic offset layers.
   - Invalidation 4: Switching to Apple Spatial mode loses spring physics or manual scroll auto-centering.
