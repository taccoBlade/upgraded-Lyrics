# GATEKEEP. FLOW — Engineering Progress Ledger

**Active Branch**: `feature/flow-engine` (branched from `fix/precise-playback-seeking` `383c6a0`)  
**Main / Production**: Untouched (`11fa4cb`)

---

## Milestone Status

| Phase | Milestone | Status | Evidence / Notes |
|---|---|---|---|
| **Phase 0** | Prerequisite: Precise Playback Seeking, Clock Authority & Provider Matrix | **VERIFIED (Mock/Static)** | `SeekTransactionController.ts` + `AudioController.tsx` (`383c6a0`, `f90_precise_playback_seeking.test.mjs` 8/8); `docs/flow/SOURCE_CAPABILITIES.md` |
| **Phase 1** | Continuity: Shared Dual Decks, Equal-Power `0–12s` Crossfade, Lifecycle FSM | **VERIFIED (Mock/Build)** | `DualDeckEngine`, `TransitionStateMachine`, `CrossfadeCurves`, `SoundCore` dual `GainNode` decks, and `AudioController` live 60fps crossfade + seamless handover verified (`f91_flow_phase1_continuity.test.mjs` 7/7, `f75`, `b61`). Live browser listening: `NOT TESTED`. |
| **Phase 2** | Queue Intelligence: Origin Tagging, Context Filter/Reranker, Sequential Lookahead Worker | **NOT STARTED** | Next implementation priority. |
| **Phase 3** | Perception & Planning: Versioned `TrackAnalysisProfile`, Bounded Candidate Planner | **NOT STARTED** | Depends on Phase 2 sequential scheduler & IndexedDB cache. |
| **Phase 4** | Advanced DSP: Beat/Phrase Alignment, Time-Stretch, Bass Exchange, Vocal Relay, Simulation | **NOT STARTED** | Depends on Phase 3 analysis profiles. |
| **Phase 5** | Integration & Release: Cinematic Handover, Private FLOW Lab, BLACKWALL Review, Staging Beta | **NOT STARTED** | Requires owner approval & blind listening evaluation. |

---

## Verified Capabilities
- **Precise Seeking Transaction (`f90`)**: Monotonic transaction IDs, metadata wait (`readyState >= 1`), exact `currentTime` assignment, `readyState >= 3` playback readiness gate, `>100ms` overshoot correction, and `SyncCore` single-authority `timeMs` / `findActiveLineIndex` in `AudioController`.
- **Equal-Power Crossfade Math (`f91`)**: `gA = cos(pi*t/2)`, `gB = sin(pi*t/2)` verified across 64 samples (`|gA^2 + gB^2 - 1| < 1e-5`).
- **Transition Lifecycle FSM (`f91`)**: `IDLE -> ANALYZING -> PLANNED -> ARMED -> EXECUTING -> HANDOVER -> COMPLETED` + `CANCELLED / FALLBACK / RECOVERY`; rejects out-of-bounds `[0, 12000]ms` durations, stale `queueRevision`, and expired `expiresAtMs`.
- **Dual-Deck Continuity Engine (`f91`)**: 100 consecutive mock-deck transitions completed with zero duplicate/orphaned decks, incoming source position preservation, automatic downgrade to clean cut on non-CORS (`supportsPCM = false`) sources, and clean gain/rate restoration on `seek` / `network_error` interruptions.
- **Live Dual-Deck Audio Wiring (`SoundCore` + `AudioController`)**: Secondary CORS `<audio>` element (`deck2AudioRef`), `deckGainA`/`deckGainB` `GainNode` summing bus upstream of `preampGainNode`, 60fps `computeEqualPowerGainPair` crossfade (`6000ms` default on CORS/PCM tracks `>= 30s` when `repeatMode !== 'track'`), seamless in-place deck handover, and automatic cancellation on track change, seek, pause, or unmount.

## Failed Tests
- None (`0` failed, `0` skipped out of `499` total tests in `npm test`).

## Performance Measurements (Observed)
- **Full Test Suite (`npm test`)**: `499 / 499` passed in `14,503.99 ms`.
- **Production Build (`npm run build`)**: `/` route `335 kB` (`561 kB` First Load JS), Shared JS `103 kB`.
- **Hardware / Real-Network Audio Metrics**: `NOT TESTED` (requires live browser + authorized audio fixture run).

## Current Blockers & Provider Limitations
1. **Monochrome (`tracks.monochrome.st`)**: Live probe confirmed `206` byte-range support, but `SoundCore` routes it to unattached `nativeAudio` due to `CORS_RESTRICTION` (no Web Audio `MediaElementAudioSourceNode` crossfade; must use `clean_sequenced_cut`).
2. **Audius (`discoveryprovider.audius.co`)**: Empirical `200` without `Content-Range` on `Range` GET (`supportsByteRangeSeeking: false`); unbuffered forward seeks clamp to `seekable.end(0)`.
3. **Live Browser Dual-Deck Listening**: `SoundCore` + `AudioController` dual-deck wiring is verified in Node mocks and production build; real-browser audible crossfade listening is `NOT TESTED` until run locally via `npm run dev`.

## Modified / Created Files (on `feature/flow-engine`)
- `docs/flow/SOURCE_CAPABILITIES.md`
- `docs/flow/PROGRESS.md`
- `src/engine/flow/config/defaults.ts`
- `src/engine/flow/dsp/CrossfadeCurves.ts`
- `src/engine/flow/execution/TransitionStateMachine.ts`
- `src/engine/flow/execution/DualDeckEngine.ts`
- `src/engine/flow/index.ts`
- `src/engine/sound/SoundCore.ts`
- `src/components/player/AudioController.tsx`
- `tests/tier1/f75_sound_lab_dsp.test.mjs`
- `tests/tier2/b61_sound_lab_boundaries.test.mjs`
- `tests/tier1/f91_flow_phase1_continuity.test.mjs`
- `tests/run-all.mjs`

## Remaining Requirements & Next Implementation Priority
1. **Next Smallest Task (Phase 2)**: Implement **Phase 2** (`QueueOrigin` tagging in `QueueManager`, `queueRevision`, bounded autoplay-only contextual reranker, and single-worker sequential lookahead scheduler `1 -> 2 -> 3 -> 4`).
