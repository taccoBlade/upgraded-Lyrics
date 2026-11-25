# GATEKEEP FLUID ENGINE — Performance Baseline Report

## 1. Environment & Architecture Overview
- **Active Branch**: `feature/gatekeep-engine-v2`
- **Worktree**: `C:\Users\saumy\Downloads\gatekeep-engine-v2`
- **Node.js**: v26.5.0
- **Platform**: Windows 11 (win32-x64)
- **Target Frame Budget**:
  - 60 FPS: 16.667 ms
  - 120 FPS: 8.333 ms
  - INP Target: ≤ 100 ms (local) / ≤ 200 ms (75th percentile)

---

## 2. Baseline Measurements

### Microbenchmarks (Engine Core)
| Operation | Measured Baseline | Target |
| :--- | :--- | :--- |
| Active Line Binary Search Lookup | 0.188 µs | < 1.0 µs |
| Word Sync State Resolution | 0.121 µs | < 0.5 µs |
| DSP Headroom & Pre-Attenuation Calc | 10.739 µs | < 5.0 µs |
| FrameBus 60 FPS Dispatch (3 subscribers) | 0.129 µs | < 0.5 µs |

### Core Interaction Latency
| Interaction | Baseline Behavior | Issues Identified |
| :--- | :--- | :--- |
| **Song Selection** | 200ms – 2,200ms | Asynchronous `HEAD` preflight fetch in `SoundCore.ts` blocks audio element assignment. No `AbortController` cancellation for concurrent lyric requests. |
| **Dock Re-render Overhead** | 10 Hz (every 100ms) | `PersistentPlaybackDock` re-renders entirely because it directly binds `s.currentTimeMs`. |
| **Rapid Song Switching** | Race Condition Risk | Un-aborted lyric requests and audio blob fetches compete on network thread. |
| **Track List Scrolling** | Main-thread Jitter | `<img>` elements lack `decoding="async"` and `loading="lazy"`. |
| **Visualizer Switch** | Clean 60 FPS | Context properly recycled via `WEBGL_lose_context`, but uniform setting lacked safe null guards. |

### Verification Gate Baseline
- **Comprehensive 4-Tier Test Suite**: 396/396 passing green (Duration: ~2685 ms).
- **TypeScript Typecheck**: Clean (0 errors).
