# GATEKEEP. FLOW — Queue Ownership Contract (Phase 2)

**Modules**: `src/engine/types/queue.ts`, `src/engine/flow/queue/QueueContract.ts`, `src/engine/queue/index.ts`, `src/stores/usePlayerStore.ts`

## Ownership & Reranking Authority

Every queue entry stores explicit metadata aligned 1:1 with `QueueState.queue`:
- `origin`: `'explicit_next' | 'user_queue' | 'saved_playlist' | 'album' | 'autoplay_tail'`
- `userLocked`: `true` for all manual origins; `false` only for `'autoplay_tail'`
- `commitLocked`: `true` for the active track and any next track frozen for handover planning
- `recommendationConfidence`: `[0, 1]` score assigned during Stage B/C ranking
- `analysisStatus`: `'pending' | 'analyzing' | 'ready' | 'failed' | 'blocked'`

## Hard Invariants

1. **Prefix Protection**: `resolveEligibleAutoplaySuffixStart` computes the index strictly after `currentIndex` and after the last entry carrying `userLocked || commitLocked || origin !== 'autoplay_tail'`. Everything before `suffixStart` is immutable to FLOW.
2. **Monotonic Revisioning (`queueRevision`)**: Incremented on every `setQueue`, `enqueue`, `enqueueAutoplayTail`, `dequeue`, `reorder`, `clearQueue`, `jumpTo`, `toggleShuffle`, and non-trivial `rerankAutoplayTail`. Audio transition planners (`AudioController`, `YouTubeMusicPlayer`, `TransitionStateMachine`, `SequentialLookaheadScheduler`) consume `queueRevision` directly instead of `queue.length`.
3. **Manual Edits Immediate Lock**: Manually dragging/reordering a track via `QueueManager.reorder` marks that entry `userLocked: true`, clears stale handover commit locks, increments `queueRevision`, and immediately invalidates in-flight analysis tasks.
4. **Commit Freeze**: Once arming begins (`ARMED`), `commitNextTrack(queueRevision)` sets `commitLocked: true` on `currentIndex + 1` until playback advances, user skips/reorders, or transition fails.
