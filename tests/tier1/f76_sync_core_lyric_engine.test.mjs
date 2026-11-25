/**
 * Tier 1 — Milestone 9: SyncCore, Lyric Alignment, Vocal Onset Detection,
 * LRC Parser & 60 FPS FrameBus Synchronization
 */

import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  SyncCore,
  parseLrc,
  LyricsService,
  calculateVocalOnsetMargin,
  calculateWordPhoneticWeight,
  CjkSegmenterCache,
  findActiveLineIndex,
  calculateTransitProgress,
} from '@/engine/sync';

suite('Tier 1 (F76): SyncCore, Lyric Synchronization & Onset Detection', () => {
  test('calculateVocalOnsetMargin enforces GATEKEEP Rule 3 strictly', () => {
    // Word-synced lyrics: strictly 0 margin to prevent onset delay
    expect(calculateVocalOnsetMargin(1000, true)).toBe(0);
    expect(calculateVocalOnsetMargin(3000, true)).toBe(0);

    // Negative or zero gap
    expect(calculateVocalOnsetMargin(0, false)).toBe(0);
    expect(calculateVocalOnsetMargin(-100, false)).toBe(0);

    // Standard line-level gap: clamped between 120ms and 380ms, up to 18% ceiling
    const gap1 = 2000; // 7.5% is 150ms. 18% ceiling is 360ms. Margin should be 150.
    expect(calculateVocalOnsetMargin(gap1, false)).toBe(150);

    const gapSmall = 500; // 7.5% is 38ms -> clamp to 120ms. But 18% ceiling is 90ms -> min(90, 120) = 90
    expect(calculateVocalOnsetMargin(gapSmall, false)).toBe(90);

    const gapLarge = 8000; // 7.5% is 600ms -> clamp to 380ms. Ceiling is 1440ms -> min(1440, 380) = 380
    expect(calculateVocalOnsetMargin(gapLarge, false)).toBe(380);
  });

  test('calculateWordPhoneticWeight weights function words, long words, and punctuation', () => {
    // Function words get 0.6 reduction
    const theWeight = calculateWordPhoneticWeight('the');
    expect(theWeight < 3.0).toBe(true);

    // Multisyllabic expansion (>= 7 chars)
    const longWordWeight = calculateWordPhoneticWeight('constellation');
    expect(longWordWeight > 13).toBe(true);

    // Punctuation bonuses
    const commaWord = calculateWordPhoneticWeight('hello,');
    const plainWord = calculateWordPhoneticWeight('hello');
    expect(commaWord > plainWord).toBe(true);
  });

  test('CjkSegmenterCache segments CJK tokens and memoizes results', () => {
    const cache = CjkSegmenterCache.getInstance();
    const text = '君の名は。新海誠監督作品';
    const tokens1 = cache.segment(text);
    expect(tokens1.length > 0).toBe(true);

    // Second call should return cached instance
    const tokens2 = cache.segment(text);
    expect(tokens1).toEqual(tokens2);
  });

  test('parseLrc parses standard LRC timestamps and synthesizes word timings', () => {
    const lrc = `
[ti:BAND4BAND]
[ar:Central Cee]
[00:13.61] I'm not in the mood 'cause my flight delayed
[00:15.90] So I jumped on a private jet and
    `.trim();

    const lines = parseLrc(lrc, 120000);
    expect(lines.length).toBe(2);
    expect(lines[0].timeMs).toBe(13610);
    expect(lines[0].text).toBe("I'm not in the mood 'cause my flight delayed");
    expect(lines[0].words && lines[0].words.length > 0).toBe(true);

    // First word starts at line start + onset margin
    const firstWord = lines[0].words[0];
    expect(firstWord.startMs >= 13610).toBe(true);
    expect(firstWord.endMs > firstWord.startMs).toBe(true);

    // Second line starts at 15900ms
    expect(lines[1].timeMs).toBe(15900);
  });

  test('parseLrc parses Enhanced LRC explicit word timestamps', () => {
    const enhancedLrc = `
[00:10.00] <00:10.00> Hello <00:10.50> beautiful <00:11.20> world <00:11.80>
    `.trim();

    const lines = parseLrc(enhancedLrc, 60000);
    expect(lines.length).toBe(1);
    expect(lines[0].timeMs).toBe(10000);
    expect(lines[0].words?.length).toBe(3);
    expect(lines[0].words?.[0].text).toBe('Hello');
    expect(lines[0].words?.[0].startMs).toBe(10000);
    expect(lines[0].words?.[0].endMs).toBe(10500);
    expect(lines[0].words?.[0].isEstimated).toBe(false);
  });

  test('findActiveLineIndex finds active line via fast binary search', () => {
    const lines = [
      { timeMs: 10000, text: 'Line 1' },
      { timeMs: 20000, text: 'Line 2' },
      { timeMs: 30000, text: 'Line 3' },
    ];

    expect(findActiveLineIndex(lines, 5000)).toBe(-1);
    expect(findActiveLineIndex(lines, 10000)).toBe(0);
    expect(findActiveLineIndex(lines, 15000)).toBe(0);
    expect(findActiveLineIndex(lines, 20000)).toBe(1);
    expect(findActiveLineIndex(lines, 35000)).toBe(2);
  });

  test('calculateTransitProgress smooths cubic Bezier interpolation', () => {
    expect(calculateTransitProgress(1000, 1000, 1500)).toBe(0.0);
    expect(calculateTransitProgress(1500, 1000, 1500)).toBe(1.0);
    const mid = calculateTransitProgress(1250, 1000, 1500);
    expect(mid >= 0.4 && mid <= 0.6).toBe(true);
  });

  test('SyncCore evaluates 60 FPS WordSyncState and handles transit between words', () => {
    const core = new SyncCore();
    const lrc = `
[00:05.00] <00:05.00> Gatekeep <00:06.00> Engine <00:07.00>
    `.trim();

    const lines = parseLrc(lrc, 30000);
    core.loadLyrics(lines, 30000);

    // Active line
    const activeIdx = core.findActiveLineIndex(5500);
    expect(activeIdx).toBe(0);

    // At 5500ms, first word is active ('Gatekeep')
    const state = core.resolveWordSyncState(5500, 0);
    expect(state.activeWordIndex).toBe(0);
    expect(state.activeWord?.text).toBe('Gatekeep');
    expect(state.progress > 0).toBe(true);
    expect(state.wordProgress > 0).toBe(true);

    // Test sync offset calibration
    core.setSyncOffsetMs(500);
    expect(core.config.syncOffsetMs).toBe(500);
    const offsetActiveIdx = core.findActiveLineIndex(4600);
    // 4600 + 500 = 5100 >= 5000ms
    expect(offsetActiveIdx).toBe(0);
  });

  test('LyricsService cleans titles and artists correctly', () => {
    const svc = LyricsService.getInstance();
    expect(svc.cleanTitle('BAND4BAND (feat. Lil Baby)')).toBe('BAND4BAND');
    expect(svc.cleanTitle('Passionfruit - Single Version')).toBe('Passionfruit');
    expect(svc.cleanArtist('Central Cee, Lil Baby')).toBe('Central Cee');
    expect(svc.cleanArtist('Drake / 21 Savage')).toBe('Drake');
  });
});
