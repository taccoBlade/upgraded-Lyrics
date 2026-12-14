# GATEKEEP. FLOW — Strategy Library & 12-Candidate Transition Planner

**Modules**:
- [`src/engine/flow/strategies/StrategyLibrary.ts`](../../src/engine/flow/strategies/StrategyLibrary.ts)
- [`src/engine/flow/planning/TransitionPlanner.ts`](../../src/engine/flow/planning/TransitionPlanner.ts)
- [`src/engine/flow/execution/TransitionStateMachine.ts`](../../src/engine/flow/execution/TransitionStateMachine.ts)

---

## 1. Strategy Library (`FLOW_STRATEGY_LIBRARY`)

| Strategy (`FlowStrategyId`) | Complexity Tier | Min Capability Tier | Overlap Bounds | Core Behaviour |
|---|---|---|---|---|
| `energy_reset` | `0` | `T0` | `0–2.8s` | Minimal edge crossfade / clean breathing reset; mandatory `T0` fallback |
| `continuity` | `1` | `T1` | `2.4–8.0s` | Equal-power stereo continuity preserve |
| `percussive_handoff` | `1` | `T1` | `1.2–4.5s` | 1–2 bar rhythmic punch-in on beat transient |
| `drop_handover` | `2` | `T1` | `2.0–6.5s` | Outgoing tail/build onto incoming drop or chorus impact |
| `dissolve` | `2` | `T2` | `3.5–10.0s` | Filtered ambient dissolve across larger key/BPM shifts |
| `atmospheric_passage` | `2` | `T2` | `4.0–11.0s` | Extended filtered wash across instrumental/ambient edges |
| `rhythm_lock` | `2` | `T2` | `4.0–12.0s` | Beat/phrase lock (`±4.5%` BPM) with gentle low-end management |
| `harmonic_bridge` | `3` | `T2` | `5.0–12.0s` | Extended Camelot-compatible weave (`harmonicCompatibility >= 0.78`) |
| `bass_exchange` | `3` | `T2` | `4.5–12.0s` | Keeps outgoing sub-bass under incoming highs, swapping cleanly at midpoint |
| `vocal_relay` | `3` | `T2` | `3.0–9.0s` | Protects lead vocals by attenuating outgoing midrange overlap |
| `half_double_time` | `3` | `T2` | `3.5–10.0s` | Locks `2:1` / `1:2` tempo multiples (e.g., `72 BPM <-> 144 BPM`) |

---

## 2. Three-Stage Stage-C Planning & Offline Simulation

1. **Bounded Candidate Generation (`MAX_CANDIDATE_PLANS = 12`)**
   - Anchors outgoing cues on observed tail phrases, breakdown/outro segments, and post-vocal margins; anchors incoming cues on start, intro phrase boundaries, or first chorus/drop.
   - Clamps tempo rate adjustments strictly to `±4.0%` (`MAX_RUNTIME_STRETCH_PCT = 4.0`).
   - Hard-vetoes candidates failing capability tier, low beat confidence, excessive BPM divergence, simultaneous singing vocal collision (`> 65%` overlap outside `vocal_relay`/`energy_reset`), or bounds `[0, 12000] ms`.
2. **7-Factor Mixability Score `M` (`0..1`)**
   - `20%` rhythmic compatibility + `20%` vocal collision avoidance + `15%` harmonic compatibility (neutral `0.55` when keys unknown) + `15%` phrase alignment + `10%` energy continuity + `10%` bass/spectral balance + `10%` structural/artifact safety.
3. **Top `<= 3` Overlap Simulation (`simulateTransitionOverlap`)**
   - When PCM slices are provided, renders actual mixed overlap audio for top `<= 3` shortlist candidates (always reserving a slot for a close lower-complexity contender when within tie margin).
   - Measures real **`peakDb`**, 200 ms windowed **`loudnessJumpLu`** (`<= 2.0 LU` target), 160 Hz **`bassBuildupDb`**, and **`beatPhaseResidualMs`**.
   - Penalizes excess loudness jump, bass masking, or phase drift, and hard-vetoes severe clipping (`> -0.05 dBFS`).
4. **Simplicity Tie-Break & Guaranteed Fallback**
   - Within `SIMPLICITY_TIE_MARGIN = 0.03`, prefers the lowest `complexityTier` among eligible candidates (when PCM was simulated, unsimulated candidates cannot leapfrog simulated safety checks).
   - If zero candidates remain eligible, automatically emits an `energy_reset` fallback plan (`fallbackTriggered: true`).

---

## 3. Observed Phase 3 Verification Metrics (`T1.F103.5`)

- Feature-domain planning (`n = 50`): mean **`0.094 ms`** per pair.
- Single PCM-simulated plan (3 candidate overlaps): **`50.16 ms`** offline in Node v26.5.0.
- Verified `bass_exchange` produces strictly lower sub-160 Hz `bassBuildupDb` than naive equal-power overlap on dual heavy-bass test signals.
- Verified `T0` enforcement (`energy_reset`), full vocal overlap protection (`vocal_relay` / `energy_reset`), and `72 <-> 144 BPM` `half_double_time` locking.
