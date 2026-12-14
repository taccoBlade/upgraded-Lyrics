# GATEKEEP. FLOW — Sequential Lookahead Scheduler (Phase 2)

**Modules**: `src/engine/flow/scheduler/SequentialScheduler.ts`, `src/engine/flow/scheduler/SessionSchedulerBridge.ts`

## Execution Guarantees

1. **Strict Single Worker (`maxConcurrency = 1`)**: `SequentialLookaheadScheduler` drains queue positions strictly in `1 -> 2 -> 3 -> 4` order around `currentIndex` (`lookaheadOffset` `0..3`), never spawning parallel decode bursts.
2. **Cache-Hit Skipping**: Tracks already decoded cleanly in `audioCueCache` resolve immediately as `CACHE_HIT` (`totalCacheHits++`), mark `analysisStatus: 'ready'`, and advance directly to the next slot (e.g., Track 2 cache hit proceeds directly to Track 3 -> Track 4).
3. **Bounded Resources & Speculative Pause**:
   - Slots `0` and `1` (Tracks `1` & `2`) run authorized `probeTrackAudioCues(..., signal)` when a CORS-permitted direct stream URL exists.
   - Slots `2` and `3` (Tracks `3` & `4`) compute lightweight contextual metadata only — no extra `<audio>` decks or redundant PCM decode.
   - `setResourcePressure({ hiddenTab, lowBattery, memoryPressure, highCpu })` cancels/pauses speculative slots `>= 2` and resumes sequentially when recovered.
4. **Deadlines, Timeouts & Cancellation**:
   - Soft planning lead: `25_000 ms` before outgoing track end; commit deadline lead: `14_000 ms` (`maxCrossfadeMs + 2_000`).
   - Short tracks (`< 30_000 ms`) and late seeks (`remainingMs <= 14_000 ms`) bypass advanced planning via `shouldBypassAdvancedPlanning`.
   - Every active task races against `maxJobTimeoutMs` (`6_000 ms`) so jobs always end in `'success' | 'failed' | 'timed_out' | 'cancelled'`.
   - Any `queueRevision` increment aborts the active `AbortController`, discards late async writes, and retains valid cached track profiles.
