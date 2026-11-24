/**
 * GATEKEEPENGINE V2 - Layer 1: Sound Subsystem
 * Concrete implementation of ISoundCore: 10-band ISO graphic equalizer,
 * pre-gain tap-point AnalyserNode, dual-element audio routing, and honest degradation.
 * Strictly depends ONLY on Layer 0 (types) and Layer 1 (sound helpers).
 */

import type {
  ISoundCore,
  SoundCoreState,
  AudioEnergy,
  EqualizerBand,
  EqualizerPreset,
  DegradationReason,
} from '../types/sound';
import {
  ISO_EQ_FREQUENCIES,
  ISO_PEAKING_Q,
  MIN_BAND_GAIN_DB,
  MAX_BAND_GAIN_DB,
  DEFAULT_EQ_BANDS,
  computePreAttenuationGain,
  calculateAudioEnergy,
  generateProceduralHarmonicPulse,
} from './index';

export class SoundCore implements ISoundCore {
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private analyserNode: AnalyserNode | null = null;
  private preAttenuationGainNode: GainNode | null = null;
  private masterGainNode: GainNode | null = null;

  // Dual-Element Audio Architecture
  private dspAudio: HTMLAudioElement | null = null;
  private nativeAudio: HTMLAudioElement | null = null;
  private activeElement: HTMLAudioElement | null = null;

  private currentBands: EqualizerBand[] = DEFAULT_EQ_BANDS.map((b) => ({ ...b }));
  private isInitialized = false;
  private analysisAvailable = true;
  private degradationReason?: DegradationReason;
  private masterVolume = 1.0;
  private preAttenuationGainDb = 0.0;
  private freqDataBuffer: Uint8Array | null = null;

  public get state(): SoundCoreState {
    return {
      isInitialized: this.isInitialized,
      contextState: this.audioCtx ? (this.audioCtx.state as any) : 'uninitialized',
      analysisAvailable: this.analysisAvailable,
      degradationReason: this.degradationReason,
      masterVolume: this.masterVolume,
      preAttenuationGainDb: this.preAttenuationGainDb,
      bands: Object.freeze([...this.currentBands]),
    };
  }

  public async initialize(
    dspAudio: HTMLAudioElement,
    nativeAudio: HTMLAudioElement,
    customAudioCtx?: AudioContext
  ): Promise<void> {
    if (this.isInitialized) return;

    this.dspAudio = dspAudio;
    this.nativeAudio = nativeAudio;

    // Obtain or construct AudioContext
    if (customAudioCtx) {
      this.audioCtx = customAudioCtx;
    } else if (typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.audioCtx = new AudioCtx();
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

    // 1. Create MediaElementAudioSourceNode (connected once to dspAudio)
    if (this.dspAudio && typeof ctx.createMediaElementSource === 'function') {
      try {
        this.sourceNode = ctx.createMediaElementSource(this.dspAudio);
      } catch (err) {
        console.warn('[SoundCore] createMediaElementSource skipped or already attached:', err);
      }
    }

    // 2. Create 10 BiquadFilterNodes in series cascade
    this.eqFilters = [];
    for (let i = 0; i < ISO_EQ_FREQUENCIES.length; i++) {
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = ISO_EQ_FREQUENCIES[i];
      filter.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking';
      filter.Q.value = i === 0 || i === 9 ? 1.0 : ISO_PEAKING_Q;
      filter.gain.value = 0.0;
      this.eqFilters.push(filter);
    }

    // Wire serial EQ cascade: source -> filter0 -> filter1 -> ... -> filter9
    if (this.sourceNode) {
      this.sourceNode.connect(this.eqFilters[0]);
    }
    for (let i = 0; i < this.eqFilters.length - 1; i++) {
      this.eqFilters[i].connect(this.eqFilters[i + 1]);
    }

    // 3. Create AnalyserNode (256-bin FFT -> 128 frequency bins)
    this.analyserNode = ctx.createAnalyser();
    this.analyserNode.fftSize = 256;
    this.analyserNode.smoothingTimeConstant = 0.8;
    this.analyserNode.minDecibels = -90;
    this.analyserNode.maxDecibels = -10;
    this.freqDataBuffer = new Uint8Array(this.analyserNode.frequencyBinCount);

    // 4. Create Pre-Attenuation and Master Gain nodes
    this.preAttenuationGainNode = ctx.createGain();
    this.preAttenuationGainNode.gain.value = 1.0;

    this.masterGainNode = ctx.createGain();
    this.masterGainNode.gain.value = this.masterVolume;

    // 5. Connect Pre-Gain Split Point after Band 9:
    //    Branch A (Tap-point): filter9 -> AnalyserNode (Visualizers, NO destination connection!)
    //    Branch B (Audio): filter9 -> preAttenuationGain -> masterGain -> ctx.destination
    const lastFilter = this.eqFilters[this.eqFilters.length - 1];
    lastFilter.connect(this.analyserNode);
    lastFilter.connect(this.preAttenuationGainNode);
    this.preAttenuationGainNode.connect(this.masterGainNode);
    this.masterGainNode.connect(ctx.destination);

    this.isInitialized = true;
  }

  public async routeStream(streamUrl: string, expectedCORS: boolean): Promise<void> {
    let corsValid = expectedCORS;

    // Preflight verification if expected to have CORS and running in browser
    if (expectedCORS && typeof fetch !== 'undefined' && typeof window !== 'undefined') {
      try {
        const res = await fetch(streamUrl, { method: 'HEAD', mode: 'cors' });
        corsValid = res.ok;
      } catch {
        corsValid = false;
      }
    }

    if (corsValid && this.dspAudio) {
      // Route through DSP pipeline
      if (this.nativeAudio) {
        this.nativeAudio.pause();
        this.nativeAudio.src = '';
      }
      this.dspAudio.crossOrigin = 'anonymous';
      this.dspAudio.src = streamUrl;
      this.activeElement = this.dspAudio;
      this.analysisAvailable = true;
      this.degradationReason = undefined;
    } else if (this.nativeAudio) {
      // Non-CORS / failing stream: Route to unattached native audio element (Direct to Hardware)
      if (this.dspAudio) {
        this.dspAudio.pause();
        this.dspAudio.src = '';
      }
      if (typeof this.nativeAudio.removeAttribute === 'function') {
        this.nativeAudio.removeAttribute('crossOrigin');
      } else {
        (this.nativeAudio as any).crossOrigin = null;
      }
      this.nativeAudio.src = streamUrl;
      this.activeElement = this.nativeAudio;
      this.analysisAvailable = false;
      this.degradationReason = 'CORS_RESTRICTION';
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
        analysisAvailable: this.analysisAvailable,
        degradationReason: this.degradationReason,
      };
    }

    // Context fault check
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.analysisAvailable = false;
      this.degradationReason = 'CONTEXT_FAULT';
      return generateProceduralHarmonicPulse(timeMs, isPlaying, 'CONTEXT_FAULT');
    }

    // Fallback if running on native element or analysis marked unavailable
    if (this.activeElement === this.nativeAudio || !this.analysisAvailable || !this.analyserNode) {
      return generateProceduralHarmonicPulse(timeMs, isPlaying, this.degradationReason || 'CORS_RESTRICTION');
    }

    // Read real frequency data from AnalyserNode
    if (this.freqDataBuffer) {
      this.analyserNode.getByteFrequencyData(this.freqDataBuffer as any);

      let binSum = 0;
      for (let i = 0; i < this.freqDataBuffer.length; i++) {
        binSum += this.freqDataBuffer[i];
      }

      // Detect W3C CORS silent output trap: active audio playing, unmuted, but all FFT bins are 0
      if (
        binSum === 0 &&
        this.activeElement &&
        !this.activeElement.muted &&
        this.activeElement.volume > 0
      ) {
        this.analysisAvailable = false;
        this.degradationReason = 'CORS_RESTRICTION';
        return generateProceduralHarmonicPulse(timeMs, isPlaying, 'CORS_RESTRICTION');
      }

      return calculateAudioEnergy(this.freqDataBuffer, true);
    }

    return generateProceduralHarmonicPulse(timeMs, isPlaying, 'UNSUPPORTED');
  }

  public setBandGain(bandIndex: number, gainDb: number): void {
    if (bandIndex < 0 || bandIndex >= this.eqFilters.length) return;
    const clampedGain = Math.max(MIN_BAND_GAIN_DB, Math.min(MAX_BAND_GAIN_DB, gainDb));
    this.currentBands[bandIndex] = { ...this.currentBands[bandIndex], gainDb: clampedGain };

    if (this.audioCtx) {
      const filter = this.eqFilters[bandIndex];
      if (filter && filter.gain) {
        if (typeof filter.gain.setTargetAtTime === 'function') {
          filter.gain.setTargetAtTime(clampedGain, this.audioCtx.currentTime, 0.02);
        } else {
          filter.gain.value = clampedGain;
        }
      }

      // Recompute pre-attenuation compensation to prevent DAC clipping
      const gains = this.currentBands.map((b) => b.gainDb);
      this.preAttenuationGainDb = computePreAttenuationGain(gains);
      if (this.preAttenuationGainNode && this.preAttenuationGainNode.gain) {
        const linearGain = Math.pow(10, this.preAttenuationGainDb / 20);
        if (typeof this.preAttenuationGainNode.gain.setTargetAtTime === 'function') {
          this.preAttenuationGainNode.gain.setTargetAtTime(linearGain, this.audioCtx.currentTime, 0.02);
        } else {
          this.preAttenuationGainNode.gain.value = linearGain;
        }
      }
    }
  }

  public applyPreset(preset: EqualizerPreset): void {
    if (!preset || !preset.gainsDb) return;
    for (let i = 0; i < Math.min(preset.gainsDb.length, 10); i++) {
      this.setBandGain(i, preset.gainsDb[i]);
    }
  }

  public resetEqualizer(): void {
    for (let i = 0; i < 10; i++) {
      this.setBandGain(i, 0.0);
    }
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.audioCtx && this.masterGainNode && this.masterGainNode.gain) {
      if (typeof this.masterGainNode.gain.setTargetAtTime === 'function') {
        this.masterGainNode.gain.setTargetAtTime(this.masterVolume, this.audioCtx.currentTime, 0.02);
      } else {
        this.masterGainNode.gain.value = this.masterVolume;
      }
    }
    if (this.nativeAudio) {
      this.nativeAudio.volume = this.masterVolume;
    }
    if (this.dspAudio) {
      this.dspAudio.volume = this.masterVolume;
    }
  }

  public async resumeContext(): Promise<void> {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      try {
        await this.audioCtx.resume();
        this.analysisAvailable = true;
        this.degradationReason = undefined;
      } catch (err) {
        console.warn('[SoundCore] resumeContext failed:', err);
      }
    }
  }

  public dispose(): void {
    if (this.sourceNode) {
      try { this.sourceNode.disconnect(); } catch {}
      this.sourceNode = null;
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
    if (this.masterGainNode) {
      try { this.masterGainNode.disconnect(); } catch {}
      this.masterGainNode = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.isInitialized = false;
  }
}
