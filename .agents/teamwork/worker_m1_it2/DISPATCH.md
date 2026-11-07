# Dispatch: Worker — Milestone 1 (Iteration 2 Remediation)

## Context & Objectives
You are the remediation Worker for Milestone 1 of VibeSync.
Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m1_it2\
Original Request path: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Reference Plan path: C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_implementation_plan.md
Project specification: c:\Users\saumy\Downloads\IDEA03\PROJECT.md
Challenger 1 report: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\challenger_m1_1\handoff.md
Reviewer 1 report: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\reviewer_m1_1\handoff.md
Project root: c:\Users\saumy\Downloads\IDEA03

## Mandatory Integrity Warning
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Defects to Remediate
1. **`src/stores/usePlayerStore.ts:159`**:
   `selectDemoTrack(index)` currently calculates `const targetIndex = index % DEMO_TRACKS.length;`. In JavaScript, negative numbers yield negative remainders (e.g. `-4 % 3 = -1`), causing `DEMO_TRACKS[targetIndex]` to be undefined and crashing with `TypeError: Cannot read properties of undefined (reading 'lyrics')`.
   **Fix**: Use Euclidean modulo:
   `const targetIndex = ((index % DEMO_TRACKS.length) + DEMO_TRACKS.length) % DEMO_TRACKS.length;`
   Apply the same Euclidean modulo to `nextTrack` and `prevTrack` if needed.
2. **`tests/tier1/f01_f10_playback_engine.test.mjs:200`**:
   The test assertion regex `/^[A-Za-z0-9_-]+$/` rejects valid RFC 7636 PKCE code verifiers containing `.` or `~`.
   **Fix**: Update the regex to `/^[A-Za-z0-9_.~-]+$/` to support all RFC 7636 Section 4.1 unreserved characters.
3. **`src/components/player/FloatingPlayerBar.tsx`**:
   In Spotify mode, clicking Next or Previous buttons should route through `useSpotifyStore.getState().executePlaybackCommand('next')` and `('previous')` rather than modifying the demo track index.

## Verification
Run `npm run build`, `npx tsc --noEmit`, and `node tests/run-all.mjs`.
Verify all pass with 0 errors. Document results in `handoff.md` and notify orchestrator.

## 2026-11-06T20:01:40Z
[Message] timestamp=2026-11-06T20:01:40Z sender=f16027b6-c3b9-4b72-9fd7-730a326e2eca priority=MESSAGE_PRIORITY_HIGH content=You are the remediation Worker for Milestone 1 (Iteration 2) of VibeSync.
Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m1_it2\
Read your dispatch file at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m1_it2\DISPATCH.md
Read the original request at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Read the project specifications at c:\Users\saumy\Downloads\IDEA03\PROJECT.md
Read the Challenger 1 report at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\challenger_m1_1\handoff.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Remediate the issues:
1. Fix negative modulo in src/stores/usePlayerStore.ts:159 using Euclidean modulo ((index % N) + N) % N.
2. Fix RFC 7636 verifier regex in tests/tier1/f01_f10_playback_engine.test.mjs:200 to allow '.' and '~'.
3. In FloatingPlayerBar.tsx, route next/prev in Spotify mode to executePlaybackCommand.
4. Verify npm run build and node tests/run-all.mjs pass cleanly with 0 errors.

Write handoff to c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m1_it2\handoff.md and notify orchestrator.

