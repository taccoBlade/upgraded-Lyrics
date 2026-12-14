/**
 * Equal-Power Crossfade Gain & Headroom Math (Spec §09)
 *
 * Baseline equal-power curves:
 *   gA(t) = cos(pi * t / 2)
 *   gB(t) = sin(pi * t / 2)
 * for normalized progress t in [0, 1].
 * Preserves constant power (gA^2 + gB^2 = 1.0) without mid-fade dips.
 */

export interface EqualPowerGainPair {
  readonly outgoingGain: number;
  readonly incomingGain: number;
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) return 1;
  return Math.pow(10, db / 20);
}

export function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-6) return -120;
  return 20 * Math.log10(linear);
}

/** Hard-caps browser time-stretch playback rate adjustments to +-4% (0.96..1.04). */
export function clampRateWithinStretchCap(rate: number, maxPct = 4.0): number {
  if (!Number.isFinite(rate) || rate <= 0) return 1;
  const frac = Math.max(0, maxPct / 100);
  return Math.max(1 - frac, Math.min(1 + frac, rate));
}

/** Smooth per-tick slew toward target rate (default 1.0x) to prevent audible pitch jumps. */
export function slewPlaybackRateStep(
  currentRate: number,
  targetRate = 1.0,
  maxStep = 0.0035
): number {
  if (!Number.isFinite(currentRate) || currentRate <= 0) return targetRate;
  const delta = targetRate - currentRate;
  if (Math.abs(delta) <= maxStep) return targetRate;
  return Number((currentRate + Math.sign(delta) * maxStep).toFixed(5));
}

export function computeEqualPowerGainPair(progress: number): EqualPowerGainPair {
  const t = clampUnit(progress);
  const angle = (Math.PI * t) / 2;
  return {
    outgoingGain: Math.cos(angle),
    incomingGain: Math.sin(angle),
  };
}

export function generateEqualPowerCurves(samples = 64): {
  outgoing: Float32Array;
  incoming: Float32Array;
} {
  const count = Math.max(2, Math.round(samples));
  const outgoing = new Float32Array(count);
  const incoming = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const pair = computeEqualPowerGainPair(t);
    outgoing[i] = pair.outgoingGain;
    incoming[i] = pair.incomingGain;
  }

  return { outgoing, incoming };
}
