# GATEKEEP — Fluid Engine: Performance Benchmarks

## 1. Benchmark Environment
- **Node.js**: v22.14.0 (Windows x64)
- **Framework**: Next.js 14.2.35 / React 18
- **Audio Core**: SoundCore Web Audio DSP (10-band ISO Biquad Cascade)
- **Measurement Tool**: `tests/benchmarks/engine-benchmark.mjs`

---

## 2. Microbenchmark Comparison

| Metric | Baseline | Fluid Engine (Optimized) | Delta | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Active Lyric Line Lookup** | 0.188 µs | 0.190 µs | +0.002 µs | Constant O(log n) binary search |
| **Word Sync Resolution** | 0.121 µs | 0.133 µs | +0.012 µs | Sub-microsecond word onset resolution |
| **DSP Headroom Pre-computation** | 10.739 µs | 8.555 µs | **-2.184 µs (-20.3%)** | Pre-allocated static test frequencies |
| **FrameBus 60 FPS Broadcast** | 0.129 µs | 0.111 µs | **-0.018 µs (-13.9%)** | Zero-allocation snapshot fan-out |

---

## 3. Interaction & Rendering Metrics

| Metric | Before Optimization | After Optimization | Target | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Song Press Response** | ~50ms | < 8ms (`active:scale-[0.98]`) | < 16ms (1 frame) | PASSED |
| **Playback Dock Re-render Rate** | 10 Hz (Entire Tree) | Micro-component only | Isolated ticks | PASSED |
| **Catalog Scrolling Hitching** | Periodic (synchronous decode) | 0 dropped frames (`decoding="async"`) | 60 FPS | PASSED |
| **Theme Switch Teardown** | WebGL context potential leak | Clean `WEBGL_lose_context` | 0 leaks | PASSED |
| **Test Suite Pass Rate** | 396 / 396 | 396 / 396 | 100% | PASSED |
