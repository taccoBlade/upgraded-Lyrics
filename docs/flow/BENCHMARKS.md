# GATEKEEP. FLOW v2.0 — Measured Benchmarks & Footprint Report

All measurements below were directly executed on Windows (`Node.js v26.5.0`) on branch `feature/flow-engine`. Features requiring physical audio hardware / commercial copyrighted catalogs are marked `NOT TESTED`.

---

## 1. Algorithm & Pipeline Performance

| Benchmark | Suite / Test ID | Measured Result | Target / Budget |
|---|---|---|---|
| Full Regression Suite | `npm test` (`tests/run-all.mjs`) | **`571 / 571` passed**, `0` failed, `0` skipped (`15,149.43 ms`) | `0` regressions |
| Beat-Grid Tracking Residual (`84–144 BPM`, `3/4` & `4/4`, `421` beats) | `T1.F103.2` | Median **`1.00 ms`**, p95 **`3.00 ms`**, `0/10` octave flips | Median `<= 20 ms`, p95 `<= 40 ms` |
| Stage A/B/C Context Ranking (`12` candidates, `200` runs) | `T1.F102` | Mean **`0.4611 ms`** | Real-time non-blocking |
| Feature-Domain Transition Planning (`n = 50`) | `T1.F103.5` | Mean **`0.109 ms`** per transition pair | `<= 10 ms` |
| Offline PCM Overlap Simulation (`<= 3` shortlisted plans) | `T1.F103.5` | **`48.29 ms`** per transition | Within `6,000 ms` job budget |
| Strategy DSP Curve Evaluator (`1,000` frames across 11 strategies) | `T1.F104.1` | **`4.93 ms`** total (`0.00493 ms/eval`) | Sub-millisecond rAF budget |
| Sequential Dual-Deck Stress (`100` consecutive transitions) | `T1.F105.1` | `100 / 100` clean handovers, zero orphaned decks or leaked gains | `100` transitions clean |

---

## 2. Repository, Cache & Bundle Footprint ("2 GB Concern")

Measured on disk via PowerShell directory byte summation and `npm run build`:

| Artifact / Scope | Measured Size | Deployed to Browser? | Notes |
|---|---|---|---|
| `.next/` (build cache) | **`867.71 MB`** (`909,857,516` bytes) | No | Local Next.js incremental build cache only |
| `node_modules/` | **`483.03 MB`** (`506,492,807` bytes) | Partial (tree-shaken) | Local dev/runtime dependencies |
| `.git/` | **`391.43 MB`** (`410,447,649` bytes) | No | Repository commit history |
| `public/` | **`62.76 MB`** (`65,807,981` bytes) | On demand | Demo audio & static visual assets |
| `src/engine/flow/` | **`0.18 MB`** (`188,082` bytes) | Yes (bundled) | Entire FLOW v2.0 TypeScript engine |
| Delivered Route `/` Bundle | **`408 kB`** (`698 kB` First Load JS; Shared `103 kB`) | Yes | Verified via `next build` (`+23 kB` total over pre-FLOW `675 kB`) |
| Client IndexedDB Profile Cache | Hard cap **`20.00 MB`** | Local client | LRU eviction + 30d TTL + version invalidation |

---

## 3. Unmeasured Runtime / Hardware Metrics (`NOT TESTED`)

- Real mobile/desktop live `AudioWorklet` CPU % telemetry during extended 60-minute continuous streaming sessions: `NOT TESTED`.
- Commercial real-recording MIR ground-truth accuracy against annotated datasets (`MIREX` / `GTZAN` / private multi-lingual catalog): `NOT TESTED`.
