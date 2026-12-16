/**
 * Tier 1 — Milestone 8: Sound Lab, 10-Band ISO EQ, Preamp, Stereo Balance,
 * Mono Downmix, Headroom Compensation, Pre-Master-Gain Analyser & UI Integration
 */

import { LyricBands, bandLevel } from '@/lib/lyricBands';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import { createMockLocalStorage } from '../helpers/mocks.mjs';
import {
  createM8MockWebAudioEnvironment,
  createMockMediaElement,
} from '../helpers/sound-mocks.mjs';
import {
  ISO_EQ_FREQUENCIES,
  ISO_PEAKING_Q,
  MIN_BAND_GAIN_DB,
  MAX_BAND_GAIN_DB,
  EQUALIZER_PRESETS,
  SOUND_LAB_PRESETS,
  SOUND_LAB_STORAGE_KEY,
  computePeakCombinedGain,
  computePreAttenuationGain,
  calculateAudioEnergy,
  generateProceduralHarmonicPulse,
  loadSoundLabSettings,
  saveSoundLabSettings,
  SoundCore,
} from '@/engine/sound';
import {
  registerSoundCore,
  getAudioEnergy,
  getSpectrumFrequencyData,
} from '@/lib/audioAnalysis';
import { usePlayerStore } from '@/stores/usePlayerStore';
import {
  SoundLabDrawer,
  getHeadroomStatus,
  formatIsoFrequency,
} from '@/components/sound/SoundLabDrawer';
import { QueueDrawer } from '@/components/player/QueueDrawer';
import { SearchDiscoveryDrawer } from '@/components/catalog/SearchDiscoveryDrawer';
import { getDegradationNotice } from '@/components/sound/SpectrumCanvas';

suite('Tier 1 (F75): Sound Lab DSP Graph, Headroom, 4-Band Energy & UI', () => {
  test('Lyric FFT bands isolate frequencies and smooth at real-time speed', () => {
    for (const rate of [44100, 48000]) {
      const bins = new Uint8Array(1024);
      for (let i = 0; i < bins.length; i++) {
        const hz = i * rate / 2048;
        bins[i] = hz >= 20 && hz <= 80 ? 255 : hz >= 300 && hz <= 3000 ? 150 : hz >= 6000 && hz <= 14000 ? 50 : 0;
      }
      expect(bandLevel(bins, rate, 20, 80)).toBe(1);
      expect(bandLevel(bins, rate, 300, 3000)).toBe(150 / 255);
      expect(bandLevel(bins, rate, 6000, 14000)).toBe(50 / 255);
      const bands = new LyricBands();
      expect(bands.update(bins, rate, 1000 / 60).kick).toBe(true);
      expect(Math.abs(bands.bass - 0.2) < 1e-6).toBe(true);
      const fast = new LyricBands();
      fast.update(bins, rate, 1000 / 120);
      fast.update(bins, rate, 1000 / 120);
      expect(Math.abs(fast.mids - bands.mids) < 1e-6).toBe(true);
      for (let i = 0; i < 20; i++) bands.update(bins, rate, 1000 / 60);
      expect(bands.update(bins, rate, 1000 / 60).kick).toBe(false);
    }
  });

  test('10-band ISO EQ initializes exact ISO frequencies, filter types, Q, clamping & de-zippering', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement();
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);

    expect(ISO_EQ_FREQUENCIES).toEqual([31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]);
    expect(core.state.bands.length).toBe(10);
    expect(core.state.bands[0].type).toBe('lowshelf');
    expect(core.state.bands[0].q).toBe(1.0);
    expect(core.state.bands[4].type).toBe('peaking');
    expect(Math.abs(core.state.bands[4].q - ISO_PEAKING_Q) < 1e-10).toBe(true);
    expect(core.state.bands[9].type).toBe('highshelf');

    // Clamp below MIN_BAND_GAIN_DB and above MAX_BAND_GAIN_DB
    core.setBandGain(0, -25);
    expect(core.state.bands[0].gainDb).toBe(MIN_BAND_GAIN_DB);
    core.setBandGain(5, 30);
    expect(core.state.bands[5].gainDb).toBe(MAX_BAND_GAIN_DB);

    // Verify de-zippered setTargetAtTime on BiquadFilterNode
    const filters = ctx.getCreatedNodes().filter((n) => n.nodeKind === 'biquad-filter');
    expect(filters.length).toBe(10);
    const lastOp = filters[5].gain.timeline[filters[5].gain.timeline.length - 1];
    expect(lastOp.type).toBe('setTargetAtTime');
    expect(lastOp.target).toBe(12);
    expect(lastOp.timeConstant).toBe(0.02);

    core.dispose();
  });

  test('Preamp gain sits upstream of EQ cascade, clamps [-12,+12] dB, and converts dB to linear gain', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement();
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);
    core.setPreampGain(6.0);
    expect(core.state.preampGainDb).toBe(6.0);

    core.setPreampGain(25);
    expect(core.state.preampGainDb).toBe(12);
    core.setPreampGain(-25);
    expect(core.state.preampGainDb).toBe(-12);

    core.setPreampGain(6.0);
    const sourceNode = ctx.getCreatedNodes().find((n) => n.nodeKind === 'media-element-source');
    const deckGainNode = sourceNode.connectedTo[0];
    expect(deckGainNode.nodeKind).toBe('gain');
    const preampNode = deckGainNode.connectedTo[0];
    expect(preampNode.nodeKind).toBe('gain');
    const filters = ctx.getCreatedNodes().filter((n) => n.nodeKind === 'biquad-filter');
    expect(preampNode.connectedTo.includes(filters[0])).toBe(true);
    expect(Math.abs(preampNode.gain.value - Math.pow(10, 6 / 20)) < 1e-6).toBe(true);

    core.dispose();
  });

  test('Stereo balance uses StereoPannerNode downstream of mono downmix and clamps [-1, +1]', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement();
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);
    expect(core.state.stereoBalance).toBe(0);

    core.setStereoBalance(-0.65);
    expect(core.state.stereoBalance).toBe(-0.65);

    core.setStereoBalance(3.5);
    expect(core.state.stereoBalance).toBe(1.0);

    core.setStereoBalance(-4.0);
    expect(core.state.stereoBalance).toBe(-1.0);

    const panner = ctx.getCreatedNodes().find((n) => n.nodeKind === 'stereo-panner');
    expect(Boolean(panner)).toBe(true);
    expect(panner.pan.value).toBe(-1.0);
    const lastPanOp = panner.pan.timeline[panner.pan.timeline.length - 1];
    expect(lastPanOp.type).toBe('setTargetAtTime');

    core.dispose();
  });

  test('Mono downmix configures explicit 1-channel speakers node upstream of StereoPannerNode', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement();
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);

    const panner = ctx.getCreatedNodes().find((n) => n.nodeKind === 'stereo-panner');
    const gainNodes = ctx.getCreatedNodes().filter((n) => n.nodeKind === 'gain');
    const monoNode = gainNodes.find((g) => g.connectedTo.includes(panner));
    expect(Boolean(monoNode)).toBe(true);
    expect(monoNode.channelCount).toBe(2);
    expect(monoNode.channelCountMode).toBe('max');

    core.setMono(true);
    expect(core.state.isMono).toBe(true);
    expect(monoNode.channelCount).toBe(1);
    expect(monoNode.channelCountMode).toBe('explicit');
    expect(monoNode.channelInterpretation).toBe('speakers');

    core.setMono(false);
    expect(core.state.isMono).toBe(false);
    expect(monoNode.channelCount).toBe(2);
    expect(monoNode.channelCountMode).toBe('max');

    core.dispose();
  });

  test('Automated headroom compensation DeltaG = -max(0, peakCombinedGain - 12.0 dB) accounts for EQ + preamp', async () => {
    expect(computePreAttenuationGain([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0)).toBe(0);
    expect(computePreAttenuationGain([12, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0)).toBe(0);

    const allMaxDeltaG = computePreAttenuationGain([12, 12, 12, 12, 12, 12, 12, 12, 12, 12], 0);
    expect(allMaxDeltaG < -5.0).toBe(true);
    expect(allMaxDeltaG > -8.0).toBe(true);

    // +8 dB preamp + +6 dB band 5 (1 kHz peaking) = +14 dB peak -> DeltaG = -2.0 dB
    const peakCombined = computePeakCombinedGain([0, 0, 0, 0, 0, 6, 0, 0, 0, 0], 8);
    expect(peakCombined >= 14.0).toBe(true);
    const preampDeltaG = computePreAttenuationGain([0, 0, 0, 0, 0, 6, 0, 0, 0, 0], 8);
    expect(preampDeltaG <= -2.0).toBe(true);

    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement({ paused: false });
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);
    await core.routeStream('/demo/test.mp3', true);
    core.setPreampGain(6);
    core.setBandGain(5, 10);

    const analyser = core.getAnalyserNode();
    analyser.setSimulatedTimeDomainData(new Float32Array(256).fill(0.5)); // -6.02 dBFS

    const telemetry = core.getHeadroomTelemetry();
    expect(telemetry.preampGainDb).toBe(6);
    expect(telemetry.peakCombinedGainDb >= 16).toBe(true);
    expect(telemetry.preAttenuationGainDb <= -4).toBe(true);
    expect(telemetry.isCompensating).toBe(true);
    expect(telemetry.headroomMarginDb < 0).toBe(true);
    expect(telemetry.livePeakDbfs < -5 && telemetry.livePeakDbfs > -7).toBe(true);
    expect(telemetry.compensatedPeakDbfs < telemetry.livePeakDbfs).toBe(true);
    expect(telemetry.clippingDetected).toBe(false);

    core.dispose();
  });

  test('Pre-master-gain AnalyserNode tap isolates 4-band energy and stays unattenuated when masterVolume = 0.01', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement({ paused: false });
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);
    await core.routeStream('/demo/test.mp3', true);

    const filters = ctx.getCreatedNodes().filter((n) => n.nodeKind === 'biquad-filter');
    const lastFilter = filters[filters.length - 1];
    const analyser = core.getAnalyserNode();

    expect(analyser.fftSize).toBe(2048);
    expect(analyser.frequencyBinCount).toBe(1024);
    expect(lastFilter.connectedTo.includes(analyser)).toBe(true);
    expect(analyser.connectedTo.includes(ctx.destination)).toBe(false);

    // Lower master volume near zero: dspAudio.volume MUST stay 1.0 so spectrum stays vibrant
    core.setMasterVolume(0.01);
    expect(dspAudio.volume).toBe(1.0);
    expect(nativeAudio.volume).toBe(0.01);
    expect(core.state.masterVolume).toBe(0.01);

    // Four legacy bins cover 32 high-resolution bins.
    const bins = new Uint8Array(1024);
    bins.fill(255, 0, 32);
    analyser.setSimulatedFrequencyData(bins);

    const energy = core.getAudioEnergy();
    expect(energy.analysisAvailable).toBe(true);
    expect(energy.subBass).toBe(1);
    expect(energy.lowMids).toBe(0);
    expect(energy.upperMids).toBe(0);
    expect(energy.treble).toBe(0);

    // Verify low-mids isolation (bins 4-19)
    const lowMidBins = new Uint8Array(128);
    for (let i = 4; i <= 19; i++) lowMidBins[i] = 200;
    const lowMidEnergy = calculateAudioEnergy(lowMidBins, true);
    expect(lowMidEnergy.subBass).toBe(0);
    expect(lowMidEnergy.lowMids > 0.7).toBe(true);
    expect(lowMidEnergy.upperMids).toBe(0);
    expect(lowMidEnergy.treble).toBe(0);

    // Verify getFrequencyData returns live bins
    const out = new Uint8Array(128);
    const spectrum = core.getFrequencyData(out);
    expect(spectrum).toBe(out);
    expect(out[0]).toBe(255);

    core.dispose();
  });

  test('External audio interruptions pause once and cannot trigger an automatic resume', async () => {
    const previousWindow = globalThis.window;
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const core = new SoundCore();
    try {
      await core.initialize(createMockMediaElement(), createMockMediaElement(), ctx);
      const events = [];
      globalThis.window = { dispatchEvent: event => events.push(event.type) };
      ctx.state = 'interrupted';
      ctx.onstatechange();
      expect(events).toEqual(['gatekeep-audio-interrupted']);
      expect(ctx.state).toBe('interrupted');
      ctx.state = 'running';
      ctx.onstatechange();
      expect(events.length).toBe(1);
    } finally {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
      core.dispose();
    }
    expect(ctx.onstatechange).toBe(null);
  });

  test('Honest degradation handles CORS restriction, suspended AudioContext, and W3C silent trap', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement({ paused: false });
    const nativeAudio = createMockMediaElement({ paused: false });
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);

    // 1. Non-CORS route -> nativeAudio + analysisAvailable = false
    await core.routeStream('https://opaque.example.com/audio.mp3', false);
    expect(core.state.analysisAvailable).toBe(false);
    expect(core.state.degradationReason).toBe('CORS_RESTRICTION');
    expect(core.getActiveElement()).toBe(nativeAudio);
    expect(core.getFrequencyData(new Uint8Array(128))).toBe(null);

    const degradedEnergy = core.getAudioEnergy();
    expect(degradedEnergy.analysisAvailable).toBe(false);
    expect(typeof degradedEnergy.subBass).toBe('number');
    expect(typeof degradedEnergy.lowMids).toBe('number');
    expect(typeof degradedEnergy.upperMids).toBe('number');

    // 2. Suspended AudioContext -> CONTEXT_FAULT
    await core.routeStream('/demo/cors-ok.mp3', true);
    await dspAudio.play();
    await ctx.suspend();
    const suspendedEnergy = core.getAudioEnergy();
    expect(suspendedEnergy.analysisAvailable).toBe(false);
    expect(suspendedEnergy.degradationReason).toBe('CONTEXT_FAULT');

    // 3. W3C CORS silent trap: transient silence (< 30 frames) stays live,
    // sustained silence (>= 30 frames) degrades to CORS_RESTRICTION, and non-zero signal auto-recovers
    await ctx.resume();
    await core.routeStream('/demo/cors-trap.mp3', true);
    await dspAudio.play();
    core.getAnalyserNode().setSimulatedFrequencyData(new Uint8Array(128)); // all zeros

    const transientEnergy = core.getAudioEnergy();
    expect(transientEnergy.analysisAvailable).toBe(true);

    let trapEnergy = transientEnergy;
    for (let i = 0; i < 30; i++) {
      trapEnergy = core.getAudioEnergy();
    }
    expect(trapEnergy.analysisAvailable).toBe(false);
    expect(trapEnergy.degradationReason).toBe('CORS_RESTRICTION');

    // Auto-recovery when real audio bins arrive
    const recoveredBins = new Uint8Array(128);
    recoveredBins[0] = 200;
    core.getAnalyserNode().setSimulatedFrequencyData(recoveredBins);
    const recoveredEnergy = core.getAudioEnergy();
    expect(recoveredEnergy.analysisAvailable).toBe(true);
    expect(recoveredEnergy.degradationReason).toBe(undefined);
    expect(recoveredEnergy.subBass > 0).toBe(true);

    // 4. Paused procedural harmonic pulse emits zeros
    const pausedPulse = generateProceduralHarmonicPulse(1500, false);
    expect(pausedPulse.overall).toBe(0);
    expect(pausedPulse.subBass).toBe(0);

    core.dispose();
  });

  test('SOUND_LAB_PRESETS provides all 5 curated profiles while preserving EQUALIZER_PRESETS invariant', () => {
    // Critical PoC invariant: EQUALIZER_PRESETS remains length 6
    expect(EQUALIZER_PRESETS.length).toBe(6);

    const ids = SOUND_LAB_PRESETS.map((p) => p.id);
    expect(ids).toEqual(['flat', 'bass-boost', 'vocal-clarity', 'late-night', 'acoustic']);
    for (const preset of SOUND_LAB_PRESETS) {
      expect(preset.gainsDb.length).toBe(10);
      for (const g of preset.gainsDb) {
        expect(Number.isFinite(g) && g >= -12 && g <= 12).toBe(true);
      }
    }
    expect(SOUND_LAB_PRESETS[0].gainsDb).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(SOUND_LAB_PRESETS[1].gainsDb[0] > 0).toBe(true);
    expect(SOUND_LAB_PRESETS[2].gainsDb[5] > 0).toBe(true);
  });

  test('localStorage persistence, usePlayerStore Sound Lab actions & audioAnalysis bridge work seamlessly', async () => {
    const mockStorage = createMockLocalStorage();
    const savedOk = saveSoundLabSettings(
      {
        activePresetId: 'custom',
        bandsDb: [3, 2, 1, 0, 0, 2, 4, 2, 1, 0],
        customBandsDb: [3, 2, 1, 0, 0, 2, 4, 2, 1, 0],
        preampGainDb: -2.5,
        stereoBalance: 0.35,
        isMono: true,
        savedCustomPresets: [{ id: 'c1', name: 'Studio Warm', gainsDb: [2, 2, 1, 0, 0, 1, 2, 1, 0, -1] }],
      },
      mockStorage
    );
    expect(savedOk).toBe(true);

    const hydrated = loadSoundLabSettings(mockStorage);
    expect(hydrated.activePresetId).toBe('custom');
    expect(hydrated.bandsDb).toEqual([3, 2, 1, 0, 0, 2, 4, 2, 1, 0]);
    expect(hydrated.preampGainDb).toBe(-2.5);
    expect(hydrated.stereoBalance).toBe(0.35);
    expect(hydrated.isMono).toBe(true);
    expect(hydrated.savedCustomPresets.length).toBe(1);

    // Corrupted JSON falls back cleanly to Flat defaults
    mockStorage.setItem(SOUND_LAB_STORAGE_KEY, '{bad-json');
    const fallback = loadSoundLabSettings(mockStorage);
    expect(fallback.activePresetId).toBe('flat');
    expect(fallback.bandsDb).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    // Store actions & live SoundCore bridge
    const prevStorage = globalThis.localStorage;
    globalThis.localStorage = mockStorage;
    try {
      const store = usePlayerStore.getState();
      store.resetEq();
      expect(usePlayerStore.getState().activeEqPresetId).toBe('flat');

      store.applyEqPreset('vocal-clarity');
      expect(usePlayerStore.getState().activeEqPresetId).toBe('vocal-clarity');

      store.setEqBandGain(2, 5.5);
      expect(usePlayerStore.getState().activeEqPresetId).toBe('custom');
      expect(usePlayerStore.getState().eqBandsDb[2]).toBe(5.5);

      const created = store.saveCustomPreset('Late Jazz');
      expect(Boolean(created)).toBe(true);
      expect(usePlayerStore.getState().savedCustomPresets.some((p) => p.name === 'Late Jazz')).toBe(true);

      store.setPreampGainDb(4.0);
      store.setStereoBalance(-0.5);
      store.toggleMono();
      expect(usePlayerStore.getState().preampGainDb).toBe(4.0);
      expect(usePlayerStore.getState().stereoBalance).toBe(-0.5);
      expect(usePlayerStore.getState().isMono).toBe(true);

      // Verify audioAnalysis bridge delegates to registered SoundCore
      const { MockAudioContext } = createM8MockWebAudioEnvironment();
      const ctx = new MockAudioContext();
      const dspAudio = createMockMediaElement({ paused: false });
      const nativeAudio = createMockMediaElement();
      const core = new SoundCore();
      await core.initialize(dspAudio, nativeAudio, ctx);
      await core.routeStream('/demo/bridge.mp3', true);
      const bins = new Uint8Array(1024);
      bins[8] = 255;
      core.getAnalyserNode().setSimulatedFrequencyData(bins);

      registerSoundCore(core);
      const bridgedEnergy = getAudioEnergy(true);
      expect(bridgedEnergy.analysisAvailable).toBe(true);
      expect(bridgedEnergy.subBass > 0.2).toBe(true);
      const spectrumData = getSpectrumFrequencyData(new Uint8Array(128));
      expect(spectrumData[1]).toBe(255);

      registerSoundCore(null);
      core.dispose();
      store.deleteCustomPreset(created.id);
      store.resetEq();
    } finally {
      if (prevStorage === undefined) {
        delete globalThis.localStorage;
      } else {
        globalThis.localStorage = prevStorage;
      }
    }
  });

  test('SoundLabDrawer SSR markup renders closed=empty, open=10 bands + presets + spectrum + headroom states', () => {
    const store = usePlayerStore.getState();
    store.resetEq();
    store.setMode('demo');
    store.setAudioAnalysisStatus(false, 'CORS_RESTRICTION');

    const closedHtml = renderToStaticMarkup(
      React.createElement(SoundLabDrawer, { isOpen: false, onClose: () => {} })
    );
    expect(closedHtml).toBe('');

    const openHtml = renderToStaticMarkup(
      React.createElement(SoundLabDrawer, { isOpen: true, onClose: () => {} })
    );

    // All 10 ISO frequency labels present
    for (const hz of ISO_EQ_FREQUENCIES) {
      expect(openHtml).toContain(formatIsoFrequency(hz));
    }
    // Presets & controls
    expect(openHtml).toContain('Flat');
    expect(openHtml).toContain('Bass Boost');
    expect(openHtml).toContain('Vocal Clarity');
    expect(openHtml).toContain('Late Night');
    expect(openHtml).toContain('Acoustic');
    expect(openHtml).toContain('Custom');
    expect(openHtml).toContain('Preamp Gain');
    expect(openHtml).toContain('Stereo Balance');
    expect(openHtml).toContain('role="switch"');
    expect(openHtml).toContain('role="meter"');
    expect(openHtml).toContain('aria-valuemin="-12"');
    expect(openHtml).toContain('aria-valuemax="36"');
    expect(openHtml).toContain('aria-label="Headroom and clipping guard"');
    expect(openHtml).toContain('pointer-events-auto');
    expect(openHtml).toContain('<canvas');
    expect(openHtml).toContain('SAFE');
    expect(getDegradationNotice('spotify', true, false)?.title).toBe('Spotify DRM Observer Mode');

    // Verify all honest degradation notice branches for SpectrumCanvas
    expect(getDegradationNotice('demo', true, false, 'CORS_RESTRICTION')?.title).toBe('CORS Bypass Active');
    expect(getDegradationNotice('demo', true, false, 'CONTEXT_FAULT')?.title).toBe('AudioContext Suspended');
    expect(getDegradationNotice('demo', false, true)?.title).toBe('Pre-Master Tap Idle');
    expect(getDegradationNotice('demo', true, true)).toBe(null);

    // Headroom status transitions
    expect(getHeadroomStatus(0, 0).code).toBe('SAFE');
    expect(getHeadroomStatus(15, -3).code).toBe('ATTENUATING');
    expect(getHeadroomStatus(22, -10).code).toBe('CLIP_GUARD');

    // QueueDrawer and SearchDiscoveryDrawer SSR markup (closed=empty, open=drawer markup with pointer-events-auto)
    expect(renderToStaticMarkup(React.createElement(QueueDrawer, { isOpen: false, onClose: () => {} }))).toBe('');
    expect(renderToStaticMarkup(React.createElement(SearchDiscoveryDrawer, { isOpen: false, onClose: () => {} }))).toBe('');
    const queueHtml = renderToStaticMarkup(React.createElement(QueueDrawer, { isOpen: true, onClose: () => {} }));
    expect(queueHtml).toContain('Play Queue');
    expect(queueHtml).toContain('pointer-events-auto');
    const searchHtml = renderToStaticMarkup(React.createElement(SearchDiscoveryDrawer, { isOpen: true, onClose: () => {} }));
    expect(searchHtml).toContain('<dialog');
    expect(searchHtml).toContain('aria-label="Frequencies"');
    expect(searchHtml).toContain('aria-label="Search tracks, artists, albums"');
  });

  test('Dock, ControlBar, all 3 Drawers, SpectrumCanvas & KeyboardShortcutOverlay satisfy Iteration 2/3 UI/DOM invariants', () => {
    const root = process.cwd();
    const controlBarSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'navigation', 'ControlBar.tsx'),
      'utf8'
    );
    const dockSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'player', 'PersistentPlaybackDock.tsx'),
      'utf8'
    );
    const drawerSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'sound', 'SoundLabDrawer.tsx'),
      'utf8'
    );
    const queueDrawerSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'player', 'QueueDrawer.tsx'),
      'utf8'
    );
    const searchDrawerSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'catalog', 'SearchDiscoveryDrawer.tsx'),
      'utf8'
    );
    const spectrumSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'sound', 'SpectrumCanvas.tsx'),
      'utf8'
    );
    const overlaySrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'overlays', 'KeyboardShortcutOverlay.tsx'),
      'utf8'
    );

    expect(controlBarSrc).toContain("(e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && !e.altKey");
    expect(controlBarSrc).toContain("e.key === '/' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey");
    expect(controlBarSrc).toContain('HTMLSelectElement');
    expect(controlBarSrc).toContain('isContentEditable');
    // Guard / shortcut when HUD is hidden
    expect(controlBarSrc).toContain('if (!usePlayerStore.getState().isHudVisible) return;');

    // Drawers MUST be mounted outside the fixed z-30 pointer-events-none dock wrapper
    expect(dockSrc).toContain('SoundLabDrawer');
    expect(dockSrc).toContain('setIsSoundLabOpen');
    const asideCloseIdx = dockSrc.indexOf('</motion.aside>');
    const dockWrapperCloseIdx = dockSrc.indexOf('</div>', asideCloseIdx);
    const searchMountIdx = dockSrc.indexOf('<SearchDiscoveryDrawer');
    const queueMountIdx = dockSrc.indexOf('<QueueDrawer');
    const soundLabMountIdx = dockSrc.indexOf('<SoundLabDrawer');
    expect(asideCloseIdx > 0 && dockWrapperCloseIdx > asideCloseIdx).toBe(true);
    expect(searchMountIdx > dockWrapperCloseIdx).toBe(true);
    expect(queueMountIdx > dockWrapperCloseIdx).toBe(true);
    expect(soundLabMountIdx > dockWrapperCloseIdx).toBe(true);

    // The dock overlays keep their exit animation when the HUD is hidden.
    for (const src of [drawerSrc, queueDrawerSrc]) {
      const animatePresenceIdx = src.indexOf('<AnimatePresence>');
      const conditionalRenderIdx = src.indexOf('{isOpen && isHudVisible && (');
      expect(animatePresenceIdx > 0).toBe(true);
      expect(conditionalRenderIdx > animatePresenceIdx).toBe(true);
      const beforeAnimatePresence = src.slice(0, animatePresenceIdx);
      expect(beforeAnimatePresence).not.toContain('if (!isHudVisible && isOpen)');
      expect(beforeAnimatePresence).not.toContain('return null;');
      expect(src).toContain('pointer-events-auto');
    }

    // The catalog dialog owns focus, exit motion, and the browser's modal layer.
    const dialogSrc = fs.readFileSync(path.join(root, 'src/components/catalog/CatalogDialog.tsx'), 'utf8');
    expect(dialogSrc).toContain('el.showModal()');
    expect(dialogSrc).toContain('el.close()');
    expect(dialogSrc).toContain('<AnimatePresence>');
    expect(searchDrawerSrc).toContain('usePlayerStore(s => s.isHudVisible) && isOpen');
    expect(searchDrawerSrc).toContain('<CatalogDialog open={visible}');
    expect(searchDrawerSrc).toContain('useCatalogSelection(visible && !trial && catalogTab');
    expect(queueDrawerSrc).toContain('if (!isOpen || !isHudVisible) return;');

    // SpectrumCanvas hoists createLinearGradient outside the 48-bar loop
    const gradIdx = spectrumSrc.indexOf('ctx.createLinearGradient');
    const barLoopIdx = spectrumSrc.indexOf('for (let i = 0; i < barCount; i++)');
    expect(gradIdx > 0 && barLoopIdx > gradIdx).toBe(true);

    expect(overlaySrc).toContain("key: 'E'");
    expect(overlaySrc).toContain('Sound Lab');
  });
});
