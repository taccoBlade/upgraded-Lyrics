import { clampRateWithinStretchCap } from '../dsp/CrossfadeCurves';
import { evaluateStrategyDspFrame, type DeckDspFrame } from '../dsp/StrategyDspEvaluator';
import {
  TransitionStateMachine,
  type DeckId,
  type InterruptionReason,
  type TransitionPlan,
} from './TransitionStateMachine';

export interface DeckAdapter {
  readonly id: DeckId;
  gain: number;
  rate: number;
  trackId: string | null;
  isPlaying: boolean;
  currentTimeMs: number;
  supportsPCM: boolean;
  loadTrack(trackId: string, startMs: number): Promise<boolean>;
  play(): Promise<void>;
  pause(): void;
  release(): void;
  applyDspFrame?(frame: DeckDspFrame): void;
}

export interface DualDeckSnapshot {
  readonly activeDeckId: DeckId;
  readonly standbyDeckId: DeckId;
  readonly lifecycleState: ReturnType<TransitionStateMachine['state']['toString']>;
  readonly activeTrackId: string | null;
  readonly outgoingGain: number;
  readonly incomingGain: number;
  readonly completedTransitions: number;
  readonly fallbackCount: number;
  readonly cancelledCount: number;
}

/**
 * Shared Dual-Deck Continuity Engine (Phase 1)
 *
 * Coordinates two reusable playback decks with:
 * - Single active deck ownership invariant (zero duplicate/orphaned decks)
 * - Equal-power 0-12s crossfades when both tracks permit PCM/CORS
 * - Clean gapless / sequenced cut fallback when PCM/CORS is unavailable
 * - Incoming deck continuation from its actual source position after handover (no restart)
 * - Deterministic cancellation & gain/rate restoration on any user/network interruption
 */
export class DualDeckEngine {
  public readonly fsm = new TransitionStateMachine();
  private activeDeckId: DeckId = 'deckA';
  private completedTransitions = 0;
  private fallbackCount = 0;
  private cancelledCount = 0;

  constructor(
    private readonly deckA: DeckAdapter,
    private readonly deckB: DeckAdapter
  ) {}

  public getActiveDeck(): DeckAdapter {
    return this.activeDeckId === 'deckA' ? this.deckA : this.deckB;
  }

  public getStandbyDeck(): DeckAdapter {
    return this.activeDeckId === 'deckA' ? this.deckB : this.deckA;
  }

  public getDeck(id: DeckId): DeckAdapter {
    return id === 'deckA' ? this.deckA : this.deckB;
  }

  public getSnapshot(): DualDeckSnapshot {
    const active = this.getActiveDeck();
    const standby = this.getStandbyDeck();
    return {
      activeDeckId: active.id,
      standbyDeckId: standby.id,
      lifecycleState: this.fsm.state,
      activeTrackId: active.trackId,
      outgoingGain: active.gain,
      incomingGain: standby.gain,
      completedTransitions: this.completedTransitions,
      fallbackCount: this.fallbackCount,
      cancelledCount: this.cancelledCount,
    };
  }

  public async armTransition(
    plan: TransitionPlan,
    currentQueueRevision: number,
    nowMs = Date.now()
  ): Promise<{ ok: boolean; reason?: string }> {
    if (plan.outgoingDeckId !== this.activeDeckId) {
      return { ok: false, reason: 'Plan outgoingDeckId does not match current active deck' };
    }

    const planned = this.fsm.setPlanned(plan, currentQueueRevision, nowMs);
    if (!planned.valid) {
      return { ok: false, reason: planned.reason };
    }

    const incoming = this.getDeck(plan.incomingDeckId);
    incoming.gain = 0;
    incoming.rate = clampRateWithinStretchCap(plan.rateIncoming, 4.0);

    const loaded = await incoming.loadTrack(plan.incomingTrackId, plan.cueInMs);
    if (!loaded) {
      this.fsm.triggerFallback('network_error');
      this.fallbackCount++;
      incoming.release();
      return { ok: false, reason: 'Incoming deck failed to load' };
    }

    const armed = this.fsm.arm(currentQueueRevision, Date.now());
    if (!armed.valid) {
      incoming.release();
      return { ok: false, reason: armed.reason };
    }

    return { ok: true };
  }

  public async startExecution(
    currentQueueRevision: number,
    nowMs = Date.now()
  ): Promise<{ ok: boolean; reason?: string }> {
    const check = this.fsm.beginExecution(currentQueueRevision, nowMs);
    if (!check.valid) {
      this.cancelledCount++;
      this.restoreActiveDeckOnly();
      return { ok: false, reason: check.reason };
    }

    const plan = this.fsm.activePlan!;
    const outgoing = this.getDeck(plan.outgoingDeckId);
    const incoming = this.getDeck(plan.incomingDeckId);

    // If either deck lacks PCM/CORS or duration is 0, execute clean cut/gapless handover
    if (plan.durationMs <= 0 || !outgoing.supportsPCM || !incoming.supportsPCM) {
      outgoing.pause();
      outgoing.gain = 0;
      incoming.gain = 1;
      await incoming.play();
      this.commitHandover(plan);
      return { ok: true };
    }

    const evalFrame = evaluateStrategyDspFrame(plan.strategy, 0, {
      initialRateIncoming: plan.rateIncoming,
      headroomDb: plan.headroomDb,
    });
    incoming.gain = evalFrame.incoming.gain;
    outgoing.gain = evalFrame.outgoing.gain;
    incoming.rate = evalFrame.rateIncoming;
    outgoing.applyDspFrame?.(evalFrame.outgoing);
    incoming.applyDspFrame?.(evalFrame.incoming);
    await incoming.play();
    return { ok: true };
  }

  /**
   * Advances an active strategy DSP transition at normalized progress t in [0, 1].
   * Applies strategy-specific gains, EQ/crossover targets, headroom scaling, and +-4% slew,
   * automatically committing handover when t >= 1.
   */
  public stepCrossfade(elapsedSinceStartMs: number): void {
    const plan = this.fsm.activePlan;
    if (!plan || this.fsm.state !== 'EXECUTING') return;

    const outgoing = this.getDeck(plan.outgoingDeckId);
    const incoming = this.getDeck(plan.incomingDeckId);
    const dur = Math.max(1, plan.durationMs);
    const t = Math.max(0, Math.min(1, elapsedSinceStartMs / dur));

    const evalFrame = evaluateStrategyDspFrame(plan.strategy, t, {
      initialRateIncoming: plan.rateIncoming,
      headroomDb: plan.headroomDb,
    });
    outgoing.gain = evalFrame.outgoing.gain;
    incoming.gain = evalFrame.incoming.gain;
    incoming.rate = evalFrame.rateIncoming;
    outgoing.applyDspFrame?.(evalFrame.outgoing);
    incoming.applyDspFrame?.(evalFrame.incoming);

    if (t >= 1) {
      this.commitHandover(plan);
    }
  }

  private commitHandover(plan: TransitionPlan): void {
    const outgoing = this.getDeck(plan.outgoingDeckId);
    const incoming = this.getDeck(plan.incomingDeckId);

    this.fsm.handover();

    // Promote incoming deck in-place from its actual playing position (no restart!)
    incoming.gain = 1;
    incoming.rate = 1;
    this.activeDeckId = incoming.id;

    // Release outgoing deck cleanly
    outgoing.pause();
    outgoing.gain = 0;
    outgoing.rate = 1;
    outgoing.release();

    this.fsm.complete();
    this.completedTransitions++;
  }

  public interrupt(reason: InterruptionReason): void {
    const state = this.fsm.state;
    if (state === 'IDLE' || state === 'COMPLETED' || state === 'CANCELLED') {
      return;
    }
    this.fsm.cancel(reason);
    this.cancelledCount++;
    this.restoreActiveDeckOnly();
  }

  private restoreActiveDeckOnly(): void {
    const active = this.getActiveDeck();
    const standby = this.getStandbyDeck();

    active.gain = 1;
    active.rate = 1;

    standby.pause();
    standby.gain = 0;
    standby.rate = 1;
    standby.release();
  }
}
