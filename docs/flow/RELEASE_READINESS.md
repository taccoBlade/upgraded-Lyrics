# GATEKEEP. FLOW v2.0 — Release Readiness & Acceptance Gate Matrix

**Branch Under Evaluation**: `feature/flow-engine`  
**Main / Production Status**: Untouched (`a3b748b`)  
**Recommendation**: Ready for **Owner-Gated Staging Preview & Blind Hardware Listening** — **DO NOT** promote to live production until owner blind listening and live mobile browser verification pass.

---

## 1. Acceptance Target Matrix (Spec Page 14)

| Acceptance Criterion | Spec Target | Current Status | Verification Evidence |
|---|---|---|---|
| **Queue Integrity** | `100%` explicit/playlist order preserved; autoplay tail only | **VERIFIED** | `f102` (`QueueManager`, `QueueContract`, `usePlayerStore` ownership invariants) |
| **Context Relevance** | `100%` rejection of unrelated-language/style distractors in fixtures; blind rating parity | **VERIFIED (Fixtures)** / `NOT TESTED` (Blind) | `f102` AP Dhillon & multilingual/instrumental suites; live blind listening pending owner trial |
| **Sequential Worker** | Strictly `max 1` active job; `1 -> 2 -> 3 -> 4`; cache hits advance | **VERIFIED** | `f102` (`maxObservedConcurrency === 1`, `CACHE_HIT`, `AbortController`, `6s` timeout) |
| **Beat Alignment** | Median residual `<= 20 ms`, p95 `<= 40 ms` | **VERIFIED (Synthetic)** / `NOT TESTED` (Commercial Audio) | `f103` (`median = 1.00 ms`, `p95 = 3.00 ms` across 421 beats `84–144 BPM`) |
| **Audio Integrity** | No clipping; loudness jump `<= 2 LU`; measured peak/bass | **VERIFIED (Sim & Unit)** / `NOT TESTED` (Live Hardware) | `f103` `simulateTransitionOverlap` + `f104` `SoundCore` limiter & `FlowLimiterWorklet` |
| **Lyric Accuracy & Themes** | No baseline regression; rate-safe clock; single-mount themes | **VERIFIED (Unit/Static)** | `f105` `SyncCore` offset + empty-lyrics + `ThemeTransitionOrchestrator` simultaneous switch fix |
| **100-Transition Reliability** | `100` consecutive mixes; zero orphaned decks or queue corruption | **VERIFIED** | `f105` `T1.F105.1` (`100 / 100` + `f91` `100 / 100` across `DualDeckEngine`) |
| **Footprint & Performance** | Bounded cache (`<= 20 MB`), no severe bundle regression | **VERIFIED** | `BENCHMARKS.md`: `/` bundle `408 kB` (`698 kB` First Load); `src/engine/flow` `0.18 MB`; `AnalysisProfileCache` `20 MB` LRU |
| **BLACKWALL Security** | Server owner auth, zero arbitrary proxy, zero leaked weights | **VERIFIED** | `f105` `T1.F105.4` + `SECURITY.md` |

---

## 2. Explicit Merge / Production Blockers Requiring Owner Decision

1. **Human Blind Listening & Subjective Quality Sign-Off (`NOT TESTED`)**: Owner audition of real authorized recordings via Staging FLOW Lab (`DjFlowDrawer.tsx`) across desktop and mobile (`±4%` native `preservesPitch` stretch quality, vocal relay clarity, bass exchange sweep).
2. **Owner Merge & Deployment Authorization**: Live production & `main` remain frozen at `a3b748b`. Promotion to staging/production requires explicit owner review and merge approval.
