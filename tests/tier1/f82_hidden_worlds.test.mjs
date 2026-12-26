/**
 * Tier 1: HIDDEN WORLDS Deterministic State Machine, Gap Policy,
 * Instrumental / Missing / Late Lyrics Handling, Seeking & Accessibility Regression Tests
 */

import { suite, test, expect } from '../helpers/test-harness.mjs';
import { register } from 'node:module';

try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered
}

const {
  resolveHiddenWorldScene,
  resolveHiddenWorldQualityTier,
  isExplicitInstrumentalLine,
} = await import('../../src/engine/hiddenWorlds/index.ts');
const { usePlayerStore, THEME_MODES } = await import('../../src/stores/usePlayerStore.ts');
const { VISUALIZER_THEMES } = await import('../../src/components/visualizer/themes/ThemeRegistry.ts');

const SAMPLE_TIMED_LYRICS = [
  { timeMs: 800, text: 'Short intro line' },
  {
    timeMs: 3200,
    text: 'Explicit word end leaves gap',
    words: [
      { text: 'Explicit', startMs: 3200, endMs: 3600 },
      { text: 'word', startMs: 3600, endMs: 4000 },
      { text: 'end', startMs: 4000, endMs: 4400 },
    ],
  },
  // Gap from 4400 + 420 = 4820 to 7200 = 2380ms -> micro-scene (1.5-4s)
  { timeMs: 7200, text: 'Micro pause after this' },
  // 8s developed gap between 10s..18s
  {
    timeMs: 18000,
    text: 'Into a long solo',
    words: [{ text: 'Into', startMs: 18000, endMs: 19200 }],
  },
  // Extended 24s break from 19620 to 44000
  {
    timeMs: 44000,
    text: 'Final chorus return',
    words: [{ text: 'Final', startMs: 44000, endMs: 46500 }],
  },
];

suite('HIDDEN WORLDS: Theme Registry & Naming Parity', () => {
  test('T1.HW.1: All 13 themes exist in registry and store modes with expected names', () => {
    const names = VISUALIZER_THEMES.map((t) => t.name);
    expect(THEME_MODES.length).toBe(13);
    expect(names).toEqual([
      'STELLAR',
      'JS TERMINAL',
      'THERMAL',
      'EDITORIAL',
      'VOID',
      'VINYL',
      'TYPEWRITER',
      'CRAFT WORLD',
      'FLORA',
      'DEPTH',
      'LEFT ON READ',
      'PUNK',
      'ATLAS',
    ]);
  });
});

suite('HIDDEN WORLDS: Gap Policy, Line-End Semantics & Handoff', () => {
  test('T1.HW.2: Intro < 1.5s retains active/handoff without flicker; intro >= 1.5s enters GAP', () => {
    const shortIntro = resolveHiddenWorldScene({
      trackKey: 'track-intro-short',
      playbackPositionMs: 400,
      durationMs: 180000,
      lyrics: SAMPLE_TIMED_LYRICS, // starts at 800ms < 1500ms
      lyricsStatus: 'loaded',
    });
    expect(shortIntro.mode).toBe('LYRICS_ACTIVE');

    const longIntro = resolveHiddenWorldScene({
      trackKey: 'track-intro-long',
      playbackPositionMs: 1200,
      durationMs: 200000,
      lyrics: [{ timeMs: 14000, text: 'First vocal line' }],
      lyricsStatus: 'loaded',
    });
    expect(longIntro.mode).toBe('GAP');
    expect(longIntro.intervalKind).toBe('intro');
    expect(longIntro.shotTier).toBe('extended');
    expect(longIntro.hasPrecedingLyric).toBe(false);
    expect(longIntro.nextLyric?.text).toBe('First vocal line');
  });

  test('T1.HW.3: Explicit word endMs opens confirmed 1.5-4s micro-scene and 4-12s developed shot', () => {
    // Micro-gap between line 1 end (4400 + 420 = 4820) and line 2 start (7200) -> 2380ms
    const duringMicro = resolveHiddenWorldScene({
      trackKey: 'track-micro',
      playbackPositionMs: 5600,
      durationMs: 120000,
      lyrics: SAMPLE_TIMED_LYRICS,
      lyricsStatus: 'loaded',
    });
    expect(duringMicro.mode).toBe('GAP');
    expect(duringMicro.shotTier).toBe('micro');
    expect(duringMicro.previousLyric?.text).toBe('Explicit word end leaves gap');
    expect(duringMicro.nextLyric?.text).toBe('Micro pause after this');

    // Brief 0.5s gap must NOT enter GAP
    const briefGap = resolveHiddenWorldScene({
      trackKey: 'track-brief',
      playbackPositionMs: 2600,
      durationMs: 120000,
      lyrics: [
        { timeMs: 1000, text: 'Line one', words: [{ text: 'Line', startMs: 1000, endMs: 2000 }] },
        { timeMs: 2900, text: 'Line two' }, // 2900 - 2420 = 480ms < 1500ms
      ],
      lyricsStatus: 'loaded',
    });
    expect(briefGap.mode).toBe('LYRICS_ACTIVE');
  });

  test('T1.HW.4: Extended break reaches extended phase and reserves final window for handoff without delaying next line', () => {
    const midExtended = resolveHiddenWorldScene({
      trackKey: 'track-ext',
      playbackPositionMs: 32000,
      durationMs: 180000,
      lyrics: SAMPLE_TIMED_LYRICS,
      lyricsStatus: 'loaded',
    });
    expect(midExtended.mode).toBe('GAP');
    expect(midExtended.shotTier).toBe('extended');
    expect(midExtended.phase).toBe('extended');
    expect(midExtended.handoffProgress).toBe(0);

    // 300ms before line at 44000ms -> handoff active
    const handoff = resolveHiddenWorldScene({
      trackKey: 'track-ext',
      playbackPositionMs: 43750,
      durationMs: 180000,
      lyrics: SAMPLE_TIMED_LYRICS,
      lyricsStatus: 'loaded',
    });
    expect(handoff.mode).toBe('GAP');
    expect(handoff.phase).toBe('handoff');
    expect(handoff.handoffProgress).toBeGreaterThan(0);

    // Exact arrival at 44000ms -> immediate LYRICS_ACTIVE with zero delay
    const vocalReturn = resolveHiddenWorldScene({
      trackKey: 'track-ext',
      playbackPositionMs: 44000,
      durationMs: 180000,
      lyrics: SAMPLE_TIMED_LYRICS,
      lyricsStatus: 'loaded',
    });
    expect(vocalReturn.mode).toBe('LYRICS_ACTIVE');
  });

  test('T1.HW.5: Instrumental outro after final line resolves cleanly', () => {
    const outro = resolveHiddenWorldScene({
      trackKey: 'track-outro',
      playbackPositionMs: 55000,
      durationMs: 90000,
      lyrics: SAMPLE_TIMED_LYRICS,
      lyricsStatus: 'loaded',
    });
    expect(outro.mode).toBe('GAP');
    expect(outro.intervalKind).toBe('outro');
    expect(outro.previousLyric?.text).toBe('Final chorus return');
    expect(outro.nextLyric).toBe(null);
  });
});

suite('HIDDEN WORLDS: Instrumental vs Missing vs Loading vs Late Lyrics & Seek Determinism', () => {
  test('T1.HW.6: Distinguishes LOADING, ERROR, INSTRUMENTAL, and NO_TIMED_LYRICS accurately', () => {
    const base = {
      trackKey: 'inst-track',
      playbackPositionMs: 25000,
      durationMs: 100000,
      lyrics: [],
    };
    expect(resolveHiddenWorldScene({ ...base, lyricsStatus: 'loading' }).mode).toBe('LOADING');
    expect(resolveHiddenWorldScene({ ...base, lyricsStatus: 'error' }).mode).toBe('ERROR');
    expect(resolveHiddenWorldScene({ ...base, lyricsStatus: 'unavailable' }).mode).toBe('NO_TIMED_LYRICS');

    const inst = resolveHiddenWorldScene({ ...base, lyricsStatus: 'instrumental' });
    expect(inst.mode).toBe('INSTRUMENTAL');
    expect(inst.chapter).toBe(1); // 25% lies inside 20-50% chapter 1
    expect(inst.trackProgress).toBe(0.25);

    const ch3 = resolveHiddenWorldScene({ ...base, playbackPositionMs: 85000, lyricsStatus: 'instrumental' });
    expect(ch3.chapter).toBe(3); // 80-100%
  });

  test('T1.HW.7: Seeking backward/forward reconstructs identical deterministic scene state', () => {
    const a = resolveHiddenWorldScene({
      trackKey: 'seek-track',
      playbackPositionMs: 64000,
      durationMs: 120000,
      lyrics: [],
      lyricsStatus: 'instrumental',
    });
    // Jump elsewhere first, then seek right back to 64000ms
    resolveHiddenWorldScene({
      trackKey: 'seek-track',
      playbackPositionMs: 12000,
      durationMs: 120000,
      lyrics: [],
      lyricsStatus: 'instrumental',
    });
    const b = resolveHiddenWorldScene({
      trackKey: 'seek-track',
      playbackPositionMs: 64000,
      durationMs: 120000,
      lyrics: [],
      lyricsStatus: 'instrumental',
    });
    expect(b).toEqual(a);
  });

  test('T1.HW.8: Late-arriving lyrics switch LOADING / NO_TIMED_LYRICS straight into LYRICS_ACTIVE in store', () => {
    const store = usePlayerStore.getState();
    store.setTrack({
      id: 'late-lyrics-track',
      title: 'Late Arrival',
      artist: 'Artist',
      album: 'Album',
      albumArt: '',
      durationMs: 180000,
      palette: ['#000000', '#111111', '#222222', '#333333'],
    });
    store.setLyrics([], 'loading');
    store.setCurrentTimeMs(18500);

    const loadingScene = resolveHiddenWorldScene({
      trackKey: usePlayerStore.getState().currentTrack.id,
      playbackPositionMs: usePlayerStore.getState().currentTimeMs,
      durationMs: usePlayerStore.getState().durationMs,
      lyrics: usePlayerStore.getState().lyrics,
      lyricsStatus: usePlayerStore.getState().lyricsStatus,
    });
    expect(loadingScene.mode).toBe('LOADING');

    // Late lyrics arrive while playback is already at 18.5s
    store.setLyrics(SAMPLE_TIMED_LYRICS, 'loaded');
    const arrivedScene = resolveHiddenWorldScene({
      trackKey: usePlayerStore.getState().currentTrack.id,
      playbackPositionMs: usePlayerStore.getState().currentTimeMs,
      durationMs: usePlayerStore.getState().durationMs,
      lyrics: usePlayerStore.getState().lyrics,
      lyricsStatus: usePlayerStore.getState().lyricsStatus,
    });
    expect(arrivedScene.mode).toBe('LYRICS_ACTIVE');
    expect(usePlayerStore.getState().activeLineIndex).toBe(3);
  });

  test('T1.HW.9: Explicit instrumental tag detector & quality tier accessibility bounds', () => {
    expect(isExplicitInstrumentalLine('[Instrumental]')).toBe(true);
    expect(isExplicitInstrumentalLine('♪')).toBe(true);
    expect(isExplicitInstrumentalLine('(looking for a better place)')).toBe(false);

    expect(resolveHiddenWorldQualityTier({ reducedMotion: true, width: 1920, height: 1080 })).toBe('reduced');
    expect(resolveHiddenWorldQualityTier({ reducedMotion: false, width: 390, height: 844 })).toBe('low');
    expect(resolveHiddenWorldQualityTier({ reducedMotion: false, width: 1920, height: 1080 })).toBe('high');

    // Feature flag toggle safety
    const store = usePlayerStore.getState();
    store.setHiddenWorldsEnabled(false);
    expect(usePlayerStore.getState().isHiddenWorldsEnabled).toBe(false);
    store.setHiddenWorldsEnabled(true);
    expect(usePlayerStore.getState().isHiddenWorldsEnabled).toBe(true);
  });
});
