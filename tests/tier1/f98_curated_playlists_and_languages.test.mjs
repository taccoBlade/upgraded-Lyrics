import fs from 'node:fs';
import path from 'node:path';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import { parseMusicPage } from '@/lib/youtubeMusicServer';
import {
  curatedSections,
  curatedHomeConfig,
  findCuratedSection,
  getCuratedPlaylistPage,
  getCuratedPlaylistTracks,
  extendShelfPlaylist,
  seasonalHolidaySection,
} from '@/lib/curatedCatalog';

const SPAM_PATTERN = /\b(mashup|megamix|nonstop|mixtape|karaoke|fanmade|fan-made|hour loop|1 hour|slowed|workout music playlist|exercise music playlist)\b/i;

suite('Tier 1 - F98: Playlist Parsing, Blended Curations & Language Separation', () => {
  test('parseMusicPage extracts VL playlists from row.navigationEndpoint.browseEndpoint.browseId', () => {
    const sample = {
      contents: {
        tabbedSearchResultsRenderer: {
          tabs: [{
            tabRenderer: {
              content: {
                sectionListRenderer: {
                  contents: [{
                    musicShelfRenderer: {
                      contents: [
                        {
                          musicResponsiveListItemRenderer: {
                            navigationEndpoint: { browseEndpoint: { browseId: 'VLRDCLAK5uy_mcd5hbKGTuwPRREfC4-0foufnfjx90hrg' } },
                            thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://lh3.googleusercontent.com/hiit=w544-h544' }] } } },
                            flexColumns: [
                              { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'HIIT Workout' }] } } },
                              { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'YouTube Music' }, { text: ' • ' }, { text: '50 songs' }] } } },
                            ],
                          },
                        },
                        {
                          musicResponsiveListItemRenderer: {
                            navigationEndpoint: { browseEndpoint: { browseId: 'VLPLspam123' } },
                            flexColumns: [
                              { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Nonstop Gym Mashup 1 Hour' }] } } },
                              { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Spammer' }] } } },
                            ],
                          },
                        },
                      ],
                    },
                  }],
                },
              },
            },
          }],
        },
      },
    };

    const parsed = parseMusicPage(sample);
    expect(parsed.albums).toHaveLength(1);
    expect(parsed.albums[0].id).toBe('VLRDCLAK5uy_mcd5hbKGTuwPRREfC4-0foufnfjx90hrg');
    expect(parsed.albums[0].title).toBe('HIIT Workout');
    expect(parsed.albums[0].releaseType).toBe('PLAYLIST');
    expect(parsed.albums[0].artwork).toBe('https://lh3.googleusercontent.com/hiit=w544-h544');
  });

  test('parseMusicPage extracts tracks and continuation token from onResponseReceivedActions', () => {
    const sample = {
      onResponseReceivedActions: [{
        appendContinuationItemsAction: {
          continuationItems: [
            {
              musicResponsiveListItemRenderer: {
                playlistItemData: { videoId: 'Pi3_Zs-oRUo' },
                thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://yt3.googleusercontent.com/art=w544-h544' }] } } },
                flexColumns: [
                  {
                    musicResponsiveListItemFlexColumnRenderer: {
                      text: { runs: [{ text: 'Till I Collapse', navigationEndpoint: { watchEndpoint: { videoId: 'Pi3_Zs-oRUo' } } }] },
                    },
                  },
                  {
                    musicResponsiveListItemFlexColumnRenderer: {
                      text: { runs: [{ text: 'Eminem', navigationEndpoint: { browseEndpoint: { browseId: 'UCedv' } } }] },
                    },
                  },
                ],
                fixedColumns: [
                  { musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: '4:58' }] } } },
                ],
              },
            },
            {
              continuationItemRenderer: {
                continuationEndpoint: { continuationCommand: { token: 'next-page-token-2' } },
              },
            },
          ],
        },
      }],
    };

    const parsed = parseMusicPage(sample);
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0].id).toBe('ytmusic:Pi3_Zs-oRUo');
    expect(parsed.tracks[0].title).toBe('Till I Collapse');
    expect(parsed.tracks[0].durationMs).toBe(298000);
    expect(parsed.continuation).toBe('next-page-token-2');
  });

  test('English and Hindi catalogs have strictly isolated playlist IDs with zero overlap', () => {
    const enIds = new Set([
      curatedHomeConfig.English.trending.browseId,
      ...curatedHomeConfig.English.playlists.flatMap(s => s.items.map(p => p.id)),
      ...curatedSections.English.flatMap(s => [s.tracksBrowseId, ...s.playlists.map(p => p.id)]),
    ]);
    const hiIds = new Set([
      curatedHomeConfig.Hindi.trending.browseId,
      ...curatedHomeConfig.Hindi.playlists.flatMap(s => s.items.map(p => p.id)),
      ...curatedSections.Hindi.flatMap(s => [s.tracksBrowseId, ...s.playlists.map(p => p.id)]),
    ]);

    const overlap = [...enIds].filter(id => hiIds.has(id));
    expect(overlap).toEqual([]);
  });

  test('Sections match their genres cleanly with no cross-section misassignments or duplicates', () => {
    for (const region of ['English', 'Hindi']) {
      for (const shelf of curatedHomeConfig[region].playlists) {
        const ids = shelf.items.map(p => p.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
      for (const sec of curatedSections[region]) {
        const ids = sec.playlists.map(p => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.length).toBeLessThanOrEqual(12);
        if (sec.curatedId) expect(ids).toContain(sec.curatedId);
      }
    }

    expect(findCuratedSection('English', 'gym')?.playlists.some(p => p.id === 'VLRDCLAK5uy_mkE6r615BalCSEv66e0vFgWKbTe8nbq00')).toBe(false);
    expect(findCuratedSection('English', 'gym')?.playlists.some(p => p.id === 'VLRDCLAK5uy_ny800pDYXFLBKqgRJqVCNI5-Qi8GWNvsc')).toBe(true);
    expect(findCuratedSection('English', 'mood')?.playlists.some(p => p.id === 'VLRDCLAK5uy_mkEwQuegHYB8_aAzBO8Q__6gGoaFblISw')).toBe(false);
    expect(findCuratedSection('English', 'mood')?.playlists.some(p => p.id === 'VLRDCLAK5uy_lOprH1vCx0efMJQDYichTFzifw_BkJgbg')).toBe(true);
    expect(findCuratedSection('English', 'lofi')?.playlists.some(p => p.id === 'VLRDCLAK5uy_knjrVYb4hqW1NRO4fhZbXmJtMmp5IPcTs')).toBe(true);
    expect(findCuratedSection('English', 'rock')?.curatedId).toBe('reddit:en-rock');
    expect(findCuratedSection('English', 'rock')?.playlists.some(p => p.id === 'reddit:en-gym-lift')).toBe(false);
    expect(findCuratedSection('English', 'acoustic')?.curatedId).toBe('reddit:en-acoustic');
    expect(findCuratedSection('English', 'acoustic')?.playlists.some(p => p.id === 'reddit:en-indie')).toBe(false);
    expect(findCuratedSection('English', 'acoustic')?.playlists.some(p => p.id === 'VLRDCLAK5uy_kd0s9Uk9uvNw1RUkbK82DGdRvq5Y1dQKg')).toBe(false);
    expect(findCuratedSection('English', 'acoustic')?.playlists.some(p => p.id === 'VLRDCLAK5uy_m6XXtQxtjnB5lr_FhgBANwp7mHKY5Yoik')).toBe(true);
    expect(findCuratedSection('English', 'electronic')?.curatedId).toBe('reddit:en-electronic');
    expect(findCuratedSection('English', 'electronic')?.playlists.some(p => p.id === 'VLRDCLAK5uy_n3hik1j1i-ShX3hNloQZk3OEgXHiZgif0')).toBe(false);
    expect(findCuratedSection('English', 'electronic')?.playlists.some(p => p.id === 'VLRDCLAK5uy_mGt2vOEjyX4yUCxY4OrzVzZLR8nPXGPgE')).toBe(true);
    expect(findCuratedSection('English', 'focus')?.curatedId).toBe('reddit:en-focus');
    expect(findCuratedSection('English', 'focus')?.playlists.some(p => p.id === 'reddit:en-lofi-focus')).toBe(false);
    expect(findCuratedSection('English', 'new-releases')?.curatedId).toBe(undefined);
    expect(findCuratedSection('Hindi', 'punjabi')?.curatedId).toBe('reddit:hi-punjabi');
    expect(findCuratedSection('Hindi', 'punjabi')?.playlists.some(p => p.id === 'reddit:hi-gym-dhh')).toBe(false);
    expect(findCuratedSection('Hindi', 'indie')?.curatedId).toBe('reddit:hi-indie');
    expect(findCuratedSection('Hindi', 'indie')?.playlists.some(p => p.id === 'reddit:hi-lofi')).toBe(false);
    expect(findCuratedSection('Hindi', 'focus')?.playlists.some(p => p.id === 'VLRDCLAK5uy_m7I7OhxMQp4dAK2AKvrEoiNmrIDnAX5Z8')).toBe(false);
    expect(findCuratedSection('Hindi', 'focus')?.playlists.some(p => p.id === 'VLRDCLAK5uy_mc1jNuKp60oF9MzBrefMkhLFHTguAkIp0')).toBe(false);
    expect(findCuratedSection('Hindi', 'focus')?.playlists.some(p => p.id === 'VLRDCLAK5uy_lyuGyT2hcVaZaLltpUTw-2zy-9Jz0nTlY')).toBe(true);
    expect(findCuratedSection('Hindi', 'focus')?.playlists.some(p => p.id === 'VLRDCLAK5uy_kfuA1TrZSb-uVCzECSyM99dw_z-OH6Nrs')).toBe(true);
    expect(findCuratedSection('Hindi', 'rock')?.tracksBrowseId).toBe('VLRDCLAK5uy_ngT3H4Vu-YMwwjFPt6Ocr3n7j2l-cUAeQ');
    expect(findCuratedSection('Hindi', 'rock')?.playlists.some(p => p.id.startsWith('VLPL'))).toBe(false);
    expect(findCuratedSection('Hindi', 'rock')?.playlists.some(p => p.id === 'VLRDCLAK5uy_kb529kvbafu1duhNA6GIDTAGcVeJo6Vqk')).toBe(false);
    expect(findCuratedSection('Hindi', 'gym')?.tracksBrowseId).toBe('VLRDCLAK5uy_nJIH9Mrb-eRty60BaNZKiXq3VzldvD5ww');
    expect(findCuratedSection('Hindi', 'gym')?.playlists.some(p => p.id === 'VLPLBWZKm-dhAC7ZZ0EI-XWhwQNsvKi06hDw')).toBe(false);
    expect(curatedHomeConfig.Hindi.playlists.flatMap(s => s.items).some(p => p.id === 'VLPLBWZKm-dhAC7ZZ0EI-XWhwQNsvKi06hDw')).toBe(false);
    expect(findCuratedSection('Hindi', 'sleep')?.curatedId).toBe('reddit:hi-ghazal');
    expect(findCuratedSection('Hindi', 'bollywood')?.curatedId).toBe('reddit:hi-bollywood');
  });

  test('Gym & Workout and genre sections stay language-isolated with relevant songs', () => {
    const enGym = findCuratedSection('English', 'gym');
    const hiGym = findCuratedSection('Hindi', 'gym');
    expect(enGym?.title).toBe('Gym & Workout');
    expect(hiGym?.title).toBe('Gym & Workout');

    const enTitles = enGym.playlists.map(p => p.title);
    const hiTitles = hiGym.playlists.map(p => p.title);
    expect(enTitles).toContain('PR & Heavy Lifting');
    expect(enTitles).toContain('Gym & Pump Anthems');
    expect(hiTitles).toContain('Desi Gym & PR Anthems');
    expect(hiTitles).toContain('Desi Iron & Hustle');

    const enSongs = getCuratedPlaylistTracks('reddit:en-gym-lift').map(t => t.title);
    const hiSongs = getCuratedPlaylistTracks('reddit:hi-gym-bollywood').map(t => t.title);
    expect(enSongs.some(t => /Till I Collapse/i.test(t))).toBe(true);
    expect(enSongs.some(t => /Duality/i.test(t))).toBe(true);
    expect(hiSongs.some(t => /Zinda/i.test(t))).toBe(true);
    expect(hiSongs.some(t => /Bhaag Milkha Bhaag/i.test(t))).toBe(true);
    expect(hiSongs.some(t => /DHAN TE NAN/i.test(t))).toBe(true);
    expect(hiSongs.some(t => /Till I Collapse|HUMBLE|Lose Yourself/i.test(t))).toBe(false);
    expect(enSongs.some(t => /Zinda|Sultan|Malhari|Brothers Anthem/i.test(t))).toBe(false);

    const dhhGymSongs = getCuratedPlaylistTracks('reddit:hi-gym-dhh').map(t => t.title);
    expect(dhhGymSongs.some(t => /Softly|Brown Munde|295|So High/i.test(t))).toBe(false);
    expect(dhhGymSongs.some(t => /Saza-E-Maut|Sher Aaya Sher|11K|Apna Time Aayega|Luka Chippi/i.test(t))).toBe(true);

    const hiRockSongs = getCuratedPlaylistTracks('reddit:hi-rock-sufi').map(t => t.title);
    expect(hiRockSongs.some(t => /EMOSANAL ATTYACHAAR|Channa Mereya|Khuda Jaane|Zara Sa/i.test(t))).toBe(false);
    expect(hiRockSongs.some(t => /Bulla Ki Jana|ROCK ON|Alvida|Allah Ke Bande|O Re Piya/i.test(t))).toBe(true);

    const hiLofiSongs = getCuratedPlaylistTracks('reddit:hi-lofi').map(t => t.title);
    expect(hiLofiSongs.some(t => /Heeriye/i.test(t))).toBe(false);
    expect(hiLofiSongs.some(t => /Phir Le Aya Dil/i.test(t))).toBe(true);

    const enSleepSongs = getCuratedPlaylistTracks('reddit:en-sleep').map(t => t.title);
    expect(enSleepSongs.some(t => /My Love Mine All Mine/i.test(t))).toBe(false);
    expect(enSleepSongs.some(t => /GREEN/i.test(t))).toBe(true);

    const enFocusArtists = getCuratedPlaylistTracks('reddit:en-focus').map(t => t.artist);
    expect(enFocusArtists.some(a => /Nujabes/i.test(a))).toBe(false);
    expect(enFocusArtists.some(a => /Tycho|Jon Hopkins|Kiasmos/i.test(a))).toBe(true);

    const enLofiArtists = getCuratedPlaylistTracks('reddit:en-lofi-focus').map(t => t.artist);
    expect(enLofiArtists.some(a => /Einaudi|Hans Zimmer|Erik Satie|Debussy/i.test(a))).toBe(false);
    expect(enLofiArtists.some(a => /J Dilla|Kupla|Idealism|Jinsang/i.test(a))).toBe(true);

    const enIndieIds = getCuratedPlaylistTracks('reddit:en-indie').map(t => t.id);
    expect(enIndieIds).not.toContain('ytmusic:K8v_DaCcORQ');
    expect(enIndieIds).toContain('ytmusic:88XhEqgmRhM');

    const hiThrowbackSongs = getCuratedPlaylistTracks('reddit:hi-throwbacks').map(t => t.title);
    expect(hiThrowbackSongs.some(t => /Chand Sifarish/i.test(t))).toBe(true);

    const rockArtists = getCuratedPlaylistTracks('reddit:en-rock').map(t => t.artist);
    expect(rockArtists.some(a => /Queen|Nirvana|Foo Fighters/i.test(a))).toBe(true);
    expect(rockArtists.some(a => /Eminem|Kanye/i.test(a))).toBe(false);

    const punjabiArtists = getCuratedPlaylistTracks('reddit:hi-punjabi').map(t => t.artist);
    expect(punjabiArtists.some(a => /Karan Aujla|Sidhu Moose Wala|Diljit/i.test(a))).toBe(true);
    expect(punjabiArtists.some(a => /DIVINE|Seedhe Maut|KR\$NA/i.test(a))).toBe(false);

    const indieArtists = getCuratedPlaylistTracks('reddit:hi-indie').map(t => t.artist);
    expect(indieArtists.some(a => /Prateek Kuhad|Anuv Jain|The Local Train/i.test(a))).toBe(true);
  });

  test('All curated playlists resolve cleanly with >=50 tracks, official/high-res art, blended shelves, and zero Reddit branding', () => {
    const allPlaylistCards = [
      ...curatedHomeConfig.English.playlists.flatMap(s => s.items),
      ...curatedHomeConfig.Hindi.playlists.flatMap(s => s.items),
      ...curatedSections.English.flatMap(s => s.playlists),
      ...curatedSections.Hindi.flatMap(s => s.playlists),
    ];

    for (const shelf of [...curatedHomeConfig.English.playlists, ...curatedHomeConfig.Hindi.playlists]) {
      expect(/reddit|^r\//i.test(shelf.title)).toBe(false);
    }

    const seenRedditIds = new Set();
    const redditCovers = new Set();
    for (const card of allPlaylistCards) {
      expect(/reddit|\br\/[a-z]/i.test(`${card.title} ${card.artist}`)).toBe(false);
      expect(card.id.startsWith('VLPL')).toBe(false);
      expect(card.artwork.startsWith('https://')).toBe(true);
      expect(card.artwork.includes('=w120-h120')).toBe(false);
      expect(card.artwork.includes('hq720.jpg')).toBe(false);
      expect(card.artwork.includes('hqdefault.jpg')).toBe(false);
      expect(SPAM_PATTERN.test(card.title)).toBe(false);

      if (card.id.startsWith('reddit:') && !seenRedditIds.has(card.id)) {
        seenRedditIds.add(card.id);
        expect(redditCovers.has(card.artwork)).toBe(false);
        redditCovers.add(card.artwork);
        const page = getCuratedPlaylistPage(card.id);
        expect(page).toBeTruthy();
        expect(page.tracks.length).toBeGreaterThanOrEqual(50);
        const countMatch = card.artist.match(/(\d+)\s+songs/);
        expect(countMatch ? Number(countMatch[1]) : -1).toBe(page.tracks.length);
        const trackIds = new Set();
        for (const t of page.tracks) {
          expect(trackIds.has(t.id)).toBe(false);
          trackIds.add(t.id);
          expect(t.id).toMatch(/^ytmusic:[\w-]{11}$/);
          expect(t.artist.length).toBeGreaterThan(0);
          expect(t.album.length).toBeGreaterThan(0);
          expect(t.albumArt.startsWith('https://')).toBe(true);
          expect(/mzstatic\.com|saavncdn\.com|=w544-h544/.test(t.albumArt)).toBe(true);
          expect(t.albumArt.includes('=w120-h120')).toBe(false);
          expect(t.albumArt.includes('hqdefault.jpg')).toBe(false);
          expect(t.albumArt.includes('i.ytimg.com')).toBe(false);
          expect(t.durationMs).toBeGreaterThan(0);
          expect(t.durationMs).toBeLessThanOrEqual(8 * 60_000);
          expect(SPAM_PATTERN.test(t.title)).toBe(false);
        }
      }
    }
    expect(seenRedditIds.size).toBeGreaterThanOrEqual(35);
    expect(getCuratedPlaylistPage('reddit:does-not-exist')).toBe(null);
    expect(getCuratedPlaylistPage('VLRDCLAK5uy_anything')).toBe(null);
  });

  test('Every featured provider shelf can extend a short playlist while preserving the original entries', () => {
    const shelves = [...curatedSections.English, ...curatedSections.Hindi, seasonalHolidaySection];
    const cards = [...shelves.flatMap(s => s.playlists),
      ...Object.values(curatedHomeConfig).flatMap(region => region.playlists.flatMap(s => s.items))];
    const sample = getCuratedPlaylistTracks('reddit:hi-punjabi').slice(0, 10);
    for (const id of new Set(cards.map(p => p.id).filter(id => id.startsWith('VL')))) {
      const full = extendShelfPlaylist(id, sample);
      expect(new Set(full.map(t => t.id)).size).toBeGreaterThanOrEqual(50);
      expect(full.slice(0, sample.length)).toEqual(sample);
      expect(extendShelfPlaylist(id, [])).toEqual([]);
    }
    expect(extendShelfPlaylist('personal', sample)).toBe(sample);
    expect(sample.length).toBe(10);
  });

  test('Region switching preserves shared sections and clears region-exclusive sections safely', () => {
    expect(findCuratedSection('Hindi', 'gym')?.id).toBe('gym');
    expect(findCuratedSection('Hindi', 'hip-hop')?.title).toBe('Desi Hip-Hop');
    expect(findCuratedSection('English', 'hip-hop')?.title).toBe('Hip-hop');
    expect(findCuratedSection('Hindi', 'jazz')).toBe(null);
    expect(findCuratedSection('English', 'bollywood')).toBe(null);
  });

  test('MusicTrialCatalog.tsx binds language switcher, live-first trending, and safe pagination', () => {
    const uiSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/catalog/MusicTrialCatalog.tsx'),
      'utf-8',
    );
    expect(uiSource).toContain('selectRegion');
    expect(uiSource).toContain('curatedHomeConfig');
    expect(uiSource).toContain('getCuratedPlaylistPage');
    expect(uiSource).toContain('{!searching && !collection && category && languageSwitch}');
    expect(uiSource).toContain('mergeTracks(result.tracks, curatedTracks)');
    expect(uiSource).toContain('moreController');
    expect(uiSource).toContain('searching && !collection ? mergeAlbums(current.albums, next.albums) : current.albums');
    expect(uiSource.includes('workout fitness music playlist')).toBe(false);
    expect(uiSource.includes('top english songs')).toBe(false);
    expect(/reddit/i.test(uiSource)).toBe(false);
    expect(uiSource).toContain('Add to Library');
    expect(uiSource).toContain('Play playlist');
    expect(uiSource).toContain('Play all');
    expect(uiSource).toContain('saveCollectionToLibrary');

    const rowSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/catalog/TrackRow.tsx'),
      'utf-8',
    );
    expect(rowSource).toContain('title="Play song"');
    expect(rowSource).toContain("'Add to Library'");
  });
});
