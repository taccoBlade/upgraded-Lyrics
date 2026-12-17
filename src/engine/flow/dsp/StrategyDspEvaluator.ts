import type { DjChoreographyStyle, DjFxHints } from '../djMixEngine';
import type { FlowStrategyId } from '../execution/TransitionStateMachine';
import {
  clampRateWithinStretchCap,
  clampUnit,
  computeEqualPowerGainPair,
  dbToLinear,
} from './CrossfadeCurves';

export type DjChoreographyStageName =
  | 'build'
  | 'loop_roll'
  | 'vocal_layer'
  | 'fakeout'
  | 'impact'
  | 'tail';

export interface DeckDspFrame {
  readonly gain: number;
  readonly bassGainDb: number;
  readonly midGainDb: number;
  readonly highGainDb?: number;
  readonly highpassHz: number;
  readonly highpassQ?: number;
  readonly lowpassHz: number;
  readonly lowpassQ?: number;
  readonly echoSend?: number;
  readonly echoDelaySec?: number;
  readonly echoFeedback?: number;
  readonly echoReturnGain?: number;
  readonly pan?: number;
  readonly reverbSend?: number;
  readonly reverbReturnGain?: number;
  readonly echoFilterHz?: number;
  readonly freezeEcho?: boolean;
  readonly vocalIsolate?: number;
  readonly midCarve?: number;
  readonly stutterSubdivision?: number;
  readonly stutterWet?: number;
  readonly stutterBeatSec?: number;
  readonly tranceGateDepth?: number;
  readonly drive?: number;
  readonly paramRampSec?: number;
}

export interface StrategyDspEvaluation {
  readonly strategy: FlowStrategyId;
  readonly progress: number;
  readonly impactProgress: number;
  readonly outgoing: DeckDspFrame;
  readonly incoming: DeckDspFrame;
  readonly rateIncoming: number;
  readonly headroomScale: number;
  readonly headroomDbApplied: number;
  readonly stageName?: DjChoreographyStageName;
  readonly outgoingTapeRate?: number;
}

export interface StrategyDspOptions {
  readonly initialRateIncoming?: number;
  readonly headroomDb?: number;
  readonly outgoingBpm?: number;
  readonly durationMs?: number;
  readonly beatOffsetMs?: number;
  readonly choreographyStyle?: DjChoreographyStyle;
  readonly fxHints?: DjFxHints;
  readonly incomingHoldMs?: number;
  readonly setupDurationMs?: number;
  readonly vocalProtected?: boolean;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clampUnit(t);
}

function logLerp(a: number, b: number, t: number): number {
  const safeA = Math.max(1e-3, a);
  const safeB = Math.max(1e-3, b);
  return safeA * Math.pow(safeB / safeA, clampUnit(t));
}

function ease(x: number): number {
  const t = clampUnit(x);
  return t * t * (3 - 2 * t);
}

// Keep frame quantization numeric. Formatting every control as a string and
// parsing it back creates garbage on the audio automation path.
function quantize(value: number, scale: number): number {
  return Math.round(value * scale) / scale;
}

function resolveTiming(strategy: FlowStrategyId, options: StrategyDspOptions) {
  const bpm = Math.max(60, Math.min(195, options.outgoingBpm || 116));
  const beatMs = 60_000 / bpm;
  const beats = Number.isFinite(options.durationMs) ? Math.max(0, options.durationMs!) / beatMs : 0;
  const timed = beats >= 4;
  // A late start can make beatOffsetMs negative. Only its phase matters here.
  const offset = Number.isFinite(options.beatOffsetMs) ? (options.beatOffsetMs! % beatMs) / beatMs : 0;
  let target = 0.5;
  if (strategy === 'drop_handover') target = timed ? 0.7 : 0.72;
  if (strategy === 'stutter_drop') target = 0.72;
  if (strategy === 'breakdown_lift') target = 0.625;
  const impactProgress = timed ? (offset + Math.round(beats * target - offset)) / beats : target;
  return { beatMs, beats, timed, impactProgress };
}

/** Position of the scheduled handoff on the normalized media timeline, shared with visual themes. */
export function getStrategyImpactProgress(strategy: FlowStrategyId, options: StrategyDspOptions = {}): number {
  return resolveTiming(strategy, options).impactProgress;
}

/**
 * Computes time-slewed playback rate from `initialRate` back toward `1.0x` over the
 * second half of the overlap, strictly bounded within +-4%.
 */
export function computeSlewedTransitionRate(initialRate: number, progress: number): number {
  const safeInitial = clampRateWithinStretchCap(initialRate, 4.0);
  if (Math.abs(safeInitial - 1) <= 0.001) return 1;
  const t = clampUnit(progress);
  const blend = t <= 0.5 ? 0 : Math.min(1, (t - 0.5) * 2);
  return quantize(safeInitial + (1 - safeInitial) * blend, 10_000);
}

function computeStutterSubdivision(uRoll: number): number {
  if (uRoll < 0.22) return 2;
  if (uRoll < 0.44) return 1;
  if (uRoll < 0.66) return 0.5;
  if (uRoll < 0.84) return 0.25;
  return 0.125;
}

function computeVinylBrakeRate(
  t: number,
  beat: number,
  timed: boolean,
  impactProgress: number
): number {
  if (timed) {
    if (beat < -0.95 || beat > 0.24) return 1;
    if (beat <= -0.04) {
      const u = clampUnit((beat + 0.95) / 0.91);
      return quantize(lerp(0.92, 0.28, ease(u)), 10_000);
    }
    if (beat <= 0.08) return 0.28;
    const recover = ease((beat - 0.08) / 0.16);
    return quantize(lerp(0.28, 1, recover), 10_000);
  }
  const brakeStart = Math.max(0.18, impactProgress - 0.18);
  const brakePeak = Math.max(brakeStart + 0.05, impactProgress - 0.01);
  const releaseEnd = Math.min(0.94, impactProgress + 0.12);
  if (t < brakeStart || t > releaseEnd) return 1;
  if (t <= brakePeak) {
    const u = clampUnit((t - brakeStart) / Math.max(1e-4, brakePeak - brakeStart));
    return quantize(lerp(0.92, 0.28, ease(u)), 10_000);
  }
  if (t <= impactProgress + 0.04) return 0.28;
  const recover = ease((t - (impactProgress + 0.04)) / Math.max(1e-4, releaseEnd - (impactProgress + 0.04)));
  return quantize(lerp(0.28, 1, recover), 10_000);
}

/**
 * Evaluates real-time dual-deck Web Audio DSP parameters across all GATEKEEP FLOW strategies.
 * Applies smooth midpoint headroom scaling (`0 -> headroomDb -> 0`) so single-track loudness is unaltered
 * before/after handover while preventing summed overlap peaks.
 */
export function evaluateStrategyDspFrame(
  strategy: FlowStrategyId,
  progress: number,
  options: StrategyDspOptions = {}
): StrategyDspEvaluation {
  const t = clampUnit(progress);
  const { beatMs, beats, timed, impactProgress } = resolveTiming(strategy, options);
  const beatSec = beatMs / 1000;
  const impact = impactProgress * beats;
  const beat = t * beats - impact;
  const style = options.choreographyStyle;
  const hints = options.fxHints;
  // Center the equal-power takeover on the same transient that triggers the visual.
  const blend = t < impactProgress ? 0.5 * t / impactProgress : 0.5 + 0.5 * (t - impactProgress) / (1 - impactProgress);
  // Ease the edges of a plain two-deck blend so a new texture comes in
  // gradually, with the same equal-power balance at the handoff beat.
  const eq = computeEqualPowerGainPair(strategy === 'continuity' ? ease(blend) : blend);
  const headroomDb = Number.isFinite(options.headroomDb) ? Math.max(-6, Math.min(0, options.headroomDb!)) : -1.5;
  const headroomDbApplied = quantize(headroomDb * Math.sin(Math.PI * t), 1000);
  const headroomScale = dbToLinear(headroomDbApplied);
  const rateIncoming = computeSlewedTransitionRate(options.initialRateIncoming ?? 1, t);
  // Dub repeats land a full beat later, stutter captures land on the eighth, dotted-eighth throws clear the downbeat.
  const echoDelaySec = quantize(
    beatSec * (strategy === 'dub_bridge' ? 1 : strategy === 'stutter_drop' ? 0.5 : 0.75), 10_000
  );
  const stutterBeatSec = quantize(Math.max(0.2, Math.min(2.0, beatSec)), 10_000);
  const edgeFadeIn = ease(t * 6);
  const edgeFadeOut = 1 - ease((t - 0.88) / 0.12);

  let outGain = eq.outgoingGain;
  let inGain = eq.incomingGain;
  let outBass = 0;
  let inBass = 0;
  let outMid = 0;
  let inMid = 0;
  let outHigh = 0;
  let inHigh = 0;
  let outHpf = 20;
  let inHpf = 20;
  let outHpfQ = 0.707;
  let inHpfQ = 0.707;
  let outLpf = 22_000;
  let inLpf = 22_000;
  let outLpfQ = 0.707;
  let inLpfQ = 0.707;
  let outEchoSend = 0;
  let outEchoFeedback = 0.42;
  let echoReturnGain = 0;
  let outEchoFilterHz = 1850;
  let outFreezeEcho = false;
  let outReverbSend = 0;
  let reverbReturnGain = 0;
  let outVocalIsolate = 0;
  let inVocalIsolate = 0;
  let outMidCarve = 0;
  let inMidCarve = 0;
  let outStutterSubdivision = 0;
  let outStutterWet = 0;
  let outTranceGateDepth = 0;
  let outDrive = 0;
  let inDrive = 0;
  let outParamRampSec = 0.02;
  let inParamRampSec = 0.02;
  let outgoingTapeRate = 1;
  let stageName: DjChoreographyStageName =
    t > impactProgress + 0.06 ? 'tail' : Math.abs(t - impactProgress) <= 0.06 ? 'impact' : 'build';
  let outPan = 0;
  let inPan = 0;
  const stereoDrift = Math.sin(Math.PI * blend);

  switch (strategy) {
    case 'energy_reset': {
      // Gentle breathing dip around midpoint clears harmonic/rhythmic conflict without EQ coloring
      const dip = 1 - 0.38 * Math.sin(Math.PI * blend);
      outGain *= dip;
      inGain *= dip;
      break;
    }

    case 'continuity':
    case 'harmonic_bridge': {
      if (timed && strategy === 'harmonic_bridge') {
        // Carry both chord voicings while the low end changes hands over two beats.
        const bass = ease((beat + 1) / 2);
        outBass = -12 * bass;
        inBass = -12 * (1 - bass);
        outHpf = lerp(20, 105, bass);
        inHpf = lerp(105, 20, bass);
        outLpf = lerp(22_000, 7600, ease(2 * blend - 1));
        inLpf = lerp(7600, 22_000, ease(2 * blend));
        outHigh = -3.5 * ease(blend);
        inHigh = -3 * (1 - ease(blend));
        outPan = 0.08 * stereoDrift;
        inPan = -0.08 * stereoDrift;
        outDrive = 0.32 * stereoDrift;
        inDrive = 0.3 * (1 - bass) * edgeFadeIn;
        if (Math.abs(beat) <= 0.5) {
          outParamRampSec = 0.004;
          inParamRampSec = 0.004;
        }
        break;
      }
      const overlap = Math.sin(Math.PI * blend);
      const bassDip = strategy === 'harmonic_bridge' ? -2.8 : -1.8;
      outBass = bassDip * overlap;
      inBass = bassDip * overlap;
      if (strategy === 'harmonic_bridge') {
        outHigh = -3 * ease(blend);
        inHigh = -2.5 * (1 - ease(blend));
        outPan = 0.07 * stereoDrift;
        inPan = -0.07 * stereoDrift;
        outDrive = 0.28 * overlap;
      }
      break;
    }

    case 'velvet_blend': {
      // A slow, symmetric exchange of warmth for exposed voices and acoustic arrangements.
      const weave = ease(blend);
      const pair = computeEqualPowerGainPair(weave);
      outGain = pair.outgoingGain;
      inGain = pair.incomingGain;
      outBass = -3 * weave;
      inBass = -3 * (1 - weave);
      outMid = -1.5 * weave;
      inMid = -1.5 * (1 - weave);
      outHigh = -2.2 * weave;
      inHigh = -2.2 * (1 - weave);
      outLpf = logLerp(22_000, 9500, weave);
      inLpf = logLerp(9500, 22_000, weave);
      outPan = 0.08 * stereoDrift;
      inPan = -0.08 * stereoDrift;
      outDrive = 0.28 * stereoDrift;
      inDrive = 0.24 * (1 - weave) * edgeFadeIn;
      if (style === 'stem_vocal_relay' || hints?.vocalIsolate) {
        const vocalSwap = ease((blend - 0.35) / 0.35);
        outVocalIsolate = 0.72 * edgeFadeIn * (1 - vocalSwap);
        inMidCarve = 0.72 * edgeFadeIn * (1 - vocalSwap);
        if (t > 0.08 && t < impactProgress - 0.05) stageName = 'vocal_layer';
      }
      if (hints?.reverbWash) {
        outReverbSend = 0.16 * stereoDrift * edgeFadeOut;
        reverbReturnGain = 0.55 * edgeFadeIn * edgeFadeOut;
      }
      if (Math.abs(blend - 0.5) <= 0.08) {
        outParamRampSec = 0.004;
        inParamRampSec = 0.004;
      }
      break;
    }

    case 'dub_bridge': {
      // Trade bass on the kick. Two short offbeat sends, one beat apart, leave the dry groove intact.
      const swap = timed ? ease(beat + 0.5) : ease(blend);
      outBass = -15 * swap;
      inBass = -15 * (1 - swap);
      outMid = -3 * swap;
      inMid = -2 * (1 - swap);
      outHigh = -3.5 * swap;
      inHigh = -2.5 * (1 - swap);
      outHpf = logLerp(20, 185, swap);
      inHpf = logLerp(185, 20, swap);
      outLpf = logLerp(22_000, 3600, ease(blend * 1.5));
      inLpf = logLerp(5000, 22_000, ease(blend * 1.5));
      outPan = 0.09 * stereoDrift;
      inPan = -0.09 * stereoDrift;
      outDrive = 0.58 * stereoDrift;
      inDrive = 0.44 * (1 - swap) * edgeFadeIn;
      outEchoFilterHz = Math.round(logLerp(3900, 820, ease(blend)));
      outFreezeEcho = timed ? beat >= 0.18 && t < 0.86 : t >= 0.58 && t < 0.86;
      outEchoFeedback = outFreezeEcho ? 0.87 : 0.44;
      outReverbSend = 0.34 * Math.sin(Math.PI * t) * edgeFadeOut;
      reverbReturnGain = 0.74 * edgeFadeIn * edgeFadeOut;
      if (timed) {
        const first = ease(1 - Math.abs(beat + 1.5) / 0.35);
        const second = ease(1 - Math.abs(beat + 0.5) / 0.35);
        outEchoSend = 0.24 * first * ease(blend * 4) + 0.4 * second;
        echoReturnGain = edgeFadeIn * (1 - ease((t - 0.85) / 0.15)) * lerp(1, 0.68, ease((beat - 0.3) / 0.6));
        if (Math.abs(beat) <= 0.45) {
          outParamRampSec = 0.004;
          inParamRampSec = 0.004;
        }
      } else {
        outEchoSend = 0.34 * Math.sin(Math.PI * t) * (1 - ease((t - 0.65) / 0.35));
        echoReturnGain = edgeFadeIn * (1 - ease((t - 0.85) / 0.15));
        if (Math.abs(blend - 0.5) <= 0.08) {
          outParamRampSec = 0.004;
          inParamRampSec = 0.004;
        }
      }
      break;
    }

    case 'breakdown_lift': {
      // Narrow the outgoing spectrum with resonant tension & reverb swell, fakeout breath, then slam full spectrum.
      const rise = timed ? ease(1 + beat / Math.min(4, impact)) : ease(blend * 2);
      const open = timed ? ease(beat + 0.5) : ease((blend - 0.25) * 2);
      const pair = computeEqualPowerGainPair(0.45 * blend + 0.55 * open);
      const endRelease = 1 - ease((t - 0.88) / 0.12);
      const fakeoutBreath = timed
        ? ease((beat + 0.34) / 0.10) * (1 - ease((beat + 0.08) / 0.06))
        : ease((t - 0.55) / 0.03) * (1 - ease((t - 0.60) / 0.02));
      outGain = pair.outgoingGain * (1 - 0.34 * fakeoutBreath);
      inGain = pair.incomingGain;
      outBass = -10 * rise;
      outHigh = -3.5 * rise;
      outHpf = lerp(20, 165, rise);
      outHpfQ = 0.707 + 1.85 * rise * endRelease;
      outLpf = 22_000 * Math.pow(0.18, rise);
      inBass = -16 * (1 - open);
      inHpf = lerp(190, 20, open);
      inLpf = 22_000 * Math.pow(0.1, 1 - open);
      inLpfQ = 0.707 + 1.65 * (1 - open) * ease(t * 4);
      outDrive = 0.74 * rise * endRelease;
      inDrive = 0.58 * (1 - open) * ease(t * 4);
      // Keep echoReturnGain strictly 0 (dry echo contract in f111) while driving lush reverb tension swell.
      outReverbSend = 0.44 * rise * endRelease * edgeFadeIn;
      reverbReturnGain = 0.84 * edgeFadeIn * endRelease;
      outPan = 0.07 * stereoDrift;
      inPan = -0.07 * stereoDrift;
      if (timed ? Math.abs(beat) <= 0.4 : Math.abs(t - impactProgress) <= 0.08) {
        outParamRampSec = 0.004;
        inParamRampSec = 0.004;
      }
      stageName =
        (timed ? beat > 0.35 : t > impactProgress + 0.08)
          ? 'tail'
          : (timed ? Math.abs(beat) <= 0.25 : Math.abs(t - impactProgress) <= 0.06)
            ? 'impact'
            : fakeoutBreath > 0.15
              ? 'fakeout'
              : 'build';
      break;
    }

    case 'filter_echo_wash': {
      // Resonant sweep + sweepable echo LPF (4200Hz -> 750Hz) + freezeEcho & stereo reverb wash tail.
      const wash = ease(blend);
      const open = ease(Math.min(1, blend * 1.25));
      const pair = computeEqualPowerGainPair(0.35 * blend + 0.65 * wash);
      const dryCutTail = 1 - ease((blend - 0.54) / 0.22);
      outGain = pair.outgoingGain * dryCutTail;
      inGain = pair.incomingGain;
      outHpf = logLerp(20, 760, open);
      outHpfQ = 0.707 + 1.8 * stereoDrift;
      outLpf = logLerp(22_000, 1950, ease(Math.min(1, blend * 1.15)));
      outLpfQ = 0.707 + 1.45 * stereoDrift;
      outDrive = 0.66 * stereoDrift;
      inDrive = 0.48 * (1 - open) * edgeFadeIn;
      outBass = -14 * wash;
      outHigh = -6 * wash;
      inLpf = logLerp(1950, 22_000, open);
      inLpfQ = 0.707 + 1.25 * (1 - open) * ease(t * 4);
      inHpf = logLerp(185, 20, open);
      inBass = -14 * (1 - open);
      inHigh = -4 * (1 - wash);
      const pickup = beats >= 12 ? 0.3 * ease(1 - Math.abs(beat + 2.35) / 0.55) : 0;
      outEchoSend = timed
        ? (pickup + 0.52 * ease(1 - Math.abs(beat + 0.85) / 0.9)) * ease(blend * 4) * (1 - ease((t - 0.88) / 0.12))
        : 0.48 * Math.sin(Math.PI * t);
      outEchoFilterHz = Math.round(logLerp(4200, 750, wash));
      outFreezeEcho = blend >= 0.56 && t < 0.88;
      outEchoFeedback = outFreezeEcho ? 0.89 : 0.48;
      echoReturnGain = edgeFadeIn * (1 - ease((t - 0.84) / 0.16)) * lerp(1, 0.72, ease((blend - 0.45) / 0.25));
      outReverbSend = 0.48 * Math.sin(Math.PI * t) * edgeFadeOut;
      reverbReturnGain = 0.92 * edgeFadeIn * edgeFadeOut;
      outPan = 0.10 * stereoDrift;
      inPan = -0.10 * stereoDrift;
      if (blend >= 0.48 && blend <= 0.78) {
        outParamRampSec = 0.005;
      }
      stageName = blend >= 0.60 ? 'tail' : Math.abs(blend - 0.5) <= 0.08 ? 'impact' : 'build';
      break;
    }

    case 'percussive_handoff': {
      // Punchy front-loaded attack with short low-shelf tuck + subtle tail echo / optional vinyl brake
      const isVinylBrake = style === 'vinyl_brake' || Boolean(hints?.vinylBrake);
      inGain = Math.pow(t, 0.72);
      outGain = Math.sqrt(Math.max(0, 1 - inGain * inGain));
      outBass = -14 * Math.max(0, (t - 0.25) / 0.75);
      inBass = -10 * Math.max(0, 1 - t / 0.3);
      outHigh = -4 * ease(t);
      outDrive = 0.52 * Math.sin(Math.PI * t);
      outEchoSend = t >= 0.25 && t <= 0.75 ? 0.24 * Math.sin(((t - 0.25) / 0.5) * Math.PI) : 0;
      echoReturnGain = edgeFadeIn * (1 - ease((t - 0.85) / 0.15));
      outReverbSend = 0.22 * Math.sin(Math.PI * t) * edgeFadeOut;
      reverbReturnGain = 0.62 * edgeFadeIn * edgeFadeOut;
      if (isVinylBrake) {
        outgoingTapeRate = computeVinylBrakeRate(t, beat, timed, impactProgress);
      }
      if (Math.abs(t - impactProgress) <= 0.14) {
        outParamRampSec = 0.004;
        inParamRampSec = 0.004;
      }
      if (isVinylBrake && outgoingTapeRate < 0.98) {
        stageName = 'fakeout';
      }
      break;
    }

    case 'echo_out': {
      const isVinylBrake = style === 'vinyl_brake' || Boolean(hints?.vinylBrake);
      outEchoFilterHz = Math.round(logLerp(4200, 750, ease(blend)));
      outReverbSend = 0.42 * Math.sin(Math.PI * t) * edgeFadeOut;
      reverbReturnGain = 0.88 * edgeFadeIn * edgeFadeOut;
      outDrive = 0.52 * stereoDrift;
      if (isVinylBrake) {
        outgoingTapeRate = computeVinylBrakeRate(t, beat, timed, impactProgress);
      }
      if (timed) {
        // Capture the last beat only, freeze echo + reverb tail over Beat 1 while outgoing dry cuts sharply.
        const pass = ease((beat + 0.75) / 1.5);
        const pair = computeEqualPowerGainPair(0.22 * blend + 0.78 * pass);
        const sharpCut = 1 - ease((beat - 0.15) / 0.45);
        outGain = pair.outgoingGain * sharpCut;
        inGain = pair.incomingGain;
        outEchoSend = 0.49 * ease(1 - Math.abs(beat + 1) / 0.5);
        outFreezeEcho = beat >= 0.18 && t < 0.88;
        outEchoFeedback = outFreezeEcho ? 0.88 : 0.32;
        echoReturnGain = edgeFadeIn * (1 - ease((t - 0.85) / 0.15)) * lerp(1, 0.65, ease(beat / 0.4));
        outHpf = lerp(20, 270, ease((beat + 1.5) / 1.8));
        outBass = -16 * pass;
        outHigh = -4 * pass;
        inBass = -12 * (1 - pass);
        inHpf = lerp(140, 20, pass);
        if (Math.abs(beat) <= 0.65) outParamRampSec = 0.005;
        stageName =
          isVinylBrake && outgoingTapeRate < 0.98
            ? 'fakeout'
            : beat > 0.35
              ? 'tail'
              : Math.abs(beat) <= 0.18
                ? 'impact'
                : 'build';
        break;
      }
      // Pro open-format Echo-Out: warm outgoing delay throws across phrase cut while Track B drops cleanly on Beat 1
      outGain = t < 0.38 ? 1 - t * 0.25 : t < 0.62 ? 0.905 * (1 - (t - 0.38) / 0.24) : 0;
      inGain = t < 0.36 ? 0.14 * (t / 0.36) : Math.min(1, 0.14 + Math.pow((t - 0.36) / 0.36, 0.75) * 0.86);
      outHpf = Math.round(20 + clampUnit(t * 1.4) * 280);
      outBass = -16 * clampUnit((t - 0.25) * 2.2);
      outHigh = -4 * clampUnit(t * 1.5);
      inBass = -12 * Math.max(0, 1 - (t - 0.36) / 0.22);
      outEchoSend = t < 0.52 ? (t / 0.52) * 0.56 : Math.max(0, 0.56 * (1 - (t - 0.52) / 0.32));
      outFreezeEcho = t >= 0.56 && t < 0.88;
      outEchoFeedback = outFreezeEcho ? 0.88 : 0.44;
      echoReturnGain = edgeFadeIn * (1 - ease((t - 0.85) / 0.15)) * lerp(1, 0.68, ease((t - 0.45) / 0.2));
      if (t >= 0.38 && t <= 0.72) outParamRampSec = 0.005;
      stageName =
        isVinylBrake && outgoingTapeRate < 0.98
          ? 'fakeout'
          : t > 0.62
            ? 'tail'
            : Math.abs(t - 0.5) <= 0.08
              ? 'impact'
              : 'build';
      break;
    }

    case 'bass_exchange': {
      // Hold incoming low end high-passed until beat midpoint, then cleanly swap low frequencies & tame treble clash
      const swap = timed ? ease((beat + 1) / 2) : (t < 0.46 ? 0 : t > 0.56 ? 1 : (t - 0.46) / 0.1);
      outBass = lerp(0, -18, swap);
      inBass = lerp(-16, 0, swap);
      outHpf = lerp(20, 210, timed ? swap : Math.max(0, (t - 0.46) / 0.54));
      inHpf = lerp(220, 20, Math.min(1, swap * 1.15));
      outHigh = -5.5 * ease(blend);
      inHigh = -4.5 * (1 - ease(blend));
      outDrive = 0.48 * stereoDrift;
      inDrive = 0.44 * (1 - swap) * edgeFadeIn;
      if (hints?.midCarve || options.vocalProtected) {
        inMidCarve = 0.45 * stereoDrift * (1 - swap);
      }
      if (timed ? Math.abs(beat) <= 0.5 : t >= 0.44 && t <= 0.58) {
        outParamRampSec = 0.004;
        inParamRampSec = 0.004;
      }
      break;
    }

    case 'sidechain_pulse': {
      // Beat-synced kick pocket pump eases outgoing low-mids & gain cleanly on every kick as incoming arrives
      const swap = timed ? ease((beat + 1) / 2) : ease(blend);
      const env = (Math.sin(Math.PI * t) ** 1.2) * (0.35 + 0.65 * ease(blend * 2));
      const kickDuck = Math.pow(
        timed ? 0.5 + 0.5 * Math.cos(2 * Math.PI * beat) : 0.5 + 0.5 * Math.cos(4 * Math.PI * t),
        2.0
      );
      outGain *= 1 - 0.24 * env * kickDuck;
      outBass = -14 * swap - 4.5 * env * kickDuck;
      inBass = -14 * (1 - swap);
      outMid = -2.8 * env * kickDuck;
      outHigh = -5 * ease(blend);
      inHigh = -4 * (1 - ease(blend));
      outHpf = lerp(20, 155, swap);
      inHpf = lerp(155, 20, swap);
      outDrive = 0.34 * env;
      if (timed ? Math.abs(beat) <= 0.45 : Math.abs(t - 0.5) <= 0.08) {
        outParamRampSec = 0.004;
        inParamRampSec = 0.004;
      }
      break;
    }

    case 'rhythm_lock':
    case 'half_double_time': {
      // Tight rhythmic handoff with balanced bass handover, resonant tension, and crisp 4ms downbeat swap
      const swap = timed ? ease((beat + 1) / 2) : (t < 0.42 ? 0 : t > 0.62 ? 1 : (t - 0.42) / 0.2);
      outBass = lerp(0, -14, swap);
      inBass = lerp(-12, 0, swap);
      outHpf = lerp(20, 145, timed ? swap : t);
      inHpf = lerp(140, 20, swap);
      outHigh = -4.5 * ease(blend);
      inHigh = -3.5 * (1 - ease(blend));
      outDrive = (strategy === 'half_double_time' ? 0.46 : 0.38) * stereoDrift;
      inDrive = 0.36 * (1 - swap) * edgeFadeIn;
      if (strategy === 'half_double_time') {
        outLpf = Math.round(logLerp(22_000, 5600, ease(blend * 1.4)));
        inLpf = Math.round(logLerp(4200, 22_000, ease(blend * 1.4)));
        outMid = -2.2 * swap;
        inMid = -2.0 * (1 - swap);
      }
      if (hints?.midCarve || options.vocalProtected) {
        inMidCarve = 0.45 * stereoDrift * (1 - swap);
      }
      if (timed ? Math.abs(beat) <= 0.5 : t >= 0.42 && t <= 0.62) {
        outParamRampSec = 0.004;
        inParamRampSec = 0.004;
      }
      break;
    }

    case 'vocal_relay': {
      if (timed) {
        // Stem-style vocal mashup: isolate outgoing acapella over mid-carved incoming drums, then phrase-swap.
        const voice = ease(beat + 0.5);
        const bed = ease(blend);
        outMid = -7 * voice;
        inMid = -6 * (1 - voice);
        outBass = -6 * bed;
        inBass = -6 * (1 - bed);
        outHigh = -2.5 * voice;
        inHigh = -2 * (1 - voice);
        outPan = 0.09 * stereoDrift;
        inPan = -0.09 * stereoDrift;
        outVocalIsolate = 0.86 * edgeFadeIn * (1 - voice);
        inMidCarve = 0.82 * edgeFadeIn * (1 - voice);
        outMidCarve = 0.72 * voice * edgeFadeOut;
        if (Math.abs(beat) <= 0.5) {
          outParamRampSec = 0.005;
          inParamRampSec = 0.005;
        }
        stageName = beat > 0.35 ? 'tail' : Math.abs(beat) <= 0.35 ? 'impact' : outVocalIsolate > 0.15 ? 'vocal_layer' : 'build';
        break;
      }
      // Bow outgoing vocal band proactively while isolating outgoing vocal phrase over carved incoming mids
      const pre = ease(t / 0.55);
      const swap = ease((t - 0.42) / 0.24);
      outMid = -6.0 * Math.min(1, t * 1.65);
      inMid = -3.5 * Math.max(0, 1 - t * 1.8);
      outBass = -6.0 * t;
      inBass = -4.0 * (1 - t);
      outHigh = -2.5 * t;
      inHigh = -2.0 * (1 - t);
      outPan = 0.08 * stereoDrift;
      inPan = -0.08 * stereoDrift;
      outVocalIsolate = 0.84 * pre * (1 - swap);
      inMidCarve = 0.80 * pre * (1 - swap);
      outMidCarve = 0.70 * swap * edgeFadeOut;
      if (Math.abs(t - impactProgress) <= 0.12) {
        outParamRampSec = 0.005;
        inParamRampSec = 0.005;
      }
      stageName = t > impactProgress + 0.08 ? 'tail' : Math.abs(t - impactProgress) <= 0.08 ? 'impact' : outVocalIsolate > 0.15 ? 'vocal_layer' : 'build';
      break;
    }

    case 'stutter_drop': {
      if (timed) {
        // Multi-stage buildup -> accelerating loop halving (2->1->0.5->0.25->0.125) + resonant HPF -> fakeout breath -> Beat 1 drop + wash tail.
        const build = ease(1 + beat / Math.min(4, impact));
        const hit = ease((beat + 0.15) / 0.20);
        const tail = ease(beat / Math.max(0.25, beats - impact));
        const endDecay = 1 - ease((t - 0.88) / 0.12);
        const rollSpan = Math.min(4.0, impact * 0.72);
        const rollEnd = style === 'fakeout_drop' ? -0.48 : -0.35;
        const rollWindow = ease((beat + rollSpan) / 0.35) * (1 - ease((beat - rollEnd) / 0.10));
        const breathDip = ease((beat - rollEnd) / 0.10) * (1 - ease((beat + 0.06) / 0.05));
        const gateFreq = beat < -1 ? 2 : 4;
        const gate = Math.sin(Math.PI * beat * gateFreq) ** 2;

        if (rollWindow > 0.02) {
          const uRoll = clampUnit((beat + rollSpan) / Math.max(0.25, rollSpan + rollEnd));
          outStutterSubdivision = computeStutterSubdivision(uRoll);
          outStutterWet = 0.88 * rollWindow * (1 - hit);
        }
        outDrive = 0.62 * build * (1 - tail) + 0.23 * rollWindow * (1 - hit);
        outGain = (1 - 0.14 * build) * (1 - 0.56 * gate * rollWindow) * (1 - 0.55 * breathDip) * (1 - 0.72 * hit) * (1 - tail);
        outHpf = 20 + 520 * build + 560 * tail;
        outHpfQ = 0.707 + 2.15 * build * (1 - tail);
        outBass = -18 * hit;
        outHigh = -4 * hit;
        outEchoSend = 0.50 * rollWindow * (1 - hit);
        outEchoFilterHz = Math.round(logLerp(3800, 820, ease((beat + 2) / Math.max(2, beats - impact + 2))));
        outFreezeEcho = beat >= -0.05 && t < 0.90;
        outEchoFeedback = outFreezeEcho ? 0.88 : 0.36;
        echoReturnGain = edgeFadeIn * endDecay * lerp(1, 0.72, hit);
        outReverbSend = (0.28 * build * (1 - hit) + 0.44 * hit) * endDecay * edgeFadeIn;
        reverbReturnGain = 0.82 * edgeFadeIn * endDecay;
        inGain = lerp(0.32 * build, 1, hit);
        inHpf = lerp(240, 20, hit);
        inBass = lerp(-18, 0, hit);
        inHigh = -3 * (1 - hit);
        inLpf = lerp(2800, 22_000, ease(beat + 0.8));
        if (rollWindow > 0.05 || (beat >= -0.35 && beat <= 0.35)) {
          outParamRampSec = 0.004;
        }
        if (beat >= -0.25 && beat <= 0.4) {
          inParamRampSec = 0.004;
        }
        stageName =
          beat > 0.35
            ? 'tail'
            : beat >= -0.04
              ? 'impact'
              : breathDip > 0.15 || (beat >= rollEnd && beat < -0.04)
                ? 'fakeout'
                : outStutterWet > 0.08
                  ? 'loop_roll'
                  : 'build';
        break;
      }
      if (t < 0.72) {
        const u = t / 0.72;
        if (u >= 0.25 && u < 0.90) {
          outStutterSubdivision = computeStutterSubdivision((u - 0.25) / 0.65);
          outStutterWet = 0.85 * Math.sin(((u - 0.25) / 0.65) * Math.PI);
        }
        outDrive = 0.72 * u;
        outHpf = Math.round(20 + Math.pow(u, 1.8) * 420);
        outHpfQ = 0.707 + 1.8 * u;
        outGain = Math.cos((u * Math.PI) / 4);
        inGain = Math.sin((u * Math.PI) / 4) * 0.38;
        inBass = -16;
        inHigh = -3;
        inHpf = 240;
        outEchoSend = u > 0.35 ? ((u - 0.35) / 0.65) * 0.42 : 0;
        outEchoFilterHz = Math.round(logLerp(3600, 1400, u));
        outEchoFeedback = 0.34;
        echoReturnGain = edgeFadeIn;
        outReverbSend = 0.34 * u * edgeFadeIn;
        reverbReturnGain = 0.78 * edgeFadeIn;
        if (u >= 0.5) outParamRampSec = 0.004;
        stageName = u >= 0.88 ? 'fakeout' : outStutterWet > 0.08 ? 'loop_roll' : 'build';
      } else {
        const u = (t - 0.72) / 0.28;
        outDrive = 0.72 * (1 - u);
        outHpf = 440 + u * 480;
        outHpfQ = 0.707 + 1.8 * (1 - u);
        outGain = Math.SQRT1_2 * (1 - u);
        outHigh = -4 * u;
        inGain = lerp(0.38 * Math.SQRT1_2, 1, Math.min(1, u * 1.6));
        inBass = lerp(-16, 0, Math.min(1, u * 2.2));
        inHigh = -3 * Math.max(0, 1 - u * 2.2);
        inHpf = lerp(240, 20, Math.min(1, u * 2.2));
        outEchoSend = Math.max(0, 0.42 * (1 - u * 1.8));
        outEchoFilterHz = Math.round(logLerp(1400, 820, u));
        outFreezeEcho = t < 0.90;
        outEchoFeedback = outFreezeEcho ? 0.88 : 0.34;
        echoReturnGain = 1 - ease((u - 0.45) / 0.55);
        outReverbSend = 0.34 * (1 - u);
        reverbReturnGain = 0.78 * (1 - ease((u - 0.45) / 0.55));
        outParamRampSec = 0.004;
        if (u <= 0.65) inParamRampSec = 0.004;
        stageName = u > 0.3 ? 'tail' : 'impact';
      }
      break;
    }

    case 'drop_handover': {
      const isVinylBrake = style === 'vinyl_brake' || Boolean(hints?.vinylBrake);
      const isFakeout = style === 'fakeout_drop';
      if (isVinylBrake) {
        outgoingTapeRate = computeVinylBrakeRate(t, beat, timed, impactProgress);
      }
      if (timed) {
        // Tension filter lift / trance gate / optional vinyl brake spin-down -> beat-1 drop punch.
        const build = ease(1 + beat / Math.min(4, impact));
        const hit = ease((beat + 0.13) / 0.24);
        const tail = ease(beat / Math.max(0.25, beats - impact));
        const endDecay = 1 - ease((t - 0.88) / 0.12);
        const fakeoutBreath = isFakeout ? ease((beat + 0.34) / 0.10) * (1 - ease((beat + 0.08) / 0.06)) : 0;
        outHpf = 20 + 460 * build + 440 * tail;
        outHpfQ = 0.707 + 1.55 * build * (1 - tail);
        outDrive = 0.65 * build * (1 - tail);
        outGain = (1 - 0.18 * build) * (1 - 0.45 * fakeoutBreath) * (1 - 0.7 * hit) * (1 - tail);
        inGain = lerp(0.36 * build * (isFakeout ? 0.35 : 1), 1, hit);
        inHpf = lerp(240, 20, hit);
        inBass = lerp(-18, 0, hit);
        inLpf = lerp(2400, 22_000, ease(beat + 1));
        outEchoSend = 0.42 * build * (1 - hit);
        outEchoFilterHz = Math.round(logLerp(3600, 950, ease(blend)));
        echoReturnGain = edgeFadeIn * endDecay * lerp(1, 0.72, hit);
        outReverbSend = (isFakeout ? 0.46 : 0.24) * build * endDecay * edgeFadeIn;
        reverbReturnGain = (isFakeout ? 0.84 : 0.64) * edgeFadeIn * endDecay;
        if (!isVinylBrake && !isFakeout && beat >= -Math.min(2.5, impact * 0.6) && beat < -0.15) {
          outTranceGateDepth = 0.62 * build;
        }
        if (beat >= -1.2 && beat <= 0.35) outParamRampSec = 0.004;
        if (beat >= -0.25 && beat <= 0.35) inParamRampSec = 0.004;
        stageName =
          beat > 0.35
            ? 'tail'
            : beat >= -0.04
              ? 'impact'
              : (isVinylBrake && outgoingTapeRate < 0.98) || fakeoutBreath > 0.15
                ? 'fakeout'
                : outTranceGateDepth > 0.1
                  ? 'loop_roll'
                  : 'build';
        break;
      }
      // Untimed tension sweep / trance gate / optional vinyl brake to 72%, followed by snappy incoming impact
      if (t < 0.72) {
        const u = t / 0.72;
        outHpf = Math.round(20 + Math.pow(u, 1.8) * 380);
        outHpfQ = 0.707 + 1.45 * u;
        outDrive = 0.58 * u;
        outGain = Math.cos((u * Math.PI) / 4);
        inGain = Math.sin((u * Math.PI) / 4) * 0.45;
        inBass = -14;
        inHpf = 220;
        outEchoSend = u > 0.35 ? ((u - 0.35) / 0.65) * 0.38 : 0;
        echoReturnGain = edgeFadeIn;
        outReverbSend = (isFakeout ? 0.42 : 0.22) * u * edgeFadeIn;
        reverbReturnGain = 0.7 * edgeFadeIn;
        if (!isVinylBrake && !isFakeout && u >= 0.48 && u < 0.92) {
          outTranceGateDepth = 0.56 * u;
        }
        if (u >= 0.75) outParamRampSec = 0.004;
        stageName =
          (isVinylBrake && outgoingTapeRate < 0.98) || (isFakeout && u >= 0.85)
            ? 'fakeout'
            : outTranceGateDepth > 0.1
              ? 'loop_roll'
              : 'build';
      } else {
        const u = (t - 0.72) / 0.28;
        outHpf = 400 + u * 500;
        outHpfQ = 0.707 + 1.45 * (1 - u);
        outDrive = 0.58 * (1 - u);
        outGain = Math.SQRT1_2 * (1 - u);
        inGain = lerp(0.45 * Math.SQRT1_2, 1, Math.min(1, u * 1.5));
        inBass = lerp(-14, 0, Math.min(1, u * 2.2));
        inHpf = lerp(220, 20, Math.min(1, u * 2.2));
        outEchoSend = Math.max(0, 0.38 * (1 - u * 1.6));
        echoReturnGain = 1 - ease((u - 0.45) / 0.55);
        outReverbSend = (isFakeout ? 0.42 : 0.22) * (1 - u);
        reverbReturnGain = 0.7 * (1 - ease((u - 0.45) / 0.55));
        outParamRampSec = 0.004;
        if (u <= 0.65) inParamRampSec = 0.004;
        stageName = u > 0.3 ? 'tail' : 'impact';
      }
      break;
    }

    case 'dissolve':
    case 'atmospheric_passage': {
      // Outgoing gentle high-pass + low-pass wash while incoming smoothly opens up
      const wash = Math.pow(t, 1.15);
      const isAtmos = strategy === 'atmospheric_passage';
      outHpf = Math.round(20 + wash * (isAtmos ? 520 : 420));
      outHpfQ = 0.707 + 0.9 * stereoDrift;
      outLpf = Math.round(22_000 - wash * (isAtmos ? 20_800 : 19_500));
      outLpfQ = 0.707 + 0.7 * stereoDrift;
      outDrive = (isAtmos ? 0.55 : 0.42) * stereoDrift;
      outBass = -12 * wash;
      outHigh = -4 * wash;
      inLpf = Math.round(lerp(isAtmos ? 1800 : 3200, 22_000, clampUnit(t * 1.35)));
      inLpfQ = 0.707 + 0.65 * Math.max(0, 1 - t * 1.35) * ease(t * 4);
      inHpf = Math.round(lerp(180, 20, clampUnit(t * 1.5)));
      inBass = -8 * (1 - clampUnit(t * 1.4));
      outEchoSend = (isAtmos ? 0.32 : 0.16) * Math.sin(Math.PI * t);
      outEchoFilterHz = Math.round(logLerp(3800, 880, wash));
      outFreezeEcho = Boolean((style === 'echo_reverb_freeze' || hints?.echoFreeze) && t >= 0.58 && t < 0.88);
      outEchoFeedback = outFreezeEcho ? 0.86 : 0.38;
      echoReturnGain = edgeFadeIn * (1 - ease((t - 0.85) / 0.15));
      outReverbSend = (isAtmos ? 0.48 : 0.28) * Math.sin(Math.PI * t) * edgeFadeOut;
      reverbReturnGain = (isAtmos ? 0.90 : 0.68) * edgeFadeIn * edgeFadeOut;
      outPan = (isAtmos ? 0.10 : 0.06) * stereoDrift;
      inPan = -(isAtmos ? 0.10 : 0.06) * stereoDrift;
      break;
    }
  }

  // On long groove blends, narrow the two records from opposite sides for
  // one bar. Release the new kick in the center as the old bass leaves.
  if (beats >= 12 && (strategy === 'rhythm_lock' || strategy === 'bass_exchange' || strategy === 'half_double_time')) {
    const build = ease(1 + beat / 4);
    const release = ease((beat + 0.55) / 1.1);
    const tension = build * (1 - release);
    inLpf = logLerp(3200, 22_000, 0.35 * build + 0.65 * release);
    outLpf = logLerp(22_000, 4200, 0.45 * build + 0.55 * release);
    outHpfQ += 0.55 * tension;
    inLpfQ += 0.5 * tension;
    outDrive = Math.max(outDrive, 0.48 * tension);
    inDrive = Math.max(inDrive, 0.44 * tension);
    outPan = 0.14 * tension;
    inPan = -0.14 * tension;
    outMid -= 3 * release;
    inMid -= 3 * (1 - release);
  }

  // Two-beat performance fill reserved for explicit punch/drop handoffs so groove mixes stay silky smooth.
  const punch = strategy === 'percussive_handoff' || strategy === 'drop_handover';
  if (timed && punch) {
    const hit = ease((beat + 0.16) / 0.28);
    const rise = ease((beat + Math.min(2, impact)) / Math.min(2, impact));
    const fill = rise * (1 - hit);
    const gate = Math.sin(Math.PI * beat * (beat < -1 ? 2 : 4)) ** 2;
    outGain *= 1 - 0.52 * gate * fill;
    outEchoSend = Math.max(outEchoSend, 0.46 * fill);
    if (!outFreezeEcho) outEchoFeedback = 0.36;
    echoReturnGain = Math.max(echoReturnGain, edgeFadeIn * (1 - ease((t - 0.88) / 0.12)) * lerp(1, 0.72, hit));
    if (strategy !== 'drop_handover') {
      outBass = -18 * hit;
      inBass = -16 * (1 - hit);
      inHpf = lerp(190, 20, hit);
      outHpf = 20 + 190 * hit + 45 * fill;
      outMid = -4 * hit;
      inMid = -3 * (1 - hit);
      inLpf = lerp(3600, 22_000, ease(1 + beat / Math.min(3, impact)));
    }
  }

  // Hold incoming deck muted/ducked across outgoing setup window when protecting early incoming vocals.
  const rawHoldMs =
    typeof options.incomingHoldMs === 'number' && Number.isFinite(options.incomingHoldMs)
      ? Math.max(0, options.incomingHoldMs)
      : 0;
  const durMs =
    typeof options.durationMs === 'number' && Number.isFinite(options.durationMs)
      ? Math.max(0, options.durationMs)
      : 0;
  if (rawHoldMs > 0 && durMs > 0 && strategy !== 'vocal_relay') {
    const holdEnd = Math.min(0.92, rawHoldMs / durMs);
    const rampSpan = Math.min(0.08, Math.max(0.025, 0.35 / Math.max(4, beats || 6)));
    const openStart = Math.max(0, Math.min(holdEnd, impactProgress - rampSpan * 0.5));
    const openEnd = Math.min(1, Math.max(openStart + rampSpan, impactProgress + rampSpan * 0.5));
    const holdGate = ease((t - openStart) / Math.max(1e-4, openEnd - openStart));
    inGain *= holdGate;
    inBass = lerp(Math.min(inBass, -16), inBass, holdGate);
    inHpf = lerp(Math.max(inHpf, 220), inHpf, holdGate);
    if (holdGate > 0.01 && holdGate < 0.99) {
      inParamRampSec = Math.min(inParamRampSec, 0.005);
    }
    if (options.vocalProtected && t < openEnd) {
      inMidCarve = Math.max(inMidCarve, 0.68 * (1 - holdGate));
    }
  }

  // Ensure exact silence on wet FX/stutter/brake at outer transition boundaries [0, 1].
  if (t <= 0 || t >= 1) {
    outEchoSend = 0;
    echoReturnGain = 0;
    outReverbSend = 0;
    reverbReturnGain = 0;
    outFreezeEcho = false;
    outStutterSubdivision = 0;
    outStutterWet = 0;
    outTranceGateDepth = 0;
    outVocalIsolate = 0;
    inVocalIsolate = 0;
    outMidCarve = 0;
    inMidCarve = 0;
    outDrive = 0;
    inDrive = 0;
    outgoingTapeRate = 1;
    stageName = t <= 0 ? 'build' : 'tail';
  }

  return {
    strategy,
    progress: t,
    impactProgress,
    stageName,
    outgoingTapeRate,
    outgoing: {
      gain: quantize(clampUnit(outGain) * headroomScale, 100_000),
      bassGainDb: quantize(outBass, 100),
      midGainDb: quantize(outMid, 100),
      highGainDb: quantize(outHigh, 100),
      highpassHz: Math.round(outHpf),
      highpassQ: quantize(outHpfQ, 1000),
      lowpassHz: Math.round(outLpf),
      lowpassQ: quantize(outLpfQ, 1000),
      echoSend: quantize(clampUnit(outEchoSend), 10_000),
      echoDelaySec,
      echoFeedback: outEchoFeedback,
      echoReturnGain: quantize(clampUnit(echoReturnGain), 10_000),
      echoFilterHz: Math.round(outEchoFilterHz),
      freezeEcho: outFreezeEcho,
      reverbSend: quantize(clampUnit(outReverbSend), 10_000),
      reverbReturnGain: quantize(clampUnit(reverbReturnGain), 10_000),
      vocalIsolate: quantize(clampUnit(outVocalIsolate), 10_000),
      midCarve: quantize(clampUnit(outMidCarve), 10_000),
      stutterSubdivision: outStutterSubdivision,
      stutterWet: quantize(clampUnit(outStutterWet), 10_000),
      stutterBeatSec,
      tranceGateDepth: quantize(clampUnit(outTranceGateDepth), 10_000),
      drive: quantize(clampUnit(outDrive), 10_000),
      paramRampSec: quantize(outParamRampSec, 10_000),
      pan: quantize(outPan, 10_000),
    },
    incoming: {
      gain: quantize(clampUnit(inGain) * headroomScale, 100_000),
      bassGainDb: quantize(inBass, 100),
      midGainDb: quantize(inMid, 100),
      highGainDb: quantize(inHigh, 100),
      highpassHz: Math.round(inHpf),
      highpassQ: quantize(inHpfQ, 1000),
      lowpassHz: Math.round(inLpf),
      lowpassQ: quantize(inLpfQ, 1000),
      echoSend: 0,
      echoDelaySec,
      echoFeedback: 0,
      reverbSend: 0,
      vocalIsolate: quantize(clampUnit(inVocalIsolate), 10_000),
      midCarve: quantize(clampUnit(inMidCarve), 10_000),
      stutterSubdivision: 0,
      stutterWet: 0,
      stutterBeatSec,
      tranceGateDepth: 0,
      drive: quantize(clampUnit(inDrive), 10_000),
      paramRampSec: quantize(inParamRampSec, 10_000),
      pan: quantize(inPan, 10_000),
    },
    rateIncoming,
    headroomScale: quantize(headroomScale, 100_000),
    headroomDbApplied,
  };
}
