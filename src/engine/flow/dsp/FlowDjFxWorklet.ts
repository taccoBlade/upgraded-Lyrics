import { clampUnit } from './CrossfadeCurves';

export const FLOW_DJ_FX_WORKLET_NAME = 'gatekeep-flow-dj-fx';
export const DJ_FX_SUBDIVISIONS = [4, 2, 1, 0.5, 0.25, 0.125] as const;
export const DJ_FX_BUFFER_SECONDS = 2.0;
export const DJ_FX_CROSSFADE_SEC = 0.003;

export interface DjFxWorkletParams {
  readonly stutterSubdivision?: number;
  readonly stutterWet?: number;
  readonly stutterBeatSec?: number;
  readonly tranceGateDepth?: number;
}

export interface DjFxFallbackScheduleState {
  untilSec: number;
  signature: string;
}

export function normalizeStutterSubdivision(subdivision?: number): number {
  if (typeof subdivision !== 'number' || !Number.isFinite(subdivision) || subdivision <= 0) {
    return 0;
  }
  return Math.max(0.0625, Math.min(4.0, subdivision));
}

export function normalizeBeatSec(beatSec?: number): number {
  if (typeof beatSec !== 'number' || !Number.isFinite(beatSec) || beatSec <= 0) {
    return 0.5;
  }
  return Math.max(0.2, Math.min(2.0, beatSec));
}

function raisedCosineGateMask(
  phaseSec: number,
  openSec: number,
  fadeSec: number
): number {
  if (phaseSec < 0 || phaseSec >= openSec) return 0;
  if (fadeSec > 0 && phaseSec < fadeSec) {
    return 0.5 - 0.5 * Math.cos(Math.PI * (phaseSec / fadeSec));
  }
  if (fadeSec > 0 && phaseSec > openSec - fadeSec) {
    return 0.5 + 0.5 * Math.cos(Math.PI * ((phaseSec - (openSec - fadeSec)) / fadeSec));
  }
  return 1;
}

/**
 * Pure 16th-note trance-gate envelope in [0, 1] with smooth ~3ms raised-cosine edges.
 */
export function evaluateTranceGateGain(
  timeSec: number,
  beatSec = 0.5,
  depth = 0,
  crossfadeSec = DJ_FX_CROSSFADE_SEC
): number {
  const safeDepth = clampUnit(depth);
  if (safeDepth <= 0.0005) return 1;
  const safeBeatSec = normalizeBeatSec(beatSec);
  const stepSec = safeBeatSec * 0.25;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const phaseSec = ((safeTime % stepSec) + stepSec) % stepSec;
  const openSec = stepSec * 0.54;
  const fadeSec = Math.min(crossfadeSec, stepSec * 0.16);
  const openMask = raisedCosineGateMask(phaseSec, openSec, fadeSec);
  return clampUnit(1 - safeDepth * (1 - openMask));
}

/**
 * Pure AudioParam fallback multiplier when AudioWorklet is unavailable or still loading.
 * Combines 16th-note trance-gate slicing and subdivision chop envelopes without failing playback.
 */
export function computeRhythmicFxFallbackGain(
  timeSec: number,
  params: DjFxWorkletParams
): number {
  const beatSec = normalizeBeatSec(params.stutterBeatSec);
  const gateGain = evaluateTranceGateGain(timeSec, beatSec, params.tranceGateDepth ?? 0);

  const sub = normalizeStutterSubdivision(params.stutterSubdivision);
  const wet = clampUnit(params.stutterWet ?? 0);
  if (sub <= 0 || wet <= 0.001) {
    return gateGain;
  }

  const chopBeatFrac = Math.max(0.125, Math.min(1, sub));
  const stepSec = beatSec * chopBeatFrac;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const phaseSec = ((safeTime % stepSec) + stepSec) % stepSec;
  const openSec = stepSec * 0.56;
  const fadeSec = Math.min(DJ_FX_CROSSFADE_SEC, stepSec * 0.16);
  const openMask = raisedCosineGateMask(phaseSec, openSec, fadeSec);
  const stutterChopGain = 1 - wet * 0.72 * (1 - openMask);
  return clampUnit(gateGain * stutterChopGain);
}

/**
 * Schedules safe rhythmic gain fallback on a dedicated GainNode's AudioParam when
 * AudioWorkletNode is unsupported or still initializing.
 */
export function applyDjFxFallbackGain(
  param: AudioParam | undefined | null,
  ctx: AudioContext | null | undefined,
  params: DjFxWorkletParams,
  scheduleState: DjFxFallbackScheduleState,
  rampSec = 0.02
): void {
  if (!param || !ctx) return;
  const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
  const safeSub = normalizeStutterSubdivision(params.stutterSubdivision);
  const safeWet = clampUnit(params.stutterWet ?? 0);
  const safeGate = clampUnit(params.tranceGateDepth ?? 0);
  const safeBeatSec = normalizeBeatSec(params.stutterBeatSec);

  const active = safeGate > 0.001 || (safeSub > 0 && safeWet > 0.001);
  if (!active) {
    if (scheduleState.signature !== 'off') {
      if (typeof param.cancelScheduledValues === 'function') {
        param.cancelScheduledValues(now);
      }
      if (typeof param.setTargetAtTime === 'function') {
        param.setTargetAtTime(1, now, Math.max(0.003, Math.min(0.02, rampSec)));
      } else {
        param.value = 1;
      }
      scheduleState.untilSec = 0;
      scheduleState.signature = 'off';
    }
    return;
  }

  const normalized: DjFxWorkletParams = {
    stutterSubdivision: safeSub,
    stutterWet: safeWet,
    stutterBeatSec: safeBeatSec,
    tranceGateDepth: safeGate,
  };

  if (
    typeof param.cancelScheduledValues !== 'function' ||
    typeof param.setValueAtTime !== 'function' ||
    typeof param.linearRampToValueAtTime !== 'function'
  ) {
    const gainNow = computeRhythmicFxFallbackGain(now, normalized);
    if (typeof param.setTargetAtTime === 'function') {
      param.setTargetAtTime(gainNow, now, Math.max(0.003, Math.min(0.02, rampSec)));
    } else {
      param.value = gainNow;
    }
    scheduleState.signature = 'direct';
    scheduleState.untilSec = now;
    return;
  }

  const sig = `${safeSub.toFixed(4)}:${safeWet.toFixed(2)}:${safeBeatSec.toFixed(3)}:${safeGate.toFixed(2)}`;
  const lookaheadSec = 0.16;
  const targetEnd = now + lookaheadSec;
  const stepResolutionSec = 0.005;

  let tStart = Math.max(now, scheduleState.untilSec);
  if (scheduleState.signature !== sig || scheduleState.untilSec <= now) {
    param.cancelScheduledValues(now);
    const valNow = computeRhythmicFxFallbackGain(now, normalized);
    param.setValueAtTime(valNow, now);
    tStart = now + stepResolutionSec;
    scheduleState.signature = sig;
  }

  for (let t = tStart; t <= targetEnd; t += stepResolutionSec) {
    param.linearRampToValueAtTime(computeRhythmicFxFallbackGain(t, normalized), t);
    scheduleState.untilSec = t;
  }
}

/**
 * Self-contained AudioWorkletProcessor code performing per-deck circular ring-buffer
 * Beat-Repeat / Loop-Halving (4->2->1->1/2->1/4->1/8->1/16 beats) and 16th-note
 * Trance-Gate slicing on the audio thread with ~3ms zero-click crossfade envelopes.
 */
export const FLOW_DJ_FX_WORKLET_CODE = `
class GatekeepFlowDjFxProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'stutterSubdivision', defaultValue: 0, minValue: 0, maxValue: 4, automationRate: 'k-rate' },
      { name: 'stutterWet', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'a-rate' },
      { name: 'stutterBeatSec', defaultValue: 0.5, minValue: 0.15, maxValue: 2.0, automationRate: 'k-rate' },
      { name: 'tranceGateDepth', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'a-rate' }
    ];
  }

  constructor() {
    super();
    this.ringSize = Math.max(1024, Math.ceil(sampleRate * ${DJ_FX_BUFFER_SECONDS.toFixed(2)}));
    this.ringL = new Float32Array(this.ringSize);
    this.ringR = new Float32Array(this.ringSize);
    this.writePos = 0;
    this.filledSamples = 0;
    this.fadeSamples = Math.max(16, Math.round(sampleRate * ${DJ_FX_CROSSFADE_SEC.toFixed(4)}));
    this.smoothCoeff = 1 - Math.exp(-1 / Math.max(1, sampleRate * ${DJ_FX_CROSSFADE_SEC.toFixed(4)}));

    this.repeating = false;
    this.releasing = false;
    this.captureEndPos = 0;
    this.capturedSpan = 0;
    this.loopStartPos = 0;
    this.loopLength = 0;
    this.readOffset = 0;
    this.morphPos = 0;
    this.morphRemaining = 0;
    this.morphTotal = 0;
    this.smoothedWet = 0;

    this.gateSamplePos = 0;
    this.gateWasActive = false;
    this.smoothedGateGain = 1;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    const outR = output.length > 1 ? output[1] : null;
    const frames = outL.length;

    if (!input || input.length === 0 || !input[0]) {
      outL.fill(0);
      if (outR) outR.fill(0);
      return true;
    }

    const inL = input[0];
    const inR = input.length > 1 && input[1] ? input[1] : inL;

    const rawSub = parameters.stutterSubdivision[0];
    const rawBeat = parameters.stutterBeatSec[0];
    const beatSec = Number.isFinite(rawBeat) ? Math.max(0.15, Math.min(2.0, rawBeat)) : 0.5;
    const sub = Number.isFinite(rawSub) && rawSub > 0.01 ? Math.max(0.0625, Math.min(4.0, rawSub)) : 0;

    const wetArr = parameters.stutterWet;
    const gateArr = parameters.tranceGateDepth;
    const wet0 = wetArr.length > 0 ? wetArr[0] : 0;
    const gate0 = gateArr.length > 0 ? gateArr[0] : 0;

    const wantRepeat = sub > 0 && wet0 > 0.001;
    const maxLoop = Math.max(64, this.ringSize - this.fadeSamples - 16);
    const minLoop = Math.max(32, Math.round(sampleRate * 0.015));

    if (wantRepeat) {
      let targetLen = Math.round(sub * beatSec * sampleRate);
      if (targetLen < minLoop) targetLen = minLoop;
      if (targetLen > maxLoop) targetLen = maxLoop;

      if (!this.repeating || this.releasing) {
        if (this.filledSamples > this.fadeSamples + 32) {
          if (this.filledSamples < this.ringSize) {
            const avail = Math.max(minLoop, this.filledSamples - this.fadeSamples - 4);
            if (targetLen > avail) targetLen = avail;
          }
          if (this.repeating && this.releasing) {
            this.morphPos = (this.loopStartPos + this.readOffset) % this.ringSize;
            this.morphTotal = Math.min(this.fadeSamples, Math.max(16, Math.floor(targetLen * 0.25)));
            this.morphRemaining = this.morphTotal;
          } else {
            this.morphRemaining = 0;
          }
          this.repeating = true;
          this.releasing = false;
          this.captureEndPos = this.writePos;
          this.capturedSpan = targetLen;
          this.loopStartPos = (this.captureEndPos - targetLen + this.ringSize) % this.ringSize;
          this.loopLength = targetLen;
          this.readOffset = 0;
        }
      } else if (targetLen !== this.loopLength) {
        this.morphPos = (this.loopStartPos + this.readOffset) % this.ringSize;
        this.morphTotal = Math.min(this.fadeSamples, Math.max(16, Math.floor(targetLen * 0.25)));
        this.morphRemaining = this.morphTotal;
        if (
          targetLen > this.capturedSpan &&
          (this.filledSamples >= this.ringSize || targetLen <= this.filledSamples - this.fadeSamples - 4)
        ) {
          this.capturedSpan = targetLen;
          this.loopStartPos = (this.captureEndPos - targetLen + this.ringSize) % this.ringSize;
        }
        this.loopLength = targetLen;
        this.readOffset = this.readOffset % this.loopLength;
      }
    } else if (this.repeating) {
      if (this.smoothedWet <= 0.0008) {
        this.repeating = false;
        this.releasing = false;
        this.morphRemaining = 0;
      } else {
        this.releasing = true;
      }
    }

    const stepSamples = Math.max(64, Math.round(beatSec * 0.25 * sampleRate));
    const openSamples = Math.round(stepSamples * 0.54);
    const gFade = Math.min(this.fadeSamples, Math.floor(stepSamples * 0.16));

    for (let i = 0; i < frames; i++) {
      const dryL = inL[i];
      const dryR = inR[i];

      if (!this.repeating) {
        this.ringL[this.writePos] = dryL;
        this.ringR[this.writePos] = dryR;
        this.writePos = (this.writePos + 1) % this.ringSize;
        if (this.filledSamples < this.ringSize) this.filledSamples++;
      }

      const rawWet = wetArr.length > 1 ? wetArr[i] : wet0;
      const targetWet = rawWet <= 0 ? 0 : rawWet >= 1 ? 1 : rawWet;
      this.smoothedWet += (targetWet - this.smoothedWet) * this.smoothCoeff;

      let sigL = dryL;
      let sigR = dryR;

      if (this.repeating && this.loopLength > 0) {
        const loopLen = this.loopLength;
        const fade = Math.min(this.fadeSamples, Math.floor(loopLen * 0.25));
        const idx = (this.loopStartPos + this.readOffset) % this.ringSize;
        let wetL = this.ringL[idx];
        let wetR = this.ringR[idx];

        if (fade > 0 && this.readOffset >= loopLen - fade) {
          const tailOffset = this.readOffset - (loopLen - fade);
          const u = tailOffset / fade;
          const preIdx = (this.loopStartPos - fade + tailOffset + this.ringSize) % this.ringSize;
          const wOut = 0.5 * (1 + Math.cos(Math.PI * u));
          const wIn = 1 - wOut;
          wetL = wetL * wOut + this.ringL[preIdx] * wIn;
          wetR = wetR * wOut + this.ringR[preIdx] * wIn;
        }

        if (this.morphRemaining > 0) {
          const mProg = 1 - this.morphRemaining / this.morphTotal;
          const wNew = 0.5 - 0.5 * Math.cos(Math.PI * mProg);
          const wOld = 1 - wNew;
          wetL = this.ringL[this.morphPos] * wOld + wetL * wNew;
          wetR = this.ringR[this.morphPos] * wOld + wetR * wNew;
          this.morphPos = (this.morphPos + 1) % this.ringSize;
          this.morphRemaining--;
        }

        this.readOffset = (this.readOffset + 1) % loopLen;
        if (this.smoothedWet > 0.0005) {
          const w = this.smoothedWet;
          sigL = dryL * (1 - w) + wetL * w;
          sigR = dryR * (1 - w) + wetR * w;
        }
      }

      const rawGate = gateArr.length > 1 ? gateArr[i] : gate0;
      const depth = rawGate <= 0 ? 0 : rawGate >= 1 ? 1 : rawGate;
      let targetGateGain = 1;

      if (depth > 0.0005) {
        if (!this.gateWasActive) {
          this.gateWasActive = true;
          this.gateSamplePos = 0;
        }
        const phase = this.gateSamplePos % stepSamples;
        let openMask = 0;
        if (phase < openSamples) {
          if (gFade > 0 && phase < gFade) {
            openMask = 0.5 - 0.5 * Math.cos(Math.PI * (phase / gFade));
          } else if (gFade > 0 && phase > openSamples - gFade) {
            openMask = 0.5 + 0.5 * Math.cos(Math.PI * ((phase - (openSamples - gFade)) / gFade));
          } else {
            openMask = 1;
          }
        }
        targetGateGain = 1 - depth * (1 - openMask);
        this.gateSamplePos = (this.gateSamplePos + 1) % stepSamples;
      } else {
        this.gateWasActive = false;
      }

      this.smoothedGateGain += (targetGateGain - this.smoothedGateGain) * this.smoothCoeff;
      outL[i] = sigL * this.smoothedGateGain;
      if (outR) outR[i] = sigR * this.smoothedGateGain;
    }

    return true;
  }
}
registerProcessor('${FLOW_DJ_FX_WORKLET_NAME}', GatekeepFlowDjFxProcessor);
`;

const registeredDjFxContexts = new WeakSet<AudioContext>();
const pendingDjFxRegistrations = new WeakMap<AudioContext, Promise<boolean>>();

export function isFlowDjFxWorkletSupported(
  ctx: AudioContext | null | undefined
): ctx is AudioContext {
  return Boolean(
    ctx &&
      typeof AudioWorkletNode !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function' &&
      ctx.audioWorklet &&
      typeof ctx.audioWorklet.addModule === 'function'
  );
}

export function isFlowDjFxWorkletRegistered(
  ctx: AudioContext | null | undefined
): boolean {
  return Boolean(ctx && registeredDjFxContexts.has(ctx));
}

export function preloadFlowDjFxWorklet(
  ctx: AudioContext | null | undefined
): Promise<boolean> {
  if (!isFlowDjFxWorkletSupported(ctx)) return Promise.resolve(false);
  if (registeredDjFxContexts.has(ctx)) return Promise.resolve(true);

  const existing = pendingDjFxRegistrations.get(ctx);
  if (existing) return existing;

  const task = (async () => {
    let blobUrl: string | null = null;
    try {
      const blob = new Blob([FLOW_DJ_FX_WORKLET_CODE], {
        type: 'application/javascript',
      });
      blobUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(blobUrl);
      registeredDjFxContexts.add(ctx);
      return true;
    } catch {
      return false;
    } finally {
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {}
      }
      pendingDjFxRegistrations.delete(ctx);
    }
  })();

  pendingDjFxRegistrations.set(ctx, task);
  return task;
}

function instantiateDjFxNode(ctx: AudioContext): AudioWorkletNode | null {
  try {
    return new AudioWorkletNode(ctx, FLOW_DJ_FX_WORKLET_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
    });
  } catch {
    try {
      return new AudioWorkletNode(ctx, FLOW_DJ_FX_WORKLET_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
      });
    } catch {
      return null;
    }
  }
}

export function createFlowDjFxWorkletNodeSync(
  ctx: AudioContext | null | undefined
): AudioWorkletNode | null {
  if (!isFlowDjFxWorkletSupported(ctx) || !registeredDjFxContexts.has(ctx)) {
    return null;
  }
  return instantiateDjFxNode(ctx);
}

export async function createFlowDjFxWorkletNode(
  ctx: AudioContext | null | undefined
): Promise<AudioWorkletNode | null> {
  const ok = await preloadFlowDjFxWorklet(ctx);
  if (!ok || !ctx) return null;
  return instantiateDjFxNode(ctx);
}

export function setDjFxWorkletParams(
  node: AudioWorkletNode | null | undefined,
  ctx: AudioContext | null | undefined,
  params: DjFxWorkletParams & { rampSec?: number }
): void {
  if (!node || !node.parameters) return;
  const now = ctx && Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
  const rampSec =
    typeof params.rampSec === 'number' && Number.isFinite(params.rampSec)
      ? Math.max(0.003, Math.min(0.05, params.rampSec))
      : 0.008;

  const setParam = (name: string, val: number, immediate = false) => {
    const param = node.parameters.get(name);
    if (!param || !Number.isFinite(val)) return;
    if (immediate) {
      if (typeof param.setValueAtTime === 'function') {
        param.setValueAtTime(val, now);
      } else {
        param.value = val;
      }
      return;
    }
    if (typeof param.setTargetAtTime === 'function') {
      param.setTargetAtTime(val, now, rampSec);
    } else {
      param.value = val;
    }
  };

  setParam('stutterSubdivision', normalizeStutterSubdivision(params.stutterSubdivision), true);
  setParam('stutterBeatSec', normalizeBeatSec(params.stutterBeatSec), true);
  setParam('stutterWet', clampUnit(params.stutterWet ?? 0));
  setParam('tranceGateDepth', clampUnit(params.tranceGateDepth ?? 0));
}

export function resetDjFxWorkletParams(
  node: AudioWorkletNode | null | undefined,
  ctx: AudioContext | null | undefined
): void {
  if (!node || !node.parameters) return;
  const now = ctx && Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
  const resetOne = (name: string, value: number) => {
    const param = node.parameters.get(name);
    if (!param) return;
    if (typeof param.cancelScheduledValues === 'function') {
      param.cancelScheduledValues(now);
    }
    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(value, now);
    } else {
      param.value = value;
    }
  };
  resetOne('stutterSubdivision', 0);
  resetOne('stutterWet', 0);
  resetOne('stutterBeatSec', 0.5);
  resetOne('tranceGateDepth', 0);
}
