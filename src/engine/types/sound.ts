/**
 * GATEKEEPENGINE V2 - Domain Types: Sound & Web Audio DSP Subsystem
 * Layer 0: Core Types
 */

/**
 * Honest degradation reason codes communicating pipeline status.
 */
export type DegradationReason =
  | 'CORS_RESTRICTION'
  | 'CONTEXT_FAULT'
  | 'MUTED_OR_PAUSED'
  | 'UNSUPPORTED';

/**
 * 4-band psychoacoustic audio energy decomposition (0.0 to 1.0).
 */
export interface AudioEnergy {
  /** Sub-bass & bass energy (0.0 to 1.0, bins 0-19 ~ 0-3445 Hz, weighted towards 0-689 Hz) */
  readonly bass: number;
  /** Midrange & vocal fundamental energy (0.0 to 1.0, bins 20-70 ~ 3445-12058 Hz) */
  readonly mid: number;
  /** High-frequency brilliance & sibilance (0.0 to 1.0, bins 71-127 ~ 12230-22050 Hz) */
  readonly treble: number;
  /** Composite psychoacoustically weighted energy (0.50*bass + 0.35*mid + 0.15*treble) */
  readonly overall: number;
  /** True if real FFT frequency data was analyzed; false if procedural fallback is active */
  readonly analysisAvailable: boolean;
  /** Active degradation reason if analysisAvailable is false */
  readonly degradationReason?: DegradationReason;
}

/**
 * Filter configuration for a single equalizer band.
 */
export interface EqualizerBand {
  /** ISO band index (0 to 9) */
  readonly index: number;
  /** ISO 266 center frequency in Hertz */
  readonly frequencyHz: number;
  /** Biquad filter type */
  readonly type: 'lowshelf' | 'peaking' | 'highshelf';
  /** Current gain in decibels (-12.0 to +12.0 dB) */
  readonly gainDb: number;
  /** Quality factor (Q) at half-gain crossover (peaking: 1.4142, shelf: 1.0) */
  readonly q: number;
}

/**
 * Named 10-band equalizer preset.
 */
export interface EqualizerPreset {
  readonly id: string;
  readonly name: string;
  /** Array of 10 gain values in dB (-12 to +12) corresponding to bands 0-9 */
  readonly gainsDb: readonly number[];
}

/**
 * Observable state snapshot of SoundCore DSP pipeline.
 */
export interface SoundCoreState {
  readonly isInitialized: boolean;
  readonly contextState: 'suspended' | 'running' | 'closed' | 'uninitialized';
  readonly analysisAvailable: boolean;
  readonly degradationReason?: DegradationReason;
  readonly masterVolume: number;
  readonly preAttenuationGainDb: number;
  readonly bands: readonly EqualizerBand[];
}

/**
 * Contract for the Web Audio DSP and honest degradation engine.
 */
export interface ISoundCore {
  /** Current DSP state snapshot */
  readonly state: SoundCoreState;

  /** Initialize Web Audio nodes and wire dual-element routing */
  initialize(dspAudio: HTMLAudioElement, nativeAudio: HTMLAudioElement): Promise<void>;

  /**
   * Route audio stream through DSP graph if CORS permitted,
   * or direct-to-speaker native element if opaque/CORS blocked.
   */
  routeStream(streamUrl: string, expectedCORS: boolean): Promise<void>;

  /** Extract current 4-band audio energy snapshot (called by Frame Bus at 60 FPS) */
  getAudioEnergy(): AudioEnergy;

  /** Update gain for a specific band with de-zippering interpolation */
  setBandGain(bandIndex: number, gainDb: number): void;

  /** Apply an equalizer preset across all 10 bands */
  applyPreset(preset: EqualizerPreset): void;

  /** Reset all 10 bands to flat unity gain (0.0 dB) */
  resetEqualizer(): void;

  /** Set master volume gain */
  setMasterVolume(volume: number): void;

  /** Resume suspended AudioContext following user gesture */
  resumeContext(): Promise<void>;

  /** Clean up Web Audio graph and disconnect all nodes */
  dispose(): void;
}
