/**
 * Tier 2 — Milestone 8: Sound Lab Boundary & Adversarial Resilience Tests
 */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import { createMockLocalStorage } from '../helpers/mocks.mjs';
import { createM8MockWebAudioEnvironment, createMockMediaElement } from '../helpers/sound-mocks.mjs';
import {
  computePeakCombinedGain,
  computePreAttenuationGain,
  loadSoundLabSettings,
  saveSoundLabSettings,
  SOUND_LAB_STORAGE_KEY,
  SoundCore,
  getSharedSoundCore,
} from '@/engine/sound';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { AudioController } from '@/components/player/AudioController';
import { getAudioEnergy } from '@/lib/audioAnalysis';

function createMinimalDomEnvironment(MockAudioContext) {
  const createdAudioElements = [];

  class MockNode {
    constructor(tagName = '') {
      this.tagName = tagName.toUpperCase();
      this.nodeName = this.tagName;
      this.nodeType = 1;
      this.childNodes = [];
      this.children = [];
      this.parentNode = null;
      this.ownerDocument = null;
      this.attributes = new Map();
      this.style = {};
      this.namespaceURI = 'http://www.w3.org/1999/xhtml';
    }
    get firstChild() { return this.childNodes[0] ?? null; }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? this.parentNode.childNodes[idx + 1] ?? null : null;
    }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      if (child.nodeType === 1) this.children.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(ref);
      if (idx === -1) return this.appendChild(child);
      child.parentNode = this;
      this.childNodes.splice(idx, 0, child);
      if (child.nodeType === 1) this.children = this.childNodes.filter((n) => n.nodeType === 1);
      return child;
    }
    removeChild(child) {
      this.childNodes = this.childNodes.filter((n) => n !== child);
      this.children = this.childNodes.filter((n) => n.nodeType === 1);
      child.parentNode = null;
      return child;
    }
    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return this.attributes.get(k) ?? null; }
    removeAttribute(k) { this.attributes.delete(k); }
    addEventListener() {}
    removeEventListener() {}
    dispatchEvent() { return true; }
  }

  class MockAudioNodeEl extends MockNode {
    constructor() {
      super('audio');
      const media = createMockMediaElement();
      this._media = media;
      createdAudioElements.push(this);
    }
    get currentTime() { return this._media.currentTime; }
    set currentTime(val) { this._media.currentTime = val; }
    get duration() { return this._media.duration; }
    get paused() { return this._media.paused; }
    set paused(val) { this._media.paused = val; }
    get ended() { return this._media.ended; }
    get muted() { return this._media.muted; }
    set muted(val) { this._media.muted = val; }
    get volume() { return this._media.volume; }
    set volume(val) { this._media.volume = val; }
    get src() { return this._media.src; }
    set src(val) { this._media.src = val; }
    get crossOrigin() { return this.attributes.get('crossorigin') ?? this._media.crossOrigin; }
    set crossOrigin(val) {
      if (val === null) this.attributes.delete('crossorigin');
      else this.attributes.set('crossorigin', val);
      this._media.crossOrigin = val;
    }
    load() { this._media.load(); }
    play() { return this._media.play(); }
    pause() { this._media.pause(); }
  }

  const win = {
    location: { origin: 'http://localhost:3000' },
    AudioContext: MockAudioContext,
    HTMLIFrameElement: class HTMLIFrameElement {},
    addEventListener() {},
    removeEventListener() {},
  };

  const doc = {
    nodeType: 9,
    defaultView: win,
    activeElement: null,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    createElement(tag) {
      const el = tag.toLowerCase() === 'audio' ? new MockAudioNodeEl() : new MockNode(tag);
      el.ownerDocument = doc;
      return el;
    },
    createElementNS(_ns, tag) {
      const el = tag.toLowerCase() === 'audio' ? new MockAudioNodeEl() : new MockNode(tag);
      el.ownerDocument = doc;
      return el;
    },
    createTextNode(text) {
      return { nodeType: 3, nodeValue: String(text), parentNode: null, ownerDocument: doc };
    },
    createComment(text) {
      return { nodeType: 8, nodeValue: String(text), parentNode: null, ownerDocument: doc };
    },
  };

  return { doc, win, createdAudioElements };
}

const flushMicrotasks = async (cycles = 8) => {
  for (let i = 0; i < cycles; i++) {
    await new Promise((r) => setTimeout(r, 5));
  }
};

suite('Tier 2 (B61): Sound Lab Boundaries & Adversarial Guards', () => {
  test('Non-finite inputs (NaN, Infinity, -Infinity) to SoundCore, DSP math & store never throw or corrupt state', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement();
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);
    core.setBandGain(2, 4.5);
    core.setPreampGain(3.0);
    core.setStereoBalance(0.25);
    core.setMasterVolume(0.75);

    for (const badVal of [NaN, Infinity, -Infinity]) {
      core.setBandGain(2, badVal);
      core.setPreampGain(badVal);
      core.setStereoBalance(badVal);
      core.setMasterVolume(badVal);
    }

    expect(core.state.bands[2].gainDb).toBe(4.5);
    expect(core.state.preampGainDb).toBe(3.0);
    expect(core.state.stereoBalance).toBe(0.25);
    expect(core.state.masterVolume).toBe(0.75);

    const peak = computePeakCombinedGain([NaN, Infinity, -Infinity, 6, 0, 0, 0, 0, 0, 0], NaN);
    expect(Number.isFinite(peak)).toBe(true);
    const deltaG = computePreAttenuationGain([NaN, Infinity, 6, 0, 0, 0, 0, 0, 0, 0], Infinity);
    expect(Number.isFinite(deltaG)).toBe(true);
    expect(deltaG <= 0).toBe(true);

    const store = usePlayerStore.getState();
    store.resetEq();
    store.setEqBandGain(1, 5);
    store.setEqBandGain(1, NaN);
    store.setPreampGainDb(Infinity);
    store.setStereoBalance(-Infinity);
    expect(usePlayerStore.getState().eqBandsDb[1]).toBe(5);
    expect(usePlayerStore.getState().preampGainDb).toBe(0);
    expect(usePlayerStore.getState().stereoBalance).toBe(0);
    store.resetEq();

    core.dispose();
  });

  test('Out-of-bounds band indices and malformed/partial-NaN presets atomically reject without mutating SoundCore', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const core = new SoundCore();

    await core.initialize(createMockMediaElement(), createMockMediaElement(), ctx);
    core.setBandGain(-1, 8);
    core.setBandGain(10, 8);
    core.setBandGain(1.5, 8);
    core.setBandGain(NaN, 8);
    expect(core.state.bands.every((b) => b.gainDb === 0)).toBe(true);

    core.applyPreset({ id: 'bad', name: 'Bad', gainsDb: [5, 5, 5] });
    core.applyPreset(null);
    expect(core.state.bands.every((b) => b.gainDb === 0)).toBe(true);

    // Atomic partial-NaN rejection: band 5 starts at 9, partial-NaN preset must leave ALL bands untouched
    core.setBandGain(5, 9);
    core.applyPreset({
      id: 'partial-nan',
      name: 'Partial NaN',
      gainsDb: [1, 2, 3, 4, 5, NaN, 7, 8, 9, 10],
    });
    expect(core.state.bands[0].gainDb).toBe(0);
    expect(core.state.bands[5].gainDb).toBe(9);
    expect(core.state.bands[9].gainDb).toBe(0);

    core.dispose();
  });

  test('SoundCore.dispose() suspends cached context, disconnects nodes, and re-init reuses cached ctx/source under W3C single-attachment', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement();
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);
    await core.routeStream('/demo/test.mp3', true);
    expect(core.getActiveElement()).toBe(dspAudio);
    expect(core.state.analysisAvailable).toBe(true);

    const createdNodes = ctx.getCreatedNodes();
    expect(createdNodes.length > 0).toBe(true);

    core.dispose();
    expect(core.state.isInitialized).toBe(false);
    expect(core.getAnalyserNode()).toBe(null);
    expect(core.getActiveElement()).toBe(null);
    expect(core.getHeadroomTelemetry().analysisAvailable).toBe(false);
    // Cached AudioContext is suspended (not closed) so W3C single-attachment stays valid
    expect(ctx.state).toBe('suspended');

    for (const node of createdNodes) {
      expect(node.connectedTo.length).toBe(0);
    }

    // Second dispose must not throw
    core.dispose();
    expect(core.state.isInitialized).toBe(false);

    // Re-init on same elements without a new customAudioCtx reuses cached ctx + source with zero InvalidStateError
    await core.initialize(dspAudio, nativeAudio);
    await core.routeStream('/demo/test-reinit.mp3', true);
    expect(core.state.isInitialized).toBe(true);
    expect(core.state.analysisAvailable).toBe(true);
    expect(core.getActiveElement()).toBe(dspAudio);
    expect(ctx.state).toBe('running');
    core.dispose();

    // W3C global single-attachment enforcement: passing a DIFFERENT AudioContext for already-bound dspAudio triggers InvalidStateError -> UNSUPPORTED
    const coreDifferentCtx = new SoundCore();
    const ctx2 = new MockAudioContext();
    await coreDifferentCtx.initialize(dspAudio, nativeAudio, ctx2);
    await coreDifferentCtx.routeStream('/demo/test-different-ctx.mp3', true);
    expect(coreDifferentCtx.getActiveElement()).toBe(nativeAudio);
    expect(coreDifferentCtx.state.analysisAvailable).toBe(false);
    expect(coreDifferentCtx.state.degradationReason).toBe('UNSUPPORTED');
    coreDifferentCtx.dispose();
  });

  test('Concurrent SoundCore.routeStream() aborts stale HEAD preflight and preserves latest track', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement();
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();
    await core.initialize(dspAudio, nativeAudio, ctx);

    const prevWindow = globalThis.window;
    const prevFetch = globalThis.fetch;
    let resolveSlowFetch;
    let slowSignal = null;

    globalThis.window = { location: { origin: 'http://localhost:3000' } };
    globalThis.fetch = (_url, init) => {
      slowSignal = init?.signal ?? null;
      return new Promise((resolve) => {
        resolveSlowFetch = () => resolve({ ok: true, status: 200, type: 'cors' });
      });
    };

    try {
      const slowPromise = core.routeStream('https://slow-cdn.example.com/track1.mp3', true);
      await core.routeStream('/demo/fast-track2.mp3', true);
      expect(core.getActiveElement()).toBe(dspAudio);
      expect(dspAudio.src).toBe('/demo/fast-track2.mp3');
      expect(slowSignal?.aborted).toBe(true);

      // Even if a fetch implementation ignores signal and resolves late, routeSeq blocks mutation
      resolveSlowFetch();
      await slowPromise;
      expect(core.getActiveElement()).toBe(dspAudio);
      expect(dspAudio.src).toBe('/demo/fast-track2.mp3');
      expect(core.state.analysisAvailable).toBe(true);
    } finally {
      globalThis.window = prevWindow;
      globalThis.fetch = prevFetch;
      core.dispose();
    }
  });

  test('SoundCore.getHeadroomTelemetry() removes +12 dBFS cap so clipping is detected when ΔG < -12 dB', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement({ paused: false });
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);
    await core.routeStream('/demo/hot.mp3', true);

    core.setPreampGain(12);
    core.setBandGain(5, 12); // 1 kHz
    core.setBandGain(6, 12); // 2 kHz -> ΔG ≈ -14.18 dB

    const analyser = core.getAnalyserNode();
    analyser.setSimulatedTimeDomainData(new Float32Array(256).fill(8.0)); // +18.06 dBFS

    const telemetry = core.getHeadroomTelemetry();
    expect(telemetry.preAttenuationGainDb < -12).toBe(true);
    expect(telemetry.livePeakDbfs > 17.5 && telemetry.livePeakDbfs < 18.5).toBe(true);
    expect(telemetry.compensatedPeakDbfs > 0).toBe(true);
    expect(telemetry.clippingDetected).toBe(true);

    core.dispose();
  });

  test('SoundCore.getAudioEnergy() preserves CORS_RESTRICTION on nativeAudio even when AudioContext is suspended', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement({ paused: false });
    const nativeAudio = createMockMediaElement({ paused: false });
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);
    await core.routeStream('https://opaque.example.com/track.mp3', false);
    await nativeAudio.play();
    await ctx.suspend();

    const energy = core.getAudioEnergy();
    expect(energy.analysisAvailable).toBe(false);
    expect(energy.degradationReason).toBe('CORS_RESTRICTION');
    expect(core.state.degradationReason).toBe('CORS_RESTRICTION');

    await core.resumeContext();
    expect(core.state.degradationReason).toBe('CORS_RESTRICTION');

    core.dispose();
  });

  test('SoundCore.getAudioEnergy() immediately returns CONTEXT_FAULT when AudioContext is closed', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const ctx = new MockAudioContext();
    const dspAudio = createMockMediaElement({ paused: false });
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    await core.initialize(dspAudio, nativeAudio, ctx);
    await core.routeStream('/demo/closed-ctx.mp3', true);
    await dspAudio.play();

    const analyser = core.getAnalyserNode();
    analyser.setSimulatedFrequencyData(new Uint8Array(128).fill(64));
    expect(core.getAudioEnergy().analysisAvailable).toBe(true);

    await ctx.close();
    const energy = core.getAudioEnergy();
    expect(energy.analysisAvailable).toBe(false);
    expect(energy.degradationReason).toBe('CONTEXT_FAULT');
    expect(core.state.analysisAvailable).toBe(false);
    expect(core.state.degradationReason).toBe('CONTEXT_FAULT');

    core.dispose();
  });

  test('SoundCore recovers from CONTEXT_FAULT once suspended AudioContext asynchronously transitions to running', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const createdContexts = [];

    class AsyncSuspendedAudioContext extends MockAudioContext {
      constructor(options) {
        super(options);
        this.state = 'suspended';
        this._pendingResume = null;
        createdContexts.push(this);
      }
      resume() {
        if (this.state === 'closed') {
          return Promise.reject(new DOMException('Cannot resume a closed AudioContext.', 'InvalidStateError'));
        }
        if (this.state === 'running') {
          return Promise.resolve();
        }
        if (!this._pendingResume) {
          this._pendingResume = new Promise((resolve) => {
            setTimeout(() => {
              if (this.state !== 'closed') {
                this.state = 'running';
              }
              this._pendingResume = null;
              resolve();
            }, 25);
          });
        }
        return this._pendingResume;
      }
    }

    const prevAudioContext = globalThis.AudioContext;
    const prevWindow = globalThis.window;
    globalThis.AudioContext = AsyncSuspendedAudioContext;
    if (prevWindow) {
      globalThis.window = { ...prevWindow, AudioContext: AsyncSuspendedAudioContext };
    }

    const dspAudio = createMockMediaElement();
    const nativeAudio = createMockMediaElement();
    const core = new SoundCore();

    try {
      await core.initialize(dspAudio, nativeAudio);
      core.dispose();
      await core.initialize(dspAudio, nativeAudio);
      await core.routeStream('/demo/async-resume.mp3', true);
      await dspAudio.play();

      const analyser = core.getAnalyserNode();
      expect(Boolean(analyser)).toBe(true);
      analyser.setSimulatedFrequencyData(new Uint8Array(128).fill(96));

      const ctx = createdContexts[0];
      expect(Boolean(ctx)).toBe(true);
      expect(ctx.state).toBe('suspended');

      const suspendedEnergy = core.getAudioEnergy();
      expect(suspendedEnergy.analysisAvailable).toBe(false);
      expect(suspendedEnergy.degradationReason).toBe('CONTEXT_FAULT');
      expect(core.state.analysisAvailable).toBe(false);
      expect(core.state.degradationReason).toBe('CONTEXT_FAULT');

      // Wait for async ctx.resume() timer to transition ctx.state to 'running'
      let waitCycles = 0;
      while (ctx.state !== 'running' && waitCycles < 50) {
        await new Promise((r) => setTimeout(r, 10));
        waitCycles += 1;
      }
      expect(ctx.state).toBe('running');

      // 1. Direct getAudioEnergy() recovery once ctx.state === 'running' (even before resumeContext())
      const autoRecoveredEnergy = core.getAudioEnergy();
      expect(autoRecoveredEnergy.analysisAvailable).toBe(true);
      expect(autoRecoveredEnergy.degradationReason).toBe(undefined);
      expect(autoRecoveredEnergy.overall > 0).toBe(true);
      expect(core.state.analysisAvailable).toBe(true);
      expect(core.state.degradationReason).toBe(undefined);

      // 2. resumeContext() recovery when ctx.state already transitioned to 'running' prior to resumeContext() entry
      await ctx.suspend();
      const resuspendedEnergy = core.getAudioEnergy();
      expect(resuspendedEnergy.analysisAvailable).toBe(false);
      expect(resuspendedEnergy.degradationReason).toBe('CONTEXT_FAULT');

      await ctx.resume();
      expect(ctx.state).toBe('running');
      expect(core.state.degradationReason).toBe('CONTEXT_FAULT');

      await core.resumeContext();
      expect(core.state.analysisAvailable).toBe(true);
      expect(core.state.degradationReason).toBe(undefined);

      const postResumeEnergy = core.getAudioEnergy();
      expect(postResumeEnergy.analysisAvailable).toBe(true);
      expect(postResumeEnergy.degradationReason).toBe(undefined);
      expect(postResumeEnergy.overall > 0).toBe(true);
      expect(core.state.analysisAvailable).toBe(true);
    } finally {
      core.dispose();
      if (prevAudioContext === undefined) {
        delete globalThis.AudioContext;
      } else {
        globalThis.AudioContext = prevAudioContext;
      }
      if (prevWindow === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = prevWindow;
      }
    }
  });

  test('AudioController guards demo->spotify mode-switch race and preserves seekTarget across async routeStream + load()', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const { doc, win, createdAudioElements } = createMinimalDomEnvironment(MockAudioContext);

    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    const prevFetch = globalThis.fetch;
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;

    const pendingResolvers = [];
    globalThis.window = win;
    globalThis.document = doc;
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};
    globalThis.fetch = () =>
      new Promise((resolve) => {
        pendingResolvers.push(() => resolve({ ok: true, status: 200, type: 'cors' }));
      });

    const container = doc.createElement('div');
    const root = createRoot(container);

    try {
      const store = usePlayerStore.getState();
      store.setMode('spotify');
      store.setIsPlaying(false);

      root.render(React.createElement(AudioController));
      await flushMicrotasks();

      // 1. demo -> spotify mode switch while HEAD preflight is pending
      usePlayerStore.getState().playGatekeepTrack({
        id: 'ext-race-1',
        title: 'Race Track',
        artist: 'Tester',
        album: 'Test',
        albumArt: '',
        durationMs: 180000,
        palette: ['#000', '#111', '#222', '#333'],
        provider: 'audius',
        audioSrc: 'https://cdn.audius.example/stream/race1.mp3',
        stream: {
          streamUrl: 'https://cdn.audius.example/stream/race1.mp3',
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: 'audius',
        },
      });
      await flushMicrotasks();

      usePlayerStore.getState().setMode('spotify');
      usePlayerStore.getState().setIsPlaying(true);
      await flushMicrotasks();

      while (pendingResolvers.length > 0) pendingResolvers.shift()();
      await flushMicrotasks();

      const dspEl = createdAudioElements[0];
      expect(dspEl.paused).toBe(true);
      expect(usePlayerStore.getState().analysisAvailable).toBe(false);
      expect(usePlayerStore.getState().degradationReason).toBe('UNSUPPORTED');
      const spotifyFallbackEnergy = getAudioEnergy(true);
      expect(spotifyFallbackEnergy.analysisAvailable).toBe(false);
      expect((spotifyFallbackEnergy.subBass ?? 0) > 0).toBe(true);

      // 2. Seek-during-routeStream preservation: seekTo(45000) queued before HEAD resolves must survive load()
      usePlayerStore.getState().playGatekeepTrack({
        id: 'ext-seek-2',
        title: 'Seek Track',
        artist: 'Tester',
        album: 'Test',
        albumArt: '',
        durationMs: 180000,
        palette: ['#000', '#111', '#222', '#333'],
        provider: 'audius',
        audioSrc: 'https://cdn.audius.example/stream/seek2.mp3',
        stream: {
          streamUrl: 'https://cdn.audius.example/stream/seek2.mp3',
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: 'audius',
        },
      });
      await flushMicrotasks();

      usePlayerStore.getState().seekTo(45000);
      await flushMicrotasks();

      while (pendingResolvers.length > 0) pendingResolvers.shift()();
      await flushMicrotasks();

      const activeAfterRoute = getSharedSoundCore().getActiveElement();
      expect(Boolean(activeAfterRoute)).toBe(true);
      expect(activeAfterRoute.currentTime).toBe(45);
      expect(usePlayerStore.getState().seekTarget).toBe(null);

      // 3. Rapid track-switch race inside AudioController: slow1 superseded by fast2 before slow1 HEAD resolves
      usePlayerStore.getState().playGatekeepTrack({
        id: 'ext-slow-3',
        title: 'Slow Track 3',
        artist: 'Tester',
        album: 'Test',
        albumArt: '',
        durationMs: 180000,
        palette: ['#000', '#111', '#222', '#333'],
        provider: 'audius',
        audioSrc: 'https://cdn.audius.example/stream/slow3.mp3',
        stream: {
          streamUrl: 'https://cdn.audius.example/stream/slow3.mp3',
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: 'audius',
        },
      });
      await flushMicrotasks();

      usePlayerStore.getState().playGatekeepTrack({
        id: 'demo-fast-4',
        title: 'Fast Track 4',
        artist: 'Tester',
        album: 'Test',
        albumArt: '',
        durationMs: 180000,
        palette: ['#000', '#111', '#222', '#333'],
        provider: 'demo',
        audioSrc: '/demo/fast4.mp3',
        stream: {
          streamUrl: '/demo/fast4.mp3',
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: 'demo',
        },
      });
      await flushMicrotasks();

      // Now resolve the stale slow3 HEAD preflight
      while (pendingResolvers.length > 0) pendingResolvers.shift()();
      await flushMicrotasks();

      expect(getSharedSoundCore().getActiveElement()?.src).toBe('/demo/fast4.mp3');

      usePlayerStore.getState().setIsPlaying(false);
      usePlayerStore.getState().setMode('spotify');
    } finally {
      root.unmount();
      await flushMicrotasks();
      if (getSharedSoundCore().state.isInitialized) {
        getSharedSoundCore().dispose();
      }
      globalThis.window = prevWindow;
      globalThis.document = prevDocument;
      globalThis.fetch = prevFetch;
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  test('DJ handover keeps the live deck after React effects and a pause stops both sides of a mix', async () => {
    const { MockAudioContext } = createM8MockWebAudioEnvironment();
    const { doc, win, createdAudioElements } = createMinimalDomEnvironment(MockAudioContext);
    const globals = {
      window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch,
      requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame,
    };
    let tick;
    Object.assign(globalThis, {
      window: win, document: doc, fetch: async () => new Response(null, { status: 404 }),
      requestAnimationFrame: (cb) => { tick = cb; return 1; }, cancelAnimationFrame() {},
    });
    const root = createRoot(doc.createElement('div'));
    const store = usePlayerStore.getState();
    const track = (id) => ({
      id, title: id, album: '', albumArt: '', artist: 'Tester', provider: 'demo',
      palette: ['#000', '#111', '#222', '#333'], durationMs: 180000, audioSrc: '/demo/' + id + '.mp3',
    });
    try {
      store.setDjMixEnabled(true);
      store.clearQueue();
      store.playGatekeepTrack(track('mix-a'));
      store.addToQueue(track('mix-b'));
      store.addToQueue(track('mix-c'));
      root.render(React.createElement(AudioController));
      await flushMicrotasks();
      const core = getSharedSoundCore();
      for (const el of createdAudioElements) el.readyState = 4;
      const startMix = async () => {
        const active = core.getActiveElement();
        // The DOM mock does not fire the browser's playing event.
        store.setIsBuffering(false);
        active.currentTime = 173;
        tick();
        await flushMicrotasks();
        expect(usePlayerStore.getState().flowLiveTelemetry.status).toBe('ARMED');
        active.currentTime = 178;
        tick();
        expect(usePlayerStore.getState().flowLiveTelemetry.status).toBe('EXECUTING');
        expect(core.getDeckElement('A').paused).toBe(false);
        expect(core.getDeckElement('B').paused).toBe(false);
      };
      await startMix();
      const incoming = core.getDeckElement('B');
      incoming.currentTime = 2.1;
      core.getActiveElement().currentTime = 179.99;
      tick();
      await flushMicrotasks();
      expect(usePlayerStore.getState().currentTrack.id).toBe('mix-b');
      expect(core.getActiveElement() === incoming).toBe(true);
      expect(incoming.currentTime).toBe(2.1);
      expect(incoming.paused).toBe(false);

      await startMix();
      store.setIsPlaying(false);
      expect(core.getDeckElement('A').paused).toBe(true);
      expect(core.getDeckElement('B').paused).toBe(true);
      expect(usePlayerStore.getState().flowLiveTelemetry.status).toBe('IDLE');

      await flushMicrotasks();
      store.setIsPlaying(true);
      await flushMicrotasks();
      expect(core.getActiveElement().paused).toBe(false);

      // Verify mid-track marker execution even when standby readyState === 2 and queueRevision bumps while ARMED
      const midActive = core.getActiveElement();
      const midStandby = core.getDeckElement(core.getActiveDspSlot() === 'A' ? 'B' : 'A');
      midStandby.readyState = 2;
      store.setIsBuffering(false);
      midActive.currentTime = 95;
      tick();
      await flushMicrotasks();
      expect(usePlayerStore.getState().flowLiveTelemetry.status).toBe('ARMED');
      const armedCueMs = usePlayerStore.getState().flowLiveTelemetry.plan.cueOutMs;
      store.addToQueue(track('mix-d'));
      midActive.currentTime = armedCueMs / 1000 + 0.5;
      tick();
      expect(usePlayerStore.getState().flowLiveTelemetry.status).toBe('EXECUTING');
      expect(midStandby.paused).toBe(false);
      expect(usePlayerStore.getState().flowLiveTelemetry.plan.incomingTrackId).toBe('mix-c');
      // End this overlap before the independent repeat-mode scenario. Jumping
      // the mock clock to 173s while mixing would complete the handoff to C.
      store.setIsPlaying(false);
      await flushMicrotasks();
      expect(usePlayerStore.getState().flowLiveTelemetry.status).toBe('IDLE');
      expect(midStandby.paused).toBe(true);
      expect(usePlayerStore.getState().currentTrack.id).toBe('mix-b');
      for (const el of createdAudioElements) el.readyState = 4;
      store.setIsPlaying(true);
      await flushMicrotasks();

      await startMix();
      while (usePlayerStore.getState().repeatMode !== 'track') {
        store.cycleRepeatMode();
      }
      tick();
      await flushMicrotasks();
      expect(usePlayerStore.getState().flowLiveTelemetry.status).toBe('IDLE');
      expect(usePlayerStore.getState().currentTrack.id).toBe('mix-b');
      const standbySlot = core.getActiveDspSlot() === 'A' ? 'B' : 'A';
      expect(core.getDeckElement(standbySlot).paused).toBe(true);
    } finally {
      while (usePlayerStore.getState().repeatMode !== 'off') {
        store.cycleRepeatMode();
      }
      root.unmount();
      await flushMicrotasks();
      store.setDjMixEnabled(false);
      store.clearQueue();
      store.setIsPlaying(false);
      store.setMode('spotify');
      Object.assign(globalThis, globals);
    }
  });

  test('React.StrictMode <AudioController /> remounts cleanly with W3C single-attachment & guards handleError in spotify mode', async () => {
    const { MockAudioContext: BaseMockAudioContext } = createM8MockWebAudioEnvironment();
    let createMediaElementSourceCalls = 0;
    let invalidStateErrors = 0;

    class InstrumentedAudioContext extends BaseMockAudioContext {
      createMediaElementSource(element) {
        createMediaElementSourceCalls += 1;
        try {
          return super.createMediaElementSource(element);
        } catch (err) {
          if (err?.name === 'InvalidStateError') invalidStateErrors += 1;
          throw err;
        }
      }
    }

    const { doc, win, createdAudioElements } = createMinimalDomEnvironment(InstrumentedAudioContext);

    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    const prevFetch = globalThis.fetch;
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;

    globalThis.window = win;
    globalThis.document = doc;
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};
    globalThis.fetch = async () => ({ ok: true, status: 200, type: 'cors' });

    const container = doc.createElement('div');
    const root = createRoot(container);

    try {
      const store = usePlayerStore.getState();
      store.setMode('demo');
      store.setIsPlaying(true);
      store.playGatekeepTrack({
        id: 'strict-track-1',
        title: 'StrictMode Track 1',
        artist: 'Tester',
        album: 'Test',
        albumArt: '',
        durationMs: 180000,
        palette: ['#000', '#111', '#222', '#333'],
        provider: 'demo',
        audioSrc: '/demo/strict-1.mp3',
        stream: {
          streamUrl: '/demo/strict-1.mp3',
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: 'demo',
        },
      });

      root.render(React.createElement(React.StrictMode, null, React.createElement(AudioController)));
      await flushMicrotasks(12);

      const core = getSharedSoundCore();
      const dspEl = createdAudioElements[0];
      expect(core.state.isInitialized).toBe(true);
      expect(core.state.analysisAvailable).toBe(true);
      expect(core.getActiveElement()).toBe(dspEl);
      expect(dspEl.src).toBe('/demo/strict-1.mp3');
      expect(dspEl.paused).toBe(false);
      expect(invalidStateErrors).toBe(0);
      expect(createMediaElementSourceCalls).toBe(2);

      // Switch track after StrictMode remount -> must remain on dspAudio with zero InvalidStateError
      usePlayerStore.getState().playGatekeepTrack({
        id: 'strict-track-2',
        title: 'StrictMode Track 2',
        artist: 'Tester',
        album: 'Test',
        albumArt: '',
        durationMs: 200000,
        palette: ['#000', '#111', '#222', '#333'],
        provider: 'demo',
        audioSrc: '/demo/strict-2.mp3',
        stream: {
          streamUrl: '/demo/strict-2.mp3',
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: 'demo',
        },
      });
      await flushMicrotasks(12);

      expect(core.state.isInitialized).toBe(true);
      expect(core.state.analysisAvailable).toBe(true);
      expect(core.getActiveElement()).toBe(dspEl);
      expect(dspEl.src).toBe('/demo/strict-2.mp3');
      expect(dspEl.paused).toBe(false);
      expect(invalidStateErrors).toBe(0);
      expect(createMediaElementSourceCalls).toBe(2);

      // Verify handleError in spotify mode does NOT mutate src or route fallback stream
      usePlayerStore.getState().setMode('spotify');
      await flushMicrotasks(6);
      dspEl.src = 'https://audio-ssl.itunes.apple.com/itunes-assets/preview.m4a';
      const propsKey = Object.keys(dspEl).find((k) => k.startsWith('__reactProps$'));
      expect(Boolean(propsKey && typeof dspEl[propsKey]?.onError === 'function')).toBe(true);
      dspEl[propsKey].onError({ currentTarget: dspEl });
      await flushMicrotasks(6);

      expect(dspEl.src).toBe('https://audio-ssl.itunes.apple.com/itunes-assets/preview.m4a');
      expect(dspEl.paused).toBe(true);
      expect(usePlayerStore.getState().analysisAvailable).toBe(false);
    } finally {
      root.unmount();
      await flushMicrotasks();
      if (getSharedSoundCore().state.isInitialized) {
        getSharedSoundCore().dispose();
      }
      globalThis.window = prevWindow;
      globalThis.document = prevDocument;
      globalThis.fetch = prevFetch;
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  test('loadSoundLabSettings/saveSoundLabSettings reject non-number coercions, guard nullish presets, and resolve dangling preset IDs', () => {
    const throwingStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    const safeDefaults = loadSoundLabSettings(throwingStorage);
    expect(safeDefaults.activePresetId).toBe('flat');
    expect(safeDefaults.bandsDb).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    const weirdStorage = createMockLocalStorage();
    weirdStorage.setItem(
      SOUND_LAB_STORAGE_KEY,
      JSON.stringify({
        activePresetId: 'deleted-custom-id',
        bandsDb: [999, -999, 'bad', NaN, true, [5]],
        preampGainDb: true,
        stereoBalance: [0.5],
        isMono: 'false',
        savedCustomPresets: [{ id: '', name: '', gainsDb: [] }, { id: 'ok', name: 'OK', gainsDb: [50, true] }],
      })
    );
    const sanitized = loadSoundLabSettings(weirdStorage);
    expect(sanitized.bandsDb.length).toBe(10);
    expect(sanitized.bandsDb[0]).toBe(12);
    expect(sanitized.bandsDb[1]).toBe(-12);
    expect(sanitized.bandsDb[2]).toBe(0);
    expect(sanitized.bandsDb[4]).toBe(0); // boolean true rejected
    expect(sanitized.bandsDb[5]).toBe(0); // array [5] rejected
    expect(sanitized.preampGainDb).toBe(0); // boolean true rejected
    expect(sanitized.stereoBalance).toBe(0); // array [0.5] rejected
    expect(sanitized.isMono).toBe(false); // string "false" must NOT coerce to true
    weirdStorage.setItem(SOUND_LAB_STORAGE_KEY, JSON.stringify({ isMono: 1 }));
    expect(loadSoundLabSettings(weirdStorage).isMono).toBe(false); // numeric 1 rejected
    weirdStorage.setItem(SOUND_LAB_STORAGE_KEY, JSON.stringify({ isMono: true }));
    expect(loadSoundLabSettings(weirdStorage).isMono).toBe(true);
    expect(sanitized.activePresetId).toBe('custom'); // dangling custom preset fell back cleanly
    expect(sanitized.savedCustomPresets.length).toBe(1);
    expect(sanitized.savedCustomPresets[0].gainsDb[0]).toBe(12);
    expect(sanitized.savedCustomPresets[0].gainsDb[1]).toBe(0);

    // saveSoundLabSettings handles nullish entries inside savedCustomPresets without throwing
    const saveOk = saveSoundLabSettings(
      {
        activePresetId: 'flat',
        bandsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        customBandsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        preampGainDb: 0,
        stereoBalance: 0,
        isMono: false,
        savedCustomPresets: [null, undefined, { id: 'p1', name: 'Clean', gainsDb: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0] }],
      },
      weirdStorage
    );
    expect(saveOk).toBe(true);
    expect(loadSoundLabSettings(weirdStorage).savedCustomPresets.length).toBe(1);
  });

  test('Entire src/engine/ TypeScript AST import graph (value + full) has 0 circular imports', () => {
    const engineDir = path.join(process.cwd(), 'src', 'engine');

    function collectTsFiles(dir) {
      const results = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...collectTsFiles(full));
        } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
          results.push(full);
        }
      }
      return results;
    }

    const allFiles = collectTsFiles(engineDir);
    const allFileSet = new Set(allFiles.map((f) => path.resolve(f)));

    function resolveModule(fromFile, spec) {
      if (!spec.startsWith('.')) return null;
      const base = path.resolve(path.dirname(fromFile), spec);
      for (const candidate of [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, 'index.ts'),
        path.join(base, 'index.tsx'),
      ]) {
        if (allFileSet.has(candidate)) return candidate;
      }
      return null;
    }

    const fullGraph = new Map();
    const valueGraph = new Map();

    for (const file of allFiles) {
      const absFile = path.resolve(file);
      const sourceText = fs.readFileSync(absFile, 'utf8');
      const sf = ts.createSourceFile(absFile, sourceText, ts.ScriptTarget.Latest, true);
      const fullDeps = new Set();
      const valueDeps = new Set();

      const visit = (node) => {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
          const target = resolveModule(absFile, node.moduleSpecifier.text);
          if (target) {
            fullDeps.add(target);
            const clause = node.importClause;
            const isTypeOnly = Boolean(
              clause &&
                (clause.isTypeOnly ||
                  (clause.namedBindings &&
                    ts.isNamedImports(clause.namedBindings) &&
                    clause.namedBindings.elements.length > 0 &&
                    clause.namedBindings.elements.every((el) => el.isTypeOnly) &&
                    !clause.name))
            );
            if (!isTypeOnly) valueDeps.add(target);
          }
        } else if (
          ts.isExportDeclaration(node) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        ) {
          const target = resolveModule(absFile, node.moduleSpecifier.text);
          if (target) {
            fullDeps.add(target);
            const isTypeOnly = Boolean(
              node.isTypeOnly ||
                (node.exportClause &&
                  ts.isNamedExports(node.exportClause) &&
                  node.exportClause.elements.length > 0 &&
                  node.exportClause.elements.every((el) => el.isTypeOnly))
            );
            if (!isTypeOnly) valueDeps.add(target);
          }
        } else if (
          ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword &&
          node.arguments.length === 1 &&
          ts.isStringLiteral(node.arguments[0])
        ) {
          const target = resolveModule(absFile, node.arguments[0].text);
          if (target) {
            fullDeps.add(target);
            valueDeps.add(target);
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sf);
      fullGraph.set(absFile, [...fullDeps]);
      valueGraph.set(absFile, [...valueDeps]);
    }

    function findCycles(graph) {
      const state = new Map(); // 0=unvisited, 1=visiting, 2=visited
      const stack = [];
      const cycles = [];

      function dfs(node) {
        state.set(node, 1);
        stack.push(node);
        for (const dep of graph.get(node) ?? []) {
          const depState = state.get(dep) ?? 0;
          if (depState === 1) {
            const idx = stack.indexOf(dep);
            cycles.push(stack.slice(idx).concat(dep).map((p) => path.relative(process.cwd(), p)));
          } else if (depState === 0) {
            dfs(dep);
          }
        }
        stack.pop();
        state.set(node, 2);
      }

      for (const node of graph.keys()) {
        if ((state.get(node) ?? 0) === 0) dfs(node);
      }
      return cycles;
    }

    const fullCycles = findCycles(fullGraph);
    const valueCycles = findCycles(valueGraph);
    expect(fullCycles).toEqual([]);
    expect(valueCycles).toEqual([]);

    const dspAbs = path.resolve(engineDir, 'sound', 'dsp.ts');
    expect(valueGraph.get(dspAbs)?.length).toBe(0);
  });
});
