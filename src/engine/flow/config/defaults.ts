export const FLOW_CONFIG_VERSION = '2.0.0-alpha.1';

export interface FlowPublicPreset {
  readonly configVersion: string;
  readonly minCrossfadeMs: number;
  readonly maxCrossfadeMs: number;
  readonly defaultCrossfadeMs: number;
  readonly minTrackDurationForCrossfadeMs: number;
  readonly armLeadMs: number;
  readonly planExpiryMs: number;
  readonly equalPowerCurveSamples: number;
}

export const DEFAULT_FLOW_PRESET: FlowPublicPreset = Object.freeze({
  configVersion: FLOW_CONFIG_VERSION,
  minCrossfadeMs: 0,
  maxCrossfadeMs: 12_000,
  defaultCrossfadeMs: 6_000,
  minTrackDurationForCrossfadeMs: 30_000,
  armLeadMs: 14_000,
  planExpiryMs: 45_000,
  equalPowerCurveSamples: 64,
});
