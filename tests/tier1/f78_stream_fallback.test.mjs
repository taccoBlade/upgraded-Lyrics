import { suite, test, expect } from '../helpers/test-harness.mjs';
import { resolveNextPreloadTrack, findExactAudiusFallback } from '@/engine/catalog/streamFallback';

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
});
