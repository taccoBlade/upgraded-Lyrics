# GATEKEEP. FLOW — Real-Time Web Audio DSP Pipeline

**Modules**:
- [`src/engine/flow/dsp/CrossfadeCurves.ts`](../../src/engine/flow/dsp/CrossfadeCurves.ts)
- [`src/engine/flow/dsp/StrategyDspEvaluator.ts`](../../src/engine/flow/dsp/StrategyDspEvaluator.ts)
- [`src/engine/flow/dsp/FlowLimiterWorklet.ts`](../../src/engine/flow/dsp/FlowLimiterWorklet.ts)
- [`src/engine/flow/execution/DualDeckEngine.ts`](../../src/engine/flow/execution/DualDeckEngine.ts)
- [`src/engine/sound/SoundCore.ts`](../../src/engine/sound/SoundCore.ts)
- [`src/components/player/AudioController.tsx`](../../src/components/player/AudioController.tsx)

---

## 1. Dual-Deck Web Audio Signal Flow

Each permitted CORS playback deck (`deckA`, `deckB`) routes through an independent 4-stage DJ EQ cascade before summing into the shared 10-band ISO graphic EQ and master output stage (`SoundCore.ts`):

```text
HTMLAudioElement (A / B)
  └─> MediaElementAudioSourceNode
        └─> deckGain (GainNode)
              └─> deckBass (lowshelf @ 135 Hz)
                    └─> deckMid (peaking @ 1650 Hz, Q=0.85)
                          └─> deckFilter (highpass @ 20..4800 Hz, Q=1.25)
                                └─> deckLowpass (lowpass @ 250..22000 Hz, Q=0.707)
                                      └─> preampGainNode ─> 10-band ISO EQ ─> Analyser (tap)
                                                                           └─> preAttenuation ─> monoDownmix ─> stereoPanner ─> masterGain
                                                                                                                                  └─> [AudioWorklet Soft Limiter if supported]
                                                                                                                                        └─> masterLimiter (DynamicsCompressorNode @ -1.2 dBFS, 12:1)
                                                                                                                                              └─> ctx.destination
```

---

## 2. Strategy DSP Curves (`evaluateStrategyDspFrame`)

Evaluates continuous dual-deck parameter trajectories across all 11 `FlowStrategyId` modes for normalized progress `t in [0, 1]`:

- **Smooth Center Headroom Envelope**: Applies `dbToLinear(headroomDb * Math.sin(Math.PI * t))` so single-track edges (`t = 0`, `t = 1`) preserve exact unity loudness while overlap peaks attenuate cleanly (`headroomDb` defaults to `-1.5 dB`).
- **`bass_exchange` / `rhythm_lock` / `half_double_time`**: Keeps incoming low-end tucked behind a `220 Hz` HPF and `-16 dB` bass shelf until beat midpoint `[0.46..0.56]`, then swaps low-frequency dominance cleanly.
- **`vocal_relay`**: Proactively attenuates outgoing presence/midrange (`-6 dB` around `1.65 kHz`) to prevent simultaneous vocal masking while holding complementary low-end balance.
- **`drop_handover`**: Drives a rising outgoing HPF tension sweep (`20 -> 400 Hz`) over `t in [0, 0.72]` before releasing full-range incoming drop impact at `t >= 0.72`.
- **`atmospheric_passage` / `dissolve`**: Applies progressive low-pass + high-pass filter washing for incompatible tempo or ambient textures.
- **`harmonic_bridge` / `continuity`**: Gentle equal-power weave with light overlap sub-bass sum restraint (`-1.8..-2.8 dB`).
- **`energy_reset`**: Midpoint breathing gain dip without aggressive EQ sweeps when musical alignment is unsafe or `T0/T1` only.

---

## 3. Bounded Tempo Stretch & Smooth Restoration

- `clampRateWithinStretchCap(rate, 4.0)` clamps browser `HTMLMediaElement.playbackRate` strictly inside `[0.96, 1.04]` (`±4.0%`) with `preservesPitch = true` (plus prefixed flags) set prior to rate assignment.
- During `EXECUTING`, `computeSlewedTransitionRate` holds locked tempo in `[0, 0.5]` and slews toward `1.0x` across `[0.5, 1.0]`.
- On early handover in `AudioController.tsx`, `resetDeckDjFilters({ preservePlaybackRate: true })` keeps any slight residual rate delta intact and `syncLoop` slews `activeAudio.playbackRate` via `slewPlaybackRateStep(..., 0.004)` over subsequent frames to prevent audible pitch snaps.

---

## 4. AudioWorklet vs Main-Thread Safety Limiter Evaluation

- **Inline `AudioWorklet` Soft Limiter (`FlowLimiterWorklet.ts`)**: Implements `gatekeep-flow-soft-limiter` using `tanh` soft saturation from `-1.2 dBFS` up to a `-0.35 dBFS` ceiling (`dbToLinear(-0.35) ≈ 0.9605`) off the main thread. Zero extra dependencies or static WASM payload added to bundle.
- **Fallback Parity (`applySoftLimiterSample` & `DynamicsCompressorNode`)**: Environments lacking `AudioWorkletNode` or restricted by strict Blob CSP cleanly execute with `SoundCore`'s synchronous `DynamicsCompressorNode` (`threshold = -1.2 dB`, `knee = 6 dB`, `ratio = 12`, `attack = 2 ms`, `release = 80 ms`) and main-thread `setTargetAtTime` (`20 ms` constant) automation.
- **Note on WSOLA / Phase Vocoder**: Custom C++/WASM time-stretching (Rubber Band / SoundTouch) was not installed per bundle/license discipline; browser native pitch-preserving rate control capped at `±4%` is active and formants/artifacts beyond synthetic gain/limiting tests await interactive real-audio listening (`NOT TESTED`).

---

## 5. Observed Phase 4 Verification Metrics (`T1.F104.1`–`T1.F104.4`)

- **Strategy Evaluation Throughput**: `1,000` full DSP frame evaluations completed in **`4.21 ms`** (`0.00421 ms/eval`).
- **Clipping Guard Verification**: Input peak `1.33` (`+2.48 dBFS`, `> 100` over-unity samples) constrained to `<= 0.9606` (`-0.35 dBFS`), with zero distortion (`sample === out`) below `-1.2 dBFS`.
- **Full Suite + Build**: `567 / 567` tests passed, `tsc --noEmit` 0 errors, `npm run lint` exit 0, `npm run build` exit 0 (`/` `408 kB`, First Load JS `698 kB`).
