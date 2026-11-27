/**
 * GATEKEEPENGINE V2 - Domain Types: 60 FPS Frame Bus & World Runtime
 * Layer 0: Core Types
 */

import type { AudioEnergy } from './sound';
import type { WordSyncState } from './sync';
import type { DirectorFrameState } from '../director/types';

/**
 * Atomic 60 FPS frame snapshot distributed directly to visualizers.
 * Completely bypasses React state reconciliation to eliminate main-thread render pressure.
 */
export interface FrameSnapshot {
  /** High-precision track position in milliseconds (effectiveTimeMs) */
  readonly timeMs: number;
  /** Psychoacoustic 4-band energy decomposition (bass, mid, treble, overall) */
  readonly pulse: AudioEnergy;
  /** Active lyric word highlight and transition interpolation state */
  readonly sync: WordSyncState;
  /** Delta time in milliseconds since the previous frame (clamped to [8, 50] ms) */
  readonly deltaTimeMs: number;
  /** Strictly monotonic frame counter */
  readonly frameIndex: number;
  /**
   * Continuous monotonic animation clock time in milliseconds.
   * Advances strictly by 1/60th second (16.667ms) per tick in accordance with
   * GATEKEEP Autonomous Director Rule 2 (Smoother, Not Faster: Natural 1.0x Speed).
   */
  readonly clockTimeMs: number;
  /** Whether audio transport is actively playing */
  readonly isPlaying: boolean;
  /** Cinematic Drop anticipation, track outro, and chapter-enter envelope */
  readonly director?: DirectorFrameState;
}

/**
 * High-frequency callback receiving frame snapshots on every animation tick.
 */
export type FrameBusSubscriber = (snapshot: FrameSnapshot) => void;

/**
 * State metrics for the 60 FPS runtime clock.
 */
export interface RuntimeClockState {
  /** Target frame rate (60.0 Hz) */
  readonly targetFps: number;
  /** Target frame budget in milliseconds (16.667 ms) */
  readonly frameBudgetMs: number;
  /** Lower clamp threshold for delta time in ms (8.0 ms) */
  readonly minDeltaTimeMs: number;
  /** Upper clamp threshold for delta time in ms (50.0 ms) */
  readonly maxDeltaTimeMs: number;
  /** Cumulative animation clock in milliseconds */
  readonly animationClockMs: number;
  /** Total frames elapsed since loop start */
  readonly frameCount: number;
  /** Number of frames exceeding the 16.67 ms budget */
  readonly droppedFrames: number;
}

/**
 * Contract for the decoupled 60 FPS Frame Bus.
 */
export interface IFrameBus {
  /** Total active visualizer subscribers */
  readonly subscriberCount: number;

  /** Current clock performance metrics */
  readonly clockState: RuntimeClockState;

  /**
   * Subscribe a visualizer callback to high-frequency frame ticks.
   * Returns an unsubscribe function for zero-leak teardown.
   */
  subscribe(subscriber: FrameBusSubscriber): () => void;

  /** Start or resume the high-frequency requestAnimationFrame loop */
  start(): void;

  /** Pause or stop the animation loop */
  stop(): void;

  /** Broadcast a frame snapshot to all registered subscribers */
  broadcast(snapshot: FrameSnapshot): void;

  /** Tear down the loop and unregister all subscribers */
  dispose(): void;
}

/**
 * Universal Teardown Lifecycle Contract (IThemeLifecycle).
 * Guaranteed zero-leak WebGL and Canvas teardown protocol for all 10 authentic visualizers.
 */
export interface IThemeLifecycle {
  /** Initialize WebGL programs, allocate canvas framebuffers, register FrameBus */
  mount(container: HTMLElement, frameBus: IFrameBus): void;

  /** Pause animation loops when theme is occluded or in background tab */
  pause(): void;

  /** Resume animation loops */
  resume(): void;

  /**
   * Mandatory cleanup:
   * 1. Unsubscribe from FrameBus
   * 2. Delete WebGL textures, shaders, and programs
   * 3. Invoke gl.getExtension('WEBGL_lose_context')?.loseContext()
   * 4. Clear Canvas 2D ImageData buffers
   */
  dispose(): void;
}
