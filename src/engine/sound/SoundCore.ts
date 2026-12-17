/**
 * GATEKEEPENGINE V2 - Layer 1: Sound Subsystem
 * Concrete implementation of ISoundCore: 10-band ISO graphic equalizer,
 * pre-gain tap-point AnalyserNode, dual-element audio routing, and honest degradation.
 * Strictly depends ONLY on Layer 0 (types) and Layer 1 leaf module (./dsp).
 */

import type {
  ISoundCore,
  SoundCoreState,
  AudioEnergy,
  EqualizerBand,
  EqualizerPreset,
  DegradationReason,
  HeadroomTelemetry,
} from '../types/sound';
import { createFlowLimiterWorkletNode } from '../flow/dsp/FlowLimiterWorklet';
import {
  applyDjFxFallbackGain,
  createFlowDjFxWorkletNode,
  createFlowDjFxWorkletNodeSync,
  isFlowDjFxWorkletSupported,
  preloadFlowDjFxWorklet,
  resetDjFxWorkletParams,
  setDjFxWorkletParams,
  type DjFxFallbackScheduleState,
} from '../flow/dsp/FlowDjFxWorklet';
import {
  ISO_EQ_FREQUENCIES,
  ISO_PEAKING_Q,
  MIN_BAND_GAIN_DB,
  MAX_BAND_GAIN_DB,
  MIN_PREAMP_GAIN_DB,
  MAX_PREAMP_GAIN_DB,
  MIN_STEREO_BALANCE,
  MAX_STEREO_BALANCE,
  HEADROOM_CEILING_DB,
  DEFAULT_EQ_BANDS,
  computePeakCombinedGain,
  computePreAttenuationGain,
  calculateAudioEnergy,
  generateProceduralHarmonicPulse,
} from './dsp';

const mediaElementSourceCache = new WeakMap<
  HTMLAudioElement,
  { ctx: AudioContext; source: MediaElementAudioSourceNode }
>();

export interface DeckDspFrame {
  readonly gain?: number;
  readonly bassGainDb?: number;
  readonly midGainDb?: number;
  readonly highGainDb?: number;
  readonly highpassHz?: number;
  readonly highpassQ?: number;
  readonly lowpassHz?: number;
  readonly lowpassQ?: number;
  readonly echoSend?: number;
  readonly echoDelaySec?: number;
  readonly echoFeedback?: number;
  readonly echoReturnGain?: number;
  readonly pan?: number;
  readonly reverbSend?: number;         // 0..0.95 stereo ConvolverNode send
  readonly reverbReturnGain?: number;   // 0..1.2 wet reverb return
  readonly echoFilterHz?: number;       // 250..12000 sweepable echo feedback LPF
  readonly freezeEcho?: boolean;        // high-feedback wash hold + echo tail
  readonly vocalIsolate?: number;       // 0..1 stem-style acapella focus (HPF ~320Hz + LPF ~4.5kHz + +3dB @ 1.8kHz)
  readonly midCarve?: number;           // 0..1 reciprocal -6dB @ 1.6kHz mid pocket for incoming/outgoing vocal clash prevention
  readonly stutterSubdivision?: number; // beat subdivision: 4, 2, 1, 0.5, 0.25, 0.125 (0 = off)
  readonly stutterWet?: number;         // 0..1 wet AudioWorklet beat-repeat / slip-loop mix
  readonly stutterBeatSec?: number;     // beat period in seconds (e.g. 60/bpm)
  readonly tranceGateDepth?: number;    // 0..1 16th-note trance-gate rhythmic slice
  readonly drive?: number;              // 0..1 filter resonance / tension push (allows resonant HPF/LPF Q up to 4.0 cleanly)
  readonly paramRampSec?: number;       // 0.004..0.05 AudioParam smoothing override
}

function createClubReverbImpulseBuffer(
  ctx: AudioContext,
  durationSec = 1.8
): AudioBuffer | null {
  if (typeof ctx.createBuffer !== 'function') return null;
  const sampleRate =
    Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 44_100;
  const length = Math.max(1024, Math.round(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  let seedL = 0x9e3779b9;
  let seedR = 0x85ebca6b;
  const nextRandL = () => {
    seedL ^= seedL << 13;
    seedL ^= seedL >>> 17;
    seedL ^= seedL << 5;
    return ((seedL >>> 0) / 0xffffffff) * 2 - 1;
  };
  const nextRandR = () => {
    seedR ^= seedR << 13;
    seedR ^= seedR >>> 17;
    seedR ^= seedR << 5;
    return ((seedR >>> 0) / 0xffffffff) * 2 - 1;
  };

  const preDelaySamples = Math.round(sampleRate * 0.012);
  const attackSamples = Math.max(1, Math.round(sampleRate * 0.018));
  const tailFadeStart = Math.floor(length * 0.9);
  const tailFadeSpan = Math.max(1, length - tailFadeStart);

  let lpL = 0;
  let lpR = 0;
  let peak = 0;

  for (let i = 0; i < length; i++) {
    if (i < preDelaySamples) {
      left[i] = 0;
      right[i] = 0;
      continue;
    }
    const activeIdx = i - preDelaySamples;
    const tNorm = activeIdx / Math.max(1, length - preDelaySamples);
    const attack = activeIdx < attackSamples ? activeIdx / attackSamples : 1;
    const decay = Math.exp(-5.8 * tNorm);
    const tailFade =
      i >= tailFadeStart
        ? 0.5 * (1 + Math.cos(Math.PI * ((i - tailFadeStart) / tailFadeSpan)))
        : 1;
    const env = attack * decay * tailFade;

    // Progressive high-frequency air damping so long club tails sound warm instead of metallic
    const dampAlpha = 0.62 - 0.46 * tNorm;
    lpL += dampAlpha * (nextRandL() - lpL);
    lpR += dampAlpha * (nextRandR() - lpR);

    const sL = lpL * env;
    const sR = lpR * env;
    left[i] = sL;
    right[i] = sR;
    const absMax = Math.max(Math.abs(sL), Math.abs(sR));
    if (absMax > peak) peak = absMax;
  }

  // Subtle asymmetric stereo early reflections in the 14..61ms club room zone
  const earlyTapsL: readonly [number, number][] = [
    [0.014, 0.36],
    [0.023, -0.28],
    [0.037, 0.22],
    [0.053, -0.16],
  ];
  const earlyTapsR: readonly [number, number][] = [
    [0.017, -0.34],
    [0.029, 0.27],
    [0.043, -0.21],
    [0.061, 0.15],
  ];
  for (const [sec, amp] of earlyTapsL) {
    const idx = Math.round(sec * sampleRate);
    if (idx < length) left[idx] += amp;
  }
  for (const [sec, amp] of earlyTapsR) {
    const idx = Math.round(sec * sampleRate);
    if (idx < length) right[idx] += amp;
  }

  const normScale = peak > 1e-4 ? 0.28 / Math.max(peak, 0.45) : 0.28;
  for (let i = 0; i < length; i++) {
    left[i] *= normScale;
    right[i] *= normScale;
  }

  return buffer;
}

export class SoundCore implements ISoundCore {
  private static readonly SILENT_FRAME_THRESHOLD = 30;

  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private sourceNodeB: MediaElementAudioSourceNode | null = null;
  private deckGainA: GainNode | null = null;
  private deckGainB: GainNode | null = null;
  private deckBassA: BiquadFilterNode | null = null;
  private deckBassB: BiquadFilterNode | null = null;
  private deckMidA: BiquadFilterNode | null = null;
  private deckMidB: BiquadFilterNode | null = null;
  private deckHighA: BiquadFilterNode | null = null;
  private deckHighB: BiquadFilterNode | null = null;
  private deckFilterA: BiquadFilterNode | null = null;
  private deckFilterB: BiquadFilterNode | null = null;
  private deckLowpassA: BiquadFilterNode | null = null;
  private deckLowpassB: BiquadFilterNode | null = null;
  private deckPanA: StereoPannerNode | null = null;
  private deckPanB: StereoPannerNode | null = null;
  private deckFxGateA: GainNode | null = null;
  private deckFxGateB: GainNode | null = null;
  private deckFxWorkletA: AudioWorkletNode | null = null;
  private deckFxWorkletB: AudioWorkletNode | null = null;
  private deckFxWorkletPendingA = false;
  private deckFxWorkletPendingB = false;
  private deckFxFallbackStateA: DjFxFallbackScheduleState = { untilSec: 0, signature: 'off' };
  private deckFxFallbackStateB: DjFxFallbackScheduleState = { untilSec: 0, signature: 'off' };
  private deckEchoSendA: GainNode | null = null;
  private deckEchoSendB: GainNode | null = null;
  private echoHpFilter: BiquadFilterNode | null = null;
  private echoDelayNode: DelayNode | null = null;
  private echoLpFilter: BiquadFilterNode | null = null;
  private echoFeedbackGain: GainNode | null = null;
  private echoReturn: GainNode | null = null;
  private echoPingPongDelay: DelayNode | null = null;
  private echoPingPongPan: StereoPannerNode | null = null;
  private echoPingPongSplitter: ChannelSplitterNode | null = null;
  private echoPingPongMerger: ChannelMergerNode | null = null;
  private echoPingPongReturn: GainNode | null = null;
  private deckReverbSendA: GainNode | null = null;
  private deckReverbSendB: GainNode | null = null;
  private reverbHpFilter: BiquadFilterNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private preampGainNode: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private analyserNode: AnalyserNode | null = null;
  private preAttenuationGainNode: GainNode | null = null;
  private monoDownmixNode: GainNode | null = null;
  private stereoPannerNode: StereoPannerNode | null = null;
  private masterGainNode: GainNode | null = null;
  private masterLimiterNode: DynamicsCompressorNode | null = null;
  private workletLimiterNode: AudioWorkletNode | null = null;

  // Dual-Element + Dual-Deck Audio Architecture
  private dspAudio: HTMLAudioElement | null = null;
  private deck2Audio: HTMLAudioElement | null = null;
  private nativeAudio: HTMLAudioElement | null = null;
  private activeElement: HTMLAudioElement | null = null;
  private activeDspSlot: 'A' | 'B' = 'A';

  private currentBands: EqualizerBand[] = DEFAULT_EQ_BANDS.map((b) => ({ ...b }));
  private isInitialized = false;
  private analysisAvailable = true;
  private degradationReason?: DegradationReason;
  private masterVolume = 1.0;
  private preampGainDb = 0.0;
  private stereoBalance = 0.0;
  private isMono = false;
  private peakCombinedGainDb = 0.0;
  private preAttenuationGainDb = 0.0;
  private readonly spectrum = new Uint8Array(128);
  private freqDataBuffer: Uint8Array | null = null;
  private timeDomainFloatBuffer: Float32Array | null = null;
  private timeDomainByteBuffer: Uint8Array | null = null;

  private routeSeq = 0;
  private routeAbortController: AbortController | null = null;
  private consecutiveSilentFrames = 0;
  private sourceAttachFailed = false;

  public get state(): SoundCoreState {
    return {
      isInitialized: this.isInitialized,
      contextState: this.audioCtx ? (this.audioCtx.state as SoundCoreState['contextState']) : 'uninitialized',
      analysisAvailable: this.analysisAvailable,
      degradationReason: this.degradationReason,
      masterVolume: this.masterVolume,
      preampGainDb: this.preampGainDb,
      stereoBalance: this.stereoBalance,
      isMono: this.isMono,
      peakCombinedGainDb: this.peakCombinedGainDb,
      preAttenuationGainDb: this.preAttenuationGainDb,
      bands: Object.freeze([...this.currentBands]),
    };
  }

  public getActiveElement(): HTMLAudioElement | null {
    return this.activeElement;
  }

  public getActiveDspSlot(): 'A' | 'B' {
    return this.activeDspSlot;
  }

  public getDeckElement(slot: 'A' | 'B'): HTMLAudioElement | null {
    return slot === 'A' ? this.dspAudio : this.deck2Audio;
  }

  public setActiveDspSlot(slot: 'A' | 'B'): void {
    this.activeDspSlot = slot;
    const el = slot === 'A' ? this.dspAudio : this.deck2Audio;
    if (el) {
      this.activeElement = el;
    }
  }

  public setDeckGains(gainA: number, gainB: number): void {
    const safeA = Number.isFinite(gainA) ? Math.max(0, Math.min(1, gainA)) : 1;
    const safeB = Number.isFinite(gainB) ? Math.max(0, Math.min(1, gainB)) : 0;
    this.setAudioParamSmooth(this.deckGainA?.gain, safeA, 0.008);
    this.setAudioParamSmooth(this.deckGainB?.gain, safeB, 0.008);
  }

  public setDeckDjState(slot: 'A' | 'B', state: DeckDspFrame): void {
    const rampSec =
      typeof state.paramRampSec === 'number' && Number.isFinite(state.paramRampSec)
        ? Math.max(0.003, Math.min(0.05, state.paramRampSec))
        : 0.02;

    const safeGain = Number.isFinite(state.gain) ? Math.max(0, Math.min(1, state.gain!)) : 1;
    const safeBass =
      typeof state.bassGainDb === 'number' && Number.isFinite(state.bassGainDb)
        ? Math.max(-24, Math.min(6, state.bassGainDb))
        : 0;
    const safeMid =
      typeof state.midGainDb === 'number' && Number.isFinite(state.midGainDb)
        ? Math.max(-18, Math.min(6, state.midGainDb))
        : 0;
    const safeHigh =
      typeof state.highGainDb === 'number' && Number.isFinite(state.highGainDb)
        ? Math.max(-18, Math.min(6, state.highGainDb))
        : 0;
    const safeVocalIsolate =
      typeof state.vocalIsolate === 'number' && Number.isFinite(state.vocalIsolate)
        ? Math.max(0, Math.min(1, state.vocalIsolate))
        : 0;
    const safeMidCarve =
      typeof state.midCarve === 'number' && Number.isFinite(state.midCarve)
        ? Math.max(0, Math.min(1, state.midCarve))
        : 0;
    const safeDrive =
      typeof state.drive === 'number' && Number.isFinite(state.drive)
        ? Math.max(0, Math.min(1, state.drive))
        : 0;

    const baseHpf =
      typeof state.highpassHz === 'number' && Number.isFinite(state.highpassHz)
        ? Math.max(20, Math.min(4800, state.highpassHz))
        : 20;
    const baseLpf =
      typeof state.lowpassHz === 'number' && Number.isFinite(state.lowpassHz)
        ? Math.max(250, Math.min(22_000, state.lowpassHz))
        : 22_000;

    const vocalHpf = 20 + (320 - 20) * safeVocalIsolate;
    const safeHpf = Math.max(baseHpf, vocalHpf);
    const vocalLpf = 22_000 * Math.pow(4500 / 22_000, safeVocalIsolate);
    const safeLpf = Math.min(baseLpf, vocalLpf);

    const maxHpfQ = safeDrive > 0 ? 4.0 : 2.2;
    const maxLpfQ = safeDrive > 0 ? 4.0 : 2.0;
    const rawHpfQ =
      typeof state.highpassQ === 'number' && Number.isFinite(state.highpassQ)
        ? state.highpassQ
        : 0.707;
    const rawLpfQ =
      typeof state.lowpassQ === 'number' && Number.isFinite(state.lowpassQ)
        ? state.lowpassQ
        : 0.707;
    const driveHpfBoost = safeDrive > 0 && safeHpf > 35 ? 0.707 + safeDrive * 2.8 : 0.707;
    const driveLpfBoost = safeDrive > 0 && safeLpf < 18_000 ? 0.707 + safeDrive * 2.6 : 0.707;
    const safeHpfQ = Math.max(0.5, Math.min(maxHpfQ, Math.max(rawHpfQ, driveHpfBoost)));
    const safeLpfQ = Math.max(0.5, Math.min(maxLpfQ, Math.max(rawLpfQ, driveLpfBoost)));

    const effectiveMidDb = Math.max(
      -18,
      Math.min(8, safeMid + 3.0 * safeVocalIsolate - 6.0 * safeMidCarve)
    );
    let effectiveMidFreq = 1650;
    let effectiveMidQ = 0.85;
    if (safeVocalIsolate > 0.001 || safeMidCarve > 0.001) {
      const weight = safeVocalIsolate + safeMidCarve;
      effectiveMidFreq = Math.round((1800 * safeVocalIsolate + 1600 * safeMidCarve) / weight);
      effectiveMidQ = 0.85 + 0.25 * safeVocalIsolate + 0.1 * safeMidCarve;
    }

    const safeEchoSend =
      typeof state.echoSend === 'number' && Number.isFinite(state.echoSend)
        ? Math.max(0, Math.min(0.85, state.echoSend))
        : 0;
    const safeEchoDelay =
      typeof state.echoDelaySec === 'number' && Number.isFinite(state.echoDelaySec)
        ? Math.max(0.08, Math.min(1.4, state.echoDelaySec))
        : 0.375;
    const freezeActive = state.freezeEcho === true;
    // Clamp feedback <= 0.50 during normal echo so tails converge cleanly; freezeEcho allows up to 0.91 hold
    const safeEchoFeedback = freezeActive
      ? typeof state.echoFeedback === 'number' && Number.isFinite(state.echoFeedback)
        ? Math.max(0, Math.min(0.91, Math.max(state.echoFeedback, 0.86)))
        : 0.88
      : typeof state.echoFeedback === 'number' && Number.isFinite(state.echoFeedback)
        ? Math.max(0, Math.min(0.50, state.echoFeedback))
        : 0.40;
    const safeEchoFilterHz =
      typeof state.echoFilterHz === 'number' && Number.isFinite(state.echoFilterHz)
        ? Math.max(250, Math.min(12_000, state.echoFilterHz))
        : 1850;
    const safeReverbSend =
      typeof state.reverbSend === 'number' && Number.isFinite(state.reverbSend)
        ? Math.max(0, Math.min(0.95, state.reverbSend))
        : 0;
    const safePan =
      !this.isMono && typeof state.pan === 'number' && Number.isFinite(state.pan)
        ? Math.max(-0.25, Math.min(0.25, state.pan))
        : 0;

    this.ensureDeckDjFilters(slot);
    const gainNode = slot === 'A' ? this.deckGainA : this.deckGainB;
    const bassNode = slot === 'A' ? this.deckBassA : this.deckBassB;
    const midNode = slot === 'A' ? this.deckMidA : this.deckMidB;
    const highNode = slot === 'A' ? this.deckHighA : this.deckHighB;
    const filterNode = slot === 'A' ? this.deckFilterA : this.deckFilterB;
    const lowpassNode = slot === 'A' ? this.deckLowpassA : this.deckLowpassB;
    const panNode = slot === 'A' ? this.deckPanA : this.deckPanB;
    const echoSendNode = slot === 'A' ? this.deckEchoSendA : this.deckEchoSendB;
    const reverbSendNode = slot === 'A' ? this.deckReverbSendA : this.deckReverbSendB;
    const fxGateNode = slot === 'A' ? this.deckFxGateA : this.deckFxGateB;
    const fxWorkletNode = slot === 'A' ? this.deckFxWorkletA : this.deckFxWorkletB;
    const fallbackState = slot === 'A' ? this.deckFxFallbackStateA : this.deckFxFallbackStateB;

    this.setAudioParamSmooth(gainNode?.gain, safeGain, rampSec);
    this.setAudioParamSmooth(bassNode?.gain, safeBass, rampSec);
    this.setAudioParamSmooth(midNode?.gain, effectiveMidDb, rampSec);
    this.setAudioParamSmooth(midNode?.frequency, effectiveMidFreq, rampSec);
    this.setAudioParamSmooth(midNode?.Q, effectiveMidQ, rampSec);
    this.setAudioParamSmooth(highNode?.gain, safeHigh, rampSec);
    this.setAudioParamSmooth(filterNode?.frequency, safeHpf, rampSec);
    this.setAudioParamSmooth(filterNode?.Q, safeHpfQ, rampSec);
    this.setAudioParamSmooth(lowpassNode?.frequency, safeLpf, rampSec);
    this.setAudioParamSmooth(lowpassNode?.Q, safeLpfQ, rampSec);
    this.setAudioParamSmooth(panNode?.pan, safePan, rampSec);
    this.setAudioParamSmooth(echoSendNode?.gain, safeEchoSend, rampSec);
    this.setAudioParamSmooth(reverbSendNode?.gain, safeReverbSend, rampSec);
    this.setAudioParamSmooth(this.echoPingPongPan?.pan, this.isMono ? 0 : 0.55, rampSec);

    if (safeEchoSend > 0.001 || typeof state.echoFilterHz === 'number') {
      this.setAudioParamSmooth(this.echoLpFilter?.frequency, safeEchoFilterHz, rampSec);
    }

    const delayRampSec = Math.max(0.012, rampSec);
    if (
      typeof state.echoDelaySec === 'number' &&
      Number.isFinite(state.echoDelaySec) &&
      (safeEchoSend > 0.001 || (this.echoReturn?.gain.value ?? 0) < 0.02)
    ) {
      this.setAudioParamSmooth(this.echoDelayNode?.delayTime, safeEchoDelay, delayRampSec);
      this.setAudioParamSmooth(
        this.echoPingPongDelay?.delayTime,
        Math.max(0.04, Math.min(1.4, safeEchoDelay * 0.5)),
        delayRampSec
      );
    }
    if (safeEchoSend > 0.001 || freezeActive) {
      const targetReturn =
        typeof state.echoReturnGain === 'number' && Number.isFinite(state.echoReturnGain)
          ? Math.max(0, Math.min(1, state.echoReturnGain))
          : 1;
      this.setAudioParamSmooth(this.echoReturn?.gain, targetReturn, rampSec);
      this.setAudioParamSmooth(this.echoPingPongReturn?.gain, targetReturn * 0.55, rampSec);
      this.setAudioParamSmooth(this.echoFeedbackGain?.gain, safeEchoFeedback, rampSec);
    } else {
      if (typeof state.echoReturnGain === 'number' && Number.isFinite(state.echoReturnGain)) {
        const clampedReturn = Math.max(0, Math.min(1, state.echoReturnGain));
        this.setAudioParamSmooth(this.echoReturn?.gain, clampedReturn, rampSec);
        this.setAudioParamSmooth(this.echoPingPongReturn?.gain, clampedReturn * 0.55, rampSec);
      }
      if (state.freezeEcho === false) {
        this.setAudioParamSmooth(this.echoFeedbackGain?.gain, safeEchoFeedback, rampSec);
      }
    }

    if (safeReverbSend > 0.001) {
      const targetReverbReturn =
        typeof state.reverbReturnGain === 'number' && Number.isFinite(state.reverbReturnGain)
          ? Math.max(0, Math.min(1.2, state.reverbReturnGain))
          : 1;
      this.setAudioParamSmooth(this.reverbReturn?.gain, targetReverbReturn, rampSec);
    } else if (typeof state.reverbReturnGain === 'number' && Number.isFinite(state.reverbReturnGain)) {
      this.setAudioParamSmooth(
        this.reverbReturn?.gain,
        Math.max(0, Math.min(1.2, state.reverbReturnGain)),
        rampSec
      );
    }

    const fxParams = {
      stutterSubdivision: state.stutterSubdivision,
      stutterWet: state.stutterWet,
      stutterBeatSec: state.stutterBeatSec,
      tranceGateDepth: state.tranceGateDepth,
    };
    if (fxWorkletNode) {
      setDjFxWorkletParams(fxWorkletNode, this.audioCtx, { ...fxParams, rampSec });
      applyDjFxFallbackGain(fxGateNode?.gain, this.audioCtx, {}, fallbackState, rampSec);
    } else {
      applyDjFxFallbackGain(fxGateNode?.gain, this.audioCtx, fxParams, fallbackState, rampSec);
    }
  }

  private ensureDeckDjFilters(slot: 'A' | 'B'): void {
    const ctx = this.audioCtx;
    const gainNode = slot === 'A' ? this.deckGainA : this.deckGainB;
    const preamp = this.preampGainNode;
    if (!ctx || !gainNode || !preamp || typeof ctx.createBiquadFilter !== 'function') return;

    const existingBass = slot === 'A' ? this.deckBassA : this.deckBassB;
    if (existingBass) return;

    const bass = ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.value = 135;
    bass.gain.value = 0;

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1650;
    mid.Q.value = 0.85;
    mid.gain.value = 0;

    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 5800;
    high.gain.value = 0;

    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 20;
    hpf.Q.value = 0.707;

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 22_000;
    lpf.Q.value = 0.707;

    const fxGate = typeof ctx.createGain === 'function' ? ctx.createGain() : null;
    if (fxGate) fxGate.gain.value = 1;

    const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = 0;

    try {
      gainNode.disconnect(preamp);
    } catch {}
    gainNode.connect(bass);
    bass.connect(mid);
    mid.connect(high);
    high.connect(hpf);
    hpf.connect(lpf);

    const postFilterTap: AudioNode = fxGate ?? lpf;
    if (fxGate) {
      lpf.connect(fxGate);
    }
    if (pan) {
      postFilterTap.connect(pan);
      pan.connect(preamp);
    } else {
      postFilterTap.connect(preamp);
    }

    if (slot === 'A') {
      this.deckBassA = bass;
      this.deckMidA = mid;
      this.deckHighA = high;
      this.deckFilterA = hpf;
      this.deckLowpassA = lpf;
      this.deckFxGateA = fxGate;
      this.deckPanA = pan;
    } else {
      this.deckBassB = bass;
      this.deckMidB = mid;
      this.deckHighB = high;
      this.deckFilterB = hpf;
      this.deckLowpassB = lpf;
      this.deckFxGateB = fxGate;
      this.deckPanB = pan;
    }

    // Splice audio-thread Beat-Repeat + 16th-note Trance-Gate AudioWorklet between lpf -> fxGate when supported
    if (fxGate && isFlowDjFxWorkletSupported(ctx)) {
      const syncWorklet = createFlowDjFxWorkletNodeSync(ctx);
      if (syncWorklet) {
        try {
          lpf.disconnect(fxGate);
          lpf.connect(syncWorklet);
          syncWorklet.connect(fxGate);
          if (slot === 'A') this.deckFxWorkletA = syncWorklet;
          else this.deckFxWorkletB = syncWorklet;
        } catch {
          try {
            syncWorklet.disconnect();
            lpf.connect(fxGate);
          } catch {}
        }
      } else {
        const isPending = slot === 'A' ? this.deckFxWorkletPendingA : this.deckFxWorkletPendingB;
        if (!isPending) {
          if (slot === 'A') this.deckFxWorkletPendingA = true;
          else this.deckFxWorkletPendingB = true;

          void createFlowDjFxWorkletNode(ctx).then((worklet) => {
            if (slot === 'A') this.deckFxWorkletPendingA = false;
            else this.deckFxWorkletPendingB = false;

            const currentBass = slot === 'A' ? this.deckBassA : this.deckBassB;
            if (!worklet || !this.isInitialized || this.audioCtx !== ctx || currentBass !== bass) {
              if (worklet) {
                try { worklet.disconnect(); } catch {}
              }
              return;
            }
            try {
              lpf.disconnect(fxGate);
              lpf.connect(worklet);
              worklet.connect(fxGate);
              if (slot === 'A') {
                this.deckFxWorkletA = worklet;
                applyDjFxFallbackGain(fxGate.gain, ctx, {}, this.deckFxFallbackStateA, 0.01);
              } else {
                this.deckFxWorkletB = worklet;
                applyDjFxFallbackGain(fxGate.gain, ctx, {}, this.deckFxFallbackStateB, 0.01);
              }
            } catch {
              try {
                worklet.disconnect();
                lpf.connect(fxGate);
              } catch {}
            }
          });
        }
      }
    }

    if (typeof ctx.createDelay === 'function') {
      if (!this.echoDelayNode) {
        const echoHp = ctx.createBiquadFilter();
        echoHp.type = 'highpass';
        echoHp.frequency.value = 300;
        echoHp.Q.value = 0.707;

        const delay = ctx.createDelay(1.5);
        delay.delayTime.value = 0.375;

        const echoLp = ctx.createBiquadFilter();
        echoLp.type = 'lowpass';
        echoLp.frequency.value = 1850;
        echoLp.Q.value = 0.707;

        const fb = ctx.createGain();
        fb.gain.value = 0;

        echoHp.connect(delay);
        delay.connect(echoLp);
        echoLp.connect(fb);
        fb.connect(delay);
        const wet = ctx.createGain();
        wet.gain.value = 0;
        echoLp.connect(wet);
        wet.connect(preamp);
        this.echoReturn = wet;

        this.echoHpFilter = echoHp;
        this.echoDelayNode = delay;
        this.echoLpFilter = echoLp;
        this.echoFeedbackGain = fb;

        // Stereo ping-pong cross-tap (guarded behind full stereo channel routing so unit mocks remain intact)
        if (
          typeof ctx.createChannelSplitter === 'function' &&
          typeof ctx.createChannelMerger === 'function' &&
          typeof ctx.createStereoPanner === 'function'
        ) {
          try {
            const ppDelay = ctx.createDelay(1.5);
            ppDelay.delayTime.value = 0.1875;
            const ppSplitter = ctx.createChannelSplitter(2);
            const ppMerger = ctx.createChannelMerger(2);
            const ppPan = ctx.createStereoPanner();
            ppPan.pan.value = this.isMono ? 0 : 0.55;
            const ppReturn = ctx.createGain();
            ppReturn.gain.value = 0;

            echoLp.connect(ppDelay);
            ppDelay.connect(ppSplitter);
            ppSplitter.connect(ppMerger, 0, 1);
            ppSplitter.connect(ppMerger, 1, 0);
            ppMerger.connect(ppPan);
            ppPan.connect(ppReturn);
            ppReturn.connect(preamp);

            this.echoPingPongDelay = ppDelay;
            this.echoPingPongSplitter = ppSplitter;
            this.echoPingPongMerger = ppMerger;
            this.echoPingPongPan = ppPan;
            this.echoPingPongReturn = ppReturn;
          } catch {
            // Safely omit ping-pong tap if partial Web Audio implementation throws
          }
        }
      }

      const send = ctx.createGain();
      send.gain.value = 0;
      postFilterTap.connect(send);
      send.connect(this.echoHpFilter ?? this.echoDelayNode);
      if (slot === 'A') this.deckEchoSendA = send;
      else this.deckEchoSendB = send;
    }

    if (typeof ctx.createConvolver === 'function' && typeof ctx.createBuffer === 'function') {
      if (!this.reverbConvolver) {
        try {
          const reverbHp = ctx.createBiquadFilter();
          reverbHp.type = 'highpass';
          reverbHp.frequency.value = 240;
          reverbHp.Q.value = 0.707;

          const convolver = ctx.createConvolver();
          convolver.normalize = true;
          const ir = createClubReverbImpulseBuffer(ctx, 1.8);
          if (ir) {
            convolver.buffer = ir;
          }

          const revWet = ctx.createGain();
          revWet.gain.value = 0;

          reverbHp.connect(convolver);
          convolver.connect(revWet);
          revWet.connect(preamp);

          this.reverbHpFilter = reverbHp;
          this.reverbConvolver = convolver;
          this.reverbReturn = revWet;
        } catch {
          // Safely skip reverb bus if partial Web Audio mock throws
        }
      }

      if (this.reverbHpFilter && this.reverbConvolver) {
        const revSend = ctx.createGain();
        revSend.gain.value = 0;
        postFilterTap.connect(revSend);
        revSend.connect(this.reverbHpFilter);
        if (slot === 'A') this.deckReverbSendA = revSend;
        else this.deckReverbSendB = revSend;
      }
    }
  }

  public resetDeckDjFilters(options?: { preservePlaybackRate?: boolean }): void {
    const now = this.audioCtx?.currentTime ?? 0;
    // Stopping the send alone leaves up to one delay/reverb buffer audible after a call or pause.
    if (this.echoReturn) {
      this.echoReturn.gain.cancelScheduledValues?.(now);
      this.setAudioParamSmooth(this.echoReturn.gain, 0, 0.008);
    }
    if (this.echoPingPongReturn) {
      this.echoPingPongReturn.gain.cancelScheduledValues?.(now);
      this.setAudioParamSmooth(this.echoPingPongReturn.gain, 0, 0.008);
    }
    if (this.reverbReturn) {
      this.reverbReturn.gain.cancelScheduledValues?.(now);
      this.setAudioParamSmooth(this.reverbReturn.gain, 0, 0.008);
    }
    if (this.deckFxGateA) {
      this.deckFxGateA.gain.cancelScheduledValues?.(now);
      this.setAudioParamSmooth(this.deckFxGateA.gain, 1, 0.008);
    }
    if (this.deckFxGateB) {
      this.deckFxGateB.gain.cancelScheduledValues?.(now);
      this.setAudioParamSmooth(this.deckFxGateB.gain, 1, 0.008);
    }
    this.deckFxFallbackStateA = { untilSec: 0, signature: 'off' };
    this.deckFxFallbackStateB = { untilSec: 0, signature: 'off' };
    resetDjFxWorkletParams(this.deckFxWorkletA, this.audioCtx);
    resetDjFxWorkletParams(this.deckFxWorkletB, this.audioCtx);

    this.setAudioParamSmooth(this.deckBassA?.gain, 0);
    this.setAudioParamSmooth(this.deckBassB?.gain, 0);
    this.setAudioParamSmooth(this.deckMidA?.gain, 0);
    this.setAudioParamSmooth(this.deckMidB?.gain, 0);
    this.setAudioParamSmooth(this.deckMidA?.frequency, 1650);
    this.setAudioParamSmooth(this.deckMidB?.frequency, 1650);
    this.setAudioParamSmooth(this.deckMidA?.Q, 0.85);
    this.setAudioParamSmooth(this.deckMidB?.Q, 0.85);
    this.setAudioParamSmooth(this.deckHighA?.gain, 0);
    this.setAudioParamSmooth(this.deckHighB?.gain, 0);
    this.setAudioParamSmooth(this.deckFilterA?.frequency, 20);
    this.setAudioParamSmooth(this.deckFilterB?.frequency, 20);
    this.setAudioParamSmooth(this.deckFilterA?.Q, 0.707);
    this.setAudioParamSmooth(this.deckFilterB?.Q, 0.707);
    this.setAudioParamSmooth(this.deckLowpassA?.frequency, 22_000);
    this.setAudioParamSmooth(this.deckLowpassB?.frequency, 22_000);
    this.setAudioParamSmooth(this.deckLowpassA?.Q, 0.707);
    this.setAudioParamSmooth(this.deckLowpassB?.Q, 0.707);
    this.setAudioParamSmooth(this.deckPanA?.pan, 0);
    this.setAudioParamSmooth(this.deckPanB?.pan, 0);
    this.setAudioParamSmooth(this.deckEchoSendA?.gain, 0);
    this.setAudioParamSmooth(this.deckEchoSendB?.gain, 0);
    this.setAudioParamSmooth(this.deckReverbSendA?.gain, 0);
    this.setAudioParamSmooth(this.deckReverbSendB?.gain, 0);
    this.setAudioParamSmooth(this.echoFeedbackGain?.gain, 0);
    this.setAudioParamSmooth(this.echoLpFilter?.frequency, 1850);
    this.setAudioParamSmooth(this.echoPingPongPan?.pan, this.isMono ? 0 : 0.55);
    if (!options?.preservePlaybackRate) {
      if (this.dspAudio) this.dspAudio.playbackRate = 1;
      if (this.deck2Audio) this.deck2Audio.playbackRate = 1;
    }
  }

  public getFlowDspDiagnostics(): {
    hasLimiter: boolean;
    workletActive: boolean;
    deckFiltersInitialized: boolean;
    hasReverbBus: boolean;
    hasPingPongEcho: boolean;
    djFxWorkletActive: boolean;
  } {
    return {
      hasLimiter: Boolean(this.masterLimiterNode || this.workletLimiterNode),
      workletActive: Boolean(this.workletLimiterNode),
      deckFiltersInitialized: Boolean(this.deckBassA || this.deckBassB),
      hasReverbBus: Boolean(this.reverbConvolver),
      hasPingPongEcho: Boolean(this.echoPingPongDelay),
      djFxWorkletActive: Boolean(this.deckFxWorkletA || this.deckFxWorkletB),
    };
  }

  public getAnalyserNode(): AnalyserNode | null {
    return this.analyserNode;
  }

  private setAudioParamSmooth(param: AudioParam | undefined | null, value: number, timeConstant = 0.02): void {
    if (!param || !Number.isFinite(value)) return;
    if (this.audioCtx && typeof param.setTargetAtTime === 'function') {
      param.setTargetAtTime(value, this.audioCtx.currentTime, timeConstant);
    } else {
      param.value = value;
    }
  }

  private recalculateHeadroomCompensation(): void {
    const gains = this.currentBands.map((b) => b.gainDb);
    this.peakCombinedGainDb = computePeakCombinedGain(gains, this.preampGainDb);
    this.preAttenuationGainDb = computePreAttenuationGain(gains, this.preampGainDb);

    if (this.audioCtx && this.preAttenuationGainNode) {
      const linearGain = Math.pow(10, this.preAttenuationGainDb / 20);
      this.setAudioParamSmooth(this.preAttenuationGainNode.gain, linearGain);
    }
  }

  public async initialize(
    dspAudio: HTMLAudioElement,
    nativeAudio: HTMLAudioElement,
    customAudioCtx?: AudioContext,
    deck2Audio?: HTMLAudioElement
  ): Promise<void> {
    if (this.isInitialized) return;

    this.dspAudio = dspAudio;
    this.deck2Audio = deck2Audio ?? null;
    this.nativeAudio = nativeAudio;
    this.activeElement = null;
    this.activeDspSlot = 'A';
    this.analysisAvailable = true;
    this.degradationReason = undefined;
    this.consecutiveSilentFrames = 0;
    this.sourceAttachFailed = false;

    // Keep dspAudio and deck2Audio at unity so pre-master-gain AnalyserNode receives full-scale signal
    if (this.dspAudio) {
      this.dspAudio.volume = 1.0;
      this.dspAudio.muted = false;
    }
    if (this.deck2Audio) {
      this.deck2Audio.volume = 1.0;
      this.deck2Audio.muted = false;
    }
    if (this.nativeAudio) {
      this.nativeAudio.volume = this.masterVolume;
    }

    const cachedEntry = this.dspAudio ? mediaElementSourceCache.get(this.dspAudio) : undefined;
    const reusedCachedCtx = Boolean(!customAudioCtx && cachedEntry && cachedEntry.ctx && cachedEntry.ctx.state !== 'closed');

    // Obtain or construct AudioContext
    if (customAudioCtx) {
      this.audioCtx = customAudioCtx;
    } else if (reusedCachedCtx && cachedEntry) {
      this.audioCtx = cachedEntry.ctx;
    } else if (typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        try {
        this.audioCtx = new AudioCtx({ latencyHint: 'playback' });
      } catch {
        this.audioCtx = new AudioCtx();
      }
      }
    } else if (typeof AudioContext !== 'undefined') {
      this.audioCtx = new AudioContext();
    }

    if (!this.audioCtx) {
      // Running in environment without Web Audio API (e.g. basic Node runtime)
      this.analysisAvailable = false;
      this.degradationReason = 'UNSUPPORTED';
      this.isInitialized = true;
      return;
    }

    const ctx = this.audioCtx;

    // 1. Create or reuse MediaElementAudioSourceNode (StrictMode double-mount safe)
    if (this.dspAudio && typeof ctx.createMediaElementSource === 'function') {
      if (cachedEntry && cachedEntry.ctx === ctx) {
        this.sourceNode = cachedEntry.source;
      } else {
        try {
          this.sourceNode = ctx.createMediaElementSource(this.dspAudio);
          mediaElementSourceCache.set(this.dspAudio, { ctx, source: this.sourceNode });
        } catch (err) {
          this.sourceAttachFailed = true;
          console.warn('[SoundCore] createMediaElementSource skipped or already attached:', err);
        }
      }
    }

    // 2. Create Preamp GainNode & Dual-Deck GainNodes upstream of EQ cascade
    this.preampGainNode = ctx.createGain();
    this.preampGainNode.gain.value = Math.pow(10, this.preampGainDb / 20);
    this.deckGainA = ctx.createGain();
    this.deckGainA.gain.value = 1.0;
    this.deckGainB = ctx.createGain();
    this.deckGainB.gain.value = 0.0;

    if (this.deck2Audio && typeof ctx.createMediaElementSource === 'function') {
      const cachedB = mediaElementSourceCache.get(this.deck2Audio);
      if (cachedB && cachedB.ctx === ctx) {
        this.sourceNodeB = cachedB.source;
      } else {
        try {
          this.sourceNodeB = ctx.createMediaElementSource(this.deck2Audio);
          mediaElementSourceCache.set(this.deck2Audio, { ctx, source: this.sourceNodeB });
        } catch {
          this.sourceNodeB = null;
        }
      }
    }

    // 3. Create 10 BiquadFilterNodes in series cascade
    this.eqFilters = [];
    for (let i = 0; i < ISO_EQ_FREQUENCIES.length; i++) {
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = ISO_EQ_FREQUENCIES[i];
      filter.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking';
      filter.Q.value = i === 0 || i === 9 ? 1.0 : ISO_PEAKING_Q;
      filter.gain.value = this.currentBands[i]?.gainDb ?? 0.0;
      this.eqFilters.push(filter);
    }

    // Wire baseline serial cascade: source -> deckGain -> preamp (DJ EQ filters splice lazily when setDeckDjState runs)
    if (this.sourceNode) {
      this.sourceNode.connect(this.deckGainA);
    }
    this.deckGainA.connect(this.preampGainNode);

    if (this.sourceNodeB) {
      this.sourceNodeB.connect(this.deckGainB);
    }
    this.deckGainB.connect(this.preampGainNode);
    this.preampGainNode.connect(this.eqFilters[0]);
    for (let i = 0; i < this.eqFilters.length - 1; i++) {
      this.eqFilters[i].connect(this.eqFilters[i + 1]);
    }

    // 4. Create AnalyserNode (2048 samples for sub-bass resolution)
    this.analyserNode = ctx.createAnalyser();
    this.analyserNode.fftSize = 2048;
    this.analyserNode.smoothingTimeConstant = 0.8;
    this.analyserNode.minDecibels = -90;
    this.analyserNode.maxDecibels = -10;
    this.freqDataBuffer = new Uint8Array(this.analyserNode.frequencyBinCount);
    this.timeDomainFloatBuffer = new Float32Array(this.analyserNode.fftSize);
    this.timeDomainByteBuffer = new Uint8Array(this.analyserNode.fftSize);

    // 5. Create Pre-Attenuation, Mono Downmix, Stereo Panner, and Master Gain nodes
    this.preAttenuationGainNode = ctx.createGain();
    this.recalculateHeadroomCompensation();
    this.preAttenuationGainNode.gain.value = Math.pow(10, this.preAttenuationGainDb / 20);

    this.monoDownmixNode = ctx.createGain();
    this.monoDownmixNode.gain.value = 1.0;
    this.monoDownmixNode.channelCount = this.isMono ? 1 : 2;
    this.monoDownmixNode.channelCountMode = this.isMono ? 'explicit' : 'max';
    this.monoDownmixNode.channelInterpretation = 'speakers';

    if (typeof ctx.createStereoPanner === 'function') {
      this.stereoPannerNode = ctx.createStereoPanner();
      this.stereoPannerNode.pan.value = this.stereoBalance;
    } else {
      this.stereoPannerNode = null;
    }

    this.masterGainNode = ctx.createGain();
    this.masterGainNode.gain.value = this.masterVolume;

    if (typeof ctx.createDynamicsCompressor === 'function') {
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.2;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;
      this.masterLimiterNode = limiter;
    } else {
      this.masterLimiterNode = null;
    }

    // 6. Connect Pre-Master-Gain Split Point after Band 9:
    //    Branch A (Tap-point): filter9 -> AnalyserNode (Visualizers & Spectrum, NO destination connection!)
    //    Branch B (Audio): filter9 -> preAttenuationGain -> monoDownmix -> [stereoPanner] -> masterGain -> [limiter] -> ctx.destination
    const lastFilter = this.eqFilters[this.eqFilters.length - 1];
    lastFilter.connect(this.analyserNode);
    lastFilter.connect(this.preAttenuationGainNode);
    this.preAttenuationGainNode.connect(this.monoDownmixNode);
    if (this.stereoPannerNode) {
      this.monoDownmixNode.connect(this.stereoPannerNode);
      this.stereoPannerNode.connect(this.masterGainNode);
    } else {
      this.monoDownmixNode.connect(this.masterGainNode);
    }
    if (this.masterLimiterNode) {
      this.masterGainNode.connect(this.masterLimiterNode);
      this.masterLimiterNode.connect(ctx.destination);
    } else {
      this.masterGainNode.connect(ctx.destination);
    }

    // Opportunistically attach off-thread AudioWorklet peak limiter when supported
    void createFlowLimiterWorkletNode(ctx).then((worklet) => {
      if (!worklet || !this.isInitialized || this.audioCtx !== ctx || !this.masterGainNode) {
        if (worklet) {
          try { worklet.disconnect(); } catch {}
        }
        return;
      }
      try {
        this.workletLimiterNode = worklet;
        this.masterGainNode.disconnect();
        this.masterGainNode.connect(worklet);
        if (this.masterLimiterNode) {
          worklet.connect(this.masterLimiterNode);
        } else {
          worklet.connect(ctx.destination);
        }
      } catch {
        this.workletLimiterNode = null;
      }
    });

    // Opportunistically pre-register DJ FX AudioWorklet module (creates zero nodes until ensureDeckDjFilters runs)
    if (isFlowDjFxWorkletSupported(ctx)) {
      void preloadFlowDjFxWorklet(ctx);
    }

    // If reusing a cached AudioContext suspended by a prior dispose() (e.g. StrictMode remount),
    // trigger non-blocking resume so live analysis recovers without stalling pre-gesture init.
    if (reusedCachedCtx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }

    // An OS interruption (for example a phone call) is a transport pause.
    // A plain suspension can still be recovered on explicit play.
    ctx.onstatechange = () => {
      if (ctx.state === 'interrupted' && this.audioCtx === ctx && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('gatekeep-audio-interrupted'));
      }
    };

    this.isInitialized = true;
  }

  public async routeStream(streamUrl: string, expectedCORS: boolean): Promise<void> {
    const seq = ++this.routeSeq;
    if (this.routeAbortController) {
      this.routeAbortController.abort();
      this.routeAbortController = null;
    }

    let corsValid = expectedCORS && !this.sourceAttachFailed;

    // Fast-path for same-origin, blob URLs, and verified CORS audio CDNs; preflight abortable check for unknown origins
    if (corsValid && typeof fetch !== 'undefined' && typeof window !== 'undefined') {
      let isSameOrigin = false;
      let isVerifiedCorsCdn = streamUrl.startsWith('blob:');
      const nonCorsLegacyHost = false;
      try {
        const parsed = new URL(streamUrl, window.location.origin);
        isSameOrigin = parsed.origin === window.location.origin;
        if (
          parsed.hostname === 'aac.saavncdn.com' ||
          parsed.hostname === 'tracks.monochrome.st'
        ) {
          isVerifiedCorsCdn = true;
        }
      } catch {
        isSameOrigin = streamUrl.startsWith('/');
      }

      if (nonCorsLegacyHost) {
        // Known un-headered host uses native audio path to prevent Web Audio zeroing.
        corsValid = false;
      } else if (isSameOrigin || isVerifiedCorsCdn) {
        corsValid = true;
      } else {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        this.routeAbortController = controller;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 2000) : null;
        try {
          const res = await fetch(streamUrl, {
            method: 'HEAD',
            mode: 'cors',
            ...(controller ? { signal: controller.signal } : {}),
          });
          corsValid = res.ok || (res.status === 405 && res.type === 'cors') || res.status === 429;
        } catch {
          corsValid = false;
        } finally {
          if (timeoutId !== null) clearTimeout(timeoutId);
          if (this.routeAbortController === controller) {
            this.routeAbortController = null;
          }
        }
      }
    }

    // Abort stale concurrent routeStream() calls before mutating any audio elements or state
    if (seq !== this.routeSeq) return;

    this.consecutiveSilentFrames = 0;

    if (corsValid && this.dspAudio) {
      // Route through active DSP deck (resetting standby deck cleanly)
      this.activeDspSlot = 'A';
      this.setDeckGains(1.0, 0.0);
      this.resetDeckDjFilters();
      if (this.deck2Audio) {
        this.deck2Audio.pause();
        if (typeof this.deck2Audio.removeAttribute === 'function') {
          this.deck2Audio.removeAttribute('src');
          if (typeof this.deck2Audio.load === 'function') this.deck2Audio.load();
        } else {
          this.deck2Audio.src = '';
        }
      }
      if (this.nativeAudio) {
        this.nativeAudio.pause();
        if (typeof this.nativeAudio.removeAttribute === 'function') {
          this.nativeAudio.removeAttribute('src');
          if (typeof this.nativeAudio.load === 'function') this.nativeAudio.load();
        } else {
          this.nativeAudio.src = '';
        }
      }
      this.dspAudio.crossOrigin = 'anonymous';
      this.dspAudio.volume = 1.0;
      this.dspAudio.muted = false;
      if (this.dspAudio.src !== streamUrl) {
        this.dspAudio.src = streamUrl;
      }
      this.activeElement = this.dspAudio;
      this.analysisAvailable = true;
      this.degradationReason = undefined;
    } else if (this.nativeAudio) {
      // Non-CORS / failing stream: Route to unattached native audio element (Direct to Hardware)
      this.setDeckGains(1.0, 0.0);
      if (this.deck2Audio) {
        this.deck2Audio.pause();
        if (typeof this.deck2Audio.removeAttribute === 'function') {
          this.deck2Audio.removeAttribute('src');
          if (typeof this.deck2Audio.load === 'function') this.deck2Audio.load();
        } else {
          this.deck2Audio.src = '';
        }
      }
      if (this.dspAudio) {
        this.dspAudio.pause();
        if (typeof this.dspAudio.removeAttribute === 'function') {
          this.dspAudio.removeAttribute('src');
          if (typeof this.dspAudio.load === 'function') this.dspAudio.load();
        } else {
          this.dspAudio.src = '';
        }
      }
      if (typeof this.nativeAudio.removeAttribute === 'function') {
        this.nativeAudio.removeAttribute('crossOrigin');
      } else {
        (this.nativeAudio as any).crossOrigin = null;
      }
      this.nativeAudio.volume = this.masterVolume;
      if (this.nativeAudio.src !== streamUrl) {
        this.nativeAudio.src = streamUrl;
      }
      this.activeElement = this.nativeAudio;
      this.analysisAvailable = false;
      this.degradationReason = this.sourceAttachFailed ? 'UNSUPPORTED' : 'CORS_RESTRICTION';
    }
  }

  public getAudioEnergy(): AudioEnergy {
    const isPlaying = !!(this.activeElement && !this.activeElement.paused && !this.activeElement.ended);
    const timeMs = this.activeElement ? this.activeElement.currentTime * 1000 : 0;

    if (!isPlaying) {
      return {
        bass: 0,
        mid: 0,
        treble: 0,
        overall: 0,
        subBass: 0,
        lowMids: 0,
        upperMids: 0,
        analysisAvailable: this.analysisAvailable,
        degradationReason: this.degradationReason,
      };
    }

    // Check nativeAudio BEFORE audioCtx.state === 'suspended' so CONTEXT_FAULT never overwrites CORS_RESTRICTION
    if (this.activeElement === this.nativeAudio) {
      return generateProceduralHarmonicPulse(timeMs, isPlaying, this.degradationReason || 'CORS_RESTRICTION');
    }

    // Context fault check (covers 'suspended', 'closed', and 'interrupted')
    if (this.audioCtx && this.audioCtx.state !== 'running') {
      this.analysisAvailable = false;
      this.degradationReason = 'CONTEXT_FAULT';
      return generateProceduralHarmonicPulse(timeMs, isPlaying, 'CONTEXT_FAULT');
    }

    if (
      this.audioCtx?.state === 'running' &&
      this.degradationReason === 'CONTEXT_FAULT' &&
      (this.activeElement === this.dspAudio || this.activeElement === this.deck2Audio) &&
      !this.sourceAttachFailed
    ) {
      this.analysisAvailable = true;
      this.degradationReason = undefined;
      this.consecutiveSilentFrames = 0;
    }

    const canProbeCorsRecovery =
      (this.activeElement === this.dspAudio || this.activeElement === this.deck2Audio) &&
      this.degradationReason === 'CORS_RESTRICTION';

    // Fallback if analysis marked unavailable for non-recoverable reasons or missing analyser
    if ((!this.analysisAvailable && !canProbeCorsRecovery) || !this.analyserNode || !this.freqDataBuffer) {
      return generateProceduralHarmonicPulse(timeMs, isPlaying, this.degradationReason || 'UNSUPPORTED');
    }

    // Read real frequency data from AnalyserNode
    this.analyserNode.getByteFrequencyData(this.freqDataBuffer as any);

    let binSum = 0;
    for (let i = 0; i < this.freqDataBuffer.length; i++) {
      binSum += this.freqDataBuffer[i];
    }

    if (binSum > 0) {
      // Automatically recover live FFT analysis as soon as non-zero audio arrives
      if (!this.analysisAvailable && this.degradationReason === 'CORS_RESTRICTION') {
        this.analysisAvailable = true;
        this.degradationReason = undefined;
      }
      this.consecutiveSilentFrames = 0;
      return calculateAudioEnergy(this.compressSpectrum(this.freqDataBuffer), true);
    }

    // binSum === 0: only degrade to CORS_RESTRICTION after sustained consecutive silent frames
    if (this.activeElement && !this.activeElement.muted && this.activeElement.volume > 0) {
      this.consecutiveSilentFrames += 1;
      if (this.consecutiveSilentFrames >= SoundCore.SILENT_FRAME_THRESHOLD) {
        this.analysisAvailable = false;
        this.degradationReason = 'CORS_RESTRICTION';
        return generateProceduralHarmonicPulse(timeMs, isPlaying, 'CORS_RESTRICTION');
      }
      if (!this.analysisAvailable) {
        return generateProceduralHarmonicPulse(timeMs, isPlaying, this.degradationReason || 'CORS_RESTRICTION');
      }
      return calculateAudioEnergy(this.compressSpectrum(this.freqDataBuffer), true);
    }

    this.consecutiveSilentFrames = 0;
    return calculateAudioEnergy(this.compressSpectrum(this.freqDataBuffer), true);
  }

  // Keep legacy visualizers on their original frequency scale.
  private compressSpectrum(raw: Uint8Array) {
    const stride = raw.length / this.spectrum.length;
    for (let i = 0; i < this.spectrum.length; i++) {
      let peak = 0;
      for (let j = 0; j < stride; j++) peak = Math.max(peak, raw[i * stride + j]);
      this.spectrum[i] = peak;
    }
    return this.spectrum;
  }

  public getFrequencyData(target?: Uint8Array): Uint8Array | null {
    if (
      !this.analyserNode ||
      !this.freqDataBuffer ||
      !this.analysisAvailable ||
      this.activeElement === this.nativeAudio ||
      (this.audioCtx && this.audioCtx.state !== 'running')
    ) {
      if (target) target.fill(0);
      return null;
    }

    const buf = target && target.length >= this.freqDataBuffer.length ? target : this.freqDataBuffer;
    this.analyserNode.getByteFrequencyData(buf as any);
    if (buf === target) return buf;
    const spectrum = this.compressSpectrum(buf);
    if (!target || target.length < spectrum.length) return spectrum;
    target.set(spectrum);
    return target;
  }

  public getHeadroomTelemetry(): HeadroomTelemetry {
    let maxAbsSample = 0;
    const canMeasureLive = Boolean(
      this.analyserNode &&
        this.analysisAvailable &&
        (this.activeElement === this.dspAudio || this.activeElement === this.deck2Audio) &&
        (!this.audioCtx || this.audioCtx.state === 'running')
    );

    if (canMeasureLive && this.analyserNode) {
      if (
        typeof this.analyserNode.getFloatTimeDomainData === 'function' &&
        this.timeDomainFloatBuffer
      ) {
        this.analyserNode.getFloatTimeDomainData(this.timeDomainFloatBuffer as any);
        for (let i = 0; i < this.timeDomainFloatBuffer.length; i++) {
          const abs = Math.abs(this.timeDomainFloatBuffer[i]);
          if (abs > maxAbsSample) maxAbsSample = abs;
        }
      } else if (
        typeof this.analyserNode.getByteTimeDomainData === 'function' &&
        this.timeDomainByteBuffer
      ) {
        this.analyserNode.getByteTimeDomainData(this.timeDomainByteBuffer as any);
        for (let i = 0; i < this.timeDomainByteBuffer.length; i++) {
          const abs = Math.abs((this.timeDomainByteBuffer[i] - 128) / 128);
          if (abs > maxAbsSample) maxAbsSample = abs;
        }
      } else if (this.freqDataBuffer) {
        this.analyserNode.getByteFrequencyData(this.freqDataBuffer as any);
        let maxBin = 0;
        for (let i = 0; i < this.freqDataBuffer.length; i++) {
          if (this.freqDataBuffer[i] > maxBin) maxBin = this.freqDataBuffer[i];
        }
        maxAbsSample = maxBin / 255.0;
      }
    }

    // Keep -90 dBFS noise floor without capping > +12 dBFS so clipping detection works for ΔG < -12 dB
    const rawPeakDbfs =
      maxAbsSample > 1e-5 ? Math.max(-90, 20 * Math.log10(maxAbsSample)) : -90;
    const livePeakDbfs = Math.round(rawPeakDbfs * 100) / 100;
    const compensatedPeakDbfs = Math.round((livePeakDbfs + this.preAttenuationGainDb) * 100) / 100;
    const headroomMarginDb = Math.round((HEADROOM_CEILING_DB - this.peakCombinedGainDb) * 100) / 100;

    return {
      preampGainDb: this.preampGainDb,
      peakCombinedGainDb: this.peakCombinedGainDb,
      preAttenuationGainDb: this.preAttenuationGainDb,
      headroomMarginDb,
      isCompensating: this.preAttenuationGainDb < 0,
      livePeakDbfs,
      compensatedPeakDbfs,
      clippingDetected: compensatedPeakDbfs >= -0.1,
      analysisAvailable: this.analysisAvailable,
    };
  }

  public setBandGain(bandIndex: number, gainDb: number): void {
    if (
      !Number.isInteger(bandIndex) ||
      bandIndex < 0 ||
      bandIndex >= this.currentBands.length ||
      typeof gainDb !== 'number' ||
      !Number.isFinite(gainDb)
    ) {
      return;
    }

    const clampedGain = Math.max(MIN_BAND_GAIN_DB, Math.min(MAX_BAND_GAIN_DB, gainDb));
    this.currentBands[bandIndex] = { ...this.currentBands[bandIndex], gainDb: clampedGain };

    if (this.audioCtx) {
      const filter = this.eqFilters[bandIndex];
      if (filter) {
        this.setAudioParamSmooth(filter.gain, clampedGain);
      }
    }

    this.recalculateHeadroomCompensation();
  }

  public applyPreset(preset: EqualizerPreset): void {
    if (!preset || !Array.isArray(preset.gainsDb) || preset.gainsDb.length !== 10) return;
    // Atomic validation: verify all 10 gains are finite numbers before mutating any band
    for (let i = 0; i < 10; i++) {
      const g = preset.gainsDb[i];
      if (typeof g !== 'number' || !Number.isFinite(g)) {
        return;
      }
    }
    for (let i = 0; i < 10; i++) {
      this.setBandGain(i, preset.gainsDb[i]);
    }
  }

  public resetEqualizer(): void {
    for (let i = 0; i < 10; i++) {
      this.setBandGain(i, 0.0);
    }
  }

  public setPreampGain(gainDb: number): void {
    if (typeof gainDb !== 'number' || !Number.isFinite(gainDb)) return;
    const clamped = Math.max(MIN_PREAMP_GAIN_DB, Math.min(MAX_PREAMP_GAIN_DB, gainDb));
    this.preampGainDb = clamped;

    if (this.audioCtx && this.preampGainNode) {
      const linearGain = Math.pow(10, clamped / 20);
      this.setAudioParamSmooth(this.preampGainNode.gain, linearGain);
    }

    this.recalculateHeadroomCompensation();
  }

  public setStereoBalance(pan: number): void {
    if (typeof pan !== 'number' || !Number.isFinite(pan)) return;
    const clamped = Math.max(MIN_STEREO_BALANCE, Math.min(MAX_STEREO_BALANCE, pan));
    this.stereoBalance = clamped;

    if (this.audioCtx && this.stereoPannerNode) {
      this.setAudioParamSmooth(this.stereoPannerNode.pan, clamped);
    }
  }

  public setMono(isMono: boolean): void {
    this.isMono = Boolean(isMono);
    if (this.monoDownmixNode) {
      this.monoDownmixNode.channelCount = this.isMono ? 1 : 2;
      this.monoDownmixNode.channelCountMode = this.isMono ? 'explicit' : 'max';
      this.monoDownmixNode.channelInterpretation = 'speakers';
    }
    if (this.isMono) {
      this.setAudioParamSmooth(this.deckPanA?.pan, 0);
      this.setAudioParamSmooth(this.deckPanB?.pan, 0);
      this.setAudioParamSmooth(this.echoPingPongPan?.pan, 0);
    } else {
      this.setAudioParamSmooth(this.echoPingPongPan?.pan, 0.55);
    }
  }

  public setMasterVolume(volume: number): void {
    if (typeof volume !== 'number' || !Number.isFinite(volume)) return;
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.audioCtx && this.masterGainNode) {
      this.setAudioParamSmooth(this.masterGainNode.gain, this.masterVolume);
    }
    if (this.nativeAudio) {
      this.nativeAudio.volume = this.masterVolume;
    }
    // Keep dspAudio at unity so pre-master-gain AnalyserNode stays independent of volume
    if (this.dspAudio) {
      this.dspAudio.volume = 1.0;
      this.dspAudio.muted = false;
    }
  }

  public async resumeContext(): Promise<void> {
    if (!this.audioCtx) return;

    if (this.audioCtx.state === 'suspended') {
      try {
        await this.audioCtx.resume();
      } catch (err) {
        console.warn('[SoundCore] resumeContext failed:', err);
        return;
      }
    }

    if (
      this.audioCtx?.state === 'running' &&
      this.activeElement !== this.nativeAudio &&
      !this.sourceAttachFailed &&
      this.degradationReason === 'CONTEXT_FAULT'
    ) {
      this.analysisAvailable = true;
      this.degradationReason = undefined;
      this.consecutiveSilentFrames = 0;
    }
  }

  public dispose(): void {
    this.routeSeq += 1;
    if (this.routeAbortController) {
      this.routeAbortController.abort();
      this.routeAbortController = null;
    }

    if (this.sourceNode) {
      try { this.sourceNode.disconnect(); } catch {}
      this.sourceNode = null;
    }
    if (this.sourceNodeB) {
      try { this.sourceNodeB.disconnect(); } catch {}
      this.sourceNodeB = null;
    }
    if (this.deckGainA) {
      try { this.deckGainA.disconnect(); } catch {}
      this.deckGainA = null;
    }
    if (this.deckGainB) {
      try { this.deckGainB.disconnect(); } catch {}
      this.deckGainB = null;
    }
    for (const node of [
      this.deckBassA,
      this.deckBassB,
      this.deckMidA,
      this.deckMidB,
      this.deckHighA,
      this.deckHighB,
      this.deckFilterA,
      this.deckFilterB,
      this.deckLowpassA,
      this.deckLowpassB,
      this.deckFxGateA,
      this.deckFxGateB,
      this.deckFxWorkletA,
      this.deckFxWorkletB,
      this.deckPanA,
      this.deckPanB,
      this.deckEchoSendA,
      this.deckEchoSendB,
      this.echoHpFilter,
      this.echoDelayNode,
      this.echoLpFilter,
      this.echoFeedbackGain,
      this.echoReturn,
      this.echoPingPongDelay,
      this.echoPingPongSplitter,
      this.echoPingPongMerger,
      this.echoPingPongPan,
      this.echoPingPongReturn,
      this.deckReverbSendA,
      this.deckReverbSendB,
      this.reverbHpFilter,
      this.reverbConvolver,
      this.reverbReturn,
      this.deckGainA,
      this.deckGainB,
    ]) {
      if (node) {
        try { node.disconnect(); } catch {}
      }
    }
    if (this.reverbConvolver) {
      try { this.reverbConvolver.buffer = null; } catch {}
    }
    this.deckBassA = null;
    this.deckBassB = null;
    this.deckMidA = null;
    this.deckMidB = null;
    this.deckHighA = null;
    this.deckHighB = null;
    this.deckFilterA = null;
    this.deckFilterB = null;
    this.deckLowpassA = null;
    this.deckLowpassB = null;
    this.deckFxGateA = null;
    this.deckFxGateB = null;
    this.deckFxWorkletA = null;
    this.deckFxWorkletB = null;
    this.deckFxWorkletPendingA = false;
    this.deckFxWorkletPendingB = false;
    this.deckFxFallbackStateA = { untilSec: 0, signature: 'off' };
    this.deckFxFallbackStateB = { untilSec: 0, signature: 'off' };
    this.deckPanA = null;
    this.deckPanB = null;
    this.deckEchoSendA = null;
    this.deckEchoSendB = null;
    this.echoHpFilter = null;
    this.echoDelayNode = null;
    this.echoLpFilter = null;
    this.echoFeedbackGain = null;
    this.echoReturn = null;
    this.echoPingPongDelay = null;
    this.echoPingPongSplitter = null;
    this.echoPingPongMerger = null;
    this.echoPingPongPan = null;
    this.echoPingPongReturn = null;
    this.deckReverbSendA = null;
    this.deckReverbSendB = null;
    this.reverbHpFilter = null;
    this.reverbConvolver = null;
    this.reverbReturn = null;
    this.deckGainA = null;
    this.deckGainB = null;

    if (this.preampGainNode) {
      try { this.preampGainNode.disconnect(); } catch {}
      this.preampGainNode = null;
    }
    for (const filter of this.eqFilters) {
      try { filter.disconnect(); } catch {}
    }
    this.eqFilters = [];

    if (this.analyserNode) {
      try { this.analyserNode.disconnect(); } catch {}
      this.analyserNode = null;
    }
    if (this.preAttenuationGainNode) {
      try { this.preAttenuationGainNode.disconnect(); } catch {}
      this.preAttenuationGainNode = null;
    }
    if (this.monoDownmixNode) {
      try { this.monoDownmixNode.disconnect(); } catch {}
      this.monoDownmixNode = null;
    }
    if (this.stereoPannerNode) {
      try { this.stereoPannerNode.disconnect(); } catch {}
      this.stereoPannerNode = null;
    }
    if (this.masterLimiterNode) {
      try { this.masterLimiterNode.disconnect(); } catch {}
      this.masterLimiterNode = null;
    }
    if (this.workletLimiterNode) {
      try { this.workletLimiterNode.disconnect(); } catch {}
      this.workletLimiterNode = null;
    }
    if (this.masterGainNode) {
      try { this.masterGainNode.disconnect(); } catch {}
      this.masterGainNode = null;
    }
    const cachedEntry = this.dspAudio ? mediaElementSourceCache.get(this.dspAudio) : undefined;
    const isCachedContext = Boolean(cachedEntry && cachedEntry.ctx === this.audioCtx);
    if (this.audioCtx) this.audioCtx.onstatechange = null;
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      if (isCachedContext) {
        // W3C single-attachment: suspend instead of closing so cached { ctx, source } stays reusable across StrictMode remounts
        if (typeof this.audioCtx.suspend === 'function') {
          this.audioCtx.suspend().catch(() => {});
        }
      } else {
        this.audioCtx.close().catch(() => {});
      }
    }
    this.audioCtx = null;
    this.activeElement = null;
    this.dspAudio = null;
    this.deck2Audio = null;
    this.nativeAudio = null;
    this.analysisAvailable = false;
    this.degradationReason = undefined;
    this.consecutiveSilentFrames = 0;
    this.sourceAttachFailed = false;
    this.freqDataBuffer = null;
    this.timeDomainFloatBuffer = null;
    this.timeDomainByteBuffer = null;
    this.isInitialized = false;
  }
}

let sharedSoundCoreInstance: SoundCore | null = null;

/**
 * Returns the shared Layer-1 SoundCore singleton used by live playback,
 * visualizers, and the Sound Lab DSP interface.
 */
export function getSharedSoundCore(): SoundCore {
  if (!sharedSoundCoreInstance) {
    sharedSoundCoreInstance = new SoundCore();
  }
  return sharedSoundCoreInstance;
}
