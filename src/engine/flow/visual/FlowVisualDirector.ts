import { computeEqualPowerGainPair, clampUnit } from '../dsp/CrossfadeCurves';
import type { DjLiveFrame } from '../liveMix';
import type { DjTransitionSummary } from '../djMixEngine';
import type {
  FlowLyricArbitration,
  FlowLyricLine,
  FlowTransitionIntensity,
  FlowVisualFrameSnapshot,
  FlowVisualPhase,
} from './FlowVisualTypes';

export interface FlowIntensitySignals {
  readonly durationMs?: number;
  readonly energyOut?: number;
  readonly energyIn?: number;
  readonly harmonicScore?: number;
  readonly confidence?: number;
  readonly tempoLocked?: boolean;
  readonly bpmOut?: number;
  readonly bpmIn?: number;
}

/**
 * Resolves a restrained cinematic intensity tier (`subtle` | `cinematic` | `climactic`)
 * strictly from authoritative musical signals — never fabricating missing analysis scores.
 */
export function resolveFlowIntensity(signals: FlowIntensitySignals): {
  intensity: FlowTransitionIntensity;
  scalar: number;
} {
  const confidence = signals.confidence ?? 0.5;
  const durationMs = signals.durationMs ?? 0;

  // Missing or low-confidence timing data defaults conservatively to neutral subtle/cinematic
  if (confidence < 0.35 || (durationMs > 0 && durationMs < 2_200)) {
    return { intensity: 'subtle', scalar: 0.62 };
  }

  const energyIn = typeof signals.energyIn === 'number' ? signals.energyIn : 0.55;
  const energyOut = typeof signals.energyOut === 'number' ? signals.energyOut : 0.55;
  const energySurge = energyIn - energyOut;
  const harmonic = typeof signals.harmonicScore === 'number' ? signals.harmonicScore : 0.5;

  if (
    confidence >= 0.72 &&
    ((signals.tempoLocked && harmonic >= 0.8 && energyIn >= 0.65) || energySurge >= 0.16)
  ) {
    return { intensity: 'climactic', scalar: 1.15 };
  }

  if (confidence >= 0.45 && (energyIn >= 0.42 || energyOut >= 0.42 || durationMs >= 3_200)) {
    return { intensity: 'cinematic', scalar: 0.9 };
  }

  return { intensity: 'subtle', scalar: 0.62 };
}

type VisualMixPlan = Pick<DjTransitionSummary, 'strategy' | 'durationMs' | 'outgoingBpm'>;

// The artwork crosses its midpoint at the DJ's actual cut. A drum hit makes a
// tighter turn than a vocal relay. A delay leaves a softer second light pulse.
function mixMotion(t: number, plan: VisualMixPlan, frame: DjLiveFrame) {
  const impact = frame.impactProgress > 0 && frame.impactProgress < 1 ? frame.impactProgress : 0.5;
  const glide = t < impact ? 0.5 * t / impact : 0.5 + 0.5 * (t - impact) / (1 - impact);
  const bpm = Math.min(195, Math.max(60, plan.outgoingBpm || 116));
  const beats = Number.isFinite(plan.durationMs) ? plan.durationMs * bpm / 60_000 : 0;
  const beat = (t - impact) * beats;
  const punch = plan.strategy === 'drop_handover' || plan.strategy === 'stutter_drop' ||
    plan.strategy === 'breakdown_lift' || plan.strategy === 'percussive_handoff' ||
    plan.strategy === 'bass_exchange';
  const groove = plan.strategy === 'rhythm_lock' || plan.strategy === 'half_double_time' ||
    plan.strategy === 'sidechain_pulse';
  const echo = plan.strategy === 'echo_out' || plan.strategy === 'dub_bridge' ||
    plan.strategy === 'filter_echo_wash';
  const soft = plan.strategy === 'velvet_blend' || plan.strategy === 'vocal_relay' ||
    plan.strategy === 'atmospheric_passage';
  // Keep both endpoints exact even on a shortened overlap. No timer or local phase
  // accumulator, so a seek, theme switch, or stalled deck cannot offset the effect.
  const radius = Math.min(impact, 1 - impact, (punch ? 0.8 : 1.6) / Math.max(1, beats));
  const u = clampUnit(0.5 + (t - impact) / (2 * radius));
  const turn = u * u * (3 - 2 * u);
  const focus = punch ? 0.68 : groove ? 0.4 : echo ? 0.28 : 0;
  const handoff = glide + (turn - glide) * focus;
  const bell = Math.sin(Math.PI * handoff);
  let strength = soft ? 0.44 : 0.74;
  if (punch || groove) {
    const pulse = clampUnit(1 - Math.abs(beat) / (punch ? 0.8 : 1.2));
    const kickBreath = plan.strategy === 'sidechain_pulse' && beats >= 4
      ? 0.14 * (0.5 + 0.5 * Math.cos(2 * Math.PI * beat))
      : 0;
    strength = 0.5 + pulse * pulse * (punch ? 0.5 : 0.32) + kickBreath;
  } else if (echo) {
    // Match the actual return from the DSP: the strongest dub send is at
    // -1/2 beat with a one-beat delay, the echo-out / wash at -0.85..-1 with a 3/4 delay.
    const returnBeat = plan.strategy === 'dub_bridge' ? 0.5 : plan.strategy === 'filter_echo_wash' ? -0.1 : -0.25;
    const repeat = beats >= 4 ? clampUnit(1 - Math.abs(beat - returnBeat) / 0.5) : 0;
    strength = 0.48 + 0.48 * clampUnit(frame.echoSend) + 0.23 * repeat * repeat;
  }

  // Pulse visualizers cleanly with live Pro-DJ stage, stutter rolls, fakeout breaths, and reverb tails.
  const stutter = clampUnit(frame.stutterWet ?? 0);
  const reverb = clampUnit(frame.reverbSend ?? 0);
  const stage = frame.stageName;
  const tapeSpin = frame.outgoingTapeRate !== undefined ? clampUnit(1 - frame.outgoingTapeRate) : 0;

  if (stage === 'loop_roll' || stutter > 0.02) {
    const rollOsc = beats >= 4 ? 0.5 + 0.5 * Math.cos(4 * Math.PI * beat) : 0.5;
    strength += (0.16 + 0.24 * rollOsc) * Math.max(stutter, stage === 'loop_roll' ? 0.55 : 0);
  }
  if (stage === 'fakeout') {
    strength *= Math.max(0.32, 0.58 - 0.22 * tapeSpin);
  } else if (stage === 'impact') {
    strength += (soft ? 0.08 : 0.24) + 0.14 * reverb;
  } else if (stage === 'vocal_layer') {
    const phraseGlow = Math.sin(Math.PI * clampUnit(glide));
    strength = Math.max(0.36, strength * (0.85 + 0.2 * phraseGlow));
  } else if (stage === 'tail') {
    strength += 0.22 * reverb;
  } else if (stage === 'build') {
    strength += 0.16 * reverb;
  } else if (reverb > 0.02) {
    strength += 0.18 * reverb;
  }

  return { blend: handoff, accent: clampUnit(bell * strength) };
}

/** Use the mixer's levels during a live handoff and equal power for manual transitions. */
export function evaluateVisualEnvelope(params: {
  phase: FlowVisualPhase;
  depart: number;
  blend: number;
  arrive: number;
  intensityScalar: number;
  prefersReducedMotion: boolean;
  plan?: VisualMixPlan | null;
  frame?: DjLiveFrame;
}): {
  progress: number;
  accent: number;
  outgoingGain: number;
  incomingGain: number;
  depart: number;
  blend: number;
  arrive: number;
} {
  const depart = clampUnit(params.depart);
  const blend = clampUnit(params.blend);
  const arrive = clampUnit(params.arrive);

  if (params.phase === 'idle' || params.phase === 'cancelled' || params.phase === 'complete') {
    return {
      progress: params.phase === 'complete' ? 1 : 0,
      accent: 0,
      outgoingGain: params.phase === 'complete' ? 0 : 1,
      incomingGain: params.phase === 'complete' ? 1 : 0,
      depart: 0,
      blend: 0,
      arrive: 0,
    };
  }

  if (params.phase === 'preparing' || params.phase === 'departing') {
    return {
      progress: depart,
      accent: 0,
      outgoingGain: 1,
      incomingGain: 0,
      depart,
      blend: 0,
      arrive: 0,
    };
  }

  if (params.phase === 'blending') {
    const gains = params.frame ?? computeEqualPowerGainPair(blend);
    const motion = params.prefersReducedMotion
      ? { blend, accent: 0 }
      : params.frame && params.plan
        ? mixMotion(blend, params.plan, params.frame)
        : { blend, accent: Math.sin(Math.PI * blend) };
    return {
      progress: blend,
      ...motion,
      outgoingGain: clampUnit(gains.outgoingGain),
      incomingGain: clampUnit(gains.incomingGain),
      depart: 1,
      arrive: 0,
    };
  }

  // 'arriving': blend stays locked at 1 (C0/C1 continuity, never reverses ACT II); arrive settles 0 -> 1
  return {
    progress: arrive,
    accent: 0,
    outgoingGain: 0,
    incomingGain: 1,
    depart: 0,
    blend: 1,
    arrive,
  };
}

/**
 * Finds the active lyric line at `positionMs` strictly respecting real vocal timestamps
 * so lines never appear prematurely during instrumental intros or gaps.
 */
export function findTimedLyricAtPosition(
  lines: readonly FlowLyricLine[],
  positionMs: number,
  anticipationLeadMs = 120
): { index: number; line: FlowLyricLine | null } {
  if (!lines || lines.length === 0 || !Number.isFinite(positionMs)) {
    return { index: -1, line: null };
  }
  const t = positionMs + anticipationLeadMs;
  if (t < lines[0].timeMs) {
    return { index: -1, line: null };
  }
  let lo = 0;
  let hi = lines.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].timeMs <= t) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best >= 0 ? { index: best, line: lines[best] } : { index: -1, line: null };
}

/**
 * Resolves overlap-safe primary + restrained secondary lyric presentation during ACT I–III
 * without modifying original lyric timestamps or fabricating placeholder text.
 */
export function resolveFlowLyricArbitration(params: {
  phase: FlowVisualPhase;
  blendProgress: number;
  outgoingGain: number;
  incomingGain: number;
  outgoingPositionMs: number;
  incomingPositionMs: number;
  outgoingLyrics: readonly FlowLyricLine[];
  incomingLyrics: readonly FlowLyricLine[];
}): FlowLyricArbitration {
  const outRes = findTimedLyricAtPosition(params.outgoingLyrics, params.outgoingPositionMs, 100);
  const inRes = findTimedLyricAtPosition(params.incomingLyrics, params.incomingPositionMs, 100);

  if (params.phase === 'idle' || params.phase === 'preparing' || params.phase === 'departing') {
    return {
      mode: outRes.line ? 'outgoing_only' : 'instrumental_silence',
      primarySource: 'outgoing',
      primaryLine: outRes.line,
      primaryOpacity: outRes.line ? clampUnit(1 - params.blendProgress * 0.2) : 0,
      secondarySource: null,
      secondaryLine: null,
      secondaryOpacity: 0,
      waitingForIncomingVocal: false,
    };
  }

  if (params.phase === 'arriving' || params.phase === 'complete') {
    return {
      mode: inRes.line ? 'incoming_only' : 'instrumental_silence',
      primarySource: 'incoming',
      primaryLine: inRes.line,
      primaryOpacity: inRes.line ? 1 : 0,
      secondarySource: null,
      secondaryLine: null,
      secondaryOpacity: 0,
      waitingForIncomingVocal: !inRes.line,
    };
  }

  // ACT II ('blending')
  const outText = outRes.line?.text.trim() || '';
  const inText = inRes.line?.text.trim() || '';
  const hasOut = Boolean(outText);
  const hasIn = Boolean(inText);

  if (!hasOut && !hasIn) {
    return {
      mode: 'instrumental_silence',
      primarySource: 'incoming',
      primaryLine: null,
      primaryOpacity: 0,
      secondarySource: null,
      secondaryLine: null,
      secondaryOpacity: 0,
      waitingForIncomingVocal: true,
    };
  }

  if (hasOut && !hasIn) {
    return {
      mode: 'outgoing_only',
      primarySource: 'outgoing',
      primaryLine: outRes.line,
      primaryOpacity: clampUnit(Math.max(0.22, params.outgoingGain * 0.95)),
      secondarySource: null,
      secondaryLine: null,
      secondaryOpacity: 0,
      waitingForIncomingVocal: params.blendProgress >= 0.45,
    };
  }

  if (!hasOut && hasIn) {
    return {
      mode: 'incoming_only',
      primarySource: 'incoming',
      primaryLine: inRes.line,
      primaryOpacity: clampUnit(Math.max(0.45, params.incomingGain)),
      secondarySource: null,
      secondaryLine: null,
      secondaryOpacity: 0,
      waitingForIncomingVocal: false,
    };
  }

  // Dual overlapping vocals: never stack two full-size blocks; nominate clearer vocal lead + subtle secondary whisper
  const incomingTakesLead = params.incomingGain >= params.outgoingGain || params.blendProgress >= 0.52;
  if (incomingTakesLead) {
    const tailOpacity = clampUnit(params.outgoingGain * (1 - params.blendProgress) * 0.65);
    return {
      mode: tailOpacity > 0.08 ? 'dual_overlap' : 'incoming_only',
      primarySource: 'incoming',
      primaryLine: inRes.line,
      primaryOpacity: clampUnit(0.45 + params.incomingGain * 0.55),
      secondarySource: tailOpacity > 0.08 ? 'outgoing' : null,
      secondaryLine: tailOpacity > 0.08 ? outRes.line : null,
      secondaryOpacity: tailOpacity,
      waitingForIncomingVocal: false,
    };
  }

  const incomingPreviewOpacity = clampUnit(params.incomingGain * 0.65);
  return {
    mode: incomingPreviewOpacity > 0.14 ? 'dual_overlap' : 'outgoing_only',
    primarySource: 'outgoing',
    primaryLine: outRes.line,
    primaryOpacity: clampUnit(0.4 + params.outgoingGain * 0.6),
    secondarySource: incomingPreviewOpacity > 0.14 ? 'incoming' : null,
    secondaryLine: incomingPreviewOpacity > 0.14 ? inRes.line : null,
    secondaryOpacity: incomingPreviewOpacity,
    waitingForIncomingVocal: false,
  };
}

export function createIdleFlowFrameSnapshot(activeThemeId = 'constellation'): FlowVisualFrameSnapshot {
  return {
    phase: 'idle',
    kind: 'flow_mix',
    intensity: 'cinematic',
    intensityScalar: 0.9,
    variantIndex: 0,
    variantId: 'default',
    depart: 0,
    blend: 0,
    arrive: 0,
    accent: 0,
    progress: 0,
    outgoingGain: 1,
    incomingGain: 0,
    incomingPositionMs: 0,
    outgoingPositionMs: 0,
    transitionDurationMs: 0,
    activeThemeId,
    incomingAlbumArt: '',
    outgoingAlbumArt: '',
    incomingTitle: '',
    incomingArtist: '',
    strategy: null,
    isActive: false,
    isPaused: false,
  };
}
