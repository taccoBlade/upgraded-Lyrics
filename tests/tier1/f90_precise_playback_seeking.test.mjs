import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  SeekTransactionController,
  clampSeekSeconds,
} from '../../src/engine/playback/SeekTransactionController.ts';
import { SyncCore } from '../../src/engine/sync/SyncCore.ts';

/**
 * Lightweight EventTarget-backed mock HTMLAudioElement simulating realistic
 * browser media readiness, seekable ranges, buffering delays, and optional
 * initial keyframe overshoot for deterministic seek verification.
 */
function createMockAudio(opts = {}) {
  const target = new EventTarget();
  let _currentTime = opts.initialTimeSec ?? 0;
  let _readyState = opts.readyState ?? 4;
  let _seeking = false;
  let _paused = opts.paused ?? false;
  const _duration = opts.durationSec ?? 240;
  const _seekableEnd = opts.seekableEndSec ?? _duration;
  const _seekDelayMs = opts.seekDelayMs ?? 15;
  const _bufferDelayMs = opts.bufferDelayMs ?? 0;
  let _overshootOnceSec = opts.overshootOnceSec ?? 0;
  let playCalls = 0;
  let pauseCalls = 0;

  const audio = {
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
    get duration() {
      return _duration;
    },
    get readyState() {
      return _readyState;
    },
    set readyState(v) {
      _readyState = v;
    },
    get seeking() {
      return _seeking;
    },
    get paused() {
      return _paused;
    },
    error: null,
    seekable: {
      length: _seekableEnd > 0 ? 1 : 0,
      start: () => 0,
      end: () => _seekableEnd,
    },
    get currentTime() {
      return _currentTime;
    },
    set currentTime(sec) {
      _seeking = true;
      const overshoot = _overshootOnceSec;
      _overshootOnceSec = 0;
      _currentTime = Math.max(0, Math.min(_duration, sec + overshoot));
      if (_bufferDelayMs > 0) {
        _readyState = 1;
      }
      setTimeout(() => {
        _seeking = false;
        target.dispatchEvent(new Event('seeked'));
        if (_bufferDelayMs > 0) {
          setTimeout(() => {
            _readyState = 4;
            target.dispatchEvent(new Event('canplay'));
          }, _bufferDelayMs);
        }
      }, _seekDelayMs);
    },
    async play() {
      playCalls++;
      _paused = false;
      target.dispatchEvent(new Event('playing'));
    },
    pause() {
      pauseCalls++;
      _paused = true;
      target.dispatchEvent(new Event('pause'));
    },
    get playCalls() {
      return playCalls;
    },
    get pauseCalls() {
      return pauseCalls;
    },
  };

  return audio;
}

suite('Tier 1 (F90): Precise Playback Seeking & Clock Synchronization', () => {
  test('Seek while playing lands at requested timestamp without adding buffering latency', async () => {
    const controller = new SeekTransactionController();
    const audio = createMockAudio({ paused: false, seekDelayMs: 25, bufferDelayMs: 120 });
    let settledMs = null;

    const entry = await controller.executeSeek(audio, 90_000, {
      shouldPlay: () => true,
      fallbackDurationMs: 240_000,
      onSettled: (ms) => {
        settledMs = ms;
      },
    });

    expect(entry.outcome).toBe('settled');
    expect(entry.clampedTargetMs).toBe(90_000);
    expect(entry.landingErrorMs).toBeLessThanOrEqual(100);
    expect(entry.bufferingLatencyMs).toBeGreaterThanOrEqual(100);
    expect(settledMs).toBe(90_000);
    expect(audio.paused).toBe(false);
    expect(controller.isSeeking).toBe(false);
  });

  test('Seek while paused preserves paused intent and settles accurately', async () => {
    const controller = new SeekTransactionController();
    const audio = createMockAudio({ paused: true, seekDelayMs: 15 });

    const entry = await controller.executeSeek(audio, 45_500, {
      shouldPlay: () => false,
      fallbackDurationMs: 240_000,
    });

    expect(entry.outcome).toBe('settled');
    expect(entry.actualLandingMs).toBe(45_500);
    expect(audio.paused).toBe(true);
    expect(audio.playCalls).toBe(0);
  });

  test('Rapid consecutive seeks cancel obsolete transactions and latest seek wins', async () => {
    const controller = new SeekTransactionController();
    const audio = createMockAudio({ paused: false, seekDelayMs: 30 });

    const p1 = controller.executeSeek(audio, 20_000, { shouldPlay: () => true });
    const p2 = controller.executeSeek(audio, 60_000, { shouldPlay: () => true });
    const p3 = controller.executeSeek(audio, 135_000, { shouldPlay: () => true });

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(r1.outcome).toBe('superseded');
    expect(r2.outcome).toBe('superseded');
    expect(r3.outcome).toBe('settled');
    expect(r3.actualLandingMs).toBe(135_000);
  });

  test('Deferred metadata (readyState 0) waits for loadedmetadata before assigning currentTime', async () => {
    const controller = new SeekTransactionController();
    const audio = createMockAudio({ readyState: 0, paused: false, seekDelayMs: 10 });

    setTimeout(() => {
      audio.readyState = 1;
      audio.dispatchEvent(new Event('loadedmetadata'));
    }, 25);

    const entry = await controller.executeSeek(audio, 75_000, {
      shouldPlay: () => true,
      fallbackDurationMs: 240_000,
    });

    expect(entry.outcome).toBe('settled');
    expect(entry.actualLandingMs).toBe(75_000);
  });

  test('Overshoot discrepancy > 100ms triggers corrective seek and lands within tolerance', async () => {
    const controller = new SeekTransactionController();
    const audio = createMockAudio({ paused: false, seekDelayMs: 10, overshootOnceSec: 0.45 });

    const entry = await controller.executeSeek(audio, 80_000, {
      shouldPlay: () => true,
      fallbackDurationMs: 240_000,
    });

    expect(entry.outcome).toBe('settled');
    expect(entry.corrected).toBe(true);
    expect(entry.landingErrorMs).toBeLessThanOrEqual(100);
    expect(entry.actualLandingMs).toBe(80_000);
  });

  test('Track change mid-seek aborts active transaction cleanly', async () => {
    const controller = new SeekTransactionController();
    const audio = createMockAudio({ paused: false, seekDelayMs: 40 });

    const p = controller.executeSeek(audio, 110_000, { shouldPlay: () => true });
    controller.cancelAll('aborted');
    const res = await p;

    expect(res.outcome).toBe('aborted');
    expect(controller.isSeeking).toBe(false);
  });

  test('Clamping handles 0ms, duration ceiling, and partial seekable ranges gracefully', () => {
    const fullAudio = createMockAudio({ durationSec: 200, seekableEndSec: 200 });
    expect(clampSeekSeconds(fullAudio, -5)).toBe(0);
    expect(clampSeekSeconds(fullAudio, 250)).toBe(200);

    const progressiveAudio = createMockAudio({ durationSec: 200, seekableEndSec: 65 });
    expect(clampSeekSeconds(progressiveAudio, 120)).toBe(65);
  });

  test('Multi-seek accuracy & lyric sync benchmark stays <= 100ms median and p95', async () => {
    const controller = new SeekTransactionController();
    const syncCore = new SyncCore();
    const lyrics = [
      { timeMs: 0, text: 'Line zero' },
      { timeMs: 30_000, text: 'Line thirty' },
      { timeMs: 60_000, text: 'Line sixty' },
      { timeMs: 90_000, text: 'Line ninety' },
      { timeMs: 120_000, text: 'Line one twenty' },
      { timeMs: 180_000, text: 'Line one eighty' },
    ];
    syncCore.loadLyrics(lyrics, 240_000);

    const targets = [500, 30_500, 90_000, 61_200, 125_000, 182_000, 239_000];
    const audio = createMockAudio({ paused: false, seekDelayMs: 12, bufferDelayMs: 25 });
    const errors = [];
    const lyricErrors = [];

    for (const targetMs of targets) {
      const entry = await controller.executeSeek(audio, targetMs, {
        shouldPlay: () => true,
        fallbackDurationMs: 240_000,
      });
      expect(entry.outcome).toBe('settled');
      errors.push(entry.landingErrorMs ?? 999);
      const expectedLine = syncCore.findActiveLineIndex(targetMs);
      const actualLine = syncCore.findActiveLineIndex(entry.actualLandingMs ?? 0);
      lyricErrors.push(expectedLine === actualLine ? 0 : 1);
    }

    errors.sort((a, b) => a - b);
    const median = errors[Math.floor(errors.length / 2)];
    const p95 = errors[Math.min(errors.length - 1, Math.ceil(errors.length * 0.95) - 1)];
    expect(median).toBeLessThanOrEqual(100);
    expect(p95).toBeLessThanOrEqual(100);
    expect(lyricErrors.every((e) => e === 0)).toBe(true);
  });
});
