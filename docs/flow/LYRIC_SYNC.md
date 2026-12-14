# GATEKEEP. FLOW — Lyric Synchronization & Visual Continuity

**Primary Modules**:
- [`src/engine/sync/SyncCore.ts`](../../src/engine/sync/SyncCore.ts)
- [`src/components/visualizer/ThemeTransitionOrchestrator.tsx`](../../src/components/visualizer/ThemeTransitionOrchestrator.tsx)
- [`src/components/player/AudioController.tsx`](../../src/components/player/AudioController.tsx)

---

## 1. Rate-Safe Lyric Clock & Manual Offset Preservation

- `AudioController.tsx` drives `FrameBus` snapshots directly from the active media element's true source clock (`activeAudio.currentTime * 1000`). Because `activeAudio.currentTime` natively tracks actual media position under `HTMLMediaElement.playbackRate` adjustments (`±4%` in `0.96..1.04`), word and line timing remain locked to sung audio rather than drifting on wall-clock timers.
- Manual sync offsets (`playerState.syncOffsetMs`, clamped to `[-2000, +2000] ms` via `SyncCore.setSyncOffsetMs`) and YouTube intro offset alignment remain intact across transitions.
- Empty/instrumental lyric arrays cleanly return `{ activeLineIndex: -1, words: [] }` without trapping the player in a loading loop.
- During a dual-deck crossfade, `TransitionPlan.lyricOwnership` declares single ownership (`'outgoing' | 'incoming'`) before atomic handover in `commitCrossfadeHandover` calls `playerState.nextTrack({ seamlessHandover: true, incomingTimeMs })`, preventing overlapping unrelated lyric streams.

---

## 2. Visual Theme Continuity (`ThemeTransitionOrchestrator.tsx`)

- Only the active theme (`displayedMode`) mounts in the DOM rather than rendering all 11 themes concurrently.
- Fixed in Phase 5 (`ThemeTransitionOrchestrator.tsx`): when `modeChanged` triggers, `previousMode` and `displayedTrack` synchronize immediately alongside `setDisplayedMode(visualizerMode)`, preventing a simultaneous track + theme switch from leaving stale track artwork or triggering an unwanted cover exit delay.
- Verified in unit/static checks (`T1.F105.3`). Full browser visual screenshot continuity checks across live mobile viewports remain `NOT TESTED`.
