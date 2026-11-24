/**
 * GATEKEEPENGINE V2 - Layer 1: Sound Subsystem Public Barrel
 * Re-exports pure DSP helpers/constants from ./dsp and SoundCore from ./SoundCore
 * with zero circular dependencies.
 */

export type {
  AudioEnergy,
  EqualizerBand,
  EqualizerPreset,
  DegradationReason,
  SoundCoreState,
  ISoundCore,
  HeadroomTelemetry,
  SoundLabPresetId,
  SoundLabPersistedSettings,
} from '../types/sound';

export {
  ISO_EQ_FREQUENCIES,
  ISO_PEAKING_Q,
  MIN_BAND_GAIN_DB,
  MAX_BAND_GAIN_DB,
  MIN_PREAMP_GAIN_DB,
  MAX_PREAMP_GAIN_DB,
  MIN_STEREO_BALANCE,
  MAX_STEREO_BALANCE,
  HEADROOM_CEILING_DB,
  SOUND_LAB_STORAGE_KEY,
  clampFinite,
  calculateBiquadQ,
  computePeakCombinedGain,
  computePreAttenuationGain,
  DEFAULT_EQ_BANDS,
  calculateAudioEnergy,
  generateProceduralHarmonicPulse,
  EQUALIZER_PRESETS,
  SOUND_LAB_PRESETS,
  DEFAULT_SOUND_LAB_SETTINGS,
  loadSoundLabSettings,
  saveSoundLabSettings,
} from './dsp';

export { SoundCore, getSharedSoundCore } from './SoundCore';
