import { dbToLinear } from './CrossfadeCurves';

export const FLOW_LIMITER_WORKLET_NAME = 'gatekeep-flow-soft-limiter';

/**
 * Pure soft-knee peak guard equivalent to the AudioWorklet processor.
 * Transparent below `thresholdDb` (-1.2 dBFS), smoothly saturates peaks above threshold
 * via hyperbolic tangent so output never exceeds `ceilingLinear` (~ -0.35 dBFS).
 */
export function applySoftLimiterSample(
  sample: number,
  thresholdDb = -1.2,
  ceilingDb = -0.35
): number {
  if (!Number.isFinite(sample)) return 0;
  const threshold = dbToLinear(thresholdDb);
  const ceiling = dbToLinear(ceilingDb);
  const abs = Math.abs(sample);
  if (abs <= threshold) return sample;

  const head = Math.max(1e-5, ceiling - threshold);
  const excess = (abs - threshold) / head;
  const compressed = threshold + head * Math.tanh(excess);
  return Math.sign(sample) * Math.min(ceiling, compressed);
}

export function applySoftLimiterBuffer(
  samples: Float32Array,
  thresholdDb = -1.2,
  ceilingDb = -0.35
): { output: Float32Array; maxPeakBefore: number; maxPeakAfter: number; clippedSamplesPrevented: number } {
  const output = new Float32Array(samples.length);
  let maxPeakBefore = 0;
  let maxPeakAfter = 0;
  let clippedSamplesPrevented = 0;

  for (let i = 0; i < samples.length; i++) {
    const raw = samples[i];
    const absRaw = Math.abs(raw);
    if (absRaw > maxPeakBefore) maxPeakBefore = absRaw;
    if (absRaw > 0.999) clippedSamplesPrevented++;
    const limited = applySoftLimiterSample(raw, thresholdDb, ceilingDb);
    output[i] = limited;
    const absOut = Math.abs(limited);
    if (absOut > maxPeakAfter) maxPeakAfter = absOut;
  }

  return {
    output,
    maxPeakBefore,
    maxPeakAfter,
    clippedSamplesPrevented,
  };
}

/** Inline Web AudioWorkletProcessor code matching applySoftLimiterSample per-sample without main-thread locks. */
export const FLOW_LIMITER_WORKLET_CODE = `
class GatekeepFlowSoftLimiterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'thresholdLinear', defaultValue: ${dbToLinear(-1.2).toFixed(6)}, minValue: 0.25, maxValue: 0.99, automationRate: 'k-rate' },
      { name: 'ceilingLinear', defaultValue: ${dbToLinear(-0.35).toFixed(6)}, minValue: 0.5, maxValue: 0.999, automationRate: 'k-rate' }
    ];
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !output) return true;
    const threshold = parameters.thresholdLinear[0];
    const ceiling = parameters.ceilingLinear[0];
    const head = Math.max(1e-5, ceiling - threshold);
    for (let ch = 0; ch < output.length; ch++) {
      const inCh = input[ch] || input[0];
      const outCh = output[ch];
      if (!inCh || !outCh) continue;
      for (let i = 0; i < outCh.length; i++) {
        const s = inCh[i];
        const a = s < 0 ? -s : s;
        if (a <= threshold) {
          outCh[i] = s;
        } else {
          const limited = threshold + head * Math.tanh((a - threshold) / head);
          const clamped = limited > ceiling ? ceiling : limited;
          outCh[i] = s < 0 ? -clamped : clamped;
        }
      }
    }
    return true;
  }
}
registerProcessor('${FLOW_LIMITER_WORKLET_NAME}', GatekeepFlowSoftLimiterProcessor);
`;

const registeredWorkletContexts = new WeakSet<AudioContext>();

export async function createFlowLimiterWorkletNode(
  ctx: AudioContext
): Promise<AudioWorkletNode | null> {
  if (
    typeof AudioWorkletNode === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    !ctx.audioWorklet ||
    typeof ctx.audioWorklet.addModule !== 'function'
  ) {
    return null;
  }

  try {
    if (!registeredWorkletContexts.has(ctx)) {
      const blob = new Blob([FLOW_LIMITER_WORKLET_CODE], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      try {
        await ctx.audioWorklet.addModule(blobUrl);
        registeredWorkletContexts.add(ctx);
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    }
    return new AudioWorkletNode(ctx, FLOW_LIMITER_WORKLET_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
    });
  } catch {
    return null;
  }
}
