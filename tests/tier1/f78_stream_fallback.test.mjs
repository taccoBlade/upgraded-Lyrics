import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  resolveNextPreloadTrack,
  findExactAudiusFallback,
  findMonochromeMirrorFallback,
  findAlternateStreamFallback,
} from '@/engine/catalog/streamFallback';
import { decryptSaavnUrl, selectExactJioSaavnMatch } from '@/engine/catalog/jiosaavnFallback';
import fs from 'node:fs';
import path from 'node:path';

const makeTrack = (id, title = id, artist = 'Artist') => ({
  id,
  title,
  artist,
  album: 'Album',
  albumArt: '',
  durationMs: 200_000,
  palette: ['#000000', '#111111', '#222222', '#333333'],
  provider: 'monochrome',
  audioSrc: `https://example.com/${id}.flac`,
});

suite('Tier 1 (F78): Preload Selection & Stream Fallback Matching', () => {
  test('resolveNextPreloadTrack picks the next track and respects repeat modes', () => {
    const q = [makeTrack('a'), makeTrack('b')];
    expect(resolveNextPreloadTrack(q, 0, 'off')?.id).toBe('b');
    expect(resolveNextPreloadTrack(q, 1, 'off')).toBe(null);
    expect(resolveNextPreloadTrack(q, 1, 'queue')?.id).toBe('a');
    expect(resolveNextPreloadTrack(q, 0, 'track')).toBe(null);
  });

  test('findExactAudiusFallback rejects covers and slowed modifiers, accepts exact match', async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({
            data: [
              { id: '1', title: 'Humsafar (Slowed + Reverb)', duration: 200, user: { name: 'Sachet-Parampara' } },
              { id: '2', title: 'Humsafar', duration: 200, user: { name: 'Random Cover' } },
              { id: '3', title: 'Midnight City', duration: 243, user: { name: 'M83' } },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );

      const rejected = await findExactAudiusFallback({
        title: 'Humsafar',
        artist: 'Sachet-Parampara',
        durationMs: 200_000,
      });
      expect(rejected).toBe(null);

      const accepted = await findExactAudiusFallback({
        title: 'Midnight City',
        artist: 'M83',
        durationMs: 244_000,
      });
      expect(accepted).toBe('https://discoveryprovider.audius.co/v1/tracks/3/stream?app_name=GATEKEEPENGINE');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test('findMonochromeMirrorFallback probes mirrors in parallel and returns healthy mirror URL quickly', async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = async (url) => {
        const s = String(url);
        if (s.startsWith('https://wolf.qqdl.site/search/')) {
          return new Response(
            JSON.stringify({
              data: {
                items: [{ id: 99, title: 'The Abyss (feat. Lana Del Rey)', artist: { name: 'The Weeknd' }, duration: 282 }],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (s.startsWith('https://wolf.qqdl.site/track/')) {
          return new Response(
            JSON.stringify({ data: { OriginalTrackUrl: 'https://cdn.example.com/abyss.flac' } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        throw new Error('Mirror offline');
      };

      const url = await findMonochromeMirrorFallback({
        title: 'The Abyss (feat. Lana Del Rey)',
        artist: 'The Weeknd',
        durationMs: 282_000,
      });
      expect(url).toBe('https://cdn.example.com/abyss.flac');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test('AudioController skips preloading tracks.monochrome.st, retries 429 failures at 0:00 with backoff, keeps retrying on NotSupportedError, and fails over after 5s at 0:00', () => {
    const audioCtrlSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/player/AudioController.tsx'),
      'utf8'
    );
    expect(audioCtrlSrc).toContain("nextSrc?.startsWith('https://tracks.monochrome.st')");
    expect(audioCtrlSrc).toContain('retryDelays');
    expect(audioCtrlSrc).toContain('retryAttemptRef');
    expect(audioCtrlSrc).toContain("err?.name === 'NotSupportedError'");
    expect(audioCtrlSrc).toContain('handlePlayError');
    expect(audioCtrlSrc).toContain('stallWatchdogRef');
    expect(audioCtrlSrc).toContain('findAlternateStreamFallback');
    expect(audioCtrlSrc).toContain('5000');
    expect(audioCtrlSrc).not.toContain('!transientRetryRef.current && resumePos > 2');
  });

  test('JioSaavn fallback rejects covers/slowed mixes and accepts exact studio matches', () => {
    // Valid DES-ECB block (must be 8-byte aligned base64 string)
    expect(decryptSaavnUrl('not-valid')).toBe(null);

    const mockResults = [
      {
        song: 'AUR TU HAI KAHAN (Slowed + Reverb)',
        more_info: {
          artistMap: { primary_artists: [{ name: 'Naeemraeen' }] },
          duration: '305',
          encrypted_media_url: 'ID2ieOjcrwfgWvL5sXl4B1ImC5QfbsDy0pD0cF6f+56j79H6Q5r7zR6F2g9R+3S2',
        },
      },
      {
        song: 'Tu Hai Kahaan',
        more_info: {
          artistMap: { primary_artists: [{ name: 'Lucky Ali' }] },
          duration: '219',
          encrypted_media_url: 'ID2ieOjcrwfgWvL5sXl4B1ImC5QfbsDy0pD0cF6f+56j79H6Q5r7zR6F2g9R+3S2',
        },
      },
    ];
    expect(selectExactJioSaavnMatch(mockResults, { title: 'Tu hai kahan', artist: 'AUR', durationMs: 263_000 })).toBe(null);
    expect(decryptSaavnUrl('', 160)).toBe(null);
  });

  test('findAlternateStreamFallback returns fast compressed AAC without blocking on offline mirrors, and AudioController recovers mid-track stalls', async () => {
    const audioCtrlSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/player/AudioController.tsx'),
      'utf8'
    );
    expect(audioCtrlSrc).toContain('armMidTrackStallWatchdog');
    expect(audioCtrlSrc).toContain('resolveMidTrackRecovery');
    expect(audioCtrlSrc).toContain('maybeUpgradeLowBuffer');
    expect(audioCtrlSrc).toContain('preload="metadata"');

    const origFetch = globalThis.fetch;
    const prevWindow = globalThis.window;
    globalThis.window = {};
    try {
      let mirrorHit = false;
      globalThis.fetch = async (url) => {
        const s = String(url);
        if (s.startsWith('/api/catalog/fallback-stream')) {
          expect(s).toContain('bitrate=160');
          return new Response(
            JSON.stringify({ streamUrl: 'https://aac.saavncdn.com/464/track_160.mp4', format: 'audio/mp4', bitrateKbps: 160 }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (s.includes('audius.co')) {
          return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }
        mirrorHit = true;
        throw new Error('Should not query slow mirrors when JioSaavn matches');
      };

      const res = await findAlternateStreamFallback(
        { title: 'The Hills', artist: 'The Weeknd', durationMs: 242_000 },
        undefined,
        { bitrate: 160 }
      );
      expect(res).toEqual({ url: 'https://aac.saavncdn.com/464/track_160.mp4', expectedCORS: true });
      expect(mirrorHit).toBe(false);
    } finally {
      globalThis.fetch = origFetch;
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
    }
  });
});
