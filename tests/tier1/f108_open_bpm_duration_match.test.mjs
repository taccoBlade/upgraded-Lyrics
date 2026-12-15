import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  clearOpenBpmCache,
  extractSpotifyTrackId,
  pitchClassModeToKeyName,
  resolveOpenBpmBatch,
  scoreDurationMatch,
} from '../../src/lib/openBpmLookup.ts';
import { QueueManager } from '../../src/engine/queue/index.ts';

function makeTrack(id, overrides = {}) {
  return {
    id,
    title: overrides.title || `Track ${id}`,
    artist: overrides.artist || `Artist ${id}`,
    album: overrides.album || 'Playlist',
    albumArt: '',
    durationMs: overrides.durationMs ?? 200_000,
    palette: ['#000000', '#111111', '#222222', '#ffffff'],
    provider: overrides.provider || 'youtube',
    spotifyUri: overrides.spotifyUri,
    flowAnalysis: overrides.flowAnalysis,
  };
}

suite('Tier 1 (F108): Open-Source BPM Lookup, Duration Matching & Playlist Hydration', () => {
  test('T1.F108.1 Extracts Spotify IDs, converts pitch-class modes, and enforces duration matching bounds', () => {
    expect(extractSpotifyTrackId({ id: 'sp_0VjIjW4GlUZAMYd2vXMi3b' })).toBe('0VjIjW4GlUZAMYd2vXMi3b');
    expect(extractSpotifyTrackId({ id: 'yt_abc', spotifyUri: 'spotify:track:7B0qCNPJKden3ZBUprnEd1' })).toBe(
      '7B0qCNPJKden3ZBUprnEd1'
    );
    expect(extractSpotifyTrackId({ id: 'yt_xyz', externalUrl: 'https://open.spotify.com/track/7qiZfU4dY1lWllzX7mPBI3' })).toBe(
      '7qiZfU4dY1lWllzX7mPBI3'
    );
    expect(extractSpotifyTrackId({ id: 'ytmusic:abc123' })).toBe(null);

    expect(pitchClassModeToKeyName(1, 0)).toBe('C# Minor');
    expect(pitchClassModeToKeyName(1, 1)).toBe('C# Major');
    expect(pitchClassModeToKeyName(9, 1)).toBe('A Major');
    expect(pitchClassModeToKeyName(99, 1)).toBe(undefined);

    expect(scoreDurationMatch(200_000, 200_040)).toBe(1.0);
    expect(scoreDurationMatch(218_000, 200_000)).toBe(0.65);
    expect(scoreDurationMatch(310_000, 155_000)).toBe(-1);
  });

  test('T1.F108.2 Resolves batch ReccoBeats Spotify IDs, duration-matched search, and iTunes CORS preview fallback', async () => {
    clearOpenBpmCache();
    const prevFetch = globalThis.fetch;
    const calledUrls = [];

    globalThis.fetch = async (url) => {
      const s = String(url);
      calledUrls.push(s);

      if (s.includes('api.reccobeats.com/v1/audio-features?ids=0VjIjW4GlUZAMYd2vXMi3b')) {
        return new Response(
          JSON.stringify({
            content: [
              {
                id: 'rb-blinding',
                href: 'https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b',
                tempo: 171.001,
                key: 1,
                mode: 1,
                energy: 0.73,
                loudness: -5.94,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (s.includes('api.reccobeats.com/v1/track/search') && s.includes('Naal%20Nachna%20Manni')) {
        return new Response(
          JSON.stringify({
            content: [
              {
                id: 'rb-wrong-slowed',
                trackTitle: 'Naal Nachna (Slowed + Reverb)',
                artists: [{ name: 'Manni Sandhu' }],
                durationMs: 390_000,
              },
              {
                id: 'rb-wrong-edit',
                trackTitle: 'Naal Nachna',
                artists: [{ name: 'Manni Sandhu' }],
                durationMs: 120_000,
              },
              {
                id: 'rb-manni-exact',
                trackTitle: 'Naal Nachna',
                artists: [{ name: 'Manni Sandhu' }, { name: 'Diljaan' }],
                durationMs: 313_000,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (s.includes('api.reccobeats.com/v1/audio-features?ids=rb-manni-exact')) {
        return new Response(
          JSON.stringify({
            content: [{ id: 'rb-manni-exact', tempo: 96.32, key: 1, mode: 0, energy: 0.904, loudness: -3.84 }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (s.includes('api.reccobeats.com/v1/track/search')) {
        return new Response(JSON.stringify({ content: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (s.includes('itunes.apple.com/search')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                trackName: 'Brand New Anthem (Slowed)',
                artistName: 'Test Singer',
                trackTimeMillis: 245_000,
                previewUrl: 'https://audio-ssl.itunes.apple.com/wrong.m4a',
              },
              {
                trackName: 'Brand New Anthem',
                artistName: 'Test Singer',
                trackTimeMillis: 155_500,
                previewUrl: 'http://audio-ssl.itunes.apple.com/exact.m4a',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response('{}', { status: 404 });
    };

    try {
      const results = await resolveOpenBpmBatch([
        {
          id: 't-sp',
          title: 'Blinding Lights',
          artist: 'The Weeknd',
          durationMs: 200_040,
          spotifyUri: 'spotify:track:0VjIjW4GlUZAMYd2vXMi3b',
        },
        {
          id: 't-yt-recco',
          title: 'Naal Nachna',
          artist: 'Manni Sandhu',
          durationMs: 312_000,
        },
        {
          id: 't-yt-itunes',
          title: 'Brand New Anthem',
          artist: 'Test Singer',
          durationMs: 156_000,
        },
      ]);

      expect(results['t-sp']?.bpm).toBe(171);
      expect(results['t-sp']?.musicalKey).toBe('C# Major');
      expect(results['t-sp']?.source).toBe('reccobeats-id');

      expect(results['t-yt-recco']?.bpm).toBe(96);
      expect(results['t-yt-recco']?.musicalKey).toBe('C# Minor');
      expect(results['t-yt-recco']?.matchedDurationMs).toBe(313_000);
      expect(results['t-yt-recco']?.source).toBe('reccobeats-search');

      expect(results['t-yt-itunes']?.source).toBe('itunes-preview');
      expect(results['t-yt-itunes']?.previewUrl).toBe('https://audio-ssl.itunes.apple.com/exact.m4a');
      expect(results['t-yt-itunes']?.matchedDurationMs).toBe(155_500);
      expect(calledUrls.some((u) => u.includes('rb-wrong-slowed'))).toBe(false);
    } finally {
      globalThis.fetch = prevFetch;
      clearOpenBpmCache();
    }
  });

  test('T1.F108.3 QueueManager.patchTrackFlowMetadata hydrates BPMs cleanly so optimizePlaylistForDjFlow reorders unprobed tracks', () => {
    const t0 = makeTrack('u-0', { title: 'Seed Song', durationMs: 200_000 });
    const t1 = makeTrack('u-1', { title: 'Fast Track', durationMs: 200_000 });
    const t2 = makeTrack('u-2', { title: 'Close Tempo Track', durationMs: 200_000 });

    const qm = new QueueManager([t0, t1, t2], 0, { origin: 'saved_playlist' });
    const patched = qm.patchTrackFlowMetadata({
      'u-0': { bpm: 98, musicalKey: 'C# Minor', energy: 0.72 },
      'u-1': { bpm: 138, musicalKey: 'D Major', energy: 0.85 },
      'u-2': { bpm: 99, musicalKey: 'C# Minor', energy: 0.74 },
    });
    expect(patched).toBe(true);
    expect(qm.state.currentTrack?.flowAnalysis?.bpm).toBe(98);

    const reordered = qm.optimizePlaylistForDjFlow();
    expect(reordered.applied).toBe(true);
    expect(qm.state.queue.map((t) => t.id)).toEqual(['u-0', 'u-2', 'u-1']);
  });
});
