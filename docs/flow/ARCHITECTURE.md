# GATEKEEP. FLOW v2.0 — System Architecture

**Branch**: `feature/flow-engine`  
**Subsystem Root**: `src/engine/flow/`

---

## 1. End-to-End Subsystem Map

```text
  QueueManager (src/engine/queue/index.ts)
    ├─ origin ('explicit_next' | 'user_queue' | 'saved_playlist' | 'album' | 'autoplay_tail')
    ├─ entries: QueueEntryMeta[] (userLocked, commitLocked, analysisStatus)
    └─ monotonic queueRevision
          │
          ▼
  ContextRanker (src/engine/flow/context/ContextRanker.ts)
    ├─ Stage A: bounded pool (<= 12), dedupe / repeat / policy exclusions
    ├─ Stage B: 30% language + 25% genre + 20% mood + 15% artist + 10% continuity
    │           vetoes HARD_LANGUAGE_CONFLICT / HARD_STYLE_CONFLICT / C < 0.70
    └─ Stage C: S = 0.75 * C + 0.25 * M + energy_reset fallback when empty
          │
          ▼
  SequentialLookaheadScheduler (src/engine/flow/scheduler/)
    ├─ Strict serial 1 -> 2 -> 3 -> 4 (maxConcurrency = 1, 6,000ms job timeout)
    ├─ Instant CACHE_HIT pass-through to 3 -> 4; AbortController on queue edits
    └─ Resource-pressure pause (hiddenTab, short tracks <30s, <=14s commit cutoff)
          │
          ▼
  TrackAnalysisProfile & 20 MB LRU Cache (analysis/ & cache/)
    ├─ Versioned MIR (2.0.0-mir.1): Ellis DP beat grid, Goertzel/Krumhansl key,
    │  LUFS/peak, sub-160Hz bass, THE MOMENT reuse, lyric fusion, honest null missingness
    └─ Dexie schema v2 flowAnalysisProfiles (20 MB LRU, 30d TTL, version invalidation)
          │
          ▼
  StrategyLibrary & TransitionPlanner (strategies/ & planning/)
    ├─ 11 FlowStrategyId modes across complexity tiers 0..3 & capability tiers T0..T2
    ├─ Bounded <= 12 candidate search, 7-factor M scoring, hard vocal/tempo vetoes
    └─ <= 3 PCM overlap simulation (peakDb, loudnessJumpLu, bassBuildupDb, beatResidual)
          │
          ▼
  DualDeckEngine + SoundCore + AudioController (execution/, dsp/, sound/, player/)
    ├─ TransitionStateMachine (IDLE -> ANALYZING -> PLANNED -> ARMED -> EXECUTING -> HANDOVER -> COMPLETED)
    ├─ 4-stage per-deck EQ (lowshelf, 1650 Hz vocal mid, HPF, LPF) + DynamicsCompressor / AudioWorklet limiter
    └─ +-4% pitch-preserving playbackRate stretch + continuous post-handover step slew
```

---

## 2. Public vs Private FLOW Boundaries

- **Public Listeners**: Receive autonomous transition execution via `AudioController` (`'auto'`), with standard playback controls, lyric offset/resync, and all 11 visual themes preserved without exposing BPM, EQ, pitch, or strategy overrides.
- **Owner Studio / Private FLOW Lab**: Strictly gated client-side (`useAccountFeatureAccess('djFlowConsole')` in `DjFlowDrawer.tsx`) and server-side (`requireOwner` on `/api/account/studio`), backed by `FlowLabDiagnostics.ts` (`<= 10` snapshots distinguishing feature scores from real overlap simulations).
