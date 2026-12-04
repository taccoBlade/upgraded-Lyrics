/**
 * Precise Seeking Transaction Controller & Telemetry Instrumentation
 *
 * Guarantees that every seek request:
 * 1. Assigns a monotonic transaction ID so the latest seek always wins.
 * 2. Waits for metadata (readyState >= 1) before assigning currentTime.
 * 3. Uses exact media.currentTime (never fastSeek).
 * 4. Freezes synthetic timeline interpolation while seeking/buffering.
 * 5. Waits for both `seeked` and playback readiness (readyState >= 3 when playing)
 *    before resuming playback and releasing the clock lock.
 * 6. Verifies the landed media position and issues one corrective seek if
 *    discrepancy exceeds 100ms on a seekable source.
 */

export interface SeekTelemetryEntry {
  readonly txId: number;
  readonly requestedMs: number;
  readonly clampedTargetMs: number;
  readonly actualLandingMs: number | null;
  readonly landingErrorMs: number | null;
  readonly bufferingLatencyMs: number;
  readonly corrected: boolean;
  readonly wasPlaying: boolean;
  readonly outcome: 'settled' | 'superseded' | 'aborted' | 'error';
}

export interface SeekExecutionOptions {
  readonly shouldPlay: () => boolean;
  readonly fallbackDurationMs?: number;
  readonly onSettled?: (actualMs: number, entry: SeekTelemetryEntry) => void;
  readonly onBufferingChange?: (buffering: boolean) => void;
  readonly signal?: AbortSignal;
}

const CORRECTION_THRESHOLD_MS = 100;
const SEEK_TIMEOUT_MS = 10_000;
const MAX_TELEMETRY_HISTORY = 64;

export function clampSeekSeconds(
  audio: Pick<HTMLMediaElement, 'duration' | 'readyState' | 'seekable'>,
  requestedSec: number,
  fallbackDurationSec?: number
): number {
  const safeReq = Number.isFinite(requestedSec) ? Math.max(0, requestedSec) : 0;
  const mediaDur =
    typeof audio.duration === 'number' && Number.isFinite(audio.duration) && audio.duration > 0
      ? audio.duration
      : fallbackDurationSec && Number.isFinite(fallbackDurationSec) && fallbackDurationSec > 0
        ? fallbackDurationSec
        : Infinity;

  let clamped = Math.min(mediaDur, safeReq);

  // Respect explicit non-zero seekable bounds once metadata is loaded
  if (audio.readyState >= 1 && audio.seekable && audio.seekable.length > 0) {
    let maxEnd = 0;
    let inAnyRange = false;
    for (let i = 0; i < audio.seekable.length; i++) {
      const start = audio.seekable.start(i);
      const end = audio.seekable.end(i);
      if (end > maxEnd) maxEnd = end;
      if (clamped >= start && clamped <= end) {
        inAnyRange = true;
        break;
      }
    }
    if (!inAnyRange && maxEnd > 0 && clamped > maxEnd) {
      // Only clamp to seekable end when the stream does not expose full duration as seekable
      // (e.g., progressive/non-range streams that have only buffered up to maxEnd)
      if (!Number.isFinite(mediaDur) || maxEnd < mediaDur - 0.5) {
        clamped = maxEnd;
      }
    }
  }

  return Math.max(0, clamped);
}

function waitForEventOrCondition(
  target: EventTarget,
  events: readonly string[],
  predicate: () => boolean,
  signal: AbortSignal,
  timeoutMs = SEEK_TIMEOUT_MS
): Promise<boolean> {
  if (predicate()) return Promise.resolve(true);
  if (signal.aborted) return Promise.resolve(false);

  return new Promise<boolean>((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      for (const ev of events) {
        target.removeEventListener(ev, check);
      }
      signal.removeEventListener('abort', onAbort);
      if (timer !== null) clearTimeout(timer);
    };

    const finish = (result: boolean) => {
      if (done) return;
      done = true;
      cleanup();
      resolve(result);
    };

    const check = () => {
      if (signal.aborted) {
        finish(false);
        return;
      }
      if (predicate()) {
        finish(true);
      }
    };

    const onAbort = () => finish(false);

    for (const ev of events) {
      target.addEventListener(ev, check, { passive: true });
    }
    signal.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => finish(predicate()), timeoutMs);
  });
}

export class SeekTransactionController {
  private txSeq = 0;
  private activeAbort: AbortController | null = null;
  private _isSeeking = false;
  private _frozenTargetMs = 0;
  private readonly telemetry: SeekTelemetryEntry[] = [];

  public get isSeeking(): boolean {
    return this._isSeeking;
  }

  public get frozenTargetMs(): number {
    return this._frozenTargetMs;
  }

  public get currentTransactionId(): number {
    return this.txSeq;
  }

  public getTelemetry(): readonly SeekTelemetryEntry[] {
    return this.telemetry;
  }

  private recordTelemetry(entry: SeekTelemetryEntry): void {
    this.telemetry.push(entry);
    if (this.telemetry.length > MAX_TELEMETRY_HISTORY) {
      this.telemetry.shift();
    }
  }

  public cancelAll(reason: 'superseded' | 'aborted' = 'aborted'): void {
    if (this.activeAbort) {
      this.activeAbort.abort(reason);
      this.activeAbort = null;
    }
    this._isSeeking = false;
  }

  public async executeSeek(
    audio: HTMLAudioElement,
    requestedMs: number,
    options: SeekExecutionOptions
  ): Promise<SeekTelemetryEntry> {
    const txId = ++this.txSeq;
    if (this.activeAbort) {
      this.activeAbort.abort('superseded');
    }
    const controller = new AbortController();
    this.activeAbort = controller;

    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort('aborted');
      } else {
        options.signal.addEventListener('abort', () => controller.abort('aborted'), { once: true });
      }
    }

    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const safeRequestedMs = Number.isFinite(requestedMs) ? Math.max(0, requestedMs) : 0;
    const fallbackDurationSec =
      options.fallbackDurationMs && Number.isFinite(options.fallbackDurationMs)
        ? options.fallbackDurationMs / 1000
        : undefined;

    this._isSeeking = true;
    this._frozenTargetMs = safeRequestedMs;

    const wasPlaying = options.shouldPlay();
    options.onBufferingChange?.(true);

    const finalize = (
      outcome: SeekTelemetryEntry['outcome'],
      clampedTargetMs: number,
      actualLandingMs: number | null,
      corrected: boolean
    ): SeekTelemetryEntry => {
      const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const bufferingLatencyMs = Math.max(0, Math.round(endTime - startTime));
      const landingErrorMs =
        actualLandingMs !== null ? Math.abs(actualLandingMs - clampedTargetMs) : null;
      const entry: SeekTelemetryEntry = {
        txId,
        requestedMs: safeRequestedMs,
        clampedTargetMs,
        actualLandingMs,
        landingErrorMs,
        bufferingLatencyMs,
        corrected,
        wasPlaying,
        outcome,
      };
      this.recordTelemetry(entry);
      if (txId === this.txSeq) {
        this._isSeeking = false;
        this.activeAbort = null;
        options.onBufferingChange?.(false);
        if (outcome === 'settled' && actualLandingMs !== null) {
          options.onSettled?.(actualLandingMs, entry);
        }
      }
      return entry;
    };

    try {
      // 1. Ensure metadata is ready so currentTime assignment is never dropped
      if (audio.readyState < 1) {
        const metaReady = await waitForEventOrCondition(
          audio,
          ['loadedmetadata', 'durationchange', 'canplay', 'error'],
          () => audio.readyState >= 1 || Boolean(audio.error),
          controller.signal
        );
        if (!metaReady || controller.signal.aborted || txId !== this.txSeq) {
          return finalize(txId !== this.txSeq ? 'superseded' : 'aborted', safeRequestedMs, null, false);
        }
        if (audio.error) {
          return finalize('error', safeRequestedMs, null, false);
        }
      }

      const targetSec = clampSeekSeconds(audio, safeRequestedMs / 1000, fallbackDurationSec);
      const clampedTargetMs = Math.round(targetSec * 1000);
      this._frozenTargetMs = clampedTargetMs;

      // 2. Apply exact currentTime (never fastSeek)
      const applyPosition = async (): Promise<boolean> => {
        audio.currentTime = targetSec;
        const seekedOk = await waitForEventOrCondition(
          audio,
          ['seeked', 'error'],
          () => !audio.seeking || Boolean(audio.error),
          controller.signal
        );
        if (!seekedOk || controller.signal.aborted || txId !== this.txSeq || audio.error) {
          return false;
        }
        // If user intends to play, wait for enough future data (readyState >= 3) before resuming
        const minReady = options.shouldPlay() ? 3 : 2;
        if (audio.readyState < minReady) {
          await waitForEventOrCondition(
            audio,
            ['canplay', 'canplaythrough', 'playing', 'loadeddata', 'error'],
            () => audio.readyState >= minReady || Boolean(audio.error),
            controller.signal
          );
        }
        return !controller.signal.aborted && txId === this.txSeq && !audio.error;
      };

      const ok = await applyPosition();
      if (!ok) {
        return finalize(
          audio.error ? 'error' : txId !== this.txSeq ? 'superseded' : 'aborted',
          clampedTargetMs,
          null,
          false
        );
      }

      // 3. Verify landed position and correct once if discrepancy > 100ms
      let actualMs = Math.round(audio.currentTime * 1000);
      let corrected = false;
      if (Math.abs(actualMs - clampedTargetMs) > CORRECTION_THRESHOLD_MS) {
        const reClampedSec = clampSeekSeconds(audio, targetSec, fallbackDurationSec);
        if (Math.abs(reClampedSec * 1000 - actualMs) > CORRECTION_THRESHOLD_MS) {
          corrected = true;
          audio.currentTime = reClampedSec;
          await waitForEventOrCondition(
            audio,
            ['seeked', 'error'],
            () => !audio.seeking || Boolean(audio.error),
            controller.signal,
            4000
          );
          if (controller.signal.aborted || txId !== this.txSeq) {
            return finalize(txId !== this.txSeq ? 'superseded' : 'aborted', clampedTargetMs, null, corrected);
          }
          actualMs = Math.round(audio.currentTime * 1000);
        }
      }

      // 4. Resume playback ONLY if user still intends to play
      if (options.shouldPlay() && audio.paused) {
        try {
          await audio.play();
        } catch (err: unknown) {
          if ((err as { name?: string })?.name === 'AbortError' || txId !== this.txSeq) {
            return finalize(txId !== this.txSeq ? 'superseded' : 'aborted', clampedTargetMs, null, corrected);
          }
        }
      } else if (!options.shouldPlay() && !audio.paused) {
        audio.pause();
      }

      // Re-read verified audible position after play/pause settles
      actualMs = Math.round(audio.currentTime * 1000);
      return finalize('settled', clampedTargetMs, actualMs, corrected);
    } catch {
      return finalize('error', safeRequestedMs, null, false);
    }
  }
}
