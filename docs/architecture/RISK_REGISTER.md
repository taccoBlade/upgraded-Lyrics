# GATEKEEPENGINE V2: Architecture Risk Register & Failure Mode Analysis

**Document ID**: `docs/architecture/RISK_REGISTER.md`  
**Milestone**: Milestone 4 (Phase 1: Architecture Specifications & TypeScript Contracts)  
**Target Repository**: `c:\Users\saumy\Downloads\gatekeep-engine-v2`  
**Feature Branch**: `feature/gatekeep-engine-v2`  
**Author**: Architecture & Contracts Author  
**Date**: 2026-11-24  
**Status**: APPROVED / NORMATIVE  

---

## 1. Executive Summary

A mission-critical objective of GATEKEEPENGINE V2 is ensuring flawless audio playback, zero dropped visualizer frames, and bulletproof runtime stability across diverse browser engines (Chromium, WebKit, Gecko) and heterogeneous audio stream sources (Audius, Jamendo, Spotify, local bundles).

This document catalogs the **10 primary architectural failure modes**, identifies their underlying platform and browser root causes, assigns severity and likelihood ratings, details the concrete technical mitigations engineered into Engine V2, and defines automated verification procedures.

---

## 2. Risk Severity Assessment Matrix

Risks are scored using standard Engineering Severity Criteria ($S = \text{Likelihood} \times \text{Impact}$):
- **Likelihood ($L$)**: 1 (Rare), 2 (Unlikely), 3 (Moderate), 4 (Likely), 5 (Almost Certain)
- **Impact ($I$)**: 1 (Insignificant), 2 (Minor), 3 (Moderate), 4 (Major), 5 (Catastrophic / Total Playback Failure)
- **Score ($S$)**: 1–5 (Low), 6–11 (Medium), 12–19 (High), 20–25 (Critical)

| Risk ID | Failure Mode | Category | Likelihood (1-5) | Impact (1-5) | Risk Score (1-25) | Severity Level |
|---|---|---|---|---|---|---|
| **RSK-01** | W3C `createMediaElementSource` Permanent Silence on CORS Failure | Web Audio DSP | 4 | 5 | **20** | **CRITICAL** |
| **RSK-02** | Series Cascade EQ Skirt Accumulation & DAC Digital Clipping (+6.37 dB) | Audio DSP | 4 | 4 | **16** | **HIGH** |
| **RSK-03** | WebGL Context Pool Exhaustion on Rapid Theme Cycling (LT-04) | Graphics / GPU | 4 | 4 | **16** | **HIGH** |
| **RSK-04** | Browser Autoplay Gesture Policy Rejection (`NotAllowedError`) | Playback Core | 5 | 3 | **15** | **HIGH** |
| **RSK-05** | React 60 Hz Zustand State Thrashing & Main-Thread Starvation (LT-01) | State / Runtime | 5 | 3 | **15** | **HIGH** |
| **RSK-06** | Browser Background Tab Throttling & Animation Explosion on Tab Return | Frame Runtime | 4 | 3 | **12** | **HIGH** |
| **RSK-07** | Premature Audio `ended` Event Skip Storm on Chunk Boundaries | Transport FSM | 3 | 4 | **12** | **HIGH** |
| **RSK-08** | CJK `Intl.Segmenter` Instantiation Storm & Main-Thread Long Task (LT-05)| Lyrics / Sync | 4 | 3 | **12** | **HIGH** |
| **RSK-09** | Spotify DRM EME Isolation Boundary & Web Audio Muting | Catalog / Audio | 5 | 2 | **10** | **MEDIUM** |
| **RSK-10** | Zero-Proxy Security Mandate Violation via Server Audio Relays | Security / Legal| 1 | 5 | **5** | **MEDIUM** |

---

## 3. Comprehensive Failure Mode Deep Dives & Mitigations

### 3.1 RSK-01: W3C `createMediaElementSource` Permanent Silence on CORS Failure
- **Root Cause**: Under W3C Web Audio API Section 1.13, attaching an `<audio>` element to `createMediaElementSource` permanently disconnects direct hardware output. If the remote stream fails CORS preflight or lacks `Access-Control-Allow-Origin: *`, the browser outputs all-zero audio samples to downstream nodes (`ctx.destination`), completely muting the song at the speakers. W3C specifies **no unhook or detach API**.
- **Engine V2 Mitigation (Dual-Element Architecture)**:
  1. The engine maintains two separate audio elements: `dspAudioElement` (for Web Audio DSP analysis) and `nativeAudioElement` (unattached to Web Audio, direct to hardware speakers).
  2. Prior to loading, stream URLs undergo upfront CORS preflight verification (`fetch(url, { method: 'HEAD', mode: 'cors' })`).
  3. If CORS is verified, the stream routes through `dspAudioElement`.
  4. If CORS fails or is absent, the stream routes to `nativeAudioElement`. The user hears 100% unmuted audio through hardware speakers.
  5. The `SoundCore` triggers honest degradation (`analysisAvailable = false`, `degradationReason = 'CORS_RESTRICTION'`), and `FrameBus` switches to procedural harmonic pulses.
- **Verification Method**: Verified in `tests/poc/` by loading an opaque non-CORS stream and verifying hardware playback continues with `analysisAvailable = false`.

---

### 3.2 RSK-02: Series Cascade EQ Skirt Accumulation & DAC Digital Clipping
- **Root Cause**: The 10-band graphic equalizer is structured as a series cascade of second-order biquad filters. Peaking filters have gradual 12 dB/octave skirts. When multiple adjacent bands are boosted (e.g. all sliders set to $+12\text{ dB}$), overlapping skirts accumulate constructively, creating a convex resonant hump peaking at **$+18.37\text{ dB}$ at $500\text{ Hz}$** ($+6.37\text{ dB}$ above the maximum slider value). Audio near 0 dBFS will severely clip the hardware DAC.
- **Engine V2 Mitigation (Master Pre-Attenuation Gain Compensation)**:
  1. `SoundCore` computes the maximum composite transfer function gain across the cascade using `computePreAttenuationGain(bandGainsDb)`.
  2. If peak gain exceeds $+12.0\text{ dB}$, an automated pre-attenuation gain node placed upstream of the master volume attenuates the signal by $\Delta G = -\max(0, \text{peakCombinedGain} - 12.0\text{ dB})$ (attenuating up to $-6.37\text{ dB}$).
  3. A brickwall limiter before `ctx.destination` prevents digital clipping.
- **Verification Method**: Automated unit test in `tests/engine/` verifying that `computePreAttenuationGain([12, 12, ... 12])` returns $\approx -6.37\text{ dB}$.

---

### 3.3 RSK-03: WebGL Context Pool Exhaustion on Rapid Theme Cycling (LT-04)
- **Root Cause**: Browsers impose a strict limit of 8–16 active WebGL contexts per page. In legacy GATEKEEP, switching rapidly between WebGL themes (`thermal-flir`, `abyssal-trench`, `AmbientShaderGPU`) allocated new canvas contexts without releasing prior contexts, triggering browser context loss warnings and leaking GPU VRAM.
- **Engine V2 Mitigation (`IThemeLifecycle` Contract)**:
  1. Every WebGL visualizer must implement the `IThemeLifecycle` interface.
  2. On theme unmount, the theme calls `IThemeLifecycle.dispose()`, which explicitly deletes all active textures (`gl.deleteTexture`), shaders (`gl.deleteShader`), and program binaries (`gl.deleteProgram`).
  3. Crucially, the theme invokes `gl.getExtension('WEBGL_lose_context')?.loseContext()`, forcing immediate VRAM release back to the browser's context pool.
- **Verification Method**: Rapid theme switching stress test cycling 20 themes in 5 seconds and checking active context count remains $\le 2$.

---

### 3.4 RSK-04: Browser Autoplay Gesture Policy Rejection (`NotAllowedError`)
- **Root Cause**: Modern browsers (Chrome, Safari, Firefox, Edge) mandate an explicit user gesture (`click`, `keydown`, `touchstart`) before allowing audio playback or un-suspending an `AudioContext`. Calling `audio.play()` on cold boot throws `NotAllowedError`.
- **Engine V2 Mitigation**:
  1. `PlaybackCore` catches `NotAllowedError` during `play()` calls and emits action `{ type: 'AUTOPLAY_BLOCKED' }`.
  2. The Playback FSM transitions safely to `PAUSED` with `isAutoplayBlocked = true`.
  3. A global interaction hook on `window` listens for the first user interaction to seamlessly call `SoundCore.resumeContext()` and auto-retry playback without UI errors.
- **Verification Method**: Tier 1/2 tests simulating rejected promise from `audio.play()` and verifying FSM enters `PAUSED` without uncaught exceptions.

---

### 3.5 RSK-05: React 60 Hz Zustand State Thrashing & Main-Thread Starvation (LT-01)
- **Root Cause**: Pushing playback timestamps into Zustand 60 times/second forced React to re-render large component subtrees (e.g. `PersistentPlaybackDock` at 530 LOC) 3,600 times per minute, wasting up to 68% of CPU time on virtual DOM reconciliation.
- **Engine V2 Mitigation**:
  1. High-frequency 60 FPS animation data is routed exclusively through the decoupled `FrameBus`, which directly notifies Canvas/WebGL subscriber callbacks with zero React re-renders.
  2. React UI scrubbers and time displays are decoupled via `ThrottledReactBridge`, which emits time updates at 10 Hz (100ms interval), slashing React render passes by **83.3%**.
- **Verification Method**: Production profiling measuring render passes per minute on `PersistentPlaybackDock` (reduced from 3,600 to $\le 600$).

---

### 3.6 RSK-06: Browser Background Tab Throttling & Animation Explosion
- **Root Cause**: When a tab is backgrounded or minimized, browsers throttle `requestAnimationFrame` down to 1 Hz or freeze it completely. When the user refocuses the tab, the first rAF callback receives an enormous delta time ($\Delta t > 10,000\text{ ms}$), causing particle explosions and math instability.
- **Engine V2 Mitigation**:
  1. `clampDeltaTime(rawDeltaTimeMs, 8.0, 50.0)` strictly clamps all frame deltas between 8.0 ms and 50.0 ms.
  2. The Rule 2 animation clock advances strictly by $16.667\text{ ms}$ per tick, preventing temporal warping.
- **Verification Method**: Unit test verifying `clampDeltaTime(15000)` returns `50.0 ms`, and `clampDeltaTime(4.1)` returns `8.0 ms`.

---

### 3.7 RSK-07: Premature Audio `ended` Event Skip Storm on Chunk Boundaries
- **Root Cause**: Streaming audio from remote CDNs can fire premature `ended` events when initial chunk buffers are depleted or network hiccups occur, causing the player to rapidly skip through the entire playlist.
- **Engine V2 Mitigation**:
  1. `shouldTriggerTrackEnd(currentTime, duration, lastTrackChangeEpochMs)` enforces three strict guards before accepting an `ended` event:
     - Minimum 2,500 ms cooldown after track change.
     - Minimum 2.0 seconds of elapsed playback.
     - Playback position must be within 1.5 seconds of the known duration.
- **Verification Method**: Unit test in `tests/engine/` simulating spurious `ended` events at $t = 0.5\text{s}$ and verifying rejection.

---

### 3.8 RSK-08: CJK `Intl.Segmenter` Instantiation Storm (LT-05)
- **Root Cause**: Instantiating `new Intl.Segmenter(['ja', 'zh'], { granularity: 'word' })` on every line of CJK lyrics allocated hundreds of ICU break iterators synchronously, creating a 52.1 ms main-thread Long Task (LT-05).
- **Engine V2 Mitigation**:
  1. `CjkSegmenterCache` instantiates `Intl.Segmenter` exactly ONCE at module evaluation time.
  2. Segmented lines are cached in an LRU/bounded memory map (up to 250 entries). Repeated lookups take $< 0.05\text{ ms}$.
- **Verification Method**: Unit test verifying cache hit returns identical token arrays and does not re-instantiate iterators.

---

### 3.9 RSK-09: Spotify DRM EME Isolation Boundary & Web Audio Muting
- **Root Cause**: Spotify Web Playback SDK audio streams are protected by Encrypted Media Extensions (Widevine DRM). W3C DRM security policies strictly prohibit DRM-protected audio from being routed into Web Audio `MediaElementAudioSourceNode`.
- **Engine V2 Mitigation**:
  1. Spotify streams always operate in **Observer Mode**.
  2. `analysisAvailable = false` with `degradationReason = 'UNSUPPORTED'`.
  3. Visualizers animate using procedural harmonic pulses derived from track tempo and meter metadata, maintaining visual fluidity.
- **Verification Method**: Verified via Spotify Provider contract tests.

---

### 3.10 RSK-10: Zero-Proxy Security Mandate Violation via Server Audio Relays
- **Root Cause**: Attempting to bypass CORS by routing remote audio streams through serverless API proxy endpoints (e.g. `/api/proxy?url=...`) introduces massive egress hosting costs, proxy liability, and security attack vectors (SSRF).
- **Engine V2 Mitigation**:
  1. Architectural **Zero-Proxy Mandate**: The engine prohibits any intermediate server audio proxy routes.
  2. All audio streaming is direct-to-client from permitted CDNs (Audius discovery nodes, Jamendo CDN, or local demo bundles).
  3. If a provider cannot stream directly to the client with valid CORS, it falls back to the unattached `nativeAudioElement` rather than an illegal server proxy.
- **Verification Method**: Automated architectural grep test verifying zero server-side audio proxy endpoints exist.
