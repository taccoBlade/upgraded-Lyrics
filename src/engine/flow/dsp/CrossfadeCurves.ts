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
