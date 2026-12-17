import { DEFAULT_FLOW_PRESET } from '../config/defaults';

export type DeckId = 'deckA' | 'deckB';

export type FlowStrategyId =
  | 'velvet_blend'
  | 'dub_bridge'
  | 'breakdown_lift'
  | 'filter_echo_wash'
  | 'stutter_drop'
  | 'sidechain_pulse'
  | 'continuity'
  | 'dissolve'
  | 'rhythm_lock'
  | 'vocal_relay'
  | 'bass_exchange'
  | 'harmonic_bridge'
  | 'drop_handover'
  | 'atmospheric_passage'
  | 'energy_reset'
  | 'half_double_time'
  | 'percussive_handoff'
  | 'echo_out';

export type TransitionLifecycleState =
  | 'IDLE'
  | 'ANALYZING'
  | 'PLANNED'
  | 'ARMED'
  | 'EXECUTING'
  | 'HANDOVER'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FALLBACK'
  | 'RECOVERY';

export type InterruptionReason =
  | 'seek'
  | 'pause'
  | 'manual_skip'
  | 'queue_edit'
  | 'network_error'
  | 'expired_plan'
  | 'stale_revision'
  | 'short_track';

export interface TransitionPlan {
  readonly planId: string;
  readonly queueRevision: number;
  readonly outgoingDeckId: DeckId;
  readonly incomingDeckId: DeckId;
  readonly outgoingTrackId: string;
  readonly incomingTrackId: string;
  readonly strategy: FlowStrategyId;
  readonly cueOutMs: number;
  readonly cueInMs: number;
  readonly durationMs: number;
  readonly rateOutgoing: number;
  readonly rateIncoming: number;
  readonly lyricOwnership: 'outgoing' | 'incoming';
  readonly artworkOwnership: 'outgoing' | 'incoming';
  readonly headroomDb: number;
  readonly confidence: number;
  readonly fallbackStrategy: FlowStrategyId;
  readonly createdAtMs: number;
  readonly expiresAtMs: number;
  readonly configVersion: string;
}

export interface PlanValidationResult {
  readonly valid: boolean;
  readonly reason?: string;
}

export function validateTransitionPlan(
  plan: TransitionPlan,
  currentQueueRevision: number,
  nowMs = Date.now()
): PlanValidationResult {
  if (!plan.planId) return { valid: false, reason: 'Missing planId' };
  if (plan.outgoingDeckId === plan.incomingDeckId) {
    return { valid: false, reason: 'Outgoing and incoming deck cannot be identical' };
  }
  if (!plan.outgoingTrackId || !plan.incomingTrackId) {
    return { valid: false, reason: 'Missing track identifiers' };
  }
  if (plan.queueRevision !== currentQueueRevision) {
    return { valid: false, reason: 'Stale queueRevision' };
  }
  if (nowMs > plan.expiresAtMs) {
    return { valid: false, reason: 'Transition plan expired' };
  }
  if (
    !Number.isFinite(plan.durationMs) ||
    plan.durationMs < DEFAULT_FLOW_PRESET.minCrossfadeMs ||
    plan.durationMs > DEFAULT_FLOW_PRESET.maxCrossfadeMs
  ) {
    return { valid: false, reason: 'Transition duration out of [0, 12000]ms bounds' };
  }
  if (!Number.isFinite(plan.cueOutMs) || plan.cueOutMs < 0) {
    return { valid: false, reason: 'Invalid cueOutMs' };
  }
  if (!Number.isFinite(plan.cueInMs) || plan.cueInMs < 0) {
    return { valid: false, reason: 'Invalid cueInMs' };
  }
  if (plan.rateOutgoing <= 0 || plan.rateIncoming <= 0) {
    return { valid: false, reason: 'Invalid playback rate' };
  }
  return { valid: true };
}

const VALID_TRANSITIONS: Record<TransitionLifecycleState, readonly TransitionLifecycleState[]> = {
  IDLE: ['ANALYZING', 'PLANNED', 'CANCELLED'],
  ANALYZING: ['PLANNED', 'FALLBACK', 'CANCELLED'],
  PLANNED: ['ARMED', 'FALLBACK', 'CANCELLED'],
  ARMED: ['EXECUTING', 'FALLBACK', 'CANCELLED', 'RECOVERY'],
  EXECUTING: ['HANDOVER', 'FALLBACK', 'CANCELLED', 'RECOVERY'],
  HANDOVER: ['COMPLETED', 'FALLBACK', 'RECOVERY'],
  COMPLETED: ['IDLE', 'ANALYZING', 'PLANNED'],
  CANCELLED: ['IDLE', 'ANALYZING', 'PLANNED'],
  FALLBACK: ['HANDOVER', 'COMPLETED', 'IDLE', 'ANALYZING', 'PLANNED', 'CANCELLED'],
  RECOVERY: ['IDLE', 'ANALYZING', 'PLANNED', 'COMPLETED', 'CANCELLED'],
};

export class TransitionStateMachine {
  private _state: TransitionLifecycleState = 'IDLE';
  private _activePlan: TransitionPlan | null = null;
  private _lastInterruption: InterruptionReason | null = null;

  public get state(): TransitionLifecycleState {
    return this._state;
  }

  public get activePlan(): TransitionPlan | null {
    return this._activePlan;
  }

  public get lastInterruption(): InterruptionReason | null {
    return this._lastInterruption;
  }

  private transitionTo(next: TransitionLifecycleState): boolean {
    if (this._state === next) return true; // idempotent
    const allowed = VALID_TRANSITIONS[this._state];
    if (!allowed.includes(next)) {
      return false;
    }
    this._state = next;
    return true;
  }

  public beginAnalysis(): boolean {
    this._lastInterruption = null;
    return this.transitionTo('ANALYZING');
  }

  public setPlanned(plan: TransitionPlan, currentQueueRevision: number, nowMs = Date.now()): PlanValidationResult {
    const check = validateTransitionPlan(plan, currentQueueRevision, nowMs);
    if (!check.valid) {
      return check;
    }
    if (!this.transitionTo('PLANNED')) {
      return { valid: false, reason: `Cannot transition to PLANNED from ${this._state}` };
    }
    this._activePlan = plan;
    this._lastInterruption = null;
    return { valid: true };
  }

  public arm(currentQueueRevision: number, nowMs = Date.now()): PlanValidationResult {
    if (!this._activePlan) {
      return { valid: false, reason: 'No active plan to arm' };
    }
    const check = validateTransitionPlan(this._activePlan, currentQueueRevision, nowMs);
    if (!check.valid) {
      this.cancel(check.reason?.includes('expired') ? 'expired_plan' : 'stale_revision');
      return check;
    }
    if (!this.transitionTo('ARMED')) {
      return { valid: false, reason: `Cannot arm from ${this._state}` };
    }
    return { valid: true };
  }

  public beginExecution(currentQueueRevision: number, nowMs = Date.now()): PlanValidationResult {
    if (!this._activePlan) {
      return { valid: false, reason: 'No active plan to execute' };
    }
    if (this._state !== 'ARMED' && this._state !== 'EXECUTING') {
      return { valid: false, reason: `Cannot execute from ${this._state}` };
    }
    const check = validateTransitionPlan(this._activePlan, currentQueueRevision, nowMs);
    if (!check.valid) {
      this.cancel(check.reason?.includes('expired') ? 'expired_plan' : 'stale_revision');
      return check;
    }
    this.transitionTo('EXECUTING');
    return { valid: true };
  }

  public handover(): boolean {
    if (!this._activePlan) return false;
    return this.transitionTo('HANDOVER');
  }

  public complete(): boolean {
    const ok = this.transitionTo('COMPLETED');
    if (ok) {
      this._activePlan = null;
    }
    return ok;
  }

  public triggerFallback(reason: InterruptionReason): boolean {
    this._lastInterruption = reason;
    return this.transitionTo('FALLBACK');
  }

  public cancel(reason: InterruptionReason): boolean {
    this._lastInterruption = reason;
    const ok = this.transitionTo('CANCELLED');
    if (ok) {
      this._activePlan = null;
    }
    return ok;
  }

  public resetToIdle(): void {
    this._state = 'IDLE';
    this._activePlan = null;
  }
}
