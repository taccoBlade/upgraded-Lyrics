/**
 * GATEKEEPENGINE V2 - Layer 3: Runtime 60 FPS Frame Bus & Throttled React Bridge
 * Decoupled high-frequency Frame Bus, Rule 2 temporal smoothness clock,
 * delta time clamping (8-50ms), and low-frequency React bridge.
 * Strictly depends ONLY on Layer 0 (types).
 */

import type {
  FrameSnapshot,
  FrameBusSubscriber,
  RuntimeClockState,
  IFrameBus,
  IThemeLifecycle,
} from '../types/runtime';

export type {
  FrameSnapshot,
  FrameBusSubscriber,
  RuntimeClockState,
  IFrameBus,
  IThemeLifecycle,
};

/**
 * Target display cadence and budget constants.
 */
export const RUNTIME_CONSTANTS = Object.freeze({
  /** Target frame rate in Hertz */
  TARGET_FPS: 60.0,
  /** Ideal frame duration in milliseconds (1000ms / 60 ≈ 16.667ms) */
  FRAME_BUDGET_MS: 1000.0 / 60.0,
  /** Lower clamp bound (120 Hz monitor protection): 8.0 ms */
  MIN_DELTA_TIME_MS: 8.0,
  /** Upper clamp bound (background tab resume / lag spike protection): 50.0 ms */
  MAX_DELTA_TIME_MS: 50.0,
  /** Target update interval for the low-frequency React bridge (10 Hz = 100 ms) */
  REACT_BRIDGE_INTERVAL_MS: 100.0,
});

/**
 * Clamps raw requestAnimationFrame delta time within safe operational boundaries [8.0ms, 50.0ms].
 *
 * Prevents:
 * 1. High-refresh display sub-stepping (<8ms on 120Hz/144Hz screens).
 * 2. Physics explosion and massive visual jumps after background tab suspension (>50ms).
 */
export function clampDeltaTime(
  rawDeltaTimeMs: number,
  minMs = RUNTIME_CONSTANTS.MIN_DELTA_TIME_MS,
  maxMs = RUNTIME_CONSTANTS.MAX_DELTA_TIME_MS
): number {
  if (isNaN(rawDeltaTimeMs) || rawDeltaTimeMs <= 0) {
    return RUNTIME_CONSTANTS.FRAME_BUDGET_MS;
  }
  return Math.max(minMs, Math.min(maxMs, rawDeltaTimeMs));
}

/**
 * Contract for the Low-Frequency React Bridge.
 * Throttles time updates from 60 Hz to 10 Hz for React UI scrubbers,
 * eliminating the 60Hz Zustand thrashing bottleneck identified in the audit.
 */
export interface IThrottledReactBridge {
  /** Target throttle period in ms (default 100ms ~ 10 Hz) */
  readonly throttleIntervalMs: number;
  /** Whether bridge is actively accepting updates */
  readonly isEnabled: boolean;
  /** Check whether an update is due and execute callback */
  tick(currentTimeMs: number, onUpdate: (timeMs: number) => void): boolean;
  /** Force an immediate synchronous update (e.g. on seek or play state change) */
  forceUpdate(currentTimeMs: number, onUpdate: (timeMs: number) => void): void;
  /** Reset timing state */
  reset(): void;
}

/**
 * Implementation of the throttled React bridge.
 */
export class ThrottledReactBridge implements IThrottledReactBridge {
  public readonly throttleIntervalMs: number;
  public isEnabled = true;
  private lastEmitTimeMs = 0;

  constructor(throttleIntervalMs = RUNTIME_CONSTANTS.REACT_BRIDGE_INTERVAL_MS) {
    this.throttleIntervalMs = throttleIntervalMs;
  }

  public tick(currentTimeMs: number, onUpdate: (timeMs: number) => void): boolean {
    if (!this.isEnabled) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastEmitTimeMs >= this.throttleIntervalMs) {
      this.lastEmitTimeMs = now;
      onUpdate(currentTimeMs);
      return true;
    }
    return false;
  }

  public forceUpdate(currentTimeMs: number, onUpdate: (timeMs: number) => void): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastEmitTimeMs = now;
    onUpdate(currentTimeMs);
  }

  public reset(): void {
    this.lastEmitTimeMs = 0;
  }
}

/**
 * High-performance, zero-allocation 60 FPS Frame Bus.
 * Dispatches FrameSnapshots directly to Canvas/WebGL visualizers.
 */
export class FrameBus implements IFrameBus {
  private readonly subscribers = new Set<FrameBusSubscriber>();
  private animFrameId: number | null = null;
  private isRunning = false;
  private lastTimestamp = 0;
  private frameCount = 0;
  private droppedFrames = 0;
  private animationClockMs = 0;

  public get subscriberCount(): number {
    return this.subscribers.size;
  }

  public get clockState(): RuntimeClockState {
    return {
      targetFps: RUNTIME_CONSTANTS.TARGET_FPS,
      frameBudgetMs: RUNTIME_CONSTANTS.FRAME_BUDGET_MS,
      minDeltaTimeMs: RUNTIME_CONSTANTS.MIN_DELTA_TIME_MS,
      maxDeltaTimeMs: RUNTIME_CONSTANTS.MAX_DELTA_TIME_MS,
      animationClockMs: this.animationClockMs,
      frameCount: this.frameCount,
      droppedFrames: this.droppedFrames,
    };
  }

  public subscribe(subscriber: FrameBusSubscriber): () => void {
    this.subscribers.add(subscriber);
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTimestamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  public stop(): void {
    this.isRunning = false;
    if (this.animFrameId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  public broadcast(snapshot: FrameSnapshot): void {
    this.frameCount++;
    if (snapshot.deltaTimeMs > RUNTIME_CONSTANTS.FRAME_BUDGET_MS) {
      this.droppedFrames++;
    }
    // Rule 2 temporal smoothness: Advance monotonic clock strictly by 16.667ms
    this.animationClockMs += RUNTIME_CONSTANTS.FRAME_BUDGET_MS;

    for (const sub of this.subscribers) {
      try {
        sub(snapshot);
      } catch (err) {
        // Prevent subscriber errors from killing the master frame bus
        console.error('[FrameBus] Subscriber error:', err);
      }
    }
  }

  public dispose(): void {
    this.stop();
    this.subscribers.clear();
    this.frameCount = 0;
    this.droppedFrames = 0;
    this.animationClockMs = 0;
  }
}

let sharedFrameBusInstance: FrameBus | null = null;

export function getSharedFrameBus(): FrameBus {
  if (!sharedFrameBusInstance) {
    sharedFrameBusInstance = new FrameBus();
  }
  return sharedFrameBusInstance;
}

export function resetSharedFrameBus(): void {
  if (sharedFrameBusInstance) {
    sharedFrameBusInstance.dispose();
    sharedFrameBusInstance = null;
  }
}
