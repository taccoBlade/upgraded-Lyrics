import { suite, test, expect } from '../helpers/test-harness.mjs';
import { SpotifyParser } from '@/engine/library/importer/SpotifyParser';
import { ExportifyCsvParser } from '@/engine/library/importer/ExportifyCsvParser';
import { TextTracklistParser } from '@/engine/library/importer/TextTracklistParser';
import { JsonPlaylistParser } from '@/engine/library/importer/JsonPlaylistParser';
import { CatalogMatcher } from '@/engine/library/matching/CatalogMatcher';

suite('Tier 1 (F77): MIGRATE Playlist Import & Local Library Matching Engine', () => {
  test('SpotifyParser extracts ID from public URLs, share URLs, and URIs', () => {
    const url1 = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=12345';
    expect(SpotifyParser.extractPlaylistId(url1)).toBe('37i9dQZF1DXcBWIGoYBM5M');

    const uri = 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M';
    expect(SpotifyParser.extractPlaylistId(uri)).toBe('37i9dQZF1DXcBWIGoYBM5M');

    const invalid = 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT';
    expect(SpotifyParser.extractPlaylistId(invalid)).toBe(null);
  });

  test('ExportifyCsvParser correctly parses standard Exportify CSV headers and tracks', () => {
    const sampleCsv = `Spotify ID,Track Name,Artist Name(s),Album Name,Duration (ms),ISRC,Explicit
4cOdK2wGLETKBW3PvgPWqT,Never Gonna Give You Up,Rick Astley,Whenever You Need Somebody,213573,GBARL8700041,false
5uCaxftua0slixSQ0xukZm,Hypnotize,The Notorious B.I.G.,Life After Death,230000,USWB10701886,true`;

    const parsed = ExportifyCsvParser.parseCsv(sampleCsv, 'My Test Playlist');
    expect(parsed.name).toBe('My Test Playlist');
    expect(parsed.tracks.length).toBe(2);

    const t1 = parsed.tracks[0];
    expect(t1.title).toBe('Never Gonna Give You Up');
    expect(t1.artist).toBe('Rick Astley');
    expect(t1.album).toBe('Whenever You Need Somebody');
    expect(t1.durationMs).toBe(213573);
    expect(t1.isrc).toBe('GBARL8700041');
    expect(t1.isExplicit).toBe(false);

    const t2 = parsed.tracks[1];
    expect(t2.title).toBe('Hypnotize');
    expect(t2.artist).toBe('The Notorious B.I.G.');
    expect(t2.isExplicit).toBe(true);
  });

  test('TextTracklistParser parses unstructured plain-text tracklists', () => {
    const tracklistText = `
1. Playboi Carti - Magnolia
2. Frank Ocean - Nights [Channel Orange]
Travis Scott - SICKO MODE
"Kanye West" - Ghost Town
`;

    const parsed = TextTracklistParser.parseText(tracklistText, 'Vibe List');
    expect(parsed.name).toBe('Vibe List');
    expect(parsed.tracks.length).toBe(4);

    expect(parsed.tracks[0].artist).toBe('Playboi Carti');
    expect(parsed.tracks[0].title).toBe('Magnolia');

    expect(parsed.tracks[1].artist).toBe('Frank Ocean');
    expect(parsed.tracks[1].title).toBe('Nights');
    expect(parsed.tracks[1].album).toBe('Channel Orange');

    expect(parsed.tracks[2].artist).toBe('Travis Scott');
    expect(parsed.tracks[2].title).toBe('SICKO MODE');

    expect(parsed.tracks[3].artist).toBe('Kanye West');
    expect(parsed.tracks[3].title).toBe('Ghost Town');
  });

  test('JsonPlaylistParser parses JSON format tracklists and spotify personal exports', () => {
    const jsonContent = JSON.stringify({
      name: 'Lo-Fi Chill',
      tracks: [
        {
          name: 'Coffee Breath',
          artists: [{ name: 'Sofia Mills' }],
          album: { name: 'Coffee Breath EP' },
          duration_ms: 184000,
        },
      ],
    });

    const parsed = JsonPlaylistParser.parseJson(jsonContent, 'Fallback Name');
    expect(parsed.name).toBe('Lo-Fi Chill');
    expect(parsed.tracks.length).toBe(1);
    expect(parsed.tracks[0].title).toBe('Coffee Breath');
    expect(parsed.tracks[0].artist).toBe('Sofia Mills');
  });

  test('CatalogMatcher detects Live vs Studio version conflict and computes weighted score', () => {
    const candidateLive = {
      id: 'c1',
      title: 'Hotel California (Live at The Forum)',
      artist: 'Eagles',
      album: 'Live 1976',
      durationMs: 390000,
      audioSrc: 'https://cdn.test/1.mp3',
      albumArt: '',
      palette: ['#000', '#111', '#222', '#333'],
      vibeTag: 'Classic Rock',
      provider: 'monochrome',
    };

    const rawStudio = {
      originalPosition: 0,
      title: 'Hotel California',
      artist: 'Eagles',
      album: 'Hotel California',
      durationMs: 391000,
    };

    // Live vs Studio mismatch should be detected
    const evaluated = CatalogMatcher.evaluateCandidate(rawStudio, candidateLive);
    expect(typeof evaluated.versionConflictReason).toBe('string');
    expect(evaluated.versionConflictReason).toContain('Live');

    // Exact match candidate
    const candidateExact = {
      id: 'c2',
      title: 'Hotel California',
      artist: 'Eagles',
      album: 'Hotel California',
      durationMs: 391200,
      audioSrc: 'https://cdn.test/2.mp3',
      albumArt: '',
      palette: ['#000', '#111', '#222', '#333'],
      vibeTag: 'Classic Rock',
      provider: 'monochrome',
    };

    const evaluatedExact = CatalogMatcher.evaluateCandidate(rawStudio, candidateExact);
    expect(evaluatedExact.versionConflictReason).toBe(undefined);
    expect(evaluatedExact.score > 0.85).toBe(true);
  });
});

test('Spotify Account Data preserves order, duplicates and local tracks', () => {
  const track={trackName:'Second take',artistName:'Artist',albumName:'Live',trackUri:'spotify:track:37i9dQZF1DXcBWIGoYBM5M'};
  const items=[{track},{episode:{episodeName:'Interview'}},{localTrack:{trackName:'Local mix',artistName:'DJ'}},{track}];
  const result=JsonPlaylistParser.parseJson(JSON.stringify({playlists:[{name:'Sequence',items}]}));
  expect(result.name).toBe('Sequence');expect(result.tracks.map(t=>t.originalPosition).join(',')).toBe('0,2,3');
  expect(result.tracks[0].spotifyId).toBe('37i9dQZF1DXcBWIGoYBM5M');expect(result.tracks[1].title).toBe('Local mix');
});
test('Spotify pagination refuses to return a partial playlist on a later failure', async () => {
  const fetchBefore=globalThis.fetch;let requests=0;
  globalThis.fetch=async url=>{
    requests++;
    if(requests===1)return Response.json({name:'Test',snapshot_id:'v1'});
    if(requests===2)return Response.json({items:[{item:{type:'track',name:'Song',artists:[{name:'Artist'}]}}],next:'next'});
    expect(String(url).endsWith('/items?limit=50&offset=1')).toBe(true);
    return new Response(null,{status:429,headers:{'Retry-After':'7'}});
  };
  try{let message='';try{await SpotifyParser.fetchPlaylistWithToken('37i9dQZF1DXcBWIGoYBM5M','test');}catch(e){message=e.message;}
    expect(message.includes('7 seconds')).toBe(true);expect(requests).toBe(3);
  }finally{globalThis.fetch=fetchBefore;}
});
