export const FLOW_CONFIG_VERSION = '2.0.0-alpha.2';

export interface FlowContextWeights {
  readonly languageFit: number;
  readonly genreSubgenreFit: number;
  readonly moodEnergyTextureFit: number;
  readonly artistRelatednessFit: number;
  readonly sessionContinuityFit: number;
}

export interface FlowPublicPreset {
  readonly configVersion: string;
  readonly minCrossfadeMs: number;
  readonly maxCrossfadeMs: number;
  readonly defaultCrossfadeMs: number;
  readonly minTrackDurationForCrossfadeMs: number;
  readonly armLeadMs: number;
  readonly planExpiryMs: number;
  readonly equalPowerCurveSamples: number;
  readonly maxAutoplayPoolSize: number;
  readonly maxContextShortlistSize: number;
  readonly minContextEligibilityScore: number;
  readonly contextRankWeight: number;
  readonly mixRankWeight: number;
  readonly schedulerSoftDeadlineLeadMs: number;
  readonly schedulerMaxJobTimeoutMs: number;
  readonly contextWeights: FlowContextWeights;
}

export const DEFAULT_FLOW_PRESET: FlowPublicPreset = Object.freeze({
  configVersion: FLOW_CONFIG_VERSION,
  minCrossfadeMs: 0,
  maxCrossfadeMs: 28_000,
  defaultCrossfadeMs: 10_000,
  minTrackDurationForCrossfadeMs: 30_000,
  armLeadMs: 24_000,
  planExpiryMs: 45_000,
  equalPowerCurveSamples: 64,
  maxAutoplayPoolSize: 12,
  maxContextShortlistSize: 3,
  minContextEligibilityScore: 0.70,
  contextRankWeight: 0.75,
  mixRankWeight: 0.25,
  schedulerSoftDeadlineLeadMs: 25_000,
  schedulerMaxJobTimeoutMs: 6_000,
  contextWeights: Object.freeze({
    languageFit: 0.30,
    genreSubgenreFit: 0.25,
    moodEnergyTextureFit: 0.20,
    artistRelatednessFit: 0.15,
    sessionContinuityFit: 0.10,
  }),
});
