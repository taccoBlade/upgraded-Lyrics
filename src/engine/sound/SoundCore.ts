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

export class SoundCore implements ISoundCore {
  private static readonly SILENT_FRAME_THRESHOLD = 30;

  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private preampGainNode: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private analyserNode: AnalyserNode | null = null;
  private preAttenuationGainNode: GainNode | null = null;
  private monoDownmixNode: GainNode | null = null;
  private stereoPannerNode: StereoPannerNode | null = null;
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
  private preampGainDb = 0.0;
  private stereoBalance = 0.0;
  private isMono = false;
  private peakCombinedGainDb = 0.0;
  private preAttenuationGainDb = 0.0;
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

  private deckGains = new Map<HTMLAudioElement, GainNode>();
  private standbySource: MediaElementAudioSourceNode | null = null;
  private spare: HTMLAudioElement | null = null;

  public standby(fallback: HTMLAudioElement | null) {
    return this.spare ?? fallback;
  }

  public mixDecks(incoming: HTMLAudioElement, seconds: number, progress = 0): boolean {
    const ctx = this.audioCtx;
    const outgoing = this.dspAudio;
    if (!ctx || ctx.state !== 'running' || !outgoing || this.activeElement !== outgoing ||
        !this.sourceNode || !this.preampGainNode || seconds <= 0) return false;

    if (!this.deckGains.size) {
      const cached = mediaElementSourceCache.get(incoming);
      const source = cached?.ctx === ctx ? cached.source : ctx.createMediaElementSource(incoming);
      mediaElementSourceCache.set(incoming, { ctx, source });
      this.standbySource = source;
      const outgoingGain = ctx.createGain();
      const incomingGain = ctx.createGain();
      incomingGain.gain.value = 0;
      this.sourceNode.disconnect();
      this.sourceNode.connect(outgoingGain);
      source.connect(incomingGain);
      outgoingGain.connect(this.preampGainNode);
      incomingGain.connect(this.preampGainNode);
      this.deckGains.set(outgoing, outgoingGain);
      this.deckGains.set(incoming, incomingGain);
    }
    const now = ctx.currentTime;
    for (const [element, node] of this.deckGains) {
      const curve = Float32Array.from({length: 129}, (_, i) => {
        const t = progress + (1 - progress) * i / 128;
        // Reserve 3 dB for two fully correlated tracks at equal power.
        const angle = t * Math.PI / 2;
        const headroom = Math.SQRT1_2;
        return headroom * (element === incoming ? Math.sin(angle) : Math.cos(angle));
      });
      node.gain.cancelScheduledValues(0);
      const lead = progress === 0 ? Math.min(0.025, seconds / 8) : 0;
      if (lead) {
        node.gain.setValueAtTime(element === incoming ? 0 : 1, now);
        node.gain.linearRampToValueAtTime(curve[0], now + lead);
      }
      node.gain.setValueCurveAtTime(curve, now + lead, seconds - lead);
    }
    if (this.dspAudio !== incoming) this.spare = incoming;
    return true;
  }

  public promoteDeck(incoming: HTMLAudioElement) {
    this.spare = this.dspAudio;
    this.dspAudio = incoming;
    this.activeElement = incoming;
    this.consecutiveSilentFrames = 0;
  }

  public freezeMix(incoming: HTMLAudioElement, progress: number) {
    const angle = Math.max(0, Math.min(1, progress)) * Math.PI / 2;
    for (const [element, node] of this.deckGains) {
      node.gain.cancelScheduledValues(0);
      node.gain.setValueAtTime(Math.SQRT1_2 * (element === incoming ? Math.sin(angle) : Math.cos(angle)), this.audioCtx!.currentTime);
      element.pause();
    }
  }

  public canMix() {
    return !!this.sourceNode && this.activeElement === this.dspAudio && this.audioCtx?.state === 'running';
  }

  public settleDecks() {
    for (const [el, gain] of this.deckGains) {
      const now = this.audioCtx!.currentTime;
      const held = gain.gain.value;
      gain.gain.cancelScheduledValues(0);
      gain.gain.setValueAtTime(el === this.dspAudio ? held : 0, now);
      if (el === this.dspAudio) gain.gain.linearRampToValueAtTime(1, now + 0.035);
      if (el !== this.dspAudio) el.pause();
    }
  }

  public getAnalyserNode(): AnalyserNode | null {
    return this.analyserNode;
  }

  private setAudioParamSmooth(param: AudioParam | undefined | null, value: number): void {
    if (!param || !Number.isFinite(value)) return;
    if (this.audioCtx && typeof param.setTargetAtTime === 'function') {
      param.setTargetAtTime(value, this.audioCtx.currentTime, 0.02);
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
    customAudioCtx?: AudioContext
  ): Promise<void> {
    if (this.isInitialized) return;

    this.dspAudio = dspAudio;
    this.nativeAudio = nativeAudio;
    this.activeElement = null;
    this.analysisAvailable = true;
    this.degradationReason = undefined;
    this.consecutiveSilentFrames = 0;
    this.sourceAttachFailed = false;

    // Keep dspAudio at unity so pre-master-gain AnalyserNode receives full-scale signal
    if (this.dspAudio) {
      this.dspAudio.volume = 1.0;
      this.dspAudio.muted = false;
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

    // 2. Create Preamp GainNode upstream of EQ cascade
    this.preampGainNode = ctx.createGain();
    this.preampGainNode.gain.value = Math.pow(10, this.preampGainDb / 20);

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

    // Wire serial cascade: source -> preamp -> filter0 -> filter1 -> ... -> filter9
    if (this.sourceNode) {
      this.sourceNode.connect(this.preampGainNode);
    }
    this.preampGainNode.connect(this.eqFilters[0]);
    for (let i = 0; i < this.eqFilters.length - 1; i++) {
      this.eqFilters[i].connect(this.eqFilters[i + 1]);
    }

    // 4. Create AnalyserNode (256-bin FFT -> 128 frequency bins)
    this.analyserNode = ctx.createAnalyser();
    this.analyserNode.fftSize = 256;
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

    // 6. Connect Pre-Master-Gain Split Point after Band 9:
    //    Branch A (Tap-point): filter9 -> AnalyserNode (Visualizers & Spectrum, NO destination connection!)
    //    Branch B (Audio): filter9 -> preAttenuationGain -> monoDownmix -> [stereoPanner] -> masterGain -> ctx.destination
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
    this.masterGainNode.connect(ctx.destination);

    // If reusing a cached AudioContext suspended by a prior dispose() (e.g. StrictMode remount),
    // trigger non-blocking resume so live analysis recovers without stalling pre-gesture init.
    if (reusedCachedCtx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }

    // Auto-resume AudioContext on suspension or browser interruption (e.g. alt-tab)
    if (this.audioCtx) {
      this.audioCtx.onstatechange = () => {
        if (this.audioCtx && (this.audioCtx.state === 'suspended' || this.audioCtx.state === 'interrupted')) {
          void this.audioCtx.resume().catch(() => {});
        }
      };
    }

    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
    this.isInitialized = true;
  }

  public async routeStream(streamUrl: string, expectedCORS: boolean): Promise<void> {
    const seq = ++this.routeSeq;
    if (this.routeAbortController) {
      this.routeAbortController.abort();
      this.routeAbortController = null;
    }

    let corsValid = expectedCORS && !this.sourceAttachFailed;

    // Fast-path for same-origin & trusted origins; preflight abortable check for untrusted CDN streams
    if (corsValid && typeof fetch !== 'undefined' && typeof window !== 'undefined') {
      let isSameOrigin = false;
      let nativeCatalog = false;
      try {
        const parsed = new URL(streamUrl, window.location.origin);
        isSameOrigin = parsed.origin === window.location.origin;
        nativeCatalog = parsed.origin === 'https://tracks.monochrome.st';
      } catch {
        isSameOrigin = streamUrl.startsWith('/');
      }

      if (nativeCatalog) {
        // This host serves playable media without cross-origin analysis headers.
        corsValid = false;
      } else if (isSameOrigin) {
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
      // Route through DSP pipeline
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
      this.activeElement === this.dspAudio &&
      !this.sourceAttachFailed
    ) {
      this.analysisAvailable = true;
      this.degradationReason = undefined;
      this.consecutiveSilentFrames = 0;
    }

    const canProbeCorsRecovery =
      this.activeElement === this.dspAudio &&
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
      return calculateAudioEnergy(this.freqDataBuffer, true);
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
      return calculateAudioEnergy(this.freqDataBuffer, true);
    }

    this.consecutiveSilentFrames = 0;
    return calculateAudioEnergy(this.freqDataBuffer, true);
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
    return buf;
  }

  public getHeadroomTelemetry(): HeadroomTelemetry {
    let maxAbsSample = 0;
    const canMeasureLive = Boolean(
      this.analyserNode &&
        this.analysisAvailable &&
        this.activeElement === this.dspAudio &&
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

  private onVisibility = () => {
    if (!document.hidden && this.audioCtx?.state === 'suspended') void this.audioCtx.resume().catch(() => {});
  };

  public dispose(): void {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.audioCtx) this.audioCtx.onstatechange = null;
    this.routeSeq += 1;
    if (this.routeAbortController) {
      this.routeAbortController.abort();
      this.routeAbortController = null;
    }

    this.settleDecks();
    this.dspAudio?.pause();
    this.nativeAudio?.pause();
    this.standbySource?.disconnect();
    this.standbySource = null;
    this.spare = null;
    for (const gain of this.deckGains.values()) gain.disconnect();
    this.deckGains.clear();
    if (this.sourceNode) {
      try { this.sourceNode.disconnect(); } catch {}
      this.sourceNode = null;
    }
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
    if (this.masterGainNode) {
      try { this.masterGainNode.disconnect(); } catch {}
      this.masterGainNode = null;
    }
    const cachedEntry = this.dspAudio ? mediaElementSourceCache.get(this.dspAudio) : undefined;
    const isCachedContext = Boolean(cachedEntry && cachedEntry.ctx === this.audioCtx);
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
