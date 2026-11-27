/**
 * GATEKEEP Engine V2 Performance Baseline Benchmark
 * Measures core latency, memory allocation, and throughput.
 */

import { register } from 'node:module';
try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {}

import { performance } from 'perf_hooks';

async function runBenchmarks() {
  const { findActiveLineIndex } = await import('../../src/stores/usePlayerStore.ts');
  const { computeLineWordTimings, resolveWordSyncState } = await import('../../src/lib/wordSyncEngine.ts');
  const { computePeakCombinedGain, computePreAttenuationGain } = await import('../../src/engine/sound/dsp.ts');
  const { FrameBus } = await import('../../src/engine/runtime/FrameBus.ts');
  const { resolveHiddenWorldScene } = await import('../../src/engine/hiddenWorlds/resolver.ts');

  const results = {};

  // 1. Binary Search Active Line Lookup
  const sampleLyrics = Array.from({ length: 120 }, (_, i) => ({
    timeMs: i * 2500,
    text: `Lyric line ${i + 1} with synchronized vocals and words`,
  }));

  const startLineSearch = performance.now();
  for (let i = 0; i < 50000; i++) {
    const t = (i * 37) % (120 * 2500);
    findActiveLineIndex(sampleLyrics, t);
  }
  const endLineSearch = performance.now();
  results.activeLineLookupUs = Number((((endLineSearch - startLineSearch) / 50000) * 1000).toFixed(3)); // in microseconds

  // 2. Word Sync Resolution Latency
  const sampleLine = sampleLyrics[10];
  const sampleWords = computeLineWordTimings(sampleLine, sampleLyrics[11].timeMs, 300000);
  const startWordSync = performance.now();
  for (let i = 0; i < 50000; i++) {
    const t = sampleLine.timeMs + (i % 2500);
    resolveWordSyncState(sampleWords, t);
  }
  const endWordSync = performance.now();
  results.wordSyncResolutionUs = Number((((endWordSync - startWordSync) / 50000) * 1000).toFixed(3));

  // 3. DSP Gain & Headroom Calculation
  const testBands = [2.5, -1.0, 3.0, 0.5, -2.0, 1.5, 4.0, -0.5, 1.0, 2.0];
  const startDsp = performance.now();
  for (let i = 0; i < 50000; i++) {
    const p = (i % 12) - 6;
    computePeakCombinedGain(testBands, p);
    computePreAttenuationGain(testBands, p);
  }
  const endDsp = performance.now();
  results.dspHeadroomCalculationUs = Number((((endDsp - startDsp) / 50000) * 1000).toFixed(3));

  // 4. FrameBus Broadcast Throughput
  const bus = new FrameBus();
  let receivedFrames = 0;
  bus.subscribe(() => { receivedFrames++; });
  bus.subscribe(() => { receivedFrames++; });
  bus.subscribe(() => { receivedFrames++; });

  const dummySnapshot = {
    timeMs: 45000,
    pulse: 0.65,
    sync: { activeWordIndex: 2, wordProgress: 0.5 },
    deltaTimeMs: 16.667,
    frameIndex: 1000,
    clockTimeMs: 16667,
    isPlaying: true,
  };

  const startBus = performance.now();
  for (let i = 0; i < 20000; i++) {
    bus.broadcast(dummySnapshot);
  }
  const endBus = performance.now();
  results.frameBusBroadcastUs = Number((((endBus - startBus) / 20000) * 1000).toFixed(3));

  // 5. Hidden Worlds State Machine Evaluation Throughput (with WeakMap timeline caching)
  const hwLyrics = Array.from({ length: 60 }, (_, i) => ({
    timeMs: 12000 + i * 3200,
    text: `Line ${i + 1} with spaced instrumental moments`,
  }));
  const startHw = performance.now();
  for (let i = 0; i < 50000; i++) {
    resolveHiddenWorldScene({
      trackKey: 'bench-hw',
      playbackPositionMs: (i * 19) % 210000,
      durationMs: 210000,
      lyrics: hwLyrics,
      lyricsStatus: 'loaded',
      isPlaying: true,
    });
  }
  const endHw = performance.now();
  results.hiddenWorldResolveUs = Number((((endHw - startHw) / 50000) * 1000).toFixed(3));

  // Output JSON report
  console.log('BENCHMARK_RESULTS:', JSON.stringify(results, null, 2));
}

runBenchmarks();
