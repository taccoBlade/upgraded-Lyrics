import type { GatekeepTrack, QueueEntryAnalysisStatus } from '../../types';
import { DEFAULT_FLOW_PRESET } from '../config/defaults';

export type SchedulerTerminalOutcome = 'success' | 'failed' | 'timed_out' | 'cancelled';

export interface SchedulerTaskItem {
  readonly track: GatekeepTrack;
  readonly lookaheadOffset: 0 | 1 | 2 | 3; // 0=track 1 (current), 1=track 2, 2=track 3, 3=track 4
  readonly queueRevision: number;
  readonly sourceVersion: string;
}

export interface ResourcePressureState {
  readonly lowBattery: boolean;
  readonly hiddenTab: boolean;
  readonly memoryPressure: boolean;
  readonly highCpu: boolean;
}

export interface SchedulerTraceEvent {
  readonly timestampMs: number;
  readonly event: 'CACHE_HIT' | 'JOB_START' | 'JOB_END' | 'PAUSED_PRESSURE' | 'DEADLINE_BYPASS' | 'INVALIDATED';
  readonly jobId?: string;
  readonly trackId: string;
  readonly lookaheadOffset: number;
  readonly queueRevision: number;
  readonly outcome?: SchedulerTerminalOutcome;
  readonly reason?: string;
}

export interface SchedulerMetrics {
  readonly activeJobId: string | null;
  readonly activeConcurrency: number;
  readonly maxObservedConcurrency: number;
  readonly pendingCount: number;
  readonly totalStarted: number;
  readonly totalCacheHits: number;
  readonly totalCompleted: number;
  readonly totalFailed: number;
  readonly totalTimedOut: number;
  readonly totalCancelled: number;
}

export type SchedulerAnalyzeRunner = (
  item: SchedulerTaskItem,
  signal: AbortSignal
) => Promise<boolean>;

export interface SequentialSchedulerOptions {
  readonly analyze: SchedulerAnalyzeRunner;
  readonly isCached?: (trackId: string, sourceVersion: string) => boolean;
  readonly onStatusChange?: (trackId: string, status: QueueEntryAnalysisStatus) => void;
  readonly maxJobTimeoutMs?: number;
  readonly softPlanningLeadMs?: number;
  readonly commitDeadlineLeadMs?: number;
  readonly maxTraceEvents?: number;
}

export function shouldBypassAdvancedPlanning(
  trackDurationMs: number,
  remainingMs: number,
  commitDeadlineLeadMs = DEFAULT_FLOW_PRESET.armLeadMs
): { bypass: boolean; reason?: 'short_track' | 'late_seek_or_deadline' } {
  if (trackDurationMs > 0 && trackDurationMs < DEFAULT_FLOW_PRESET.minTrackDurationForCrossfadeMs) {
    return { bypass: true, reason: 'short_track' };
  }
  if (Number.isFinite(remainingMs) && remainingMs <= commitDeadlineLeadMs) {
    return { bypass: true, reason: 'late_seek_or_deadline' };
  }
  return { bypass: false };
}

/**
 * Strictly sequential lookahead scheduler (1 -> 2 -> 3 -> 4) enforcing:
 * - Max 1 active analysis job per session (`maxObservedConcurrency <= 1`)
 * - Cache hits count as completed immediately and advance to the next slot
 * - Deterministic cancellation on revision changes, skips, or resource pressure
 * - Bounded per-job timeout so every job reaches a terminal state
 */
export class SequentialLookaheadScheduler {
  private readonly analyzeFn: SchedulerAnalyzeRunner;
  private readonly isCachedFn: (trackId: string, sourceVersion: string) => boolean;
  private readonly onStatusChangeFn?: (trackId: string, status: QueueEntryAnalysisStatus) => void;
  private readonly maxJobTimeoutMs: number;
  private readonly softPlanningLeadMs: number;
  private readonly commitDeadlineLeadMs: number;
  private readonly maxTraceEvents: number;

  private currentRevision = 0;
  private jobSeq = 0;
  private pendingQueue: SchedulerTaskItem[] = [];
  private activeJob: {
    readonly jobId: string;
    readonly item: SchedulerTaskItem;
    readonly controller: AbortController;
    settled: boolean;
  } | null = null;
  private draining = false;
  private disposed = false;

  private pressure: ResourcePressureState = {
    lowBattery: false,
    hiddenTab: false,
    memoryPressure: false,
    highCpu: false,
  };

  private activeConcurrency = 0;
  private maxObservedConcurrency = 0;
  private totalStarted = 0;
  private totalCacheHits = 0;
  private totalCompleted = 0;
  private totalFailed = 0;
  private totalTimedOut = 0;
  private totalCancelled = 0;
  private traceLog: SchedulerTraceEvent[] = [];

  constructor(options: SequentialSchedulerOptions) {
    this.analyzeFn = options.analyze;
    this.isCachedFn = options.isCached ?? (() => false);
    this.onStatusChangeFn = options.onStatusChange;
    this.maxJobTimeoutMs = options.maxJobTimeoutMs ?? DEFAULT_FLOW_PRESET.schedulerMaxJobTimeoutMs;
    this.softPlanningLeadMs = options.softPlanningLeadMs ?? DEFAULT_FLOW_PRESET.schedulerSoftDeadlineLeadMs;
    this.commitDeadlineLeadMs = options.commitDeadlineLeadMs ?? DEFAULT_FLOW_PRESET.armLeadMs;
    this.maxTraceEvents = options.maxTraceEvents ?? 120;
  }

  private pushTrace(event: SchedulerTraceEvent): void {
    this.traceLog.push(event);
    if (this.traceLog.length > this.maxTraceEvents) {
      this.traceLog = this.traceLog.slice(-this.maxTraceEvents);
    }
  }

  public get isUnderSpeculativePressure(): boolean {
    return (
      this.pressure.lowBattery ||
      this.pressure.hiddenTab ||
      this.pressure.memoryPressure ||
      this.pressure.highCpu
    );
  }

  public getMetrics(): SchedulerMetrics {
    return {
      activeJobId: this.activeJob?.jobId ?? null,
      activeConcurrency: this.activeConcurrency,
      maxObservedConcurrency: this.maxObservedConcurrency,
      pendingCount: this.pendingQueue.length,
      totalStarted: this.totalStarted,
      totalCacheHits: this.totalCacheHits,
      totalCompleted: this.totalCompleted,
      totalFailed: this.totalFailed,
      totalTimedOut: this.totalTimedOut,
      totalCancelled: this.totalCancelled,
    };
  }

  public getTrace(): readonly SchedulerTraceEvent[] {
    return [...this.traceLog];
  }

  public getSoftPlanningLeadMs(): number {
    return this.softPlanningLeadMs;
  }

  public getCommitDeadlineLeadMs(): number {
    return this.commitDeadlineLeadMs;
  }

  public setResourcePressure(next: Partial<ResourcePressureState>): void {
    const prevPaused = this.isUnderSpeculativePressure;
    this.pressure = { ...this.pressure, ...next };
    const nowPaused = this.isUnderSpeculativePressure;

    if (!prevPaused && nowPaused) {
      // Cancel pending/active speculative work (track 3 / track 4 -> offset >= 2)
      this.pendingQueue = this.pendingQueue.filter((item) => item.lookaheadOffset < 2);
      if (this.activeJob && this.activeJob.item.lookaheadOffset >= 2) {
        this.abortActiveJob('resource_pressure');
      }
    } else if (prevPaused && !nowPaused && this.pendingQueue.length > 0) {
      void this.drain();
    }
  }

  private abortActiveJob(reason: string): void {
    const running = this.activeJob;
    if (!running || running.settled) return;
    running.settled = true;
    running.controller.abort(reason);
    this.totalCancelled++;
    this.pushTrace({
      timestampMs: Date.now(),
      event: 'JOB_END',
      jobId: running.jobId,
      trackId: running.item.track.id,
      lookaheadOffset: running.item.lookaheadOffset,
      queueRevision: running.item.queueRevision,
      outcome: 'cancelled',
      reason,
    });
    this.activeJob = null;
  }

  public invalidate(newQueueRevision: number, reason = 'queue_revision_changed'): void {
    this.currentRevision = Math.max(this.currentRevision, newQueueRevision);
    this.pendingQueue = [];
    if (this.activeJob) {
      this.abortActiveJob(reason);
    } else {
      this.pushTrace({
        timestampMs: Date.now(),
        event: 'INVALIDATED',
        trackId: '',
        lookaheadOffset: -1,
        queueRevision: this.currentRevision,
        reason,
      });
    }
  }

  /**
   * Schedules tracks `[1 -> 2 -> 3 -> 4]` (offsets 0..3 around `currentIndex`) plus up to
   * 3 serial Track 2 shortlist candidates before moving to Track 3 and Track 4.
   */
  public scheduleFromQueue(
    queue: readonly GatekeepTrack[],
    currentIndex: number,
    queueRevision: number,
    options: {
      readonly sourceVersionResolver?: (track: GatekeepTrack) => string;
      readonly track2ShortlistAlternatives?: readonly GatekeepTrack[];
      readonly outgoingRemainingMs?: number;
    } = {}
  ): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (queueRevision < this.currentRevision) return Promise.resolve();

    if (queueRevision !== this.currentRevision) {
      this.invalidate(queueRevision, 'queue_revision_changed');
    }
    this.currentRevision = queueRevision;

    if (currentIndex < 0 || currentIndex >= queue.length) {
      this.pendingQueue = [];
      return Promise.resolve();
    }

    const resolveSrcVer = options.sourceVersionResolver ?? ((t: GatekeepTrack) => t.audioSrc || t.stream?.streamUrl || t.id);
    const currentTrack = queue[currentIndex];
    if (
      typeof options.outgoingRemainingMs === 'number' &&
      shouldBypassAdvancedPlanning(currentTrack.durationMs, options.outgoingRemainingMs, this.commitDeadlineLeadMs).bypass
    ) {
      this.pushTrace({
        timestampMs: Date.now(),
        event: 'DEADLINE_BYPASS',
        trackId: currentTrack.id,
        lookaheadOffset: 0,
        queueRevision,
        reason: 'short_or_past_commit_deadline',
      });
      this.pendingQueue = [];
      return Promise.resolve();
    }

    const tasks: SchedulerTaskItem[] = [];
    const queuedTrackIds = new Set<string>();

    // Window: 1 (offset 0) -> 2 (offset 1) -> optional shortlist alts (offset 1) -> 3 (offset 2) -> 4 (offset 3)
    const offsets: Array<0 | 1 | 2 | 3> = [0, 1, 2, 3];
    for (const offset of offsets) {
      const idx = currentIndex + offset;
      if (idx >= queue.length) break;
      const tr = queue[idx];
      if (!queuedTrackIds.has(tr.id)) {
        queuedTrackIds.add(tr.id);
        tasks.push({
          track: tr,
          lookaheadOffset: offset,
          queueRevision,
          sourceVersion: resolveSrcVer(tr),
        });
      }
      if (offset === 1 && options.track2ShortlistAlternatives?.length) {
        for (const alt of options.track2ShortlistAlternatives.slice(0, DEFAULT_FLOW_PRESET.maxContextShortlistSize - 1)) {
          if (queuedTrackIds.has(alt.id)) continue;
          queuedTrackIds.add(alt.id);
          tasks.push({
            track: alt,
            lookaheadOffset: 1,
            queueRevision,
            sourceVersion: resolveSrcVer(alt),
          });
        }
      }
    }

    this.pendingQueue = tasks;
    return this.drain();
  }

  private async drain(): Promise<void> {
    if (this.draining || this.disposed) return;
    this.draining = true;

    try {
      while (!this.disposed && this.pendingQueue.length > 0) {
        // Strictly wait if an earlier job hasn't settled (single worker invariant)
        if (this.activeJob && !this.activeJob.settled) {
          break;
        }

        const next = this.pendingQueue[0];
        if (!next) break;

        if (next.queueRevision !== this.currentRevision) {
          this.pendingQueue.shift();
          continue;
        }

        // Pause speculative Track 3/4 work cleanly when under battery/CPU/hidden/memory pressure
        if (next.lookaheadOffset >= 2 && this.isUnderSpeculativePressure) {
          this.pushTrace({
            timestampMs: Date.now(),
            event: 'PAUSED_PRESSURE',
            trackId: next.track.id,
            lookaheadOffset: next.lookaheadOffset,
            queueRevision: next.queueRevision,
          });
          break;
        }

        this.pendingQueue.shift();

        // Cache hits resolve immediately without consuming a worker slot
        if (this.isCachedFn(next.track.id, next.sourceVersion)) {
          this.totalCacheHits++;
          this.onStatusChangeFn?.(next.track.id, 'ready');
          this.pushTrace({
            timestampMs: Date.now(),
            event: 'CACHE_HIT',
            trackId: next.track.id,
            lookaheadOffset: next.lookaheadOffset,
            queueRevision: next.queueRevision,
            outcome: 'success',
          });
          continue;
        }

        await this.runSingleJob(next);
      }
    } finally {
      this.draining = false;
      // Pick up any newly arrived work after unlock if unpaused
      if (!this.disposed && this.pendingQueue.length > 0 && (!this.activeJob || this.activeJob.settled)) {
        const head = this.pendingQueue[0];
        if (head && !(head.lookaheadOffset >= 2 && this.isUnderSpeculativePressure)) {
          void this.drain();
        }
      }
    }
  }

  private async runSingleJob(item: SchedulerTaskItem): Promise<SchedulerTerminalOutcome> {
    const jobId = `flow-job-${++this.jobSeq}`;
    const controller = new AbortController();
    const jobRecord = { jobId, item, controller, settled: false };
    this.activeJob = jobRecord;
    this.activeConcurrency++;
    if (this.activeConcurrency > this.maxObservedConcurrency) {
      this.maxObservedConcurrency = this.activeConcurrency;
    }
    this.totalStarted++;
    this.onStatusChangeFn?.(item.track.id, 'analyzing');
    this.pushTrace({
      timestampMs: Date.now(),
      event: 'JOB_START',
      jobId,
      trackId: item.track.id,
      lookaheadOffset: item.lookaheadOffset,
      queueRevision: item.queueRevision,
    });

    let timedOut = false;
    let released = false;
    const releaseConcurrency = () => {
      if (released) return;
      released = true;
      this.activeConcurrency = Math.max(0, this.activeConcurrency - 1);
    };

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<SchedulerTerminalOutcome>((resolve) => {
      timeoutId = setTimeout(() => {
        if (!jobRecord.settled) {
          timedOut = true;
          controller.abort('timeout');
          resolve('timed_out');
        }
      }, this.maxJobTimeoutMs);
    });

    const runPromise = (async (): Promise<SchedulerTerminalOutcome> => {
      try {
        const ok = await this.analyzeFn(item, controller.signal);
        if (jobRecord.settled || controller.signal.aborted || item.queueRevision !== this.currentRevision) {
          return timedOut ? 'timed_out' : 'cancelled';
        }
        return ok ? 'success' : 'failed';
      } catch {
        return timedOut ? 'timed_out' : controller.signal.aborted ? 'cancelled' : 'failed';
      }
    })();

    const outcome = await Promise.race([runPromise, timeoutPromise]);
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    releaseConcurrency();

    if (!jobRecord.settled) {
      jobRecord.settled = true;
      if (outcome === 'success') {
        this.totalCompleted++;
        this.onStatusChangeFn?.(item.track.id, 'ready');
      } else if (outcome === 'timed_out') {
        this.totalTimedOut++;
        this.onStatusChangeFn?.(item.track.id, 'failed');
      } else if (outcome === 'cancelled') {
        this.totalCancelled++;
      } else {
        this.totalFailed++;
        this.onStatusChangeFn?.(item.track.id, 'failed');
      }
      this.pushTrace({
        timestampMs: Date.now(),
        event: 'JOB_END',
        jobId,
        trackId: item.track.id,
        lookaheadOffset: item.lookaheadOffset,
        queueRevision: item.queueRevision,
        outcome,
      });
    }
    if (this.activeJob?.jobId === jobId) {
      this.activeJob = null;
    }

    return outcome;
  }

  public dispose(): void {
    this.disposed = true;
    this.invalidate(this.currentRevision + 1, 'disposed');
  }
}
