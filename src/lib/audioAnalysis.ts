/**
 * Real-time Web Audio DSP Frequency Analyser.
 * Provides 4-band audio energy metrics (subBass, lowMids, upperMids, treble)
 * plus backwards-compatible composite fields (bass, mid, treble, overall).
 * Bridges directly to SoundCore's pre-master-gain AnalyserNode when initialized.
 */

import type { DegradationReason, ISoundCore } from '@/engine/types/sound';
import { calculateAudioEnergy, generateProceduralHarmonicPulse } from '@/engine/sound';

let activeAnalyser: AnalyserNode | null = null;
let freqDataArray: Uint8Array<ArrayBuffer> | null = null;
let registeredSoundCore: ISoundCore | null = null;

export function registerSoundCore(core: ISoundCore | null): void {
  registeredSoundCore = core;
}

export function registerActiveAnalyser(analyser: AnalyserNode | null): void {
  activeAnalyser = analyser;
  if (analyser) {
    freqDataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
  } else {
    freqDataArray = null;
  }
}

export interface AudioEnergy {
  bass: number;      // 0 to 1
  mid: number;       // 0 to 1
  treble: number;    // 0 to 1
  overall: number;   // 0 to 1
  subBass?: number;  // 0 to 1
  lowMids?: number;  // 0 to 1
  upperMids?: number;// 0 to 1
  analysisAvailable?: boolean;
  degradationReason?: DegradationReason;
}

/**
 * Returns instantaneous 128-bin frequency spectrum data from the pre-master-gain tap,
 * or null if Web Audio analysis is currently unavailable.
 */
export function getSpectrumFrequencyData(target?: Uint8Array): Uint8Array | null {
  if (registeredSoundCore && registeredSoundCore.state.isInitialized) {
    return registeredSoundCore.getFrequencyData(target);
  }
  if (activeAnalyser && freqDataArray) {
    try {
      activeAnalyser.getByteFrequencyData(freqDataArray);
      if (target && target.length >= freqDataArray.length) {
        target.set(freqDataArray);
        return target;
      }
      return freqDataArray;
    } catch {}
  }
  if (target) target.fill(0);
  return null;
}

/**
 * Returns instantaneous audio energy levels.
 * Bridges to SoundCore when active; gracefully falls back to procedural harmonic pulses
 * if Analyser is unattached, CORS-restricted, or paused.
 */
export function getAudioEnergy(isPlaying = false): AudioEnergy {
  if (registeredSoundCore && registeredSoundCore.state.isInitialized) {
    if (!isPlaying) {
      return {
        bass: 0,
        mid: 0,
        treble: 0,
        overall: 0,
        subBass: 0,
        lowMids: 0,
        upperMids: 0,
        analysisAvailable: registeredSoundCore.state.analysisAvailable,
        degradationReason: registeredSoundCore.state.degradationReason,
      };
    }
    return registeredSoundCore.getAudioEnergy();
  }

  if (activeAnalyser && freqDataArray && isPlaying) {
    try {
      activeAnalyser.getByteFrequencyData(freqDataArray);
      return calculateAudioEnergy(freqDataArray, true);
    } catch {}
  }

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return generateProceduralHarmonicPulse(now, isPlaying, 'CORS_RESTRICTION');
}

export function getLyricAnalyser() {
  if (!registeredSoundCore?.state.isInitialized) return activeAnalyser;
  return registeredSoundCore.state.analysisAvailable ? registeredSoundCore.getAnalyserNode() : null;
}
