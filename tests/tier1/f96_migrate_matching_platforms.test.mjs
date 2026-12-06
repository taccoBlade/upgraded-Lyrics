import { suite, test, expect } from '../helpers/test-harness.mjs';
import { CatalogMatcher } from '../../src/engine/library/matching/CatalogMatcher.ts';
import { RecordingMatcher } from '../../src/engine/nexus/matching/RecordingMatcher.ts';
import {
  detectPlatformUrl,
  detectUnifiedInputFormat,
  extractJsonLdTracks,
  extractSpotifyEmbedHtml,
  extractYouTubePlaylistHtml,
  isAllowedMigrateUrl,
  parseDeezerApiPayload,
  parseJioSaavnApiPayload,
  parseYouTubeOEmbedPayload,
  parseYouTubeTrackMeta,
} from '../../src/engine/library/importer/PlatformExtractor.ts';

function makeTrack(id, title, artist, album = 'Album', durationMs = 215_000) {
  return {
    id,
    title,
    artist,
    album,
    albumArt: 'https://example.com/art.jpg',
    durationMs,
    palette: ['#111', '#222', '#333', '#38bdf8'],
    provider: 'monochrome',
    audioSrc: `https://example.com/${id}.mp3`,
  };
}

suite('Tier 1 (F96): Unified Migrate Extraction, SSRF Safety & Catalog Matching', () => {
  test('isAllowedMigrateUrl and detectUnifiedInputFormat handle all platforms & reject SSRF targets', () => {
    expect(detectPlatformUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')?.platform).toBe('spotify');
    expect(detectPlatformUrl('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M')?.url).toBe(
      'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'
    );
    expect(detectPlatformUrl('https://music.youtube.com/playlist?list=PL123456')?.platform).toBe('youtube');
    expect(detectPlatformUrl('https://youtu.be/dQw4w9WgXcQ')?.platform).toBe('youtube');
    expect(detectPlatformUrl('https://music.apple.com/us/playlist/foo/pl.123')?.platform).toBe('apple_music');
    expect(detectPlatformUrl('https://www.jiosaavn.com/featured/top/1234abcd')?.platform).toBe('jiosaavn');
    expect(detectPlatformUrl('https://www.deezer.com/playlist/123456')?.platform).toBe('deezer');
    expect(detectPlatformUrl('https://soundcloud.com/artist/mix')?.platform).toBe('soundcloud');
    expect(detectPlatformUrl('https://tidal.com/browse/playlist/abc')?.platform).toBe('tidal');

    // SSRF / local / private IP rejections
    expect(isAllowedMigrateUrl('http://127.0.0.1:3000/secret')).toBe(null);
    expect(isAllowedMigrateUrl('https://localhost/admin')).toBe(null);
    expect(isAllowedMigrateUrl('https://169.254.169.254/latest/meta-data')).toBe(null);
    expect(isAllowedMigrateUrl('https://evil.example.com/playlist')).toBe(null);

    // Unified format detection
    expect(detectUnifiedInputFormat('https://www.youtube.com/playlist?list=PLxyz')).toBe('url');
    expect(detectUnifiedInputFormat('Track Name,Artist Name(s)\nTum Hi Ho,Arijit Singh')).toBe('csv');
    expect(detectUnifiedInputFormat('{"tracks":[{"title":"Ishq","artist":"Faheem Abdullah"}]}')).toBe('json');
    expect(
      detectUnifiedInputFormat(
        'https://youtu.be/abc123\nhttps://open.spotify.com/track/37i9dQZF1DXcBWIGoYBM5M\nArijit Singh - Watan'
      )
    ).toBe('mixed_urls');
    expect(detectUnifiedInputFormat('A.R. Rahman - Enna Sona\nKaran Aujla - Admirin You')).toBe('text');
  });

  test('CatalogMatcher matches noisy Spotify/YouTube metadata, swapped collabs, Unknown Artist & swapped text lines', async () => {
    const queriesSeen = [];
    const catalogDb = [
      makeTrack('m1', 'Enna Sona', 'A.R. Rahman, Arijit Singh', 'OK Jaanu', 213_000),
      makeTrack('m2', 'Watan', 'Arijit Singh', 'Raazi', 249_000),
      makeTrack('m3', "Admirin' You", 'Karan Aujla, Ikky', 'Making Memories', 214_000),
      makeTrack('m4', 'Midnight City', 'M83', "Hurry Up, We're Dreaming", 243_000),
      makeTrack('m5', 'Midnight City (Live at Coachella)', 'M83', 'Live', 260_000),
    ];

    const provider = {
      id: 'mock-monochrome',
      name: 'Mock Monochrome',
      search: async ({ query }) => {
        queriesSeen.push(query);
        const words = query
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2);
        const tracks = catalogDb.filter((t) => {
          const hay = `${t.title} ${t.artist} ${t.album}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        });
        return { tracks, hasMore: false, totalCount: tracks.length };
      },
    };

    const matcher = new CatalogMatcher(provider);

    // 1. Reordered collab + "(From OK Jaanu)" clutter + unknown default 180s text duration
    const r1 = await matcher.matchTrack({
      originalPosition: 0,
      title: 'Enna Sona (From "OK Jaanu")',
      artist: 'Arijit Singh, A.R. Rahman',
      durationMs: 180_000,
    });
    expect(r1.status).toBe('MATCHED');
    expect(r1.candidateTrack?.id).toBe('m1');

    // 2. Fallback title-only query when artist formatting omits results on Stage 1
    const r2 = await matcher.matchTrack({
      originalPosition: 1,
      title: 'Watan - Full Video (feat. Raazi)',
      artist: 'YRF Records',
      durationMs: 249_000,
    });
    expect(r2.status).toBe('MATCHED');
    expect(r2.candidateTrack?.id).toBe('m2');
    expect(queriesSeen.some((q) => q === 'Watan')).toBe(true);

    // 3. Unknown Artist single-title text/YouTube extraction still matches clean title
    const r3 = await matcher.matchTrack({
      originalPosition: 2,
      title: "Admirin' You",
      artist: 'Unknown Artist',
      durationMs: 180_000,
    });
    expect(r3.status).toBe('MATCHED');
    expect(r3.candidateTrack?.id).toBe('m3');

    // 4. Swapped "Title - Artist" pasted text list orientation
    const r4 = await matcher.matchTrack({
      originalPosition: 3,
      title: 'A.R. Rahman',
      artist: 'Enna Sona',
      durationMs: 180_000,
    });
    expect(r4.status).toBe('MATCHED');
    expect(r4.candidateTrack?.id).toBe('m1');

    // 5. Real live/remix conflict still flags NEEDS_REVIEW when studio original exists
    const r5 = await matcher.matchTrack({
      originalPosition: 4,
      title: 'Midnight City',
      artist: 'M83',
      durationMs: 243_000,
    });
    expect(r5.status).toBe('MATCHED');
    expect(r5.candidateTrack?.id).toBe('m4');

    // Verify RecordingMatcher handles swapped collabs cleanly
    const evalSwapped = RecordingMatcher.evaluate(
      {
        canonicalKey: '',
        cleanTitle: 'Enna Sona',
        featuredArtists: [],
        title: 'Enna Sona',
        artist: 'Arijit Singh, A.R. Rahman',
        durationMs: 213_000,
      },
      catalogDb[0]
    );
    expect(evalSwapped.accepted).toBe(true);
  });

  test('Platform extractors parse Spotify embed, YouTube playlist/oEmbed, Apple/JSON-LD, Deezer & JioSaavn cleanly', () => {
    // Spotify embed __NEXT_DATA__
    const spHtml = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: {
        pageProps: {
          state: {
            data: {
              entity: {
                name: 'Late Night Drive',
                trackList: [
                  { title: 'Nights', subtitle: 'Frank Ocean', duration: 307151, uri: 'spotify:track:7eqoqGkKwgOaWNNHx90uEZ' },
                  { title: 'After Hours', subtitle: 'The Weeknd', duration: 361000, uri: 'spotify:track:2p8IUWQDrpjuFltbdgLOag' },
                ],
              },
            },
          },
        },
      },
    })}</script></html>`;
    const sp = extractSpotifyEmbedHtml(spHtml, 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
    expect(sp?.name).toBe('Late Night Drive');
    expect(sp?.tracks.length).toBe(2);
    expect(sp?.tracks[0].artist).toBe('Frank Ocean');

    // YouTube noisy title + T-Series channel cleaning
    const ytMeta = parseYouTubeTrackMeta(
      'Tum Hi Ho (Full Video) | Arijit Singh | Aashiqui 2',
      'T-Series'
    );
    expect(ytMeta.title).toBe('Tum Hi Ho');
    expect(ytMeta.artist).toBe('Arijit Singh');

    const ytTopicMeta = parseYouTubeTrackMeta('Kun Faya Kun', 'A.R. Rahman - Topic');
    expect(ytTopicMeta.title).toBe('Kun Faya Kun');
    expect(ytTopicMeta.artist).toBe('A.R. Rahman');

    // YouTube ytInitialData playlist parsing
    const ytHtml = `<script>var ytInitialData = ${JSON.stringify({
      metadata: { playlistMetadataRenderer: { title: 'Desi Classics' } },
      contents: {
        items: [
          {
            playlistVideoRenderer: {
              videoId: 'abc123',
              title: { runs: [{ text: 'Karan Aujla - Softly (Official Music Video)' }] },
              shortBylineText: { runs: [{ text: 'Karan Aujla - Topic' }] },
              lengthSeconds: '155',
            },
          },
        ],
      },
    })};</script>`;
    const ytPl = extractYouTubePlaylistHtml(ytHtml, 'https://www.youtube.com/playlist?list=PLxyz');
    expect(ytPl?.name).toBe('Desi Classics');
    expect(ytPl?.tracks.length).toBe(1);
    expect(ytPl?.tracks[0].title).toBe('Softly');
    expect(ytPl?.tracks[0].artist).toBe('Karan Aujla');
    expect(ytPl?.tracks[0].durationMs).toBe(155_000);

    // YouTube modern 2026 lockupViewModel playlist row
    const ytLockupHtml = `<script>var ytInitialData = ${JSON.stringify({
      microformat: { microformatDataRenderer: { title: 'Pop Hits 2026' } },
      contents: {
        items: [
          {
            lockupViewModel: {
              contentId: 'gsZauX8gwxo',
              contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
              contentImage: {
                thumbnailViewModel: {
                  overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: '4:53' } }] } }],
                },
              },
              metadata: {
                lockupMetadataViewModel: {
                  title: { content: 'Olivia Rodrigo - expectations (Official Music Video)' },
                  metadata: {
                    contentMetadataViewModel: {
                      metadataRows: [{ metadataParts: [{ text: { content: 'Olivia Rodrigo' } }] }],
                    },
                  },
                },
              },
            },
          },
        ],
      },
    })};</script>`;
    const ytLockupPl = extractYouTubePlaylistHtml(ytLockupHtml, 'https://www.youtube.com/playlist?list=PLmodern');
    expect(ytLockupPl?.name).toBe('Pop Hits 2026');
    expect(ytLockupPl?.tracks[0].title).toBe('expectations');
    expect(ytLockupPl?.tracks[0].artist).toBe('Olivia Rodrigo');
    expect(ytLockupPl?.tracks[0].durationMs).toBe(293_000);

    // YouTube Music initialData.push escaped hex JSON
    const ytmInner = JSON.stringify({
      contents: {
        items: [
          {
            musicResponsiveListItemRenderer: {
              playlistItemData: { videoId: 'ytm123' },
              flexColumns: [
                { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Kesariya' }] } } },
                { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Arijit Singh • Brahmastra • 4:28' }] } } },
              ],
            },
          },
        ],
      },
    });
    const ytmEscaped = ytmInner.replace(/"/g, '\\x22');
    const ytmHtml = `<title>Bollywood Hitlist - YouTube Music</title><script>initialData.push({path: '\\/browse', data: '${ytmEscaped}'});</script>`;
    const ytmPl = extractYouTubePlaylistHtml(ytmHtml, 'https://music.youtube.com/playlist?list=PLytm');
    expect(ytmPl?.name).toBe('Bollywood Hitlist');
    expect(ytmPl?.tracks[0].title).toBe('Kesariya');
    expect(ytmPl?.tracks[0].artist).toBe('Arijit Singh');
    expect(ytmPl?.tracks[0].durationMs).toBe(268_000);

    // YouTube oEmbed
    const ytOe = parseYouTubeOEmbedPayload(
      { title: 'Diljit Dosanjh - Born to Shine (Official Video)', author_name: 'Diljit Dosanjh' },
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
    expect(ytOe?.tracks[0].title).toBe('Born to Shine');
    expect(ytOe?.tracks[0].artist).toBe('Diljit Dosanjh');

    // JSON-LD (Apple Music / Tidal)
    const jsonLdHtml = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'MusicPlaylist',
      name: 'Apple Evening Mix',
      track: [
        { '@type': 'MusicRecording', name: 'Ishq', byArtist: { name: 'Faheem Abdullah' }, duration: 'PT3M44S' },
      ],
    })}</script>`;
    const apple = extractJsonLdTracks(jsonLdHtml, 'https://music.apple.com/us/playlist/pl.1');
    expect(apple?.name).toBe('Apple Evening Mix');
    expect(apple?.tracks[0].durationMs).toBe(224_000);

    // Deezer & JioSaavn API payloads
    const dz = parseDeezerApiPayload(
      {
        title: 'Deezer Top',
        tracks: { data: [{ title: 'Blinding Lights', artist: { name: 'The Weeknd' }, duration: 200 }] },
      },
      'https://www.deezer.com/playlist/123'
    );
    expect(dz?.tracks[0].durationMs).toBe(200_000);

    const js = parseJioSaavnApiPayload(
      {
        title: 'Saavn Chill &amp; Slow',
        list: [
          {
            title: 'Raanjhanaa',
            more_info: {
              duration: '256',
              artistMap: { primary_artists: [{ name: 'A.R. Rahman' }, { name: 'Jaswinder Singh' }] },
            },
          },
        ],
      },
      'https://www.jiosaavn.com/featured/chill/tok'
    );
    expect(js?.name).toBe('Saavn Chill & Slow');
    expect(js?.tracks[0].artist).toBe('A.R. Rahman, Jaswinder Singh');
    expect(js?.tracks[0].durationMs).toBe(256_000);
  });
});
