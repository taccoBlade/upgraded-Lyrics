import type { FlowStrategyId } from '../execution/TransitionStateMachine';
import {
  clampRateWithinStretchCap,
  clampUnit,
  computeEqualPowerGainPair,
  dbToLinear,
} from './CrossfadeCurves';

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
}

export interface StrategyDspOptions {
  readonly initialRateIncoming?: number;
  readonly headroomDb?: number;
  readonly outgoingBpm?: number;
  readonly durationMs?: number;
  readonly beatOffsetMs?: number;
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
  const impact = impactProgress * beats;
  const beat = t * beats - impact;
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
    beatMs / 1000 * (strategy === 'dub_bridge' ? 1 : strategy === 'stutter_drop' ? 0.5 : 0.75), 10_000
  );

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
      outEchoFeedback = 0.44;
      if (timed) {
        const first = ease(1 - Math.abs(beat + 1.5) / 0.35);
        const second = ease(1 - Math.abs(beat + 0.5) / 0.35);
        outEchoSend = 0.24 * first * ease(blend * 4) + 0.4 * second;
        echoReturnGain = (1 - ease((t - 0.85) / 0.15)) * lerp(1, 0.68, ease((beat - 0.3) / 0.6));
      } else {
        outEchoSend = 0.34 * Math.sin(Math.PI * t) * (1 - ease((t - 0.65) / 0.35));
        echoReturnGain = 1 - ease((t - 0.85) / 0.15);
      }
      break;
    }

    case 'breakdown_lift': {
      // Narrow the outgoing spectrum, then release the full incoming spectrum over a beat.
      const rise = timed ? ease(1 + beat / Math.min(4, impact)) : ease(blend * 2);
      const open = timed ? ease(beat + 0.5) : ease((blend - 0.25) * 2);
      const pair = computeEqualPowerGainPair(0.45 * blend + 0.55 * open);
      const endRelease = 1 - ease((t - 0.88) / 0.12);
      outGain = pair.outgoingGain;
      inGain = pair.incomingGain;
      outBass = -10 * rise;
      outHigh = -3.5 * rise;
      outHpf = lerp(20, 165, rise);
      outHpfQ = 0.707 + 0.62 * rise * endRelease;
      outLpf = 22_000 * Math.pow(0.18, rise);
      inBass = -16 * (1 - open);
      inHpf = lerp(190, 20, open);
      inLpf = 22_000 * Math.pow(0.1, 1 - open);
      inLpfQ = 0.707 + 0.55 * (1 - open) * ease(t * 4);
      outPan = 0.07 * stereoDrift;
      inPan = -0.07 * stereoDrift;
      break;
    }

    case 'filter_echo_wash': {
      // Resonant sweep + lush dotted-eighth echo wash clears wide tempo or harmonic clashes smoothly.
      const wash = ease(blend);
      const open = ease(Math.min(1, blend * 1.25));
      const pair = computeEqualPowerGainPair(0.35 * blend + 0.65 * wash);
      outGain = pair.outgoingGain;
      inGain = pair.incomingGain;
      outHpf = logLerp(20, 760, open);
      outHpfQ = 0.707 + 0.65 * stereoDrift;
      outLpf = logLerp(22_000, 1950, ease(Math.min(1, blend * 1.15)));
      outLpfQ = 0.707 + 0.45 * stereoDrift;
      outBass = -14 * wash;
      outHigh = -6 * wash;
      inLpf = logLerp(1950, 22_000, open);
      inLpfQ = 0.707 + 0.45 * (1 - open) * ease(t * 4);
      inHpf = logLerp(185, 20, open);
      inBass = -14 * (1 - open);
      inHigh = -4 * (1 - wash);
      // A quiet first repeat sets up the stronger throw just before the swap.
      // Duck the wet return as the new recording comes forward.
      const pickup = beats >= 12 ? 0.3 * ease(1 - Math.abs(beat + 2.35) / 0.55) : 0;
      outEchoSend = timed
        ? (pickup + 0.52 * ease(1 - Math.abs(beat + 0.85) / 0.9)) * ease(blend * 4) * (1 - ease((t - 0.88) / 0.12))
        : 0.48 * Math.sin(Math.PI * t);
      outEchoFeedback = 0.48;
      echoReturnGain = (1 - ease((t - 0.84) / 0.16)) * lerp(1, 0.72, ease((blend - 0.45) / 0.25));
      outPan = 0.10 * stereoDrift;
      inPan = -0.10 * stereoDrift;
      break;
    }

    case 'percussive_handoff': {
      // Punchy front-loaded attack with short low-shelf tuck + subtle tail echo
      inGain = Math.pow(t, 0.72);
      outGain = Math.sqrt(Math.max(0, 1 - inGain * inGain));
      outBass = -14 * Math.max(0, (t - 0.25) / 0.75);
      inBass = -10 * Math.max(0, 1 - t / 0.3);
      outHigh = -4 * ease(t);
      outEchoSend = t >= 0.25 && t <= 0.75 ? 0.24 * Math.sin(((t - 0.25) / 0.5) * Math.PI) : 0;
      echoReturnGain = 1 - ease((t - 0.85) / 0.15);
      break;
    }

    case 'echo_out': {
      if (timed) {
        // Capture the last beat only. The dotted repeat lands just ahead of the new voice.
        const pass = ease((beat + 0.75) / 1.5);
        const pair = computeEqualPowerGainPair(0.22 * blend + 0.78 * pass);
        outGain = pair.outgoingGain;
        inGain = pair.incomingGain;
        outEchoSend = 0.49 * ease(1 - Math.abs(beat + 1) / 0.5);
        outEchoFeedback = 0.32;
        echoReturnGain = (1 - ease((t - 0.85) / 0.15)) * lerp(1, 0.65, ease(beat / 0.4));
        outHpf = lerp(20, 270, ease((beat + 1.5) / 1.8));
        outBass = -16 * pass;
        outHigh = -4 * pass;
        inBass = -12 * (1 - pass);
        inHpf = lerp(140, 20, pass);
        break;
      }
      // Pro open-format Echo-Out: warm outgoing delay throws across phrase cut while Track B drops cleanly on Beat 1
      outGain = t < 0.38 ? 1 - t * 0.25 : t < 0.68 ? 0.905 * (1 - (t - 0.38) / 0.3) : 0;
      inGain = t < 0.36 ? 0.14 * (t / 0.36) : Math.min(1, 0.14 + Math.pow((t - 0.36) / 0.36, 0.75) * 0.86);
      outHpf = Math.round(20 + clampUnit(t * 1.4) * 280);
      outBass = -16 * clampUnit((t - 0.25) * 2.2);
      outHigh = -4 * clampUnit(t * 1.5);
      inBass = -12 * Math.max(0, 1 - (t - 0.36) / 0.22);
      outEchoSend = t < 0.52 ? (t / 0.52) * 0.56 : Math.max(0, 0.56 * (1 - (t - 0.52) / 0.32));
      outEchoFeedback = 0.44;
      echoReturnGain = (1 - ease((t - 0.85) / 0.15)) * lerp(1, 0.68, ease((t - 0.45) / 0.2));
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
      break;
    }

    case 'rhythm_lock':
    case 'half_double_time': {
      // Tight rhythmic handoff with balanced bass handover and smooth upper-treble air carving
      const swap = timed ? ease((beat + 1) / 2) : (t < 0.42 ? 0 : t > 0.62 ? 1 : (t - 0.42) / 0.2);
      outBass = lerp(0, -14, swap);
      inBass = lerp(-12, 0, swap);
      outHpf = lerp(20, 145, timed ? swap : t);
      inHpf = lerp(140, 20, swap);
      outHigh = -4.5 * ease(blend);
      inHigh = -3.5 * (1 - ease(blend));
      break;
    }

    case 'vocal_relay': {
      if (timed) {
        // Shift the presence band first so the next line can start over the previous backing.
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
        break;
      }
      // Bow outgoing vocal band (~1.65 kHz) proactively before incoming presence enters
      outMid = -6.0 * Math.min(1, t * 1.65);
      inMid = -3.5 * Math.max(0, 1 - t * 1.8);
      outBass = -6.0 * t;
      inBass = -4.0 * (1 - t);
      outHigh = -2.5 * t;
      inHigh = -2.0 * (1 - t);
      outPan = 0.08 * stereoDrift;
      inPan = -0.08 * stereoDrift;
      break;
    }

    case 'stutter_drop': {
      if (timed) {
        // Beat-doubling 8th -> 16th rhythmic chop pickup with clean quarter-beat breath before Beat 1 drop.
        const build = ease(1 + beat / Math.min(4, impact));
        const hit = ease((beat + 0.15) / 0.20);
        const tail = ease(beat / Math.max(0.25, beats - impact));
        const rollWindow = ease((beat + 2) / 0.4) * (1 - ease((beat + 0.25) / 0.12));
        const breathDip = ease((beat + 0.25) / 0.12) * (1 - ease((beat + 0.02) / 0.08));
        const gateFreq = beat < -1 ? 2 : 4;
        const gate = Math.sin(Math.PI * beat * gateFreq) ** 2;
        outGain = (1 - 0.14 * build) * (1 - 0.56 * gate * rollWindow) * (1 - 0.34 * breathDip) * (1 - 0.68 * hit) * (1 - tail);
        outHpf = 20 + 420 * build + 440 * tail;
        outHpfQ = 0.707 + 0.55 * build * (1 - tail);
        outBass = -18 * hit;
        outHigh = -4 * hit;
        outEchoSend = 0.48 * rollWindow * (1 - hit);
        outEchoFeedback = 0.34;
        echoReturnGain = (1 - ease((t - 0.88) / 0.12)) * lerp(1, 0.65, hit);
        inGain = lerp(0.32 * build, 1, hit);
        inHpf = lerp(240, 20, hit);
        inBass = lerp(-18, 0, hit);
        inHigh = -3 * (1 - hit);
        inLpf = lerp(2800, 22_000, ease(beat + 0.8));
        break;
      }
      if (t < 0.72) {
        const u = t / 0.72;
        outHpf = Math.round(20 + Math.pow(u, 1.8) * 420);
        outHpfQ = 0.707 + 0.5 * u;
        outGain = Math.cos((u * Math.PI) / 4);
        inGain = Math.sin((u * Math.PI) / 4) * 0.38;
        inBass = -16;
        inHigh = -3;
        inHpf = 240;
        outEchoSend = u > 0.35 ? ((u - 0.35) / 0.65) * 0.42 : 0;
        outEchoFeedback = 0.34;
        echoReturnGain = 1;
      } else {
        const u = (t - 0.72) / 0.28;
        outHpf = 440 + u * 480;
        outHpfQ = 0.707 + 0.5 * (1 - u);
        outGain = Math.SQRT1_2 * (1 - u);
        outHigh = -4 * u;
        inGain = lerp(0.38 * Math.SQRT1_2, 1, Math.min(1, u * 1.6));
        inBass = lerp(-16, 0, Math.min(1, u * 2.2));
        inHigh = -3 * Math.max(0, 1 - u * 2.2);
        inHpf = lerp(240, 20, Math.min(1, u * 2.2));
        outEchoSend = Math.max(0, 0.42 * (1 - u * 1.8));
        echoReturnGain = 1 - ease((u - 0.45) / 0.55);
      }
      break;
    }

    case 'drop_handover': {
      if (timed) {
        // Keep the new kick out of the build. Open on the transient and let the high end ring out.
        const build = ease(1 + beat / Math.min(4, impact));
        const hit = ease((beat + 0.13) / 0.24);
        const tail = ease(beat / (beats - impact));
        outHpf = 20 + 410 * build + 390 * tail;
        outHpfQ = 0.707 + 0.45 * build * (1 - tail);
        outGain = (1 - 0.18 * build) * (1 - 0.7 * hit) * (1 - tail);
        inGain = lerp(0.36 * build, 1, hit);
        inHpf = lerp(240, 20, hit);
        inBass = lerp(-18, 0, hit);
        inLpf = lerp(2400, 22_000, ease(beat + 1));
        outEchoSend = 0.42 * build * (1 - hit);
        echoReturnGain = (1 - ease((t - 0.88) / 0.12)) * lerp(1, 0.72, hit);
        break;
      }
      // Outgoing high-pass riser tension sweep to 72% with light echo throw, followed by snappy incoming impact
      if (t < 0.72) {
        const u = t / 0.72;
        outHpf = Math.round(20 + Math.pow(u, 1.8) * 380);
        outHpfQ = 0.707 + 0.45 * u;
        outGain = Math.cos((u * Math.PI) / 4);
        inGain = Math.sin((u * Math.PI) / 4) * 0.45;
        inBass = -14;
        inHpf = 220;
        outEchoSend = u > 0.35 ? ((u - 0.35) / 0.65) * 0.38 : 0;
        echoReturnGain = 1;
      } else {
        const u = (t - 0.72) / 0.28;
        outHpf = 400 + u * 500;
        outHpfQ = 0.707 + 0.45 * (1 - u);
        outGain = Math.SQRT1_2 * (1 - u);
        inGain = lerp(0.45 * Math.SQRT1_2, 1, Math.min(1, u * 1.5));
        inBass = lerp(-14, 0, Math.min(1, u * 2.2));
        inHpf = lerp(220, 20, Math.min(1, u * 2.2));
        outEchoSend = Math.max(0, 0.38 * (1 - u * 1.6));
        echoReturnGain = 1 - ease((u - 0.45) / 0.55);
      }
      break;
    }

    case 'dissolve':
    case 'atmospheric_passage': {
      // Outgoing gentle high-pass + low-pass wash while incoming smoothly opens up
      const wash = Math.pow(t, 1.15);
      const isAtmos = strategy === 'atmospheric_passage';
      outHpf = Math.round(20 + wash * (isAtmos ? 520 : 420));
      outHpfQ = 0.707 + 0.42 * stereoDrift;
      outLpf = Math.round(22_000 - wash * (isAtmos ? 20_800 : 19_500));
      outLpfQ = 0.707 + 0.35 * stereoDrift;
      outBass = -12 * wash;
      outHigh = -4 * wash;
      inLpf = Math.round(lerp(isAtmos ? 1800 : 3200, 22_000, clampUnit(t * 1.35)));
      inLpfQ = 0.707 + 0.35 * Math.max(0, 1 - t * 1.35) * ease(t * 4);
      inHpf = Math.round(lerp(180, 20, clampUnit(t * 1.5)));
      inBass = -8 * (1 - clampUnit(t * 1.4));
      outEchoSend = isAtmos ? 0.32 * Math.sin(Math.PI * t) : 0.16 * Math.sin(Math.PI * t);
      outEchoFeedback = 0.38;
      echoReturnGain = 1 - ease((t - 0.85) / 0.15);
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
    outEchoFeedback = 0.36;
    echoReturnGain = Math.max(echoReturnGain, (1 - ease((t - 0.88) / 0.12)) * lerp(1, 0.72, hit));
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

  return {
    strategy,
    progress: t,
    impactProgress,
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
      pan: quantize(inPan, 10_000),
    },
    rateIncoming,
    headroomScale: quantize(headroomScale, 100_000),
    headroomDbApplied,
  };
}
