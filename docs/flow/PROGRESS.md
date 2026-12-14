# GATEKEEP. FLOW — Engineering Progress Ledger

**Active Branch**: `feature/flow-engine` (branched from `a3b748b`; `main` & live production untouched)  
**Main / Production**: Untouched (`a3b748b`)

---

## Milestone Status

| Phase | Milestone | Status | Evidence / Notes |
|---|---|---|---|
| **Phase 0** | Prerequisite: Precise Playback Seeking, Clock Authority & Provider Matrix | **VERIFIED (Mock/Static)** | `SeekTransactionController.ts` + `AudioController.tsx` (`f90_precise_playback_seeking.test.mjs`), `docs/flow/SOURCE_CAPABILITIES.md`. |
| **Phase 1** | Continuity: Shared Dual Decks, Equal-Power `0–12s` Crossfade, Lifecycle FSM | **VERIFIED (Mock/Build)** | `DualDeckEngine`, `TransitionStateMachine`, `CrossfadeCurves`, `SoundCore` dual `GainNode` + per-deck bass/HPF filters, `AudioController`, `YouTubeMusicPlayer` (`f91`, `f95`, `f75`, `b61`). Live blind hardware audition: `NOT TESTED`. |
| **Phase 2** | Queue Intelligence: Origin Tagging, Stage A/B/C ContextRanker, Sequential Lookahead Worker (`1 -> 2 -> 3 -> 4`) | **VERIFIED (Mock/Build)** | `QueueContract.ts`, `QueueManager` monotonic `queueRevision` & origin/commit lock, `ContextRanker.ts`, `SequentialScheduler.ts`, `SessionSchedulerBridge.ts` wired in `usePlayerStore`, `SearchDiscoveryDrawer`, `AudioController`, `YouTubeMusicPlayer` (`f102_flow_phase2_queue_context_scheduler.test.mjs` 5/5). |
| **Phase 3** | Perception & Planning: Versioned `TrackAnalysisProfile`, 20 MB LRU IndexedDB Cache, Bounded 12-Candidate Planner | **IN PROGRESS (Next Priority)** | Implements `TrackAnalysisProfile` + `THE MOMENT` timeline reuse, Dexie schema v2 analysis cache, and `StrategyLibrary` / multi-candidate Stage C planner + off-thread audio-domain overlap simulation. |
| **Phase 4** | Advanced DSP: Beat/Phrase Alignment, Time-Stretch, Bass Exchange, Vocal Relay, Simulation | **NOT STARTED** | Depends on Phase 3 `TrackAnalysisProfile` & overlap simulator. |
| **Phase 5** | Integration & Release: Cinematic Handover, Private FLOW Lab, BLACKWALL Review, Staging Beta | **NOT STARTED** | Requires owner approval & blind listening evaluation. |

---

## Verified Capabilities
- **Queue Ownership Contract (`f102`, `docs/flow/QUEUE_CONTRACT.md`)**: Every queue slot carries `QueueEntryMeta` (`origin`, `userLocked`, `commitLocked`, `recommendationConfidence`, `analysisStatus`) alongside monotonic `queueRevision`. Explicit Play Next, manual `user_queue`, saved playlists/albums, manual reorders, active track, and handover-committed next track are 100% immutable under FLOW reranking; stale revisions are rejected (`stale_revision`).
- **Stage A/B/C Contextual Scoring (`f102`, `docs/flow/CONTEXT_RANKING.md`)**: Bounded pool (`<= 12`), unavailable/duplicate/repeat filtering, weighted 5-factor context relevance (`0.30` language, `0.25` genre/subgenre, `0.20` mood/energy/texture, `0.15` artist relatedness, `0.10` session continuity), strict `C >= 0.70` + `HARD_LANGUAGE_CONFLICT` / `HARD_STYLE_CONFLICT` vetoes (AP Dhillon fixture rejects 100% exact-BPM English distractors even with `M = 1.00`), `<= 3` shortlist, `S = 0.75 * C + 0.25 * M`, and safe `energy_reset` fallback when zero eligible candidates exist. Unknown language stays `unknown` (`confidence <= 0.45`).
- **Sequential Lookahead Scheduler (`f102`, `docs/flow/SEQUENTIAL_SCHEDULER.md`)**: Enforces strict `1 -> 2 -> 3 -> 4` serial processing (`maxObservedConcurrency === 1`), instant `CACHE_HIT` advancement from Track 2 to Track 3 -> 4, `AbortController` cancellation on `queueRevision` edits, hard per-job timeouts (`6,000 ms`), short-track (`< 30 s`) / late-seek (`<= 14 s`) deadline bypass, and speculative pause under `hiddenTab` / resource pressure. Fixed live `queue.length` revision bug in `AudioController.tsx` and `YouTubeMusicPlayer.tsx`.

## Failed Tests
- None (`0` failed, `0` skipped out of `558` total tests in `npm test`).

## Performance Measurements (Observed — Phase 2)
- **Full Test Suite (`npm test`)**: `558 / 558` passed in `14,500.21 ms` (`npx tsc --noEmit` 0 errors, `npm run lint` 0 new warnings/errors).
- **Production Build (`npm run build`)**: `/` route `439 kB` (`684 kB` First Load JS; `+9 kB` vs pre-Phase 2 `675 kB`), Shared JS `103 kB`.
- **Stage A/B/C Context Ranking Latency**: Mean `0.4611 ms` across 200 runs on a 12-candidate pool in Node v26.5.0.
- **Sequential Scheduler Concurrency**: Verified `maxObservedConcurrency === 1` (`totalCacheHits` & `totalCancelled` & `totalTimedOut` instrumented cleanly).

## Current Blockers & Provider Limitations
1. **Live Browser / Mobile Hardware Auditioning**: Real-device listening tests and blind A/B subjective ratings require interactive audio playback on authorized recordings and are `NOT TESTED` in headless Node harness.
2. **YouTube IFrame (`yt-embed`) PCM Access**: Cross-origin iframe remains `T0/T1` volume-ducking only; MIR waveform/beat features remain marked `unknown` unless a permitted CORS/direct AAC stream (`fallback-stream`, Vault, Demo) is active.

## Modified / Created Files (Phase 2 on `feature/flow-engine`)
- `docs/flow/QUEUE_CONTRACT.md`
- `docs/flow/CONTEXT_RANKING.md`
- `docs/flow/SEQUENTIAL_SCHEDULER.md`
- `docs/flow/SOURCE_CAPABILITIES.md`
- `docs/flow/PROGRESS.md`
- `src/engine/types/queue.ts`
- `src/engine/queue/index.ts`
- `src/engine/flow/config/defaults.ts`
- `src/engine/flow/queue/QueueContract.ts`
- `src/engine/flow/context/ContextRanker.ts`
- `src/engine/flow/scheduler/SequentialScheduler.ts`
- `src/engine/flow/scheduler/SessionSchedulerBridge.ts`
- `src/engine/flow/djMixEngine.ts`
- `src/engine/flow/index.ts`
- `src/stores/usePlayerStore.ts`
- `src/components/catalog/SearchDiscoveryDrawer.tsx`
- `src/components/player/AudioController.tsx`
- `src/components/player/YouTubeMusicPlayer.tsx`
- `tests/tier1/f102_flow_phase2_queue_context_scheduler.test.mjs`
- `tests/run-all.mjs`

## Remaining Requirements & Next Implementation Priority
1. **Next Smallest Task (Phase 3)**: Implement versioned `TrackAnalysisProfile` extraction (reusing `MomentAnalyzer` timeline when compatible, honest confidence/coverage/missingness tracking), Dexie schema v2 `20 MB` LRU IndexedDB profile cache, and the bounded 12-candidate strategy/transition optimizer + off-thread audio simulation.
