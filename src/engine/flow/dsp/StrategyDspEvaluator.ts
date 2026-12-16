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
  readonly highpassHz: number;
  readonly lowpassHz: number;
  readonly echoSend?: number;
  readonly echoDelaySec?: number;
  readonly echoFeedback?: number;
}

export interface StrategyDspEvaluation {
  readonly strategy: FlowStrategyId;
  readonly progress: number;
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

function ease(x: number): number {
  const t = clampUnit(x);
  return t * t * (3 - 2 * t);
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
  return Number((safeInitial + (1 - safeInitial) * blend).toFixed(4));
}

/**
 * Evaluates full real-time dual-deck Web Audio DSP parameters across all 11 GATEKEEP FLOW strategies.
 * Applies smooth midpoint headroom scaling (`0 -> headroomDb -> 0`) so single-track loudness is unaltered
 * before/after handover while preventing summed overlap peaks.
 */
export function evaluateStrategyDspFrame(
  strategy: FlowStrategyId,
  progress: number,
  options: StrategyDspOptions = {}
): StrategyDspEvaluation {
  const t = clampUnit(progress);
  const eq = computeEqualPowerGainPair(t);
  const headroomDb = Number.isFinite(options.headroomDb) ? Math.max(-6, Math.min(0, options.headroomDb!)) : -1.5;
  const headroomDbApplied = Number((headroomDb * Math.sin(Math.PI * t)).toFixed(3));
  const headroomScale = dbToLinear(headroomDbApplied);
  const rateIncoming = computeSlewedTransitionRate(options.initialRateIncoming ?? 1, t);
  const safeBpm = Math.max(60, Math.min(195, options.outgoingBpm || 116));
  const beatMs = 60_000 / safeBpm;
  const beats = (options.durationMs ?? 0) / beatMs;
  const offset = (options.beatOffsetMs ?? 0) / beatMs;
  const impact = offset + Math.round(beats * (strategy === 'drop_handover' ? 0.7 : 0.5) - offset);
  const beat = t * beats - impact;
  const timed = beats >= 4 && impact >= 1.5 && beats - impact >= 0.7;
  // 3/4-beat sync creates crisp open-format DJ echo-out trails across rap, pop & ballads
  const echoDelaySec = Number(Math.max(0.14, Math.min(0.85, (60 / safeBpm) * 0.75)).toFixed(4));

  let outGain = eq.outgoingGain;
  let inGain = eq.incomingGain;
  let outBass = 0;
  let inBass = 0;
  let outMid = 0;
  let inMid = 0;
  let outHpf = 20;
  let inHpf = 20;
  let outLpf = 22_000;
  let inLpf = 22_000;
  let outEchoSend = 0;
  let outEchoFeedback = 0.42;

  switch (strategy) {
    case 'energy_reset': {
      // Gentle breathing dip around midpoint clears harmonic/rhythmic conflict without EQ coloring
      const dip = 1 - 0.38 * Math.sin(Math.PI * t);
      outGain *= dip;
      inGain *= dip;
      break;
    }

    case 'continuity':
    case 'harmonic_bridge': {
      // Pure stereo weave with mild sum-bass restraint near center
      const overlap = Math.sin(Math.PI * t);
      const bassDip = strategy === 'harmonic_bridge' ? -2.8 : -1.8;
      outBass = bassDip * overlap;
      inBass = bassDip * overlap;
      break;
    }

    case 'percussive_handoff': {
      // Punchy front-loaded attack with short low-shelf tuck + subtle tail echo
      inGain = Math.pow(t, 0.72);
      outGain = Math.sqrt(Math.max(0, 1 - inGain * inGain));
      outBass = -14 * Math.max(0, (t - 0.25) / 0.75);
      inBass = -10 * Math.max(0, 1 - t / 0.3);
      outEchoSend = t >= 0.25 && t <= 0.75 ? 0.24 * Math.sin(((t - 0.25) / 0.5) * Math.PI) : 0;
      break;
    }

    case 'echo_out': {
      // Pro open-format Echo-Out: warm outgoing delay throws across phrase cut while Track B drops cleanly on Beat 1
      outGain = t < 0.38 ? 1 - t * 0.25 : t < 0.68 ? 0.905 * (1 - (t - 0.38) / 0.3) : 0;
      inGain = t < 0.36 ? 0.14 * (t / 0.36) : Math.min(1, 0.14 + Math.pow((t - 0.36) / 0.36, 0.75) * 0.86);
      outHpf = Math.round(20 + clampUnit(t * 1.4) * 280);
      outBass = -16 * clampUnit((t - 0.25) * 2.2);
      inBass = -12 * Math.max(0, 1 - (t - 0.36) / 0.22);
      outEchoSend = t < 0.52 ? (t / 0.52) * 0.56 : Math.max(0, 0.56 * (1 - (t - 0.52) / 0.32));
      outEchoFeedback = 0.44;
      break;
    }

    case 'bass_exchange': {
      // Hold incoming low end high-passed until beat midpoint [0.46..0.56], then cleanly swap low frequencies
      const swap = t < 0.46 ? 0 : t > 0.56 ? 1 : (t - 0.46) / 0.1;
      outBass = lerp(0, -18, swap);
      inBass = lerp(-16, 0, swap);
      outHpf = lerp(20, 210, Math.max(0, (t - 0.46) / 0.54));
      inHpf = lerp(220, 20, Math.min(1, swap * 1.15));
      break;
    }

    case 'rhythm_lock':
    case 'half_double_time': {
      // Tight rhythmic handoff with balanced bass handover at 45-60% and clean stereo blend
      const swap = t < 0.42 ? 0 : t > 0.62 ? 1 : (t - 0.42) / 0.2;
      outBass = lerp(0, -14, swap);
      inBass = lerp(-12, 0, swap);
      outHpf = lerp(20, 145, t);
      inHpf = lerp(140, 20, swap);
      break;
    }

    case 'vocal_relay': {
      // Bow outgoing vocal band (~1.65 kHz) proactively before incoming presence enters
      outMid = -6.0 * Math.min(1, t * 1.65);
      inMid = -3.5 * Math.max(0, 1 - t * 1.8);
      outBass = -6.0 * t;
      inBass = -4.0 * (1 - t);
      break;
    }

    case 'drop_handover': {
      if (timed) {
        // Keep the new kick out of the build. Open on the transient and let the high end ring out.
        const build = ease(1 + beat / Math.min(4, impact));
        const hit = ease((beat + 0.13) / 0.24);
        const tail = ease(beat / (beats - impact));
        outHpf = 20 + 410 * build + 390 * tail;
        outGain = (1 - 0.18 * build) * (1 - 0.7 * hit) * (1 - tail);
        inGain = lerp(0.36 * build, 1, hit);
        inHpf = lerp(240, 20, hit);
        inBass = lerp(-18, 0, hit);
        inLpf = lerp(2400, 22_000, ease(beat + 1));
        outEchoSend = 0.42 * build * (1 - hit);
        break;
      }
      // Outgoing high-pass riser tension sweep to 72% with light echo throw, followed by snappy incoming impact
      if (t < 0.72) {
        const u = t / 0.72;
        outHpf = Math.round(20 + Math.pow(u, 1.8) * 380);
        outGain = Math.cos((u * Math.PI) / 4);
        inGain = Math.sin((u * Math.PI) / 4) * 0.45;
        inBass = -14;
        inHpf = 220;
        outEchoSend = u > 0.35 ? ((u - 0.35) / 0.65) * 0.38 : 0;
      } else {
        const u = (t - 0.72) / 0.28;
        outHpf = 400 + u * 500;
        outGain = Math.max(0, 0.7 * (1 - u));
        inGain = lerp(0.45, 1, Math.min(1, u * 1.5));
        inBass = lerp(-10, 0, Math.min(1, u * 2.2));
        inHpf = lerp(160, 20, Math.min(1, u * 2.2));
        outEchoSend = Math.max(0, 0.38 * (1 - u * 1.6));
      }
      break;
    }

    case 'dissolve':
    case 'atmospheric_passage': {
      // Outgoing gentle high-pass + low-pass wash while incoming smoothly opens up
      const wash = Math.pow(t, 1.15);
      outHpf = Math.round(20 + wash * (strategy === 'atmospheric_passage' ? 520 : 420));
      outLpf = Math.round(22_000 - wash * (strategy === 'atmospheric_passage' ? 20_800 : 19_500));
      outBass = -12 * wash;
      inLpf = Math.round(lerp(strategy === 'atmospheric_passage' ? 1800 : 3200, 22_000, clampUnit(t * 1.35)));
      inHpf = Math.round(lerp(180, 20, clampUnit(t * 1.5)));
      inBass = -8 * (1 - clampUnit(t * 1.4));
      outEchoSend = strategy === 'atmospheric_passage' ? 0.32 * Math.sin(Math.PI * t) : 0.16 * Math.sin(Math.PI * t);
      outEchoFeedback = 0.38;
      break;
    }
  }

  // Two-beat performance fill. A raised-cosine gate doubles from eighths to
  // sixteenths before impact. It follows media time, so a missed frame or a
  // background timer cannot leave an independent sequencer running.
  const punch = strategy === 'percussive_handoff' || strategy === 'drop_handover';
  const groove = strategy === 'rhythm_lock' || strategy === 'half_double_time' || strategy === 'bass_exchange';
  if (timed && (punch || groove || strategy === 'harmonic_bridge')) {
    const hit = ease((beat + 0.16) / 0.28);
    const rise = ease((beat + Math.min(2, impact)) / Math.min(2, impact));
    const fill = rise * (1 - hit);
    const gate = Math.sin(Math.PI * beat * (beat < -1 ? 2 : 4)) ** 2;
    if (punch || groove) {
      outGain *= 1 - (punch ? 0.52 : 0.24) * gate * fill;
      outEchoSend = Math.max(outEchoSend, (punch ? 0.46 : 0.27) * fill);
      outEchoFeedback = 0.36;
    }
    if (strategy !== 'drop_handover') {
      outBass = -18 * hit;
      inBass = -16 * (1 - hit);
      inHpf = lerp(190, 20, hit);
      outHpf = 20 + 190 * hit + (groove ? 110 : 45) * fill;
      outMid = -4 * hit;
      inMid = -3 * (1 - hit);
      inLpf = lerp(3600, 22_000, ease(1 + beat / Math.min(3, impact)));
    }
  }

  return {
    strategy,
    progress: t,
    outgoing: {
      gain: Number((clampUnit(outGain) * headroomScale).toFixed(5)),
      bassGainDb: Number(outBass.toFixed(2)),
      midGainDb: Number(outMid.toFixed(2)),
      highpassHz: Math.round(outHpf),
      lowpassHz: Math.round(outLpf),
      echoSend: Number(clampUnit(outEchoSend).toFixed(4)),
      echoDelaySec,
      echoFeedback: outEchoFeedback,
    },
    incoming: {
      gain: Number((clampUnit(inGain) * headroomScale).toFixed(5)),
      bassGainDb: Number(inBass.toFixed(2)),
      midGainDb: Number(inMid.toFixed(2)),
      highpassHz: Math.round(inHpf),
      lowpassHz: Math.round(inLpf),
      echoSend: 0,
      echoDelaySec,
      echoFeedback: 0,
    },
    rateIncoming,
    headroomScale: Number(headroomScale.toFixed(5)),
    headroomDbApplied,
  };
}
