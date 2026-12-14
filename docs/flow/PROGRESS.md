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
| **Phase 3** | Perception & Planning: Versioned `TrackAnalysisProfile`, 20 MB LRU IndexedDB Cache, Bounded 12-Candidate Planner | **VERIFIED (Synthetic/Unit/Build)** | `TrackAnalysisProfile.ts` (sample-accurate Ellis DP beat tracker + Goertzel/Krumhansl chroma/key + `THE MOMENT` & lyric fusion + honest missingness), Dexie schema v2 + `AnalysisProfileCache.ts` (`20 MB` LRU + version/TTL invalidation), `StrategyLibrary.ts` (all 11 strategies), `TransitionPlanner.ts` (bounded 12-candidate 7-factor scorer + `<= 3` PCM overlap simulator + simplicity tie-break + `energy_reset` fallback), wired into `SessionSchedulerBridge.ts` & `djMixEngine.ts` (`f103_flow_phase3_analysis_cache_planner.test.mjs`). Commercial real-audio offline ground-truth benchmark: `NOT TESTED`. |
| **Phase 4** | Advanced DSP: Beat/Phrase Alignment, Time-Stretch, Bass Exchange, Vocal Relay, Simulation | **IN PROGRESS (Next Priority)** | Implement strategy-specific Web Audio DSP graph curves (`bass_exchange`, `vocal_relay`, `harmonic_bridge`, `rhythm_lock`, `drop_handover`, `atmospheric_passage`, `half_double_time`, `percussive_handoff`), AudioWorklet/main-thread safety comparison, live `±4%` bounded stretch + restoration, and `AudioController` + `DualDeckEngine` live integration. |
| **Phase 5** | Integration & Release: Cinematic Handover, Private FLOW Lab, BLACKWALL Review, Staging Beta | **NOT STARTED** | Requires owner approval & blind listening evaluation. |

---

## Verified Capabilities
- **Queue Ownership Contract (`f102`, `docs/flow/QUEUE_CONTRACT.md`)**: Every queue slot carries `QueueEntryMeta` (`origin`, `userLocked`, `commitLocked`, `recommendationConfidence`, `analysisStatus`) alongside monotonic `queueRevision`. Explicit Play Next, manual `user_queue`, saved playlists/albums, manual reorders, active track, and handover-committed next track are 100% immutable under FLOW reranking; stale revisions are rejected (`stale_revision`).
- **Stage A/B/C Contextual Scoring (`f102`, `docs/flow/CONTEXT_RANKING.md`)**: Bounded pool (`<= 12`), unavailable/duplicate/repeat filtering, weighted 5-factor context relevance (`0.30` language, `0.25` genre/subgenre, `0.20` mood/energy/texture, `0.15` artist relatedness, `0.10` session continuity), strict `C >= 0.70` + `HARD_LANGUAGE_CONFLICT` / `HARD_STYLE_CONFLICT` vetoes (AP Dhillon fixture rejects 100% exact-BPM English distractors even with `M = 1.00`), `<= 3` shortlist, `S = 0.75 * C + 0.25 * M`, and safe `energy_reset` fallback when zero eligible candidates exist. Unknown language stays `unknown` (`confidence <= 0.45`).
- **Sequential Lookahead Scheduler (`f102`, `docs/flow/SEQUENTIAL_SCHEDULER.md`)**: Enforces strict `1 -> 2 -> 3 -> 4` serial processing (`maxObservedConcurrency === 1`), instant `CACHE_HIT` advancement from Track 2 to Track 3 -> 4, `AbortController` cancellation on `queueRevision` edits, hard per-job timeouts (`6,000 ms`), short-track (`< 30 s`) / late-seek (`<= 14 s`) deadline bypass, and speculative pause under `hiddenTab` / resource pressure. Fixed live `queue.length` revision bug in `AudioController.tsx` and `YouTubeMusicPlayer.tsx`.
- **Versioned MIR Extraction (`f103`, `docs/flow/MUSICAL_ANALYSIS.md`)**: `TrackAnalysisProfile.ts` (`ANALYSIS_EXTRACTOR_VERSION = '2.0.0-mir.1'`) implements sample-accurate hop scaling + symmetrical tempogram + log-BPM perceptual prior + Ellis DP beat tracker, Goertzel HPCP + Krumhansl key correlation, integrated LUFS / true-peak / sub-160 Hz bass estimates, `THE MOMENT` timeline reuse (`moment_timeline_reuse`), lyric timing fusion (`lyric_timing_fusion`), and strict `null` (`confidence: 0`) preservation when PCM is absent.
- **20 MB Bounded LRU Profile Cache (`f103`, `docs/flow/RESOURCE_BUDGET.md`)**: Dexie schema v2 `flowAnalysisProfiles` table + `AnalysisProfileCache` enforcing `${trackId}::${sourceVersion}` keys, `20 MB` byte budget (`MAX_ANALYSIS_CACHE_BYTES`), LRU eviction, `extractorVersion` + `policyVersion` invalidation, and TTL expiry without persisting PCM blobs/stems. Wired into `SessionSchedulerBridge.ts` & `djMixEngine.ts`.
- **12-Candidate Stage-C Planner & PCM Simulator (`f103`, `docs/flow/TRANSITION_PLANNER.md`)**: `StrategyLibrary.ts` (all 11 FLOW strategies across `T0/T1/T2` with complexity tiers `0–3`), `planTransition()` bounded to `<= 12` candidates, 7-factor weighted scoring (`20/20/15/15/10/10/10`), vocal/BPM/tier vetoes, `±4%` stretch bound, `simulateTransitionOverlap()` top `<= 3` shortlist simulation measuring `peakDb`, `loudnessJumpLu`, `bassBuildupDb`, and `beatPhaseResidualMs`, simplicity tie-breaker (`<= 0.03`), and automatic `energy_reset` fallback.

## Failed Tests
- None (`0` failed, `0` skipped out of `563` total tests in `npm test`).

## Performance Measurements (Observed — Phase 3)
- **Full Test Suite (`npm test`)**: `563 / 563` passed in `15,000.21 ms` (`npx tsc --noEmit` 0 errors, `npm run lint` exit 0).
- **Production Build (`npm run build`)**: `/` route `407 kB`, First Load JS `691 kB`, Shared JS `103 kB`.
- **Beat-Grid Residual (`T1.F103.2`, `421` beats across 10 tracks `84–144 BPM`, `3/4` & `4/4`)**: median = **`1.00 ms`** (spec `<= 20 ms`), p95 = **`3.00 ms`** (spec `<= 40 ms`), `0 / 10` octave flips.
- **Transition Planning Latency (`T1.F103.5`)**: feature-domain mean (`n = 50`) = **`0.094 ms`**; PCM-simulated 3-candidate shortlist = **`50.16 ms`**.
- **Stage A/B/C Context Ranking Latency (`T1.F102`)**: mean `0.4611 ms` across 200 runs on 12-candidate pools.

## Current Blockers & Provider Limitations
1. **Live Browser / Mobile Hardware Auditioning & Commercial Corpus Ground-Truth**: Real-device listening tests, blind A/B subjective ratings, and real multi-track commercial beat-grid benchmarks are `NOT TESTED` in headless Node harness.
2. **YouTube IFrame (`yt-embed`) PCM Access**: Cross-origin iframe remains `T0/T1` volume-ducking only; MIR waveform/beat features remain marked `unknown` unless a permitted CORS/direct AAC stream (`fallback-stream`, Vault, Demo) is active.

## Modified / Created Files (Phases 2–3 on `feature/flow-engine`)
- Phase 2: `docs/flow/{QUEUE_CONTRACT,CONTEXT_RANKING,SEQUENTIAL_SCHEDULER,SOURCE_CAPABILITIES,PROGRESS}.md`, `src/engine/types/queue.ts`, `src/engine/queue/index.ts`, `src/engine/flow/{config/defaults,queue/QueueContract,context/ContextRanker,scheduler/SequentialScheduler,scheduler/SessionSchedulerBridge,djMixEngine,index}.ts`, `src/stores/usePlayerStore.ts`, `src/components/catalog/SearchDiscoveryDrawer.tsx`, `src/components/player/{AudioController,YouTubeMusicPlayer}.tsx`, `tests/tier1/f102_flow_phase2_queue_context_scheduler.test.mjs`, `tests/run-all.mjs`
- Phase 3: `docs/flow/{MUSICAL_ANALYSIS,RESOURCE_BUDGET,TRANSITION_PLANNER,PROGRESS}.md`, `src/engine/library/{types,db}.ts`, `src/engine/flow/{analysis/TrackAnalysisProfile,cache/AnalysisProfileCache,strategies/StrategyLibrary,planning/TransitionPlanner,execution/TransitionStateMachine,scheduler/SessionSchedulerBridge,djMixEngine,index}.ts`, `tests/tier1/f103_flow_phase3_analysis_cache_planner.test.mjs`, `tests/run-all.mjs`

## Remaining Requirements & Next Implementation Priority
1. **Next Smallest Task (Phase 4)**: Implement real-time Web Audio DSP pipeline in `src/engine/flow/dsp/` & `DualDeckEngine` (`bass_exchange`, `vocal_relay`, `harmonic_bridge`, `rhythm_lock`, `drop_handover`, `atmospheric_passage`, `half_double_time`, `percussive_handoff`, headroom safety + soft limiter, `±4%` rate lock & smooth post-handover restoration, AudioWorklet capability evaluation vs main-thread `AudioParam` automation), and integrate `TransitionPlanner` into `AudioController.tsx`.
2. **Followed by (Phase 5)**: `ARCHITECTURE.md`, `DSP_PIPELINE.md`, `LYRIC_SYNC.md`, `SECURITY.md`, `BENCHMARKS.md`, `LISTENING_TESTS.md`, `RELEASE_READINESS.md`, owner-gated Staging Private FLOW Lab view, and `BLACKWALL` security audit gate.
