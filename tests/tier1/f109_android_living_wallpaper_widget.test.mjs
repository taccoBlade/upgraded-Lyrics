import fs from 'node:fs';
import path from 'node:path';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  buildAndroidClockUpdate,
  buildAndroidVisualSnapshot,
  extractTrackBeatGridSummary,
  resolveNextTrackPreview,
  serializeAndroidVisualSnapshot,
} from '../../src/lib/androidVisualBridge.ts';
import {
  arrangeGenreQueueTracks,
  isFavouritesVoiceQuery,
  isGenericMusicRequest,
  normalizeVoiceSearchQuery,
  pickMatchingPlaylist,
  pickVoiceSearchTrack,
} from '../../src/lib/androidVoiceSearch.ts';
import { resolveGenreVoiceIntent } from '../../src/lib/voiceGenreCatalog.ts';
import {
  ANALYSIS_EXTRACTOR_VERSION,
  FLOW_CONFIG_VERSION,
  getSharedAnalysisProfileCache,
  resetSharedAnalysisProfileCacheForTest,
  resolveTrackSourceVersion,
} from '../../src/engine/flow/index.ts';

const root = process.cwd();

suite('Tier 1 (F109): Android Home Screen Widgets, Cinema Active-Theme Capture & Live Wallpaper Removal', () => {
  test('T1.F109.1 buildAndroidVisualSnapshot packs metadata, clock, BeatGrid profile, word-synced lyrics, and repeat-aware nextTrack', async () => {
    const cache = resetSharedAnalysisProfileCacheForTest({ useIndexedDb: false });
    const track = {
      id: 'ytmusic:TestVid0001',
      title: 'Starlight Drive',
      artist: 'Neon Echo',
      album: 'Night',
      albumArt: 'https://is1-ssl.mzstatic.com/image/thumb/starlight/600x600bb.jpg',
      durationMs: 210_000,
      palette: ['#030308', '#141B38', '#E2B857', '#FFF3D1'],
      provider: 'demo',
      audioSrc: '/api/music/stream?videoId=TestVid0001',
    };
    const sourceVersion = resolveTrackSourceVersion(track);
    await cache.set({
      trackId: track.id,
      sourceVersion,
      durationMs: track.durationMs,
      extractorVersion: ANALYSIS_EXTRACTOR_VERSION,
      policyVersion: FLOW_CONFIG_VERSION,
      analyzedAtMs: Date.now(),
      windowStartMs: 0,
      windowEndMs: 25_000,
      tailSampleStartMs: 165_000,
      globalBpm: { value: 124.5, confidence: 0.92, coverage: 0.2, method: 'pcm_tempogram_v2', version: '2.0.0-mir.1' },
      localBpmHead: { value: 124.5, confidence: 0.9, coverage: 0.1, method: 'pcm_tempogram_v2', version: '2.0.0-mir.1' },
      localBpmTail: { value: null, confidence: 0, coverage: 0, method: 'unavailable', version: '2.0.0-mir.1' },
      timeSignature: { value: '4/4', confidence: 0.9, coverage: 0.2, method: 'pcm_tempogram_v2', version: '2.0.0-mir.1' },
      musicalKey: { value: 'A Minor', confidence: 0.8, coverage: 0.2, method: 'pcm_chroma_v2', version: '2.0.0-mir.1' },
      camelotKey: { value: '8A', confidence: 0.8, coverage: 0.2, method: 'pcm_chroma_v2', version: '2.0.0-mir.1' },
      energy: { value: 0.812, confidence: 0.9, coverage: 0.2, method: 'pcm_energy_v2', version: '2.0.0-mir.1' },
      bassEnergy: { value: 0.6, confidence: 0.85, coverage: 0.2, method: 'pcm_spectral_v2', version: '2.0.0-mir.1' },
      percussionDensity: { value: 0.7, confidence: 0.8, coverage: 0.2, method: 'pcm_tempogram_v2', version: '2.0.0-mir.1' },
      vocalProbability: { value: 0.75, confidence: 0.8, coverage: 0.2, method: 'lyric_timing_fusion', version: '2.0.0-mir.1' },
      integratedLufs: { value: -10, confidence: 0.9, coverage: 0.2, method: 'pcm_energy_v2', version: '2.0.0-mir.1' },
      truePeakDb: { value: -0.5, confidence: 0.9, coverage: 0.2, method: 'pcm_energy_v2', version: '2.0.0-mir.1' },
      spectralCentroidHz: { value: 1400, confidence: 0.8, coverage: 0.2, method: 'pcm_spectral_v2', version: '2.0.0-mir.1' },
      beatTimestampsMs: [380, 862, 1344],
      downbeatTimestampsMs: [380, 2308],
      phraseBoundariesMs: [380],
      chroma12: null,
      vocalSegmentsMs: [],
      segments: [],
      midWave: [],
      bassWave: [],
      context: { mood: 'energetic', genre: 'synthwave', language: 'en', keywords: [], tempoBand: 'mid' },
      reusedMomentTimeline: false,
    });

    const queue = [
      track,
      { ...track, id: 'ytmusic:NextVid0002', title: 'Midnight Glass', artist: 'Afterhours' },
    ];

    const snap = buildAndroidVisualSnapshot({
      currentTrack: {
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        albumArt: track.albumArt,
        audioSrc: track.audioSrc,
        durationMs: track.durationMs,
        palette: track.palette,
      },
      mode: 'demo',
      isPlaying: true,
      isBuffering: false,
      positionMs: 14_250,
      durationMs: 210_000,
      syncOffsetMs: -250,
      visualizerMode: 'constellation',
      liteMode: false,
      isFavourite: true,
      lyrics: [
        {
          timeMs: 12_000,
          text: 'Driving into gold',
          words: [
            { text: 'Driving', startMs: 12_100, endMs: 12_650 },
            { text: 'into', startMs: 12_650, endMs: 12_950 },
            { text: 'gold', startMs: 12_950, endMs: 13_700 },
          ],
        },
        { timeMs: 16_000, text: 'Hold the night' },
      ],
      videoId: 'TestVid0001',
      queue,
      queueIndex: 0,
      repeatMode: 'off',
    });

    expect(snap.action).toBe('visual');
    expect(snap.metadata.themeId).toBe('constellation');
    expect(snap.metadata.favourite).toBe(true);
    expect(snap.metadata.palette).toEqual(['#030308', '#141B38', '#E2B857', '#FFF3D1']);
    expect(snap.clock.positionMs).toBe(14_250);
    expect(snap.clock.syncOffsetMs).toBe(-250);
    expect(snap.clock.playing).toBe(true);
    expect(snap.beatGrid.bpm).toBe(124.5);
    expect(snap.beatGrid.firstBeatMs).toBe(380);
    expect(snap.beatGrid.energy).toBe(0.812);
    expect(snap.nextTrack).toEqual({ title: 'Midnight Glass', artist: 'Afterhours' });
    expect(snap.lyrics.length).toBe(2);
    expect(snap.lyrics[0].words).toEqual([
      [12100, 12650, 'Driving'],
      [12650, 12950, 'into'],
      [12950, 13700, 'gold'],
    ]);
    expect(snap.lyrics[1].words).toBe(undefined);

    // Repeat mode boundaries: never substitute demo tracks at end of queue
    expect(resolveNextTrackPreview(track, queue, 1, 'off')).toBe(null);
    expect(resolveNextTrackPreview(track, queue, 1, 'queue')).toEqual({
      title: 'Starlight Drive',
      artist: 'Neon Echo',
    });
    expect(resolveNextTrackPreview(track, queue, 1, 'track')).toEqual({
      title: 'Starlight Drive',
      artist: 'Neon Echo',
    });

    // Reset cache for downstream tests
    resetSharedAnalysisProfileCacheForTest({ useIndexedDb: false });
  });

  test('T1.F109.2 Visual snapshot strips unsafe covers, clamps boundaries, and caps oversized lyric payloads below 60KB', () => {
    const hugeLyrics = Array.from({ length: 260 }, (_, idx) => ({
      timeMs: idx * 2000,
      text: `Line ${idx} ` + 'word '.repeat(18),
      words: Array.from({ length: 18 }, (__, w) => ({
        text: `word${w}`,
        startMs: idx * 2000 + w * 80,
        endMs: idx * 2000 + (w + 1) * 80,
      })),
    }));

    const json = serializeAndroidVisualSnapshot({
      currentTrack: {
        id: 'audius:123',
        title: 'Boundary Song',
        artist: 'Tester',
        album: 'Test',
        albumArt: 'http://insecure.example.com/art.jpg',
        durationMs: 120_000,
        palette: ['#000000', '#111111', '#222222', '#333333'],
      },
      mode: 'demo',
      isPlaying: false,
      isBuffering: false,
      positionMs: 999_999,
      durationMs: 120_000,
      syncOffsetMs: 9000,
      visualizerMode: 'void',
      liteMode: true,
      isFavourite: false,
      lyrics: hugeLyrics,
      videoId: '',
      queue: [],
      queueIndex: -1,
      repeatMode: 'off',
    });

    expect(json.length <= 60_000).toBe(true);
    const parsed = JSON.parse(json);
    expect(parsed.metadata.cover).toBe('');
    expect(parsed.clock.positionMs).toBe(120_000);
    expect(parsed.clock.syncOffsetMs).toBe(2000);
    expect(parsed.metadata.liteMode).toBe(true);
    expect(parsed.lyrics[0].words).toBe(undefined);

    const grid = extractTrackBeatGridSummary(
      {
        id: 'ytmusic:NoPcmTrack',
        title: 'Midnight Slowed Acoustic',
        artist: 'Artist',
        album: '',
        albumArt: '',
        durationMs: 180_000,
        palette: ['#000', '#111', '#222', '#333'],
      },
      180_000,
      [],
      -1
    );
    expect(grid.bpm >= 60 && grid.bpm <= 195).toBe(true);
    expect(grid.firstBeatMs).toBe(0);

    const clockPayload = JSON.parse(
      buildAndroidClockUpdate({
        trackId: 'audius:123',
        mode: 'demo',
        title: 'Boundary Song',
        isPlaying: true,
        isBuffering: false,
        positionMs: 42_500,
        durationMs: 120_000,
        syncOffsetMs: 150,
      })
    );
    expect(clockPayload.action).toBe('clock');
    expect(clockPayload.playing).toBe(true);
    expect(clockPayload.positionMs).toBe(42_500);
  });

  test('T1.F109.3 MediaSessionSync preserves GatekeepAndroidPlayback and adds visual snapshot + favorite control without breaking playback', () => {
    const msSrc = fs.readFileSync(path.join(root, 'src/components/player/MediaSessionSync.tsx'), 'utf8');
    expect(msSrc).toContain('GatekeepAndroidPlayback');
    expect(msSrc).toContain('serializeAndroidVisualSnapshot');
    expect(msSrc).toContain('buildAndroidClockUpdate');
    expect(msSrc).toContain('gatekeep-android-favorite');
    expect(msSrc).toContain('toggleFavourite');
    expect(msSrc).not.toContain('Date.now() - lastVisualPostMsRef.current < 120');
  });

  test('T1.F109.4 OwnerCreative and LoginGateModal keep Cinema primary-owner-only, capture the active theme, and remove Living Lock Screen', () => {
    const ocSrc = fs.readFileSync(path.join(root, 'src/components/owner/OwnerCreative.tsx'), 'utf8');
    const modalSrc = fs.readFileSync(path.join(root, 'src/components/modals/LoginGateModal.tsx'), 'utf8');
    const cinemaSrc = fs.readFileSync(path.join(root, 'src/owner/cinema.mjs'), 'utf8');
    const kineticSrc = fs.readFileSync(path.join(root, 'src/components/visualizer/KineticLyrics.tsx'), 'utf8');
    const flirSrc = fs.readFileSync(path.join(root, 'src/components/visualizer/ThermalFlirLyrics.tsx'), 'utf8');

    expect(ocSrc).toContain('OWNER_EMAIL');
    expect(ocSrc).toContain("if (panel !== 'cinema' || !id || owner !== id) return null;");
    expect(ocSrc).toContain("postNative(!isSignedIn && accountsEnabled ? 'logout' : 'lock')");
    expect(ocSrc).toContain('getDisplayMedia');
    expect(ocSrc).toContain('audioBitsPerSecond: 192_000');
    expect(ocSrc).not.toContain('Live Sub-Bass FFT');
    expect(ocSrc).not.toContain('Double-tap gesture');
    expect(ocSrc).not.toContain('Living Lock Screen');

    expect(modalSrc).toContain("panel: 'cinema'");
    expect(modalSrc).not.toContain("panel: 'wallpaper'");
    expect(modalSrc).not.toContain('Living Lock Screen');

    expect(cinemaSrc).toContain("document.getElementById('lyrics-viewport')");
    expect(cinemaSrc).toContain("THEME_PALETTES");
    expect(cinemaSrc).toContain('isElementSafeToDraw');
    expect(flirSrc).toContain('preserveDrawingBuffer: true');
    expect(flirSrc).not.toContain('heatIntensityRef.current = 0.2;');

    expect(fs.existsSync(path.join(root, 'src/components/visualizer/LyricEffects.tsx'))).toBe(false);
    expect(kineticSrc).not.toContain('LyricEffects');
    expect(kineticSrc).not.toContain('el.style.transform = lite');
  });

  test('T1.F109.5 Android native services remove Live Wallpaper and RECORD_AUDIO while preserving power-safe Widgets and PlaybackService', () => {
    const manifest = fs.readFileSync(path.join(root, 'android-gatekeep/app/src/main/AndroidManifest.xml'), 'utf8');
    const livingState = fs.readFileSync(path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/LivingState.java'), 'utf8');
    const widget = fs.readFileSync(path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/GatekeepWidgetProvider.java'), 'utf8');
    const stageWidget = fs.readFileSync(path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/GatekeepStageWidgetProvider.java'), 'utf8');
    const playback = fs.readFileSync(path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/PlaybackService.java'), 'utf8');
    const bridge = fs.readFileSync(path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/CreativeBridge.java'), 'utf8');
    const activity = fs.readFileSync(path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/GatekeepActivity.java'), 'utf8');

    expect(fs.existsSync(path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/LivingWallpaperService.java'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/WallpaperThemeRenderer.java'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'android-gatekeep/app/src/main/res/xml/living_wallpaper.xml'))).toBe(false);

    expect(manifest).toContain('GatekeepWidgetProvider');
    expect(manifest).toContain('GatekeepStageWidgetProvider');
    expect(manifest).not.toContain('LivingWallpaperService');
    expect(manifest).not.toContain('android.permission.RECORD_AUDIO');

    expect(livingState).toContain('PlaybackService.running');
    expect(livingState).toContain('playing && !buffering');
    expect(livingState).toContain('lastSnapshotElapsedMs');
    expect(livingState).toContain('beatKick(');
    expect(livingState).toContain('findActiveLineIndex(');
    expect(livingState).toContain('nextLyricTransitionDelayMs(');
    expect(livingState).toContain('resolveWordsForLine(');
    expect(livingState).not.toContain('LivingWallpaperService');

    expect(widget).toContain('widget_compact');
    expect(widget).toContain('widget_stage');
    expect(widget).toContain('syncIfInteractive');
    expect(widget).toContain('PendingIntent.getService');
    expect(widget).toContain('PlaybackService.running');
    expect(stageWidget).toContain('extends GatekeepWidgetProvider');

    expect(playback).toContain('ACTION_SCREEN_OFF');
    expect(playback).toContain('ACTION_SCREEN_ON');
    expect(playback).toContain('ACTION_POWER_SAVE_MODE_CHANGED');
    expect(playback).toContain('powerManager.isInteractive()');
    expect(playback).toContain('powerManager.isPowerSaveMode()');
    expect(playback).toContain('GatekeepWidgetProvider.hasAnyWidgets');
    expect(playback).toContain('GatekeepWidgetProvider.syncIfInteractive');
    expect(playback).toContain('scheduleNextWidgetLyricTick');
    expect(playback).not.toContain('LivingWallpaperService');

    expect(bridge).toContain('case "visual":');
    expect(bridge).toContain('case "clock":');
    expect(bridge).toContain('GatekeepWidgetProvider.syncIfInteractive');
    expect(bridge).not.toContain('LivingWallpaperService');
    expect(bridge).not.toContain('REQ_RECORD_AUDIO');
    expect(activity).toContain('play|pause|next|previous|favorite');
    expect(activity).toContain('seqTimeMs');
  });

  test('T1.F109.6 Android Google Assistant / MediaBrowser voice search normalizes queries, matches playlists, prefers clean studio tracks, and wires native hooks', () => {
    expect(normalizeVoiceSearchQuery('  "Play Date" on Gatekeep  ')).toBe('Play Date');
    expect(normalizeVoiceSearchQuery('Blinding Lights\nby The Weeknd in Gatekeep app')).toBe(
      'Blinding Lights by The Weeknd'
    );
    expect(isGenericMusicRequest('music')).toBe(true);
    expect(isGenericMusicRequest('Music Sounds Better With You')).toBe(false);
    expect(isFavouritesVoiceQuery('my liked songs playlist')).toBe(true);
    expect(isFavouritesVoiceQuery('Blinding Lights')).toBe(false);

    const playlists = [
      { id: 'pl-1', title: 'Night Drive', trackCount: 12, createdAt: 1, updatedAt: 1 },
      { id: 'pl-2', title: 'Love & HipHop', trackCount: 8, createdAt: 1, updatedAt: 1 },
    ];
    expect(pickMatchingPlaylist(playlists, 'Night Drive')?.id).toBe('pl-1');
    expect(pickMatchingPlaylist(playlists, 'my night drive playlist')?.id).toBe('pl-1');
    expect(pickMatchingPlaylist(playlists, 'Love')).toBe(null);
    expect(pickMatchingPlaylist(playlists, 'love hiphop playlist')?.id).toBe('pl-2');

    const baseTrack = {
      album: 'After Hours',
      albumArt: '',
      durationMs: 200_000,
      palette: ['#000000', '#111111', '#222222', '#333333'],
      audioSrc: '/api/music/stream?videoId=abc12345678',
    };
    const remixFirst = [
      { ...baseTrack, id: 'ytmusic:demo1', title: 'Blinding Lights', artist: 'The Weeknd', provider: 'demo' },
      { ...baseTrack, id: 'ytmusic:remix1', title: 'Blinding Lights (Remix)', artist: 'DJ Test', provider: 'monochrome' },
      { ...baseTrack, id: 'ytmusic:clean1', title: 'Blinding Lights', artist: 'The Weeknd', provider: 'monochrome' },
    ];
    expect(pickVoiceSearchTrack(remixFirst, 'Blinding Lights The Weeknd')?.id).toBe('ytmusic:clean1');
    expect(pickVoiceSearchTrack(remixFirst, 'Blinding Lights Remix')?.id).toBe('ytmusic:remix1');

    const manifest = fs.readFileSync(path.join(root, 'android-gatekeep/app/src/main/AndroidManifest.xml'), 'utf8');
    const browser = fs.readFileSync(
      path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/GatekeepMediaBrowserService.java'),
      'utf8'
    );
    const playback = fs.readFileSync(
      path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/PlaybackService.java'),
      'utf8'
    );
    const activity = fs.readFileSync(
      path.join(root, 'android-gatekeep/app/src/main/java/space/saumya/gatekeep/GatekeepActivity.java'),
      'utf8'
    );
    const mediaSessionSync = fs.readFileSync(
      path.join(root, 'src/components/player/MediaSessionSync.tsx'),
      'utf8'
    );

    expect(manifest).toContain('android.media.browse.MediaBrowserService');
    expect(manifest).toContain('android.media.action.MEDIA_PLAY_FROM_SEARCH');
    expect(manifest).toContain('gatekeepapp');
    expect(browser).toContain('GatekeepMediaBrowserService');
    expect(browser).toContain('onPlayFromSearch');
    expect(browser).toContain('onPlayFromMediaId');
    expect(playback).toContain('ACTION_PLAY_FROM_SEARCH');
    expect(playback).toContain('buildVoiceSearchQuery');
    expect(activity).toContain('gatekeep-android-play-search');
    expect(activity).toContain('__gatekeepPendingVoiceSearch');
    expect(mediaSessionSync).toContain('gatekeep-android-play-search');
    expect(mediaSessionSync).toContain('consumePendingAndroidVoiceSearch');
  });

  test('T1.F109.7 Genre voice search resolves Indian/global genres, eras, moods, typos, and artist-type mixes without hijacking exact song titles', () => {
    expect(normalizeVoiceSearchQuery('play mordern hindi songs on gatekeep')).toBe('mordern hindi songs');
    expect(normalizeVoiceSearchQuery('Play modern hindi songs')).toBe('modern hindi songs');
    expect(normalizeVoiceSearchQuery('Play Date')).toBe('Play Date');

    const modernHindi = resolveGenreVoiceIntent('mordern hindi songs');
    expect(modernHindi?.kind).toBe('genre');
    expect(modernHindi?.region).toBe('hindi');
    expect(modernHindi?.era).toBe('modern');
    expect(modernHindi?.playlistIds[0]).toBe('VLRDCLAK5uy_nNhhgRET3NcJ4SJBvqhAIJ6t7vjsQYowc');

    const ninetiesRomance = resolveGenreVoiceIntent('90s bollywood romantic songs');
    expect(ninetiesRomance?.region).toBe('hindi');
    expect(ninetiesRomance?.era).toBe('90s');
    expect(ninetiesRomance?.genre).toBe('romance');
    expect(ninetiesRomance?.playlistIds[0]).toBe('VLRDCLAK5uy_lnm4v4arFrmL63NUzIdoXJe-E7G4_sriU');

    expect(resolveGenreVoiceIntent('sad punjabi songs')?.playlistIds[0]).toBe(
      'VLRDCLAK5uy_nPA2dRGnLrSkGeZi-MvxC4QOBucg7_bOE'
    );
    expect(resolveGenreVoiceIntent('desi hip hop')?.genre).toBe('hiphop');
    expect(resolveGenreVoiceIntent('hindi lofi')?.genre).toBe('lofi');
    expect(resolveGenreVoiceIntent('sufi songs')?.genre).toBe('sufi');
    expect(resolveGenreVoiceIntent('ghazals')?.genre).toBe('ghazal');
    expect(resolveGenreVoiceIntent('krishna bhajan')?.playlistIds[0]).toBe(
      'VLRDCLAK5uy_kxopCbV9vQsLvgkV9_ndMAQkEqAcQ6D3I'
    );
    expect(resolveGenreVoiceIntent('coke studio india')?.genre).toBe('coke_studio');
    expect(resolveGenreVoiceIntent('tamil hits')?.region).toBe('tamil');
    expect(resolveGenreVoiceIntent('telugu songs')?.region).toBe('telugu');
    expect(resolveGenreVoiceIntent('gujarati garba')?.region).toBe('gujarati');
    expect(resolveGenreVoiceIntent('rajasthani folk songs')?.region).toBe('rajasthani');
    expect(resolveGenreVoiceIntent('modern pop songs')?.era).toBe('modern');
    expect(resolveGenreVoiceIntent('late night drive songs')?.genre).toBe('travel');

    const similar = resolveGenreVoiceIntent('arijit singh type songs');
    expect(similar?.kind).toBe('similar_artist');
    expect(similar?.artistQuery).toBe('arijit singh');

    // Exact track titles must fall through to song search instead of matching genres.
    expect(resolveGenreVoiceIntent('Play Date')).toBe(null);
    expect(resolveGenreVoiceIntent('kesariya hindi song')).toBe(null);
    expect(resolveGenreVoiceIntent('Party Rock Anthem')).toBe(null);
    expect(resolveGenreVoiceIntent('Lover')).toBe(null);
    expect(resolveGenreVoiceIntent('Sad')).toBe(null);

    const queue = arrangeGenreQueueTracks(
      [
        { id: 'demo:1', title: 'Demo', artist: 'Demo', album: '', albumArt: '', durationMs: 1000, palette: ['#000', '#111', '#222', '#333'], provider: 'demo' },
        { id: 'ytmusic:a1', title: 'Song A1', artist: 'Arijit Singh', album: 'A', albumArt: '', durationMs: 200_000, palette: ['#000', '#111', '#222', '#333'], provider: 'youtube-music' },
        { id: 'ytmusic:a2', title: 'Song A2', artist: 'Arijit Singh', album: 'A', albumArt: '', durationMs: 200_000, palette: ['#000', '#111', '#222', '#333'], provider: 'youtube-music' },
        { id: 'ytmusic:rmx', title: 'Song (Slowed + Reverb)', artist: 'Someone', album: 'R', albumArt: '', durationMs: 200_000, palette: ['#000', '#111', '#222', '#333'], provider: 'youtube-music' },
        { id: 'ytmusic:b1', title: 'Song B1', artist: 'Pritam', album: 'B', albumArt: '', durationMs: 200_000, palette: ['#000', '#111', '#222', '#333'], provider: 'youtube-music' },
      ],
      'modern hindi songs',
      () => 0
    );
    expect(queue.map((t) => t.id)).toEqual(['ytmusic:a1', 'ytmusic:b1', 'ytmusic:a2']);

    const voiceSrc = fs.readFileSync(path.join(root, 'src/lib/androidVoiceSearch.ts'), 'utf8');
    expect(voiceSrc).toContain('getMusicPage');
    expect(voiceSrc).toContain('resolveGenreVoiceIntent');
    expect(voiceSrc).toContain('waitForIdentityReady');
    expect(voiceSrc).not.toContain("source: 'monochrome'");
  });
});
