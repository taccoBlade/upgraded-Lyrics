import type { AutoplayRerankPlan } from '../context/ContextRanker';
import type { TransitionPlanningResult } from '../planning/TransitionPlanner';

export interface FlowLabDiagnosticEntry {
  readonly experimentId: string;
  readonly recordedAtMs: number;
  readonly outgoingTrackId: string;
  readonly incomingTrackId: string;
  readonly queueRevision: number;
  readonly selectedStrategy: string;
  readonly featureScore: number;
  readonly simulatedScore: number;
  readonly simulationMeasured: boolean;
  readonly simulation: {
    readonly peakDb: number;
    readonly loudnessJumpLu: number;
    readonly bassBuildupDb: number;
    readonly beatPhaseResidualMs: number | null;
    readonly passedSafetyEnvelope: boolean;
  } | null;
  readonly candidatesEvaluated: number;
  readonly simulatedCount: number;
  readonly fallbackTriggered: boolean;
  readonly fallbackReason?: string;
  readonly planningDurationMs: number;
  readonly rejectedCandidates: readonly {
    readonly candidateId: string;
    readonly strategy: string;
    readonly featureScore: number;
    readonly vetoReasons: readonly string[];
  }[];
  readonly contextPlan?: {
    readonly fallbackToOriginal: boolean;
    readonly poolCount: number;
    readonly shortlistedCount: number;
    readonly topContextScore: number | null;
    readonly selectedTrackId: string | null;
    readonly reasons: readonly string[];
  };
}

const MAX_LAB_HISTORY = 10;
const labHistory: FlowLabDiagnosticEntry[] = [];
let lastContextPlan: AutoplayRerankPlan | null = null;
let expCounter = 0;

export function recordContextRankingSnapshot(plan: AutoplayRerankPlan): void {
  lastContextPlan = plan;
}

export function recordTransitionPlanSnapshot(
  result: TransitionPlanningResult
): FlowLabDiagnosticEntry {
  expCounter += 1;
  const sel = result.selectedCandidate;
  const entry: FlowLabDiagnosticEntry = {
    experimentId: `exp-${result.selectedPlan.queueRevision}-${expCounter}`,
    recordedAtMs: result.selectedPlan.createdAtMs,
    outgoingTrackId: result.selectedPlan.outgoingTrackId,
    incomingTrackId: result.selectedPlan.incomingTrackId,
    queueRevision: result.selectedPlan.queueRevision,
    selectedStrategy: result.selectedPlan.strategy,
    featureScore: sel.featureScore,
    simulatedScore: sel.simulatedScore,
    simulationMeasured: Boolean(sel.simulation?.simulated),
    simulation: sel.simulation
      ? {
          peakDb: sel.simulation.peakDb,
          loudnessJumpLu: sel.simulation.loudnessJumpLu,
          bassBuildupDb: sel.simulation.bassBuildupDb,
          beatPhaseResidualMs: sel.simulation.beatPhaseResidualMs,
          passedSafetyEnvelope: sel.simulation.passedSafetyEnvelope,
        }
      : null,
    candidatesEvaluated: result.candidatesEvaluatedCount,
    simulatedCount: result.simulatedCount,
    fallbackTriggered: result.fallbackTriggered,
    fallbackReason: result.fallbackReason,
    planningDurationMs: result.planningDurationMs,
    rejectedCandidates: result.allCandidates
      .filter((c) => !c.eligible || c.vetoReasons.length > 0)
      .map((c) => ({
        candidateId: c.candidateId,
        strategy: c.strategy,
        featureScore: c.featureScore,
        vetoReasons: [...c.vetoReasons],
      })),
    contextPlan: lastContextPlan
      ? {
          fallbackToOriginal: lastContextPlan.fallbackToOriginal,
          poolCount: lastContextPlan.poolCount,
          shortlistedCount: lastContextPlan.shortlisted.length,
          topContextScore: lastContextPlan.shortlisted[0]?.contextScore ?? null,
          selectedTrackId: lastContextPlan.orderedTracks[0]?.id ?? null,
          reasons: lastContextPlan.shortlisted[0]?.reasons ?? [],
        }
      : undefined,
  };

  labHistory.unshift(entry);
  if (labHistory.length > MAX_LAB_HISTORY) {
    labHistory.length = MAX_LAB_HISTORY;
  }
  return entry;
}

export function getLatestFlowLabSnapshot(): FlowLabDiagnosticEntry | null {
  return labHistory[0] ?? null;
}

export function listFlowLabSnapshots(): readonly FlowLabDiagnosticEntry[] {
  return [...labHistory];
}

export function resetFlowLabSnapshotsForTest(): void {
  labHistory.length = 0;
  lastContextPlan = null;
  expCounter = 0;
}
