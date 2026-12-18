import fs from 'node:fs';
import path from 'node:path';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { cleanTrackTitle, isLikelyTrackMatch } from '@/lib/lrclib';
import {
  alignChoiceToYouTube,
  detectCaptionPromoIntroEndMs,
  matchCaptionOffsetMs,
  parseDescriptionIntroMs,
  shiftLyricsTimestamps,
  transliterateIndicToLatin,
} from '@/lib/lyricSourcesServer';
import {
  detectVocalEntryShiftMs,
  findEnvelopeCrossCorrelationShiftMs,
} from '@/lib/audioSyncAligner';
import { computeSmartDjTransition } from '@/engine/flow';

suite('Tier 1 - F99: YouTube Lyric Alignment, Artist Dock Label & Permanent OLED Removal', () => {
  test('isLikelyTrackMatch matches multi-artist Bollywood/Hindi credits against composer-only LRCLIB credits', () => {
    expect(isLikelyTrackMatch(
      'Naal Nachna',
      'Afsana Khan, Reble, Shashwat Sachdev, Irshad Kamil',
      'Naal Nachna',
      'Shashwat Sachdev',
      155,
      155,
    )).toBe(true);
    expect(isLikelyTrackMatch(
      'Naal Nachna',
      'Afsana Khan, Reble, Shashwat Sachdev, Irshad Kamil',
      'Naal Nachna',
      'Completely Wrong Artist',
      155,
      155,
    )).toBe(false);
  });
  test('matchCaptionOffsetMs aligns studio lyric lines to YouTube caption word timestamps', () => {
    const synced = [
      { timeMs: 12000, text: 'I have been trying to call' },
      { timeMs: 16000, text: 'I have been on my own for long enough' },
    ];
    const captions = [
      { startMs: 1200, text: 'Check out our sponsors before the video' },
      { startMs: 35000, text: 'I have been trying to call' },
      { startMs: 39000, text: 'I have been on my own for long enough' },
    ];

    expect(matchCaptionOffsetMs(synced, captions)).toBe(23000);
  });

  test('alignChoiceToYouTube shifts both line timeMs and word timings using caption match or SponsorBlock intro', () => {
    const baseChoice = {
      source: 'better-lyrics',
      label: 'Better Lyrics',
      timing: 'Word synced',
      studioDurationMs: 200_000,
      synced: [
        {
          timeMs: 10_000,
          text: 'Hello from the other side',
          words: [
            { text: 'Hello', startMs: 10_000, endMs: 10_600 },
            { text: 'from', startMs: 10_700, endMs: 11_000 },
          ],
        },
      ],
    };

    const sbAligned = alignChoiceToYouTube(baseChoice, 275, { hasEntry: true, introEndMs: 74_941 }, []);
    expect(sbAligned.introOffsetMs).toBe(74_941);
    expect(sbAligned.synced[0].timeMs).toBe(84_941);
    expect(sbAligned.synced[0].words?.[0].startMs).toBe(84_941);
    expect(sbAligned.synced[0].words?.[1].endMs).toBe(85_941);

    const durAligned = alignChoiceToYouTube(baseChoice, 225, { hasEntry: false, introEndMs: 0 }, []);
    expect(durAligned.introOffsetMs).toBe(15_000);
    expect(durAligned.synced[0].timeMs).toBe(25_000);

    // Must not falsely shift tracks with long instrumental outros when studioDurationMs is missing
    const noStudioChoice = {
      source: 'qq-portato',
      label: 'QQ Music (Portato)',
      timing: 'Word synced',
      synced: [{ timeMs: 30_000, text: 'Haan yehi rasta hai tera' }, { timeMs: 285_000, text: 'Lakshya toh har haal mein paana hai' }],
    };
    const longOutroAtv = alignChoiceToYouTube(noStudioChoice, 376, { hasEntry: false, introEndMs: 0 }, []);
    expect(longOutroAtv.introOffsetMs).toBe(undefined);
    expect(longOutroAtv.synced[0].timeMs).toBe(30_000);

    // Must preserve exact 0ms when sibling studioDurationMs matches YouTube duration
    const siblingMatched = alignChoiceToYouTube(noStudioChoice, 376, { hasEntry: false, introEndMs: 0 }, [], 376_000);
    expect(siblingMatched.introOffsetMs).toBe(undefined);

    // Plain lyrics inherit SponsorBlock front intro shift
    const plainChoice = { source: 'youtube-music', label: 'YouTube Music', timing: 'Not synced', plain: 'Line 1\nLine 2', synced: [] };
    const plainAligned = alignChoiceToYouTube(plainChoice, 183, { hasEntry: true, introEndMs: 17_213 }, []);
    expect(plainAligned.introOffsetMs).toBe(17_213);

    expect(cleanTrackTitle('Tum Ho Toh (Movie: Saiyaara)')).toBe('Tum Ho Toh');
    expect(cleanTrackTitle('Kaafi Hai Na - Unplugged')).toBe('Kaafi Hai Na');
    expect(cleanTrackTitle('Daddy Cool - KING Version (Promo)')).toBe('Daddy Cool');
    expect(cleanTrackTitle('Full Video | Ziddi Dil | Mary Kom')).toBe('Ziddi Dil');

    const shifted = shiftLyricsTimestamps(baseChoice.synced, -5000);
    expect(shifted[0].timeMs).toBe(5000);
  });

  test('usePlayerStore supports lossless per-track lyric shifting and word-line alignment', () => {
    const store = usePlayerStore.getState();
    store.setTrack({
      id: 'ytmusic:test1234567',
      title: 'Test Track',
      artist: 'Test Artist',
      album: 'Test Album',
      albumArt: '',
      durationMs: 220_000,
      palette: ['#000000', '#111111', '#222222', '#333333'],
    });
    store.setLyrics([
      { timeMs: 10_000, text: 'First lyric line', words: [{ text: 'First', startMs: 10_000, endMs: 10_400 }] },
      { timeMs: 15_000, text: 'Second lyric line', words: [{ text: 'Second', startMs: 15_000, endMs: 15_500 }] },
    ], 'loaded');

    store.setCurrentTimeMs(28_000);
    store.alignLyricLineToCurrentTime(0);
    expect(usePlayerStore.getState().trackLyricShiftMs).toBe(18_000);
    expect(usePlayerStore.getState().lyrics[0].timeMs).toBe(28_000);
    expect(usePlayerStore.getState().lyrics[1].timeMs).toBe(33_000);
    expect(usePlayerStore.getState().lyrics[0].words?.[0].startMs).toBe(28_000);
    expect(usePlayerStore.getState().activeLineIndex).toBe(0);

    store.shiftTrackLyrics(-500);
    expect(usePlayerStore.getState().trackLyricShiftMs).toBe(17_500);
    expect(usePlayerStore.getState().lyrics[0].timeMs).toBe(27_500);

    store.resetTrackLyricShift();
    expect(usePlayerStore.getState().trackLyricShiftMs).toBe(0);
    expect(usePlayerStore.getState().lyrics[0].timeMs).toBe(10_000);
  });

  test('PersistentPlaybackDock shows artist name instead of YouTube fallback and provides Lyrics Sync popover', () => {
    const dockSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/player/PersistentPlaybackDock.tsx'),
      'utf-8',
    );
    expect(dockSource.includes('YouTube fallback')).toBe(false);
    expect(dockSource.includes('usingYouTubeFallback')).toBe(false);
    expect(dockSource).toContain("currentTrack.artist || 'GATEKEEP Library'");
    expect(dockSource).toContain('alignLyricLineToCurrentTime');
    expect(dockSource).toContain('First lyric starts now');
  });

  test('OLED feature is permanently removed from store, UI, CSS, shortcuts, and page', () => {
    const store = usePlayerStore.getState();
    expect('isOledProtocol' in store).toBe(false);
    expect('toggleOledProtocol' in store).toBe(false);

    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'src/components/oled/OledProtocolController.tsx'))).toBe(false);
    for (const rel of [
      'src/app/globals.css',
      'src/components/modals/LoginGateModal.tsx',
      'src/components/navigation/ControlBar.tsx',
      'src/components/overlays/KeyboardShortcutOverlay.tsx',
      'src/components/seasonal/Snowfall.tsx',
      'src/stores/usePlayerStore.ts',
    ]) {
      const content = fs.readFileSync(path.join(root, rel), 'utf-8');
      expect(/isOledProtocol|toggleOledProtocol|OLED Protocol|data-oled/i.test(content)).toBe(false);
    }
    const pageSrc = fs.readFileSync(path.join(root, 'src/app/page.tsx'), 'utf-8');
    expect(/OledProtocolController|isOledProtocol|toggleOledProtocol|setAttribute\(['"]data-oled/i.test(pageSrc)).toBe(false);
    expect(pageSrc).toContain("removeAttribute('data-oled')");
  });

  test('Autonomous Indic ASR transliteration, promo/chapter boundaries, and audio cross-correlation align accurately', () => {
    // 1) Devanagari Hindi ASR voice-recognition matching against Hinglish lyrics
    expect(transliterateIndicToLatin('तेरे नाल नचना')).toContain('tere');
    const hindiLyrics = [
      { timeMs: 7000, text: 'Main toh tere naal nachna hai' },
      { timeMs: 11000, text: 'Soniye dil mera lut gaya' },
    ];
    const hindiAsrCaptions = [
      { startMs: 320, durationMs: 1800, text: 'सुर में गाना सीखिए पादानी सा ऐप के साथ' },
      { startMs: 4800, durationMs: 900, text: 'सारे गामा' },
      { startMs: 12800, durationMs: 2500, text: 'मैं तो तेरे नाल नचना है' },
    ];
    expect(matchCaptionOffsetMs(hindiLyrics, hindiAsrCaptions)).toBe(5800);
    expect(detectCaptionPromoIntroEndMs(hindiAsrCaptions)).toBe(5700);
    expect(parseDescriptionIntroMs('0:00 Promo Skit\n0:24 Naal Nachna Song\n2:30 Credits', 'Naal Nachna')).toBe(24_000);

    // 2) Audio envelope normalized cross-correlation (100ms resolution)
    const studioEnv = Array.from({ length: 120 }, (_, i) => Number((0.15 + 0.7 * Math.abs(Math.sin(i * 0.27))).toFixed(3)));
    const paddedSilence = Array.from({ length: 42 }, () => 0.02); // 4.2s front intro/ad
    const ytEnv = [...paddedSilence, ...studioEnv];
    const corr = findEnvelopeCrossCorrelationShiftMs(ytEnv, studioEnv, 100);
    expect(corr !== null && corr.shiftMs === 4200 && corr.confidence > 0.9).toBe(true);
    expect(findEnvelopeCrossCorrelationShiftMs(studioEnv, studioEnv, 100)).toBe(null);

    // 3) Vocal onset fallback when studio audio is absent
    const vocalEnv = [...Array.from({ length: 50 }, () => 0.03), ...Array.from({ length: 50 }, () => 0.8)];
    expect(detectVocalEntryShiftMs(vocalEnv, 1000, 100)).toBe(4000);
  });

  test('Vocal-safe DJ cues & persistent Dual-Deck YouTube DJ player preserve singing and swap origins cleanly', () => {
    const store = usePlayerStore.getState();
    store.setTrack({
      id: 'ytmusic:dualdeck01',
      title: 'Dual Deck Test',
      artist: 'Artist A',
      album: 'Album A',
      albumArt: '',
      durationMs: 180_000,
      palette: ['#000000', '#111111', '#222222', '#333333'],
    });
    store.setLyrics([
      { timeMs: 8000, text: 'Line one' },
      { timeMs: 165_000, text: 'Final sung word' },
    ], 'loaded', 5800);
    expect(usePlayerStore.getState().trackLyricShiftMs).toBe(5800);

    // Switching active deck origin to clean studio AAC zeroes out MV promo shift automatically
    store.applyAutonomousAudioAlignment('studio');
    expect(usePlayerStore.getState().trackLyricShiftMs).toBe(0);
    expect(usePlayerStore.getState().lyrics[0].timeMs).toBe(2200);

    // Switching back to YouTube origin restores exact MV shift
    store.applyAutonomousAudioAlignment('youtube');
    expect(usePlayerStore.getState().trackLyricShiftMs).toBe(5800);

    // Continuous DJ set transitions mix mid-track with Auto Skip on, and preserve late vocal ending when Auto Skip is off
    const plan = computeSmartDjTransition(
      { id: 'ytmusic:a', title: 'Song A', artist: 'A', durationMs: 200_000, lastLyricMs: 194_000 },
      { id: 'ytmusic:b', title: 'Song B', artist: 'B', durationMs: 200_000, firstLyricMs: 4000, introOffsetMs: 6000 },
      { preset: 'auto', bars: 4, smartSkip: true }
    );
    expect(plan.cueOutMs).toBeGreaterThanOrEqual(80_000);
    expect(plan.cueOutMs).toBeLessThanOrEqual(156_000);
    expect(plan.cueInMs).toBeGreaterThanOrEqual(4000);

    const latePlan = computeSmartDjTransition(
      { id: 'ytmusic:a', title: 'Song A', artist: 'A', durationMs: 200_000, lastLyricMs: 194_000 },
      { id: 'ytmusic:b', title: 'Song B', artist: 'B', durationMs: 200_000, firstLyricMs: 4000, introOffsetMs: 6000 },
      { preset: 'auto', bars: 4, smartSkip: false }
    );
    expect(latePlan.skipOutSec).toBeLessThanOrEqual(4);

    const root = process.cwd();
    const pageSrc = fs.readFileSync(path.join(root, 'src/app/page.tsx'), 'utf-8');
    const ytPlayerSrc = fs.readFileSync(path.join(root, 'src/components/player/YouTubeMusicPlayer.tsx'), 'utf-8');
    const liveMixSrc = fs.readFileSync(path.join(root, 'src/engine/flow/liveMix.ts'), 'utf-8');
    expect(pageSrc).toContain('<YouTubeMusicPlayer videoId={videoId} />');
    expect(pageSrc.includes('<YouTubeMusicPlayer key={videoId}')).toBe(false);
    expect(ytPlayerSrc).toContain('createLiveMixPlanner(');
    expect(ytPlayerSrc).toContain('evaluateLiveMixFrame(');
    expect(liveMixSrc).toContain('computeSmartDjTransition(');
    expect(liveMixSrc).toContain('evaluateStrategyDspFrame(');
    expect(ytPlayerSrc).toContain('applyDeckMixFrame(cf.outgoingSlot, djFrame.outgoing)');
    expect(ytPlayerSrc).toContain('applyDeckMixFrame(cf.incomingSlot, djFrame.incoming)');
    expect(ytPlayerSrc).toContain('getSharedSoundCore');
  });
});
