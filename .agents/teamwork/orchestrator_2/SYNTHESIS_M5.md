# Synthesis: Milestone 5 — Crazy "Video Edit" Kinetic Visualizer Engine

## Consensus Findings
All three explorers agree on the modular architecture:
1. **Isolated Pure Utility**: `src/components/visualizer/keywordPuncher.ts`
   - Deterministic keyword extraction, syllable/length/emotion impact scoring, role tagging (`punch`, `sideways`, `badge`, `standard`, `stage_direction`).
   - Unicode escape regex `[^\p{L}\p{N}]/gu` for clean non-Latin/multilingual support.
   - SMPTE 30fps timecode formatting (`HH:MM:SS:FF`) at `ms` timestamp.
2. **`VideoEditLyrics.tsx`**:
   - 3D perspective fly-in with Framer Motion 12 (`perspective: 1200px`, `preserve-3d`, `rotateX: 35deg`, `scale: 0.4 -> 1.12 -> 1.0`, `z: -600`).
   - Intelligent Keyword Punching: impact words scaled to `text-6xl sm:text-7xl md:text-8xl lg:text-9xl font-black uppercase tracking-tighter`, radiant neon glow from palette, chromatic aberration border (cyan/magenta split), text stroke outlines (`-webkit-text-stroke: 2px white`).
   - Sideways & angled typography: rotated words (`-rotate-90`, `rotate-90`, `[writing-mode:vertical-rl]`), angled badges (`rotate-[-6deg]`).
   - 120ms camera beat bounce recoil engine (`scale: [1.028, 0.998, 1.0]`, micro-jitter) on lyric line transitions.
   - Retro video viewfinder HUD: blinking `[● REC]` with red ping, running timecode `00:01:42:19`, viewfinder crosshairs, animated 16-band audio meter bars.
   - 60fps performance isolation: `<ViewfinderTimecode />` isolated so root 3D lyric tree only updates when `activeLineIndex` changes.
3. **`CyberpunkLyrics.tsx`**:
   - CRT scanline repeating linear gradient with animated beam sweep (`translateY(-100%)` to `translateY(800%)`) and CRT screen tube vignette.
   - RGB chromatic displacement (dual magenta -2.5px / cyan +2.5px layers) with `#00ff88` neon lime primary typography.
   - Monospace cyber typography (`font-mono`, hex counters e.g. `[0x04]`, terminal prompt `>>`, blinking block cursor `_`, corner bracket notches).
   - Cyberpunk glitch animation variants and digital character decryption hook (`useCyberDecode`) for active lines.
   - Click-to-seek terminal log lines.
4. **Master Switcher in `KineticLyrics.tsx`**:
   - State `visualizerMode: 'video-edit' | 'apple-spatial' | 'cyberpunk'`, defaulting to `'video-edit'`.
   - Keyboard shortcut `V` cycles modes with input/textarea exclusion and modifier key safety (`!metaKey && !ctrlKey && !altKey`).
   - Floating HUD pill in top-right with sliding highlight pill and 1-click mode selection, plus toast notification.
   - **CRITICAL BACKWARD COMPATIBILITY**: Preserve verbatim exports `LYRIC_SPRING_CONFIG` (`stiffness: 180, damping: 25, mass: 1`) and `getLyricVisualHierarchy` so existing 527 tests in `tests/` pass with zero regressions.
5. **Shortcuts Modal & Page Integration**:
   - Add shortcut `V` ("Cycle Visualizer Mode (Edit / Spatial / Cyber)") in `src/components/player/ShortcutsModal.tsx` and `src/app/page.tsx`.
6. **Automated Tests**:
   - Add comprehensive tests in `tests/tier1/f49_f55_video_edit_visualizer.test.mjs` and `tests/tier2/b49_b55_visualizer_boundaries.test.mjs` covering features 49–55.
