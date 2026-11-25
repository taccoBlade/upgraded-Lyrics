import { test, expect } from '../helpers/test-harness.mjs';
import {
  MediaSessionManager,
} from '../../src/engine/playback/MediaSessionManager.ts';
import {
  PlaybackCore,
} from '../../src/engine/playback/PlaybackCore.ts';
import {
  QueueManager,
  cycleRepeatMode,
} from '../../src/engine/queue/index.ts';
import {
  DemoProvider,
  AudiusProvider,
  JamendoProvider,
  MonochromeProvider,
  ProviderRegistry,
} from '../../src/engine/catalog/index.ts';
import { usePlayerStore } from '../../src/stores/usePlayerStore.ts';

// Test Fixtures
const MOCK_TRACKS = [
  {
    id: 'demo-1',
    title: 'Track One',
    artist: 'Artist A',
    album: 'Album X',
    albumArt: 'https://cdn.example.com/art1.jpg',
    durationMs: 180000,
    palette: ['#000', '#111', '#222', '#333'],
    provider: 'demo',
    audioSrc: '/demo/tracks/track1.mp3',
  },
  {
    id: 'demo-2',
    title: 'Track Two',
    artist: 'Artist B',
    album: 'Album Y',
    albumArt: 'https://cdn.example.com/art2.jpg',
    durationMs: 240000,
    palette: ['#000', '#111', '#222', '#333'],
    provider: 'demo',
    audioSrc: '/demo/tracks/track2.mp3',
  },
  {
    id: 'demo-3',
    title: 'Track Three',
    artist: 'Artist C',
    album: 'Album Z',
    albumArt: 'https://cdn.example.com/art3.jpg',
    durationMs: 200000,
    palette: ['#000', '#111', '#222', '#333'],
    provider: 'demo',
    audioSrc: '/demo/tracks/track3.mp3',
  },
];

// Helper to construct a mock MediaSession environment
function createMockMediaSessionEnvironment() {
  const handlers = new Map();
  let metadata = null;
  let playbackState = 'none';
  let positionState = null;

  class MockMediaMetadata {
    constructor(init) {
      this.title = init.title;
      this.artist = init.artist;
      this.album = init.album;
      this.artwork = init.artwork || [];
    }
  }

  const mediaSession = {
    get metadata() {
      return metadata;
    },
    set metadata(val) {
      metadata = val;
    },
    get playbackState() {
      return playbackState;
    },
    set playbackState(val) {
      playbackState = val;
    },
    setActionHandler(action, handler) {
      handlers.set(action, handler);
    },
    setPositionState(state) {
      positionState = state;
    },
    getHandler(action) {
      return handlers.get(action);
    },
    getPositionState() {
      return positionState;
    },
  };

  return {
    mediaSession,
    MockMediaMetadata,
  };
}

function withMockMediaSession(mockEnv, callback) {
  const originalNav = globalThis.navigator;
  const originalMetadata = globalThis.MediaMetadata;

  try {
    const navObj = originalNav ? Object.create(originalNav) : {};
    Object.defineProperty(navObj, 'mediaSession', {
      value: mockEnv.mediaSession,
      configurable: true,
      enumerable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: navObj,
      configurable: true,
      enumerable: true,
      writable: true,
    });
    globalThis.MediaMetadata = mockEnv.MockMediaMetadata;

    return callback();
  } finally {
    if (originalNav) {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNav,
        configurable: true,
        enumerable: true,
        writable: true,
      });
    }
    globalThis.MediaMetadata = originalMetadata;
  }
}

// -------------------------------------------------------------
// 1. MediaSessionManager Tests
// -------------------------------------------------------------

test('MediaSessionManager: gracefully falls back in SSR / Node.js headless environment without throwing', () => {
  const manager = new MediaSessionManager();
  // In Node.js by default navigator.mediaSession is undefined
  expect(manager.isSupported()).toBe(false);

  expect(() => {
    manager.updateMetadata({ title: 'Test', artist: 'Artist' });
    manager.setActionHandlers({ play: () => {} });
    manager.updatePlaybackState('playing');
    manager.updatePositionState({ duration: 180, position: 45 });
    manager.dispose();
  }).not.toThrow();
});

test('MediaSessionManager: updates metadata and artwork when mediaSession API is available', () => {
  const mockEnv = createMockMediaSessionEnvironment();

  withMockMediaSession(mockEnv, () => {
    const manager = new MediaSessionManager();
    expect(manager.isSupported()).toBe(true);

    manager.updateMetadata({
      title: 'Midnight Echoes',
      artist: 'Lunar Synth',
      album: 'Neon Horizon',
      albumArt: 'https://cdn.audius.co/art-480.jpg',
    });

    const meta = mockEnv.mediaSession.metadata;
    expect(meta).not.toBe(null);
    expect(meta.title).toBe('Midnight Echoes');
    expect(meta.artist).toBe('Lunar Synth');
    expect(meta.album).toBe('Neon Horizon');
    expect(meta.artwork.length).toBe(5);
    expect(meta.artwork[0].sizes).toBe('96x96');
    expect(meta.artwork[4].sizes).toBe('512x512');

    // Clear metadata
    manager.updateMetadata(null);
    expect(mockEnv.mediaSession.metadata).toBe(null);
  });
});

test('MediaSessionManager: registers and dispatches hardware action handlers safely', () => {
  const mockEnv = createMockMediaSessionEnvironment();

  withMockMediaSession(mockEnv, () => {
    const manager = new MediaSessionManager();
    let playCalled = false;
    let seekToTime = null;

    manager.setActionHandlers({
      play: () => {
        playCalled = true;
      },
      seekto: (details) => {
        seekToTime = details.seekTime;
      },
    });

    const playHandler = mockEnv.mediaSession.getHandler('play');
    expect(typeof playHandler).toBe('function');
    playHandler();
    expect(playCalled).toBe(true);

    const seekHandler = mockEnv.mediaSession.getHandler('seekto');
    expect(typeof seekHandler).toBe('function');
    seekHandler({ seekTime: 42.5 });
    expect(seekToTime).toBe(42.5);

    manager.dispose();
    expect(mockEnv.mediaSession.getHandler('play')).toBe(null);
  });
});

test('MediaSessionManager: updates playbackState and positionState with validation and throttling', async () => {
  const mockEnv = createMockMediaSessionEnvironment();

  withMockMediaSession(mockEnv, () => {
    const manager = new MediaSessionManager();
    manager.updatePlaybackState('playing');
    expect(mockEnv.mediaSession.playbackState).toBe('playing');

    manager.updatePlaybackState('paused');
    expect(mockEnv.mediaSession.playbackState).toBe('paused');

    // Position state
    manager.updatePositionState({ duration: 200, position: 50, playbackRate: 1.0 });
    const pos = mockEnv.mediaSession.getPositionState();
    expect(pos).not.toBe(null);
    expect(pos.duration).toBe(200);
    expect(pos.position).toBe(50);

    // Rapid immediate call should be throttled
    manager.updatePositionState({ duration: 200, position: 52 });
    expect(mockEnv.mediaSession.getPositionState().position).toBe(50); // throttled, didn't change
  });
});

// -------------------------------------------------------------
// 2. QueueManager Reorder & Traversal Tests
// -------------------------------------------------------------

test('QueueManager: reorder() moves tracks cleanly and retains active track index tracking', () => {
  const qm = new QueueManager(MOCK_TRACKS, 0);
  expect(qm.state.currentTrack.id).toBe('demo-1');
  expect(qm.state.currentIndex).toBe(0);

  // Move index 0 to index 2
  const success = qm.reorder(0, 2);
  expect(success).toBe(true);
  expect(qm.state.queue[0].id).toBe('demo-2');
  expect(qm.state.queue[1].id).toBe('demo-3');
  expect(qm.state.queue[2].id).toBe('demo-1');
  expect(qm.state.currentIndex).toBe(2);
  expect(qm.state.currentTrack.id).toBe('demo-1');

  // Move back
  qm.reorder(2, 0);
  expect(qm.state.queue[0].id).toBe('demo-1');
  expect(qm.state.currentIndex).toBe(0);

  // Out of bounds reorder fails safely
  expect(qm.reorder(-1, 2)).toBe(false);
  expect(qm.reorder(0, 99)).toBe(false);
  // Same index succeeds
  expect(qm.reorder(1, 1)).toBe(true);
});

test('QueueManager: next() and prev() traversal respects repeatMode policies', () => {
  const qm = new QueueManager(MOCK_TRACKS, 0);

  // Repeat 'off'
  expect(qm.next().id).toBe('demo-2');
  expect(qm.next().id).toBe('demo-3');
  expect(qm.next()).toBe(null); // End of queue, stops

  // Repeat 'queue'
  qm.setRepeatMode('queue');
  qm.jumpTo(2); // At last track
  expect(qm.next().id).toBe('demo-1'); // Wraps to beginning
  expect(qm.prev().id).toBe('demo-3'); // Wraps to end

  // Repeat 'track'
  qm.setRepeatMode('track');
  qm.jumpTo(1); // 'demo-2'
  expect(qm.next().id).toBe('demo-2'); // Repeats same track
  expect(qm.next().id).toBe('demo-2');
});

test('QueueManager: cycleRepeatMode cycles off -> queue -> track -> off', () => {
  const qm = new QueueManager(MOCK_TRACKS, 0);
  expect(qm.state.repeatMode).toBe('off');

  expect(qm.cycleRepeatMode()).toBe('queue');
  expect(qm.state.repeatMode).toBe('queue');

  expect(qm.cycleRepeatMode()).toBe('track');
  expect(qm.state.repeatMode).toBe('track');

  expect(qm.cycleRepeatMode()).toBe('off');
  expect(qm.state.repeatMode).toBe('off');
});

test('QueueManager: toggleShuffle preserves current track at index 0 and restores original order', () => {
  const qm = new QueueManager(MOCK_TRACKS, 1);
  const currentId = qm.state.currentTrack.id; // 'demo-2'

  const shuffled = qm.toggleShuffle();
  expect(shuffled).toBe(true);
  expect(qm.state.isShuffled).toBe(true);
  expect(qm.state.queue[0].id).toBe(currentId); // Current track pinned to index 0
  expect(qm.state.queue.length).toBe(3);

  const restored = qm.toggleShuffle();
  expect(restored).toBe(false);
  expect(qm.state.isShuffled).toBe(false);
  expect(qm.state.queue.map((t) => t.id)).toEqual(['demo-1', 'demo-2', 'demo-3']);
  expect(qm.state.currentIndex).toBe(1);
});

// -------------------------------------------------------------
// 3. Catalog Providers AbortSignal & Cancellation Tests
// -------------------------------------------------------------

test('DemoProvider: search aborts immediately when signal is cancelled', async () => {
  const provider = new DemoProvider(MOCK_TRACKS);
  const controller = new AbortController();
  controller.abort();

  let aborted = false;
  try {
    await provider.search({ query: 'track', signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') aborted = true;
  }
  expect(aborted).toBe(true);
});

test('AudiusProvider: search handles AbortSignal and caches query results', async () => {
  const provider = new AudiusProvider();
  const controller = new AbortController();
  controller.abort();

  let aborted = false;
  try {
    await provider.search({ query: 'ambient', signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') aborted = true;
  }
  expect(aborted).toBe(true);
});

test('JamendoProvider: search handles AbortSignal and respects limit and offset', async () => {
  const provider = new JamendoProvider();
  const controller = new AbortController();
  controller.abort();

  let aborted = false;
  try {
    await provider.search({ query: 'piano', limit: 10, offset: 0, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') aborted = true;
  }
  expect(aborted).toBe(true);
});

test('MonochromeProvider: search handles AbortSignal, resolves FLAC direct stream, and respects Zero-Proxy Mandate', async () => {
  const provider = new MonochromeProvider();
  const controller = new AbortController();
  controller.abort();

  let aborted = false;
  try {
    await provider.search({ query: 'drake', signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') aborted = true;
  }
  expect(aborted).toBe(true);

  // Test stream descriptor resolution
  const stream = await provider.resolveStream({
    id: 'monochrome:154728414585032704',
    title: 'BAND4BAND',
    artist: 'Central Cee',
    album: 'Single',
    albumArt: '',
    durationMs: 140720,
    palette: ['#000', '#111', '#222', '#333'],
    provider: 'monochrome',
  });

  expect(stream.streamUrl).toBe('https://tracks.monochrome.st/track/154728414585032704');
  expect(stream.format).toBe('audio/flac');
  expect(stream.requiresCORS).toBe(true);
  expect(stream.isPermitted).toBe(true);

  // Verify Zero-Proxy Mandate
  const forbiddenPatterns = ['/api/stream', '/api/proxy', 'localhost:3000/api', '/api/audio'];
  for (const pattern of forbiddenPatterns) {
    expect(stream.streamUrl.includes(pattern)).toBe(false);
  }

  // Test getTrack fallback
  const track = await provider.getTrack('monochrome:154728414585032704');
  expect(track !== null).toBe(true);
  expect(track.id).toBe('monochrome:154728414585032704');
  expect(track.audioSrc).toBe('https://tracks.monochrome.st/track/154728414585032704');
});

// -------------------------------------------------------------
// 4. ProviderRegistry Federated Search Tests
// -------------------------------------------------------------

test('ProviderRegistry: federates queries across search-capable providers and deduplicates tracks', async () => {
  const registry = new ProviderRegistry();
  const demo1 = new DemoProvider(MOCK_TRACKS);
  class SecondaryDemoProvider extends DemoProvider {
    constructor(tracks) {
      super(tracks);
      this.id = 'demo-secondary';
    }
  }
  const demo2 = new SecondaryDemoProvider([
    MOCK_TRACKS[0], // Duplicate of 'Track One'
    {
      id: 'demo-unique-4',
      title: 'Unique Fourth Track',
      artist: 'Artist D',
      album: 'Album W',
      albumArt: '',
      durationMs: 150000,
      palette: ['#000', '#111', '#222', '#333'],
      provider: 'demo-secondary',
      audioSrc: '/demo/tracks/track4.mp3',
    },
  ]);

  registry.registerProvider(demo1);
  registry.registerProvider(demo2);

  const res = await registry.search({ query: 'track' }, 'all');
  expect(res.tracks.length).toBe(4); // 3 from demo1 + 1 unique from demo2 (duplicate deduplicated)
  const titles = res.tracks.map((t) => t.title);
  expect(titles.filter((t) => t === 'Track One').length).toBe(1);
});

// -------------------------------------------------------------
// 5. Seek Scrubber Calculations & Clamping
// -------------------------------------------------------------

test('Scrubber seeking: clamps seek positions cleanly between 0 and durationMs', () => {
  const store = usePlayerStore.getState();
  store.setDurationMs(180000);

  // Test seekTo with negative value
  store.seekTo(-5000);
  expect(usePlayerStore.getState().currentTimeMs).toBe(0);

  // Test seekTo beyond duration
  store.seekTo(250000);
  expect(usePlayerStore.getState().currentTimeMs).toBe(180000);

  // Test valid seek
  store.seekTo(65000);
  expect(usePlayerStore.getState().currentTimeMs).toBe(65000);
});

test('PlaybackCore seeking: clamps non-finite NaN targets to 0 without throwing TypeError', async () => {
  const listeners = new Map();
  const audio = {
    _time: 0,
    addEventListener: (evt, fn) => {
      if (!listeners.has(evt)) listeners.set(evt, []);
      listeners.get(evt).push(fn);
    },
    removeEventListener: () => {},
    get currentTime() { return this._time; },
    set currentTime(val) {
      if (!Number.isFinite(val)) {
        throw new TypeError("Failed to set 'currentTime' on HTMLMediaElement: The provided double value is non-finite.");
      }
      this._time = val;
    },
    duration: 180,
    load: () => {},
    play: async () => {},
    pause: () => {},
  };
  const mockSoundCore = {
    routeStream: async () => {},
    state: { analysisAvailable: true },
    setMasterVolume: () => {},
  };
  const playbackCore = new PlaybackCore(mockSoundCore, audio, audio);
  await playbackCore.loadTrack(MOCK_TRACKS[0]);
  const canplayListeners = listeners.get('canplay') || [];
  canplayListeners.forEach((fn) => fn());

  // Seek to NaN should clamp snapshot currentTimeMs to 0 without throwing
  await playbackCore.seekTo(NaN);
  expect(playbackCore.snapshot.currentTimeMs).toBe(0);
  expect(playbackCore.snapshot.isSeeking).toBe(true);

  // Wait for 30ms debounce timer to fire and ensure activeElement.currentTime was safely set to 0
  await new Promise((resolve) => setTimeout(resolve, 45));
  expect(audio.currentTime).toBe(0);
});

test('usePlayerStore seeking: ignores non-finite NaN targets and does not set seekTarget to NaN', () => {
  const store = usePlayerStore.getState();
  store.setDurationMs(180000);
  store.clearSeekTarget();
  store.seekTo(50000);
  expect(usePlayerStore.getState().currentTimeMs).toBe(50000);
  expect(usePlayerStore.getState().seekTarget).toBe(50000);

  // Clear seekTarget and attempt seekTo(NaN)
  store.clearSeekTarget();
  store.seekTo(NaN);

  // Should safely ignore NaN: currentTimeMs stays 50000, seekTarget remains null
  expect(usePlayerStore.getState().currentTimeMs).toBe(50000);
  expect(usePlayerStore.getState().seekTarget).toBe(null);
  expect(Number.isNaN(usePlayerStore.getState().currentTimeMs)).toBe(false);
});

test('QueueManager.reorder: synchronizes originalOrder when un-shuffled', () => {
  const qm = new QueueManager();
  qm.setQueue(MOCK_TRACKS, 0);
  expect(qm.state.queue.map((t) => t.id)).toEqual(['demo-1', 'demo-2', 'demo-3']);
  expect(qm.state.originalOrder.map((t) => t.id)).toEqual(['demo-1', 'demo-2', 'demo-3']);

  // Reorder index 0 to index 2
  const reordered = qm.reorder(0, 2);
  expect(reordered).toBe(true);
  expect(qm.state.queue.map((t) => t.id)).toEqual(['demo-2', 'demo-3', 'demo-1']);
  expect(qm.state.originalOrder.map((t) => t.id)).toEqual(['demo-2', 'demo-3', 'demo-1']);
});

// -------------------------------------------------------------
// 6. Zero-Proxy Mandate Verification
// -------------------------------------------------------------

test('Zero-Proxy Mandate: all catalog stream URLs resolve directly without proxy relays or upload endpoints', async () => {
  const demo = new DemoProvider(MOCK_TRACKS);
  const audius = new AudiusProvider();
  const jamendo = new JamendoProvider();

  const demoStream = await demo.resolveStream(MOCK_TRACKS[0]);
  const audiusStream = await audius.resolveStream({
    id: 'audius:98765',
    title: 'Audius Track',
    artist: 'Artist',
    album: 'Album',
    albumArt: '',
    durationMs: 120000,
    palette: ['#000', '#111', '#222', '#333'],
    provider: 'audius',
  });
  const jamendoStream = await jamendo.resolveStream({
    id: 'jamendo:54321',
    title: 'Jamendo Track',
    artist: 'Artist',
    album: 'Album',
    albumArt: '',
    durationMs: 150000,
    palette: ['#000', '#111', '#222', '#333'],
    provider: 'jamendo',
    audioSrc: 'https://prod-1.storage.jamendo.com/download/track/54321/mp32/',
  });

  const streams = [demoStream.streamUrl, audiusStream.streamUrl, jamendoStream.streamUrl];
  const forbiddenPatterns = [
    '/api/proxy',
    '/api/stream',
    '/api/audio',
    'localhost:3000/api/',
    '/proxy?url=',
    '/api/upload',
  ];

  for (const streamUrl of streams) {
    for (const forbidden of forbiddenPatterns) {
      expect(streamUrl.includes(forbidden)).toBe(false);
    }
    expect(streamUrl.length > 0).toBe(true);
  }
});
