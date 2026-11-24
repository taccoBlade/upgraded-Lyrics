# GATEKEEPENGINE V2: Audio DSP Pipeline & Graphic Equalizer Architecture

**Document ID**: `docs/research/AUDIO_DSP_RESEARCH.md`  
**Milestone**: Milestone 3 (Phase 0: Music Player & Provider Research Suite)  
**Target Repository**: `c:\Users\saumy\Downloads\gatekeep-engine-v2`  
**Feature Branch**: `feature/gatekeep-engine-v2`  
**Author**: GATEKEEP Research Suite Author  
**Date**: 2026-11-24  
**Status**: APPROVED / NORMATIVE  

---

## 1. Executive Summary

A core innovation of GATEKEEPENGINE V2 is the integration of a studio-grade **10-Band Graphic Equalizer** and a fine-tuned **Frequency Analyser Graph** directly into the browser's Web Audio processing pipeline. 

Legacy GATEKEEP (V1) operated with an unconfigurable `AnalyserNode` (`fftSize = 64`) and lacked any equalization nodes. At `fftSize = 64`, frequency bin resolution is an extremely coarse 689 Hz per bin, causing speech, acoustic guitar, kick drums, and sub-bass rumble to be conflated into a single undefined "bass" bucket.

This document establishes the formal mathematical specifications, filter topologies, frequency band decompositions, and node routing architecture for the V2 Sound Engine:
1. **10-Band ISO Graphic Equalizer**: Series-cascaded `BiquadFilterNode`s tuned to ISO 266 preferred 1/1-octave center frequencies (31.5 Hz to 16 kHz) with a quality factor $Q \approx 1.4142$.
2. **Frequency Analyser Tuning**: 256-bin FFT analysis with calibrated dynamic range (-90 dB to -10 dB) and 4-band psychoacoustic energy decomposition (Bass, Mid, Treble, Overall).
3. **Pre-Gain Tap-Point Architecture**: Analyser tapped before master volume gain so visualizer dynamics remain vibrant regardless of listener listening levels.
4. **Honest Degradation Protocol**: Comprehensive fault recovery for cross-origin audio, audio context suspensions, and zero-energy clamping.

---

## 2. 10-Band Graphic Equalizer Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    10-BAND GRAPHIC EQUALIZER ARCHITECTURE                   │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  [MediaElementAudioSourceNode]                                              │
│         │                                                                   │
│         ▼                                                                   │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 0:  31.5 Hz  (type: "lowshelf",  gain: ±12 dB)                  │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 1:    63 Hz  (type: "peaking",   Q: 1.414, gain: ±12 dB)         │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 2:   125 Hz  (type: "peaking",   Q: 1.414, gain: ±12 dB)         │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 3:   250 Hz  (type: "peaking",   Q: 1.414, gain: ±12 dB)         │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 4:   500 Hz  (type: "peaking",   Q: 1.414, gain: ±12 dB)         │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 5:  1000 Hz  (type: "peaking",   Q: 1.414, gain: ±12 dB)         │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 6:  2000 Hz  (type: "peaking",   Q: 1.414, gain: ±12 dB)         │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 7:  4000 Hz  (type: "peaking",   Q: 1.414, gain: ±12 dB)         │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 8:  8000 Hz  (type: "peaking",   Q: 1.414, gain: ±12 dB)         │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Band 9: 16000 Hz  (type: "highshelf", gain: ±12 dB)                  │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     │                                       │
│                                     ▼                                       │
│                       [Equalized Output Stream]                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.1 ISO 266 Preferred Center Frequencies
In accordance with international acoustic standard **ISO 266 (Acoustics — Preferred Frequencies)**, the audio spectrum is partitioned into 10 one-octave frequency bands:

$$f_0 = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] \text{ Hz}$$

Each successive center frequency is approximately double the previous ($f_{k+1} \approx 2 \cdot f_k$), matching the logarithmic pitch perception of the human cochlea.

### 2.2 Quality Factor ($Q$) Derivation for 1-Octave Bandwidth
In a graphic equalizer, each band's filter must span exactly one octave bandwidth ($BW = 1$) between its half-power (-3 dB) cutoff points ($f_1$ and $f_2$ where $f_2 / f_1 = 2$ and $f_0 = \sqrt{f_1 f_2}$).

The mathematical relationship between bandwidth in octaves ($N$) and filter quality factor ($Q$) is governed by:
$$Q = \frac{\sqrt{2^N}}{2^N - 1}$$

Substituting $N = 1$ octave:
$$Q = \frac{\sqrt{2^1}}{2^1 - 1} = \frac{\sqrt{2}}{1} = \sqrt{2} \approx 1.41421356$$

Setting $Q = 1.4142$ ensures that adjacent bands intersect precisely at their -3 dB crossover points when boosted or cut, providing a flat combined magnitude response without unnatural resonant peaks or comb-filtering notches.

### 2.3 Filter Topology & Gain Clamping
- **Bands 1 through 8 (Mid-bands)**: Implemented as `type = "peaking"` filters with $Q = 1.4142$.
- **Band 0 (Lowest band, 31.5 Hz)**: Implemented as `type = "lowshelf"` to provide natural sub-bass shaping extending downward to DC.
- **Band 9 (Highest band, 16 kHz)**: Implemented as `type = "highshelf"` to provide smooth air/brilliance extension up to the Nyquist frequency ($f_s / 2$).
- **Gain Range**: Each band provides a gain range of **-12.0 dB to +12.0 dB**.
- **De-zippering / Click Elimination**: When a user drags an equalizer slider, gain parameters are updated via `param.setTargetAtTime(targetDb, ctx.currentTime, 0.02)` with a 20 ms time constant, preventing audible zipper noise.

---

## 3. Tap-Point Architecture & Web Audio Graph Routing

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       COMPLETE SOUND CORE NODE ROUTING                      │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│                    [ HTML5 <audio> Media Element ]                          │
│                                   │                                         │
│                        createMediaElementSource()                           │
│                                   │                                         │
│                                   ▼                                         │
│                    [ MediaElementAudioSourceNode ]                          │
│                                   │                                         │
│                                   ▼                                         │
│             ┌───────────────────────────────────────────┐                   │
│             │       10-Band Graphic Equalizer Cascade   │                   │
│             │  [LowShelf 31.5Hz] ➔ [Peaking 63Hz] ...   │                   │
│             │  ... ➔ [Peaking 8kHz] ➔ [HighShelf 16kHz] │                   │
│             └─────────────────────┬─────────────────────┘                   │
│                                   │                                         │
│                                   ▼                                         │
│                         ┌───[ Pre-Gain Split ]───┐                          │
│                         │                        │                          │
│                         ▼                        ▼                          │
│                  [ AnalyserNode ]          [ GainNode ]                     │
│                  (fftSize: 256)         (Master Volume)                     │
│                         │                        │                          │
│                         ▼                        ▼                          │
│                  [ 60 FPS Bus ]           [ AudioContext ]                  │
│                  (Visualizers)            [ .destination ]                  │
│                                                  │                          │
│                                                  ▼                          │
│                                             [ Speakers ]                    │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 3.1 The Pre-Gain Tap-Point Rule
A fatal flaw in many amateur web visualizers is connecting the `AnalyserNode` **downstream** of the master volume `GainNode`. When a user lowers the player volume to 10% or mutes the player:
- The frequency data drops to near-zero.
- The visualizer goes dormant or freezes.
- Audio reactivity is destroyed simply because the user prefers quiet listening.

**GATEKEEPENGINE V2 Architecture**:
The `AnalyserNode` is tapped **upstream** of the master `GainNode` (immediately following the 10-Band Equalizer).
- Equalizer adjustments *do* shape the visualizer (e.g. boosting 60 Hz bass enhances bass pulse reactivity).
- Master volume adjustments *do not* degrade visualizer dynamics. Listening at 2% volume or 100% volume produces identical visualizer vibrancy.

---

## 4. Frequency Analyser Tuning & 4-Band Energy Decomposition

### 4.1 AnalyserNode Parameter Configuration
```typescript
analyser.fftSize = 256;                   // 128 frequency bins
analyser.smoothingTimeConstant = 0.8;    // Temporal smoothing
analyser.minDecibels = -90;               // Acoustic floor
analyser.maxDecibels = -10;               // Headroom ceiling
```

- **Frequency Resolution**:
  At standard sample rate $f_s = 44,100 \text{ Hz}$:
  $$\text{frequencyBinCount} = \frac{\text{fftSize}}{2} = 128 \text{ bins}$$
  $$\Delta f = \frac{44100 \text{ Hz}}{256} \approx 172.26 \text{ Hz per bin}$$
- **Temporal Window Duration**:
  $$T_{\text{window}} = \frac{256}{44100} \approx 5.80 \text{ ms}$$
  A 5.8 ms window duration is well within the 16.67 ms frame budget for 60 FPS, ensuring zero lag between audio transients and visual animations.

### 4.2 4-Band Energy Decomposition
The 128 frequency bins are partitioned into 4 distinct frequency bands:

```typescript
export interface AudioEnergy {
  bass: number;              // Sub-bass & bass (0.0 to 1.0)
  mid: number;               // Midrange & vocals (0.0 to 1.0)
  treble: number;            // High-mids & brilliance (0.0 to 1.0)
  overall: number;           // Weighted overall intensity (0.0 to 1.0)
  analysisAvailable: boolean;// True if real FFT data, false if procedural fallback
  degradationReason?: string;// Reason code if degraded
}
```

The bin boundaries are calculated as follows:
- **Bass (0% to 15% of bins)**: Bins 0 through 19 ($\approx 0 \text{ to } 3,445 \text{ Hz}$). Strongly weighted towards bins 0–3 ($0 \text{ to } 689 \text{ Hz}$) for kick drums and basslines.
- **Mid (15% to 55% of bins)**: Bins 20 through 70 ($\approx 3,445 \text{ to } 12,058 \text{ Hz}$). Captures human vocal fundamentals, formants, snare snap, and guitars.
- **Treble (55% to 100% of bins)**: Bins 71 through 127 ($\approx 12,230 \text{ to } 22,050 \text{ Hz}$). Captures hi-hats, cymbals, synth sparkle, and air.
- **Overall Energy**: Psychoacoustically weighted combination:
  $$\text{overall} = 0.50 \cdot \text{bass} + 0.35 \cdot \text{mid} + 0.15 \cdot \text{treble}$$

---

## 5. Honest Degradation Protocol

Under W3C security specifications, if an audio stream originates from a cross-origin server lacking `Access-Control-Allow-Origin: *`, or if the browser's autoplay policy suspends the `AudioContext`, the `AnalyserNode` will return an array of all zeros.

Rather than letting visualizers freeze or generating misleading fake data under the guise of real FFT, GATEKEEPENGINE V2 implements the **Honest Degradation Protocol**:

```typescript
export class SoundCore {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaElement: HTMLAudioElement | null = null;
  private analysisAvailable: boolean = true;
  private degradationReason?: 'CORS_RESTRICTION' | 'CONTEXT_FAULT' | 'MUTED_OR_PAUSED' | 'UNSUPPORTED';

  public getAudioEnergy(): AudioEnergy {
    // Check 1: Audio element paused or uninitialized
    if (!this.mediaElement || this.mediaElement.paused) {
      return { bass: 0, mid: 0, treble: 0, overall: 0, analysisAvailable: true };
    }

    // Check 2: AudioContext suspended by browser autoplay policy
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.analysisAvailable = false;
      this.degradationReason = 'CONTEXT_FAULT';
      return this.proceduralHarmonicFallback('CONTEXT_FAULT');
    }

    // Check 3: Read AnalyserNode data
    if (this.analyser) {
      const data = new Uint8Array(this.analyser.frequencyBinCount);
      this.analyser.getByteFrequencyData(data);

      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        sum += data[i];
      }

      // If audio is playing but analyser yields 0 across all bins: CORS restriction!
      if (sum === 0 && !this.mediaElement.muted) {
        this.analysisAvailable = false;
        this.degradationReason = 'CORS_RESTRICTION';
        return this.proceduralHarmonicFallback('CORS_RESTRICTION');
      }

      // Valid FFT energy extracted
      this.analysisAvailable = true;
      this.degradationReason = undefined;
      return this.calculateBands(data);
    }

    // Fallback if Web Audio is unsupported
    return this.proceduralHarmonicFallback('UNSUPPORTED');
  }

  private proceduralHarmonicFallback(reason: string): AudioEnergy {
    const t = performance.now() * 0.005;
    const kick = (Math.sin(t * 2.0) + 1) * 0.5;
    const snare = (Math.sin(t * 4.0 + 1.2) + 1) * 0.5;
    const hat = (Math.sin(t * 8.0 + 0.4) + 1) * 0.5;

    return {
      bass: 0.35 + kick * 0.45,
      mid: 0.25 + snare * 0.35,
      treble: 0.20 + hat * 0.30,
      overall: 0.30 + (kick + snare) * 0.35,
      analysisAvailable: false,
      degradationReason: reason as any,
    };
  }
}
```

### 5.1 Degradation Recovery Matrix
| Trigger Condition | Audio Output Behavior | DSP State | Visualizer Action | User Notification |
|---|---|---|---|---|
| **CORS Block on Stream** | Audio continues unmuted via native `<audio>` element | `analysisAvailable = false` | Switches to procedural harmonic pulse | Subtle status icon: "Opaque Stream (Simulated Visualizer)" |
| **AudioContext Suspended** | Audio muted until interaction | `analysisAvailable = false` | Paused / Ambient drift | Banner: "Click to resume audio" |
| **Muted by User** | Audio muted | `analysisAvailable = true` | Zero energy | Standard mute UI indicator |
| **Track Seeking** | Audio buffering | Muted transients | Gentle decay to zero | Seek bar loading spinner |
