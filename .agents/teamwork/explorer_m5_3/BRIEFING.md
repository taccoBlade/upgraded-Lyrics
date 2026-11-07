# BRIEFING — 2026-11-07T04:49:00Z

## Mission
Investigate testability, edge cases, and performance for Milestone 5 visualizer modes (KineticLyrics, VideoEditLyrics, CyberpunkLyrics) and design the test strategy.

## 🔒 My Identity
- Archetype: explorer
- Roles: explorer, investigator, testability and edge case specialist
- Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_m5_3
- Original parent: d427e615-c5bd-462a-a866-892bf86f14bf
- Milestone: Milestone 5 - Crazy "Video Edit" Kinetic Visualizer Engine

## 🔒 Key Constraints
- Read-only investigation — do NOT implement
- Write only to your folder: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\explorer_m5_3
- Deliver findings and test strategy to handoff.md and send message back to parent

## Current Parent
- Conversation ID: d427e615-c5bd-462a-a866-892bf86f14bf
- Updated: 2026-11-07T04:41:27Z

## Investigation State
- **Explored paths**:
  - `src/components/visualizer/KineticLyrics.tsx`
  - `src/stores/usePlayerStore.ts`
  - `src/components/player/AudioController.tsx`
  - `src/lib/lrclib.ts`
  - `src/data/demoTracks.ts`
  - `tests/run-all.mjs`
  - `tests/helpers/test-harness.mjs`, `test-utils.mjs`, `mocks.mjs`, `path-loader.mjs`
  - `tests/challenger2_m2_stress.test.mjs`, `challenger_m2_lyrics_stress.mjs`
  - `tests/tier1/f11_f18_lyrics_sync.test.mjs`, `tier2/b11_b18_lyrics_boundaries.test.mjs`
  - `.agents/teamwork/explorer_m5_1/handoff.md`, `.agents/teamwork/explorer_m5_2/handoff.md`
- **Key findings**:
  1. `AudioController` calls `setCurrentTimeMs` every frame (60fps). Root visualizer components MUST NOT subscribe to `currentTimeMs` to avoid full-tree re-renders at 60fps; timecode must be isolated to `<ViewfinderTimecode />`.
  2. Beat bounce spring (`scale: 1.025`, 120ms) must only trigger on `activeLineIndex` changes, using CSS/Framer Motion transforms only to avoid layout thrashing.
  3. Viewfinder timecode formula is SMPTE 30fps (`HH:MM:SS:FF`), matching `102650ms` -> `00:01:42:19`.
  4. Lyrics edge cases resolved: 1-2 words (horizontal hero stamp, 0 sideways rotation); >15 words (adaptive font scale down to text-2xl/3xl); non-ASCII/CJK (`\p{L}\p{N}` regex); stage cues (ambient subtitle badge); instrumental gaps (line expiration + bridge state).
  5. `tests/challenger2_m2_stress.test.mjs` statically tests for `export const LYRIC_SPRING_CONFIG` and `export function getLyricVisualHierarchy` in `KineticLyrics.tsx`. These exports MUST remain intact.
  6. Designed 70 new tests (35 Tier 1, 35 Tier 2) for Features 49–55 that integrate cleanly into `run-all.mjs`.
- **Unexplored areas**:
  - None within M5 visualizer testability scope.

## Key Decisions Made
- Recommending pure TypeScript module `src/components/visualizer/keywordPuncher.ts` (or `visualizerUtils.ts`) for deterministic headless testing in Node without requiring JSX compilation.
- Preserving `LYRIC_SPRING_CONFIG` and `getLyricVisualHierarchy` in `KineticLyrics.tsx` to keep existing 527 tests green.

## Artifact Index
- DISPATCH.md — incoming dispatch messages
- BRIEFING.md — persistent working memory
- progress.md — liveness heartbeat
- handoff.md — final 5-component handoff report
