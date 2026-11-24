/**
 * GATEKEEPENGINE V2 - Subsystem Contracts & Algorithms Unit Test Suite
 * Verifies all TypeScript contracts, mathematical formulations, FSM transitions,
 * audio energy decomposition, vocal onset clamping, and DAG integrity.
 */

import { suite, test, expect } from '../helpers/test-harness.mjs';

// Import compiled contracts via TypeScript path loader
import {
  PlaybackState,
  ISO_EQ_FREQUENCIES,
  ISO_PEAKING_Q,
  MIN_BAND_GAIN_DB,
  MAX_BAND_GAIN_DB,
  calculateBiquadQ,
  computePreAttenuationGain,
  DEFAULT_EQ_BANDS,
  calculateAudioEnergy,
  generateProceduralHarmonicPulse,
  EQUALIZER_PRESETS,
  StreamResolutionError,
  ProviderQuotaExceededError,
  CORSVerificationError,
  ProviderRegistry,
  calculateVocalOnsetMargin,
  calculateWordPhoneticWeight,
  CjkSegmenterCache,
  findActiveLineIndex,
  calculateTransitProgress,
  canTransition,
  playbackStateReducer,
  PLAYBACK_TIMING_CONFIG,
  shouldTriggerTrackEnd,
  createInitialPlaybackSnapshot,
  shuffleArray,
  cycleRepeatMode,
  QueueManager,
  RUNTIME_CONSTANTS,
  clampDeltaTime,
  ThrottledReactBridge,
  FrameBus,
  mapGatekeepTrackToCurrentTrack,
  mapCurrentTrackToGatekeepTrack,
} from '../../src/engine/index.ts';

suite('Engine V2 - Layer 0 & Layer 1: Sound DSP & Equalizer Math', () => {
  test('ISO 266 center frequencies contain exact 10 bands', () => {
    expect(ISO_EQ_FREQUENCIES.length).toBe(10);
    expect(ISO_EQ_FREQUENCIES[0]).toBe(31.5);
    expect(ISO_EQ_FREQUENCIES[4]).toBe(500);
    expect(ISO_EQ_FREQUENCIES[9]).toBe(16000);
  });

  test('calculateBiquadQ derives exact Q for 1-octave bandwidth at half-gain point', () => {
    // Q = sqrt(2^1) / (2^1 - 1) = sqrt(2) ≈ 1.41421356
    const q1 = calculateBiquadQ(1.0);
    expect(Math.abs(q1 - Math.SQRT2) < 1e-10).toBe(true);
    expect(Math.abs(q1 - ISO_PEAKING_Q) < 1e-10).toBe(true);
  });

  test('calculateBiquadQ throws RangeError on non-positive bandwidth', () => {
    let threw = false;
    try {
      calculateBiquadQ(0);
    } catch (err) {
      threw = err instanceof RangeError;
    }
    expect(threw).toBe(true);
  });

  test('computePreAttenuationGain returns 0 dB for flat EQ curve', () => {
    const flatGains = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const preAtten = computePreAttenuationGain(flatGains);
    expect(preAtten).toBe(0);
  });

  test('computePreAttenuationGain attenuates signal when all bands are at +12 dB to prevent DAC clipping', () => {
    // When all 10 bands are at +12 dB, series cascade skirt accumulation reaches ~+18.37 dB at 500 Hz
    // Pre-attenuation should compensate by ~-6.37 dB
    const maxGains = [12, 12, 12, 12, 12, 12, 12, 12, 12, 12];
    const preAtten = computePreAttenuationGain(maxGains);
    expect(preAtten < -5.0).toBe(true);
    expect(preAtten > -8.0).toBe(true);
  });

  test('DEFAULT_EQ_BANDS has 10 bands with correct types and initial flat gain', () => {
    expect(DEFAULT_EQ_BANDS.length).toBe(10);
    expect(DEFAULT_EQ_BANDS[0].type).toBe('lowshelf');
    expect(DEFAULT_EQ_BANDS[1].type).toBe('peaking');
    expect(DEFAULT_EQ_BANDS[9].type).toBe('highshelf');
    for (const band of DEFAULT_EQ_BANDS) {
      expect(band.gainDb).toBe(0);
    }
  });

  test('calculateAudioEnergy decomposes frequency bins into 4 normalized bands', () => {
    // Construct mock 128-bin frequency data with high bass
    const data = new Uint8Array(128);
    for (let i = 0; i < 20; i++) data[i] = 255; // high bass
    for (let i = 20; i < 71; i++) data[i] = 128; // mid
    for (let i = 71; i < 128; i++) data[i] = 64; // treble

    const energy = calculateAudioEnergy(data, true);
    expect(energy.analysisAvailable).toBe(true);
    expect(energy.bass > 0.9).toBe(true);
    expect(energy.mid > 0.4 && energy.mid < 0.6).toBe(true);
    expect(energy.treble > 0.2 && energy.treble < 0.3).toBe(true);
    expect(energy.overall > 0.5).toBe(true);
  });

  test('calculateAudioEnergy handles null frequency data with honest degradation', () => {
    const energy = calculateAudioEnergy(null, false, 'CORS_RESTRICTION');
    expect(energy.analysisAvailable).toBe(false);
    expect(energy.degradationReason).toBe('CORS_RESTRICTION');
    expect(energy.bass).toBe(0);
    expect(energy.overall).toBe(0);
  });

  test('generateProceduralHarmonicPulse returns oscillating energy when playing', () => {
    const pulse1 = generateProceduralHarmonicPulse(0, true, 'CORS_RESTRICTION');
    const pulse2 = generateProceduralHarmonicPulse(500, true, 'CORS_RESTRICTION');
    expect(pulse1.analysisAvailable).toBe(false);
    expect(pulse1.degradationReason).toBe('CORS_RESTRICTION');
    expect(pulse1.overall > 0).toBe(true);
    // Oscillates over time
    expect(pulse1.overall !== pulse2.overall).toBe(true);
  });

  test('generateProceduralHarmonicPulse returns zero energy when paused', () => {
    const pulse = generateProceduralHarmonicPulse(1000, false);
    expect(pulse.bass).toBe(0);
    expect(pulse.overall).toBe(0);
  });

  test('EQUALIZER_PRESETS contains 6 standard studio presets', () => {
    expect(EQUALIZER_PRESETS.length).toBe(6);
    const presetIds = EQUALIZER_PRESETS.map((p) => p.id);
    expect(presetIds.includes('flat')).toBe(true);
    expect(presetIds.includes('bass-boost')).toBe(true);
    expect(presetIds.includes('vocal-boost')).toBe(true);
  });
});

suite('Engine V2 - Layer 1: Catalog & Provider Registry', () => {
  test('Error classes maintain correct inheritance and prototypes', () => {
    const streamErr = new StreamResolutionError('audius', 'track-123', 'Network 404', true);
    expect(streamErr instanceof Error).toBe(true);
    expect(streamErr instanceof StreamResolutionError).toBe(true);
    expect(streamErr.providerId).toBe('audius');
    expect(streamErr.isRecoverable).toBe(true);

    const quotaErr = new ProviderQuotaExceededError('jamendo', 60);
    expect(quotaErr instanceof Error).toBe(true);
    expect(quotaErr.retryAfterSeconds).toBe(60);

    const corsErr = new CORSVerificationError('https://cdn.example.com/audio.mp3');
    expect(corsErr instanceof Error).toBe(true);
    expect(corsErr.streamUrl).toBe('https://cdn.example.com/audio.mp3');
  });

  test('ProviderRegistry registers, retrieves, and unregisters providers', () => {
    const registry = new ProviderRegistry();
    let disposed = false;
    const mockProvider = {
      id: 'mock-provider',
      name: 'Mock Provider',
      capabilities: {
        supportsSearch: true,
        permitsFullStreaming: true,
        supportsDirectCORS: true,
        requiresAuthentication: false,
        supportsByteRangeSeeking: true,
      },
      search: async () => ({
        tracks: [],
        total: 0,
        offset: 0,
        limit: 20,
        providerId: 'mock-provider',
      }),
      getTrack: async () => null,
      resolveStream: async () => ({
        streamUrl: 'https://example.com/audio.mp3',
        format: 'audio/mpeg',
        requiresCORS: true,
        isPermitted: true,
        providerId: 'mock-provider',
      }),
      dispose: () => {
        disposed = true;
      },
    };

    registry.registerProvider(mockProvider);
    expect(registry.getProvider('mock-provider')).toBe(mockProvider);
    expect(registry.getAllProviders().length).toBe(1);

    const unreg = registry.unregisterProvider('mock-provider');
    expect(unreg).toBe(true);
    expect(disposed).toBe(true);
    expect(registry.getProvider('mock-provider')).toBe(undefined);
  });
});

suite('Engine V2 - Layer 1: Vocal Sync & Lyrics Algorithms', () => {
  test('calculateVocalOnsetMargin strictly returns 0 for word-synced lyrics (Rule 3)', () => {
    expect(calculateVocalOnsetMargin(3000, true)).toBe(0);
    expect(calculateVocalOnsetMargin(500, true)).toBe(0);
  });

  test('calculateVocalOnsetMargin dynamically clamps standard line LRC margins', () => {
    // Fast cadence: gap = 500ms -> 18% ceiling is 90ms
    const fastMargin = calculateVocalOnsetMargin(500, false);
    expect(fastMargin).toBe(90);

    // Moderate rest: gap = 3500ms -> 7.5% is 263ms
    const modMargin = calculateVocalOnsetMargin(3500, false);
    expect(modMargin).toBe(263);

    // Long break: gap = 6000ms -> clamped to max 380ms
    const longMargin = calculateVocalOnsetMargin(6000, false);
    expect(longMargin).toBe(380);
  });

  test('calculateWordPhoneticWeight scales words by role and punctuation', () => {
    const functionWordWeight = calculateWordPhoneticWeight('the');
    const contentWordWeight = calculateWordPhoneticWeight('wonder');
    const punctWordWeight = calculateWordPhoneticWeight('wonder!');

    expect(contentWordWeight > functionWordWeight).toBe(true);
    expect(punctWordWeight > contentWordWeight).toBe(true);
  });

  test('CjkSegmenterCache segments text and caches results', () => {
    const cache = CjkSegmenterCache.getInstance();
    cache.clearCache();
    const text = 'Hello world testing';
    const tokens1 = cache.segment(text);
    expect(tokens1.length).toBe(3);
    expect(cache.size).toBe(1);

    // Second call hits cache
    const tokens2 = cache.segment(text);
    expect(tokens2).toBe(tokens1);
  });

  test('findActiveLineIndex executes O(log N) binary search on timestamps', () => {
    const lines = [
      { timeMs: 1000, text: 'Line 1' },
      { timeMs: 4000, text: 'Line 2' },
      { timeMs: 8000, text: 'Line 3' },
    ];

    expect(findActiveLineIndex(lines, 500)).toBe(-1);
    expect(findActiveLineIndex(lines, 1000)).toBe(0);
    expect(findActiveLineIndex(lines, 2500)).toBe(0);
    expect(findActiveLineIndex(lines, 4000)).toBe(1);
    expect(findActiveLineIndex(lines, 9000)).toBe(2);
  });

  test('calculateTransitProgress smooths inter-word progress between 0.0 and 1.0', () => {
    expect(calculateTransitProgress(1000, 1000, 2000)).toBe(0.0);
    expect(calculateTransitProgress(2000, 1000, 2000)).toBe(1.0);
    const mid = calculateTransitProgress(1500, 1000, 2000);
    expect(mid > 0.4 && mid < 0.6).toBe(true);
  });
});

suite('Engine V2 - Layer 2: Playback FSM & Cooldown Guards', () => {
  test('canTransition validates deterministic state transitions', () => {
    expect(canTransition(PlaybackState.IDLE, PlaybackState.LOADING)).toBe(true);
    expect(canTransition(PlaybackState.LOADING, PlaybackState.READY)).toBe(true);
    expect(canTransition(PlaybackState.PLAYING, PlaybackState.PAUSED)).toBe(true);
    expect(canTransition(PlaybackState.PAUSED, PlaybackState.PLAYING)).toBe(true);

    // Invalid transitions
    expect(canTransition(PlaybackState.IDLE, PlaybackState.PAUSED)).toBe(false);
    expect(canTransition(PlaybackState.BUFFERING, PlaybackState.LOADING)).toBe(false);
  });

  test('playbackStateReducer transitions state deterministically', () => {
    expect(playbackStateReducer(PlaybackState.IDLE, { type: 'LOAD_TRACK', track: {} })).toBe(PlaybackState.LOADING);
    expect(playbackStateReducer(PlaybackState.LOADING, { type: 'CAN_PLAY' })).toBe(PlaybackState.READY);
    expect(playbackStateReducer(PlaybackState.READY, { type: 'PLAY' })).toBe(PlaybackState.PLAYING);
    expect(playbackStateReducer(PlaybackState.PLAYING, { type: 'PAUSE' })).toBe(PlaybackState.PAUSED);
    expect(playbackStateReducer(PlaybackState.PLAYING, { type: 'SEEK_START', targetMs: 5000 })).toBe(PlaybackState.SEEKING);
    expect(playbackStateReducer(PlaybackState.SEEKING, { type: 'SEEK_COMPLETE', positionMs: 5000 })).toBe(PlaybackState.PLAYING);
  });

  test('shouldTriggerTrackEnd enforces cooldown to prevent skip storms', () => {
    const now = 10000;
    // Track loaded 1 second ago -> should reject ended event
    expect(shouldTriggerTrackEnd(10, 100, 9000, now)).toBe(false);

    // Current time is 1 second into playback -> should reject ended event
    expect(shouldTriggerTrackEnd(1.0, 100, 5000, now)).toBe(false);

    // Current time is far from duration end (10s of 100s) -> should reject
    expect(shouldTriggerTrackEnd(10, 100, 5000, now)).toBe(false);

    // Valid end: loaded 6s ago, time 99s out of 100s -> accept
    expect(shouldTriggerTrackEnd(99, 100, 4000, now)).toBe(true);
  });

  test('createInitialPlaybackSnapshot returns clean IDLE state', () => {
    const snap = createInitialPlaybackSnapshot(null);
    expect(snap.state).toBe(PlaybackState.IDLE);
    expect(snap.currentTrack).toBe(null);
    expect(snap.currentTimeMs).toBe(0);
    expect(snap.volume).toBe(1.0);
  });
});

suite('Engine V2 - Layer 2: Queue Management Subsystem', () => {
  test('shuffleArray returns permutation without modifying source array', () => {
    const orig = [1, 2, 3, 4, 5];
    const shuffled = shuffleArray(orig);
    expect(orig.length).toBe(5);
    expect(shuffled.length).toBe(5);
    expect(shuffled !== orig).toBe(true);
  });

  test('cycleRepeatMode cycles through off -> queue -> track -> off', () => {
    expect(cycleRepeatMode('off')).toBe('queue');
    expect(cycleRepeatMode('queue')).toBe('track');
    expect(cycleRepeatMode('track')).toBe('off');
  });

  test('QueueManager manages track traversal, repeat, and shuffle', () => {
    const tracks = [
      { id: '1', title: 'T1', artist: 'A', album: '', albumArt: '', durationMs: 100, palette: ['','','',''], provider: 'demo' },
      { id: '2', title: 'T2', artist: 'A', album: '', albumArt: '', durationMs: 100, palette: ['','','',''], provider: 'demo' },
      { id: '3', title: 'T3', artist: 'A', album: '', albumArt: '', durationMs: 100, palette: ['','','',''], provider: 'demo' },
    ];
    const qm = new QueueManager(tracks, 0);
    expect(qm.state.currentTrack?.id).toBe('1');

    const next1 = qm.next();
    expect(next1?.id).toBe('2');

    const next2 = qm.next();
    expect(next2?.id).toBe('3');

    // At end of queue with repeat off -> returns null
    const end = qm.next();
    expect(end).toBe(null);

    // Set repeat queue -> loops to start
    qm.setRepeatMode('queue');
    const loop = qm.next();
    expect(loop?.id).toBe('1');

    qm.dispose();
  });
});

suite('Engine V2 - Layer 3: Runtime Clock & 60 FPS Frame Bus', () => {
  test('RUNTIME_CONSTANTS specifies 60 FPS budget and clamp limits', () => {
    expect(RUNTIME_CONSTANTS.TARGET_FPS).toBe(60.0);
    expect(Math.abs(RUNTIME_CONSTANTS.FRAME_BUDGET_MS - 16.666666666666668) < 1e-6).toBe(true);
    expect(RUNTIME_CONSTANTS.MIN_DELTA_TIME_MS).toBe(8.0);
    expect(RUNTIME_CONSTANTS.MAX_DELTA_TIME_MS).toBe(50.0);
  });

  test('clampDeltaTime clamps delta within [8.0ms, 50.0ms]', () => {
    expect(clampDeltaTime(4.0)).toBe(8.0);
    expect(clampDeltaTime(100.0)).toBe(50.0);
    expect(clampDeltaTime(16.5)).toBe(16.5);
    expect(clampDeltaTime(-1)).toBe(RUNTIME_CONSTANTS.FRAME_BUDGET_MS);
  });

  test('ThrottledReactBridge throttles high-frequency updates', () => {
    const bridge = new ThrottledReactBridge(100);
    let updates = 0;
    const onUpdate = () => { updates++; };

    bridge.tick(1000, onUpdate);
    expect(updates).toBe(1);

    // Immediate second tick within 100ms should not emit
    bridge.tick(1016, onUpdate);
    expect(updates).toBe(1);

    // Force update emits immediately
    bridge.forceUpdate(1020, onUpdate);
    expect(updates).toBe(2);
  });

  test('FrameBus advances monotonic clock strictly by 16.667ms per frame (Rule 2)', () => {
    const bus = new FrameBus();
    let received = 0;
    const unsub = bus.subscribe((snap) => {
      received++;
    });

    const mockSnap = {
      timeMs: 1000,
      pulse: { bass: 0.5, mid: 0.5, treble: 0.5, overall: 0.5, analysisAvailable: true },
      sync: { words: [], activeWordIndex: -1, activeWord: null, progress: 0, wordProgress: 0, isWaitingForVocal: false, leadInProgress: 0, inTransitToNext: false, transitProgress: 0, nextWord: null },
      deltaTimeMs: 16.6,
      frameIndex: 1,
      clockTimeMs: 16.667,
      isPlaying: true,
    };

    bus.broadcast(mockSnap);
    expect(received).toBe(1);
    expect(bus.clockState.frameCount).toBe(1);
    expect(Math.abs(bus.clockState.animationClockMs - RUNTIME_CONSTANTS.FRAME_BUDGET_MS) < 1e-4).toBe(true);

    unsub();
    expect(bus.subscriberCount).toBe(0);
    bus.dispose();
  });
});

suite('Engine V2 - Layer 4: Backward Compatibility Adapters', () => {
  test('mapGatekeepTrackToCurrentTrack transforms track and provides safe fallbacks', () => {
    const track = {
      id: 'demo-1',
      title: 'Song',
      artist: 'Artist',
      album: 'Album',
      albumArt: '/art.jpg',
      durationMs: 180000,
      palette: ['#000', '#111', '#222', '#333'],
      provider: 'demo',
      audioSrc: '/audio.mp3',
    };

    const legacy = mapGatekeepTrackToCurrentTrack(track);
    expect(legacy.id).toBe('demo-1');
    expect(legacy.audioSrc).toBe('/audio.mp3');

    const empty = mapGatekeepTrackToCurrentTrack(null);
    expect(empty.id).toBe('');
    expect(empty.palette.length).toBe(4);
  });

  test('mapCurrentTrackToGatekeepTrack roundtrips legacy track format', () => {
    const legacy = {
      id: 'demo-2',
      title: 'Legacy Song',
      artist: 'Legacy Artist',
      album: 'Legacy Album',
      albumArt: '/art.jpg',
      audioSrc: '/demo.mp3',
      durationMs: 200000,
      palette: ['#000', '#111', '#222', '#333'],
    };

    const track = mapCurrentTrackToGatekeepTrack(legacy);
    expect(track.id).toBe('demo-2');
    expect(track.provider).toBe('demo');
    expect(track.stream?.streamUrl).toBe('/demo.mp3');
  });
});

// Direct execution runner
if (process.argv[1] && process.argv[1].includes('engine_contracts.test.mjs')) {
  const { globalHarness } = await import('../helpers/test-harness.mjs');
  const report = await globalHarness.run();
  console.log(`Engine V2 Contracts Test Suite: ${report.stats.total} tests, ${report.stats.passed} passed, ${report.stats.failed} failed (${report.stats.durationMs.toFixed(2)} ms)`);
  if (report.stats.failed > 0) {
    console.error('Failures:', report.failures);
    process.exit(1);
  }
}

