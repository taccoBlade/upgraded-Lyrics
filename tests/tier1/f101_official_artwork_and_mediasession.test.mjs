import { AndroidLock } from '@/lib/androidLock';
import fs from 'node:fs';
import path from 'node:path';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  fetchOfficialCoverArt,
  enrichTracksWithOfficialArtwork,
  isOfficialCoverUrl,
} from '@/lib/officialArtwork';
import { MediaSessionManager } from '@/engine/playback/MediaSessionManager';

suite('Tier 1 - F101: Official Song Cover Artwork & Brave Lock-Screen MediaSession', () => {
  test('Android retries a transient pause once in either screen-off event order', () => {
    for (const first of [true, false]) {
      const lock = new AndroidLock();
      let retries = 0, pauses = 0;
      const pause = () => lock.pause(() => true, () => retries++, () => pauses++);
      if (first) lock.screenOff();
      pause();
      lock.screenOff();
      expect(retries).toBe(1);
      expect(pauses).toBe(0);
      pause();
      expect(pauses).toBe(1);
      lock.reset();
    }
  });

  test('Android respects explicit pause, timer expiry and deck changes during lock', () => {
    const lock = new AndroidLock();
    let current = true, changes = 0;
    lock.pause(() => current, () => changes++, () => changes++);
    current = false;
    lock.screenOff();
    expect(changes).toBe(0);
    lock.reset();
    lock.pause(() => true, () => changes++, () => changes++);
    lock.reset();
    lock.screenOff();
    expect(changes).toBe(0);
  });

  test('isOfficialCoverUrl distinguishes official CDN covers from YouTube thumbnails', () => {
    expect(isOfficialCoverUrl('https://is1-ssl.mzstatic.com/image/thumb/Music/600x600bb.jpg')).toBe(true);
    expect(isOfficialCoverUrl('https://c.saavncdn.com/123/Track-500x500.jpg')).toBe(true);
    expect(isOfficialCoverUrl('/api/vault/artwork/uuid-123')).toBe(true);
    expect(isOfficialCoverUrl('https://i.ytimg.com/vi/abc/hq720.jpg')).toBe(false);
    expect(isOfficialCoverUrl('https://lh3.googleusercontent.com/abc=w544-h544')).toBe(false);
  });

  test('fetchOfficialCoverArt resolves iTunes 600x600 art, handles label uploaders, and falls back to JioSaavn', async () => {
    const prevFetch = globalThis.fetch;
    let itunesHits = 0;
    try {
      globalThis.fetch = async (url) => {
        const s = String(url);
        if (s.includes('itunes.apple.com')) {
          itunesHits += 1;
          if (s.includes('Starboy')) {
            return new Response(JSON.stringify({
              results: [
                {
                  trackName: 'Starboy (Karaoke Version)',
                  artistName: 'Karaoke Star',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/karaoke/100x100bb.jpg',
                },
                {
                  trackName: 'Starboy',
                  artistName: 'The Weeknd',
                  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/official/100x100bb.jpg',
                },
              ],
            }), { status: 200 });
          }
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        if (s.includes('jiosaavn.com')) {
          return new Response(JSON.stringify({
            results: [
              {
                song: 'Naal Nachna',
                image: 'http://c.saavncdn.com/999/Naal-Nachna-150x150.jpg',
                primary_artists: 'Afsana Khan',
              },
            ],
          }), { status: 200 });
        }
        return new Response(null, { status: 404 });
      };

      const officialItunes = await fetchOfficialCoverArt(
        'Starboy (Official Video) [300M+ Views]',
        'The Weeknd'
      );
      expect(officialItunes).toBe('https://is1-ssl.mzstatic.com/image/thumb/official/600x600bb.jpg');

      const cachedHitsBefore = itunesHits;
      const cached = await fetchOfficialCoverArt('Starboy (Official Video)', 'The Weeknd');
      expect(cached).toBe(officialItunes);
      expect(itunesHits).toBe(cachedHitsBefore);

      // Label uploader ("T-Series") still resolves the exact official cover via JioSaavn fallback
      const labelTrack = await fetchOfficialCoverArt('Naal Nachna (Full Video)', 'T-Series');
      expect(labelTrack).toBe('https://c.saavncdn.com/999/Naal-Nachna-500x500.jpg');
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  test('enrichTracksWithOfficialArtwork upgrades YouTube covers without touching already official covers', async () => {
    const prevFetch = globalThis.fetch;
    try {
      globalThis.fetch = async (url) => {
        if (String(url).includes('itunes.apple.com')) {
          return new Response(JSON.stringify({
            results: [{
              trackName: 'Blinding Lights',
              artistName: 'The Weeknd',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/bl/100x100bb.jpg',
            }],
          }), { status: 200 });
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      };

      const input = [
        { title: 'Blinding Lights', artist: 'The Weeknd', albumArt: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/hq720.jpg' },
        { title: 'Existing Art', artist: 'Artist X', albumArt: 'https://is1-ssl.mzstatic.com/image/thumb/existing/600x600bb.jpg' },
      ];
      const enriched = await enrichTracksWithOfficialArtwork(input);
      expect(enriched[0].albumArt).toBe('https://is1-ssl.mzstatic.com/image/thumb/bl/600x600bb.jpg');
      expect(enriched[1].albumArt).toBe('https://is1-ssl.mzstatic.com/image/thumb/existing/600x600bb.jpg');
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  test('MediaSessionManager normalizes relative artwork URLs, skips SVG art, and infers accurate image MIME types', () => {
    const prevMetaCtor = globalThis.MediaMetadata;
    const prevNav = globalThis.navigator;
    const prevWin = globalThis.window;
    const mediaState = { metadata: null };

    class FakeMediaMetadata {
      constructor(init) {
        Object.assign(this, init);
      }
    }

    try {
      globalThis.MediaMetadata = FakeMediaMetadata;
      Object.defineProperty(globalThis, 'window', {
        value: { location: { origin: 'https://gatekeep.saumya.space' } },
        configurable: true,
      });
      Object.defineProperty(globalThis, 'navigator', {
        value: { mediaSession: mediaState },
        configurable: true,
      });

      const manager = new MediaSessionManager();
      manager.updateMetadata({
        title: 'Vault Track',
        artist: 'Owner',
        albumArt: '/api/vault/artwork/abc-123',
      });
      expect(mediaState.metadata.artwork.length).toBe(5);
      expect(mediaState.metadata.artwork[0].src).toBe('https://gatekeep.saumya.space/api/vault/artwork/abc-123');
      expect('type' in mediaState.metadata.artwork[0]).toBe(false);

      manager.updateMetadata({
        title: 'Demo SVG',
        artist: 'Artist',
        albumArt: '/demo/covers/neo-tokyo.svg',
      });
      expect(mediaState.metadata.artwork.length).toBe(0);

      manager.updateMetadata({
        title: 'PNG Cover',
        artist: 'Artist',
        albumArt: 'https://cdn.example.com/art.png',
      });
      expect(mediaState.metadata.artwork[0].type).toBe('image/png');
    } finally {
      globalThis.MediaMetadata = prevMetaCtor;
      Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
      if (prevWin === undefined) delete globalThis.window;
      else Object.defineProperty(globalThis, 'window', { value: prevWin, configurable: true });
    }
  });

  test('YouTubeMusicPlayer, MediaSessionSync, and LibraryView maintain lock-screen controls across yt-embed and personal tracks', () => {
    const root = process.cwd();
    const ytSrc = fs.readFileSync(path.join(root, 'src/components/player/YouTubeMusicPlayer.tsx'), 'utf8');
    const msSrc = fs.readFileSync(path.join(root, 'src/components/player/MediaSessionSync.tsx'), 'utf8');
    const libSrc = fs.readFileSync(path.join(root, 'src/components/library/LibraryView.tsx'), 'utf8');
    const storeSrc = fs.readFileSync(path.join(root, 'src/stores/usePlayerStore.ts'), 'utf8');

    expect(ytSrc.includes('inert')).toBe(false);
    expect(ytSrc).toContain('keepaliveAudioRef');
    expect(ytSrc).toContain("type: 'audio/wav'");
    expect(msSrc).toContain('visibilitychange');
    expect(msSrc).toContain('youtubeFallbackTrackId');
    expect(libSrc).toContain('playFromCollection');
    expect(storeSrc).toContain('triggerOfficialArtworkFetch');
  });
});
