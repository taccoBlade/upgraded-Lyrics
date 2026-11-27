/**
 * Tier 1: GATEKEEP MINI, OLED PROTOCOL & THE MOMENT Comprehensive Verification
 * Covers Rap/Hip-Hop, EDM, Pop, Acoustic/Ambient, Instrumental, Missing Lyrics,
 * Adaptive Weight Redistribution, Loop Lifecycle, and OLED Store/Protocol Contracts.
 */

import { suite, test, expect } from '../helpers/test-harness.mjs';
import { register } from 'node:module';

try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered
}

const {
  analyzeTrackMoments,
  extractAudioTimelineForMoments,
  resolveAdaptiveWeights,
  clearMomentAnalysisCache,
} = await import('../../src/engine/moments/index.ts');

const { usePlayerStore } = await import('../../src/stores/usePlayerStore.ts');
const { EngineOrchestrator } = await import('../../src/engine/runtime/EngineOrchestrator.ts');
const { accountsEnabled, musicRequestHeaders } = await import('../../src/lib/account/client.ts');
const { selectPeakMoment } = await import('../../src/components/moments/MomentHudController.tsx');
const { resolveVocalCueMode } = await import('../../src/components/visualizer/VocalAnticipationCue.tsx');

function makeSyntheticTrackPCM(durationSec, sampleRate, profileFn) {
  const len = Math.floor(durationSec * sampleRate);
  const pcm = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    pcm[i] = profileFn(i / sampleRate, i);
  }
  return pcm;
}

suite('THE MOMENT: Adaptive Multi-Genre Highlight Detection', () => {
  test('T1.MO.1: Pop / Rap repeated hook & verse cadence produce diverse 10-30s Predicted Highlights', () => {
    clearMomentAnalysisCache();
    const sr = 22050;
    const pcm = makeSyntheticTrackPCM(50, sr, (t) => {
      // 18..34s chorus energy lift
      const amp = t >= 18 && t <= 34 ? 0.42 : 0.14;
      return amp * Math.sin(2 * Math.PI * (t >= 18 && t <= 34 ? 110 : 220) * t);
    });
    const timeline = extractAudioTimelineForMoments('pop-rap-01', pcm, sr);

    const lyrics = [
      { timeMs: 2000, text: 'Late night driving down the empty boulevard' },
      { timeMs: 5000, text: 'Counting every milestone moving fast and hard' },
      { timeMs: 9000, text: 'Rapid rhythm spitting fire every single bar!' },
      { timeMs: 13000, text: 'Neon signs flickering across the dashboard glass' },
      { timeMs: 18000, text: 'Hold onto the light tonight' },
      { timeMs: 21500, text: 'We are burning through the dark' },
      { timeMs: 25000, text: 'Hold onto the light tonight' },
      { timeMs: 29000, text: 'We are burning through the dark' },
      { timeMs: 36000, text: 'Quiet reflections fading out until the morning comes' },
      { timeMs: 42000, text: 'Hold onto the light tonight' },
    ];

    const res = analyzeTrackMoments('pop-rap-01', lyrics, timeline, 50000);
    expect(res.provenance).toBe('audio+lyrics');
    expect(res.moments.length).toBeGreaterThan(0);
    for (const m of res.moments) {
      expect(m.durationMs).toBeGreaterThanOrEqual(10000);
      expect(m.durationMs).toBeLessThanOrEqual(30000);
      expect(m.signals.length).toBeGreaterThan(0);
    }
    // Archetype diversity check: shouldn't return identical copies of one section
    const uniqueArchetypes = new Set(res.moments.map((m) => m.archetype));
    expect(uniqueArchetypes.size).toBeGreaterThanOrEqual(2);
  });

  test('T1.MO.2: EDM buildup -> drop transition surfaces The Drop moment', () => {
    clearMomentAnalysisCache();
    const sr = 22050;
    const pcm = makeSyntheticTrackPCM(40, sr, (t) => {
      if (t >= 18 && t < 22) return 0.04 * Math.sin(2 * Math.PI * 440 * t); // quiet buildup
      if (t >= 22 && t <= 36) return 0.55 * Math.sin(2 * Math.PI * 65 * t) + 0.25 * Math.sin(2 * Math.PI * 195 * t);
      return 0.14 * Math.sin(2 * Math.PI * 220 * t);
    });
    const timeline = extractAudioTimelineForMoments('edm-drop-01', pcm, sr);
    const res = analyzeTrackMoments('edm-drop-01', [], timeline, 40000);

    expect(res.provenance).toBe('audio-only');
    expect(res.moments.length).toBeGreaterThan(0);
    expect(res.moments.some((m) => m.archetype === 'The Drop')).toBe(true);
  });

  test('T1.MO.3: Slow acoustic / ambient & instrumental tracks score cleanly via percentile normalization', () => {
    clearMomentAnalysisCache();
    const sr = 22050;
    const quietAcoustic = makeSyntheticTrackPCM(40, sr, (t) => {
      const env = t >= 14 && t <= 28 ? 0.08 : 0.025;
      return env * Math.sin(2 * Math.PI * 261.63 * t);
    });
    const timeline = extractAudioTimelineForMoments('acoustic-quiet-01', quietAcoustic, sr);
    const res = analyzeTrackMoments('acoustic-quiet-01', [], timeline, 40000);

    expect(res.provenance).toBe('audio-only');
    expect(res.moments.length).toBeGreaterThan(0);
  });

  test('T1.MO.4: Lyrics-only fallback redistributes weights when PCM audio is unavailable', () => {
    clearMomentAnalysisCache();
    const weights = resolveAdaptiveWeights(false, true);
    const sum =
      weights.chorusRepetition +
      weights.energyDynamics +
      weights.vocalLyricalIntensity +
      weights.musicalStructure;
    expect(weights.energyDynamics).toBe(0);
    expect(Math.abs(sum - 1)).toBeLessThan(0.001);

    const lyrics = [
      { timeMs: 1000, text: 'Verse one opening line right here' },
      { timeMs: 6000, text: 'Chorus line repeating loud and clear' },
      { timeMs: 11000, text: 'Chorus line repeating loud and clear' },
      { timeMs: 16000, text: 'Chorus line repeating loud and clear' },
      { timeMs: 25000, text: 'Bridge moving softly to the end' },
    ];
    const res = analyzeTrackMoments('lyrics-fallback-01', lyrics, null, 34000);
    expect(res.provenance).toBe('lyrics-only');
    expect(res.moments.length).toBeGreaterThan(0);
  });
});

suite('OLED PROTOCOL & Moment Loop Session Safety', () => {
  test('T1.OL.1: OLED Protocol toggles cleanly in store', () => {
    const store = usePlayerStore.getState();
    const initial = store.isOledProtocol;
    store.toggleOledProtocol();
    expect(usePlayerStore.getState().isOledProtocol).toBe(!initial);
    store.toggleOledProtocol();
    expect(usePlayerStore.getState().isOledProtocol).toBe(initial);
  });

  test('T1.MO.5: Moment session begin/end restores playback state and clears active loop', () => {
    const store = usePlayerStore.getState();
    store.setTrack({
      id: 'loop-restore-track',
      title: 'Test',
      artist: 'Artist',
      album: 'Album',
      albumArt: '',
      durationMs: 60000,
      palette: ['#000000', '#111111', '#222222', '#333333'],
    });
    store.setIsPlaying(false);
    store.setCurrentTimeMs(12000);

    const orch = EngineOrchestrator.getInstance();
    orch.beginMomentSession();
    store.setActiveMomentLoop({ id: 'm1', startMs: 20000, endMs: 36000 });
    store.setIsPlaying(true);

    orch.endMomentSession();
    expect(usePlayerStore.getState().activeMomentLoop).toBe(null);
    expect(usePlayerStore.getState().isPlaying).toBe(false);
  });

  test('T1.QU.1: Empty-queue addToQueue/playNext keeps queued tracks upcoming and playGatekeepTrack activates inserted track', () => {
    const store = usePlayerStore.getState();
    store.clearQueue();

    const t1 = {
      id: 'q-t1',
      title: 'First Queued',
      artist: 'Artist 1',
      album: 'Album 1',
      albumArt: '',
      durationMs: 120000,
      palette: ['#000000', '#111111', '#222222', '#333333'],
      provider: 'monochrome',
      audioSrc: 'https://example.com/1.flac',
    };
    const t2 = { ...t1, id: 'q-t2', title: 'Play Next Inserted', audioSrc: 'https://example.com/2.flac' };
    const t3 = { ...t1, id: 'q-t3', title: 'Active Started', audioSrc: 'https://example.com/3.flac' };

    store.addToQueue(t1);
    expect(usePlayerStore.getState().queue.length).toBe(1);
    expect(usePlayerStore.getState().queueIndex).toBe(-1);

    store.playNext(t2);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual(['q-t2', 'q-t1']);
    expect(usePlayerStore.getState().queueIndex).toBe(-1);

    store.nextTrack();
    expect(usePlayerStore.getState().currentTrack.id).toBe('q-t2');
    expect(usePlayerStore.getState().queueIndex).toBe(0);

    store.playGatekeepTrack(t3);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual(['q-t2', 'q-t3', 'q-t1']);
    expect(usePlayerStore.getState().queueIndex).toBe(1);
    expect(usePlayerStore.getState().currentTrack.id).toBe('q-t3');
  });

  test('T1.SR.1: Guest musicRequestHeaders does not throw when accounts are disabled', async () => {
    if (!accountsEnabled) {
      const headers = await musicRequestHeaders();
      expect(headers).toEqual({});
    }
  });

  test('T1.MO.6: selectPeakMoment picks highest rankScore moment and setIsHudVisible transitions cleanly', () => {
    const peak = selectPeakMoment([
      { id: 'm1', startMs: 10000, endMs: 25000, durationMs: 15000, archetype: 'The Verse', signals: [], rankScore: 0.62, provenance: 'audio+lyrics' },
      { id: 'm2', startMs: 45000, endMs: 65000, durationMs: 20000, archetype: 'The Drop', signals: [], rankScore: 0.91, provenance: 'audio+lyrics' },
      { id: 'm3', startMs: 90000, endMs: 108000, durationMs: 18000, archetype: 'The Hook', signals: [], rankScore: 0.78, provenance: 'audio+lyrics' },
    ]);
    expect(peak?.id).toBe('m2');
    expect(selectPeakMoment([])).toBe(null);

    const store = usePlayerStore.getState();
    store.setIsHudVisible(false);
    expect(usePlayerStore.getState().isHudVisible).toBe(false);
    store.setIsHudVisible(true);
    expect(usePlayerStore.getState().isHudVisible).toBe(true);
  });

  test('T1.VC.1: resolveVocalCueMode distinguishes vocal waiting, instrumental, and active singing', () => {
    expect(resolveVocalCueMode(true, -1, 'Song')).toBe('waiting');
    expect(resolveVocalCueMode(false, -1, 'Clair de Lune')).toBe('instrumental');
    expect(resolveVocalCueMode(true, 2, 'Song')).toBe('none');
    expect(resolveVocalCueMode(false, -1, '')).toBe('none');
  });
});
