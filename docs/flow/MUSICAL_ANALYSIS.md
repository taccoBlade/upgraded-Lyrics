# GATEKEEP. FLOW — Musical Analysis & Versioned MIR Profile

**Extractor Version**: `2.0.0-mir.1` (`ANALYSIS_EXTRACTOR_VERSION`)  
**Primary Module**: [`src/engine/flow/analysis/TrackAnalysisProfile.ts`](../../src/engine/flow/analysis/TrackAnalysisProfile.ts)

---

## 1. Honest Missingness Contract

Every extracted descriptor in `TrackAnalysisProfile` uses `AnalyzedMetric<T>`:

- `value`: `T | null`
- `confidence`: `0..1` (`0` whenever `value === null`)
- `coverage`: `0..1` fraction of track duration directly analyzed
- `method`: explicit provenance (`'pcm_tempogram_v2' | 'pcm_chroma_v2' | 'pcm_energy_v2' | 'pcm_spectral_v2' | 'moment_timeline_reuse' | 'lyric_timing_fusion' | 'unavailable'`)
- `version`: `ANALYSIS_EXTRACTOR_VERSION`

When a source lacks decoded PCM, usable `PreextractedAudioTimeline`, and synced lyrics (for example cross-origin `yt-embed` or DRM streams), `buildTrackAnalysisProfile()` returns `null` descriptors (`confidence: 0, method: 'unavailable'`). FLOW never synthesizes fake BPM, key, or waveform clarity from title or genre guesswork.

---

## 2. Extraction Algorithms (Stage 1 PCM & Feature Fusion)

1. **Sample-Accurate Frame Hop (`targetHopMs = 5`)**
   - Uses actual discrete frame hop `hopMs = (hopSamples * 1000) / sampleRate` rather than rounded nominal milliseconds, preventing linear clock drift across 22.05 kHz / 44.1 kHz / 48 kHz sample rates.
2. **Tempogram + Perceptual Octave Prior + Ellis DP Beat Tracker (`extractBeatGridFromPcm`)**
   - Computes local attack onset flux (full-band RMS derivative + `0.35 *` 160 Hz low-band derivative), normalized over a ±200 ms local baseline.
   - Evaluates symmetrical autocorrelation up to `2 * maxTempoLag` weighted with a log-Gaussian pulse prior centered around `116 BPM` to prevent subharmonic/double-tempo octave flips (`68 vs 136 BPM`, `84 vs 168 BPM`), followed by parabolic lag interpolation.
   - Tracks beats using Ellis (2007) dynamic programming over `[0.62 * periodFrames .. 1.48 * periodFrames]` with quadratic log-period stiffness (`tightness = 24`) to prevent cumulative drift.
   - Scores 4/4 vs 3/4 bass accent modulation to extract downbeats and 4-bar `phraseBoundariesMs`.
3. **Goertzel HPCP Chroma & Krumhansl Key Correlation (`extractChromaAndKeyFromPcm`)**
   - Accumulates 12 pitch classes (`C..B`) via sparse time-domain Goertzel energy across octaves, correlates against Krumhansl-Schmuckler major/minor profiles, and maps winning tonic/mode to Camelot notation (`1A..12B`) when margin/correlation passes threshold.
4. **Loudness, Bass & Headroom Metrics**
   - Computes integrated RMS LUFS proxy (`integratedLufs`), sample true peak (`truePeakDb`), sub-160 Hz bass ratio (`bassEnergy`), zero-crossing spectral centroid (`spectralCentroidHz`), and compact 48-bin `midWave` / `bassWave` envelopes.
5. **Cross-Subsystem Reuse**
   - Reuses `PreextractedAudioTimeline` from `THE MOMENT` (`reusedMomentTimeline: true`) and fuses `LyricLine[]` timestamps (`lyric_timing_fusion`) into `vocalSegmentsMs` when available.

---

## 3. Observed Phase 3 Verification Metrics (`T1.F103.2`–`T1.F103.3`)

- **Beat-Grid Accuracy (10 synthetic pulse tracks spanning `84–144 BPM`, `3/4` & `4/4` meters, `421` evaluated beats)**:
  - Observed median residual: **`1.00 ms`** (target: `<= 20 ms`)
  - Observed p95 residual: **`3.00 ms`** (target: `<= 40 ms`)
  - `0 / 10` octave-flip failures across `84–144 BPM`.
- **Harmonic Triad Check**: `C Major (8B)` and `A Minor (8A)` recovered accurately from multi-harmonic PCM test signals.
- **Note on Real-World Commercial Recordings**: Real multi-instrument mixes with heavy syncopation, rubato, or live drums have not yet been benchmarked offline against annotated public datasets (`NOT TESTED`).
