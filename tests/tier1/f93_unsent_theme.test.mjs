import { suite, test, expect } from '../helpers/test-harness.mjs';
import { register } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered
}

const {
  buildUnsentConversation,
  resolveUnsentEntranceTiming,
  resolveUnsentTimelineState,
} = await import('../../src/components/visualizer/themes/unsentConversation.ts');

suite('Tier 1 (F93): UNSENT. Conversational Lyrics Theme', () => {
  test('Groups rapid consecutive phrases and switches speaker turns on questions and pauses', () => {
    const lyrics = [
      { timeMs: 1000, text: 'I waited up all night' },
      { timeMs: 2200, text: 'Did you make it home?' },
      { timeMs: 4200, text: 'Yeah I just got back' },
      { timeMs: 5600, text: 'Sorry I went dark' },
      { timeMs: 12500, text: 'Still burning in the midnight haze!' },
    ];

    const conv = buildUnsentConversation(lyrics, 20000, 'seed-track');
    expect(conv).toHaveLength(5);

    expect(conv[0].side).toBe(conv[1].side);
    expect(conv[0].isGroupStart).toBe(true);
    expect(conv[0].isGroupEnd).toBe(false);
    expect(conv[1].isGroupEnd).toBe(true);

    expect(conv[2].side).not.toBe(conv[1].side);
    expect(conv[2].isGroupStart).toBe(true);
    expect(conv[3].side).toBe(conv[2].side);

    expect(conv[4].side).not.toBe(conv[3].side);
    expect(conv[4].emotionalIntensity > 0).toBe(true);
  });

  test('Never leaks future lyrics and reconstructs state cleanly when seeking forward or backward', () => {
    const lyrics = [
      { timeMs: 2000, text: 'first thought' },
      { timeMs: 5000, text: 'second thought' },
      { timeMs: 8500, text: 'final unsent line' },
    ];
    const conv = buildUnsentConversation(lyrics, 16000, 'track-seek');

    const beforeStart = resolveUnsentTimelineState(conv, 400, 16000);
    expect(beforeStart.activeIndex).toBe(-1);
    expect(beforeStart.visibleMessages).toHaveLength(0);

    const atEnd = resolveUnsentTimelineState(conv, 10200, 16000);
    expect(atEnd.activeIndex).toBe(2);
    expect(atEnd.visibleMessages).toHaveLength(3);
    expect(atEnd.activeReceipt?.label).toBe('Read');

    const backToFirst = resolveUnsentTimelineState(conv, 2300, 16000);
    expect(backToFirst.activeIndex).toBe(0);
    expect(backToFirst.visibleMessages).toHaveLength(1);
    expect(backToFirst.visibleMessages[0].text).toBe('first thought');
  });

  test('Shows three-dot typing before normal lyrics, skips rapid verses, and adapts animation pace', () => {
    const normalLyrics = [
      { timeMs: 2000, text: 'Did you get home?' },
      { timeMs: 4200, text: 'Just walked in now' },
    ];
    const normalConv = buildUnsentConversation(normalLyrics, 10000, 'normal');
    // Right before 4200ms lyric (turn switch), typing indicator shows naturally
    const preReply = resolveUnsentTimelineState(normalConv, 3600, 10000);
    expect(preReply.typingSide).toBe(normalConv[1].side);

    const rapidLyrics = [
      { timeMs: 1000, text: 'Quick line one' },
      { timeMs: 1380, text: 'Quick line two?' },
      { timeMs: 1750, text: 'Quick reply' },
    ];
    const conv = buildUnsentConversation(rapidLyrics, 10000, 'rapid');
    expect(resolveUnsentTimelineState(conv, 1620, 10000).typingSide).toBe(null);

    const fastTiming = resolveUnsentEntranceTiming(conv[2].paceMs);
    const slowTiming = resolveUnsentEntranceTiming(1800);
    expect(fastTiming.durationHintSec < slowTiming.durationHintSec).toBe(true);
    expect(fastTiming.stiffness > slowTiming.stiffness).toBe(true);
  });

  test('Instrumental gaps show temporary typing indicator that disappears silently before returning', () => {
    const lyrics = [
      { timeMs: 1000, text: 'start here' },
      { timeMs: 11000, text: 'back after silence' },
    ];
    const conv = buildUnsentConversation(lyrics, 18000, 'gap-track');

    const earlyTease = resolveUnsentTimelineState(conv, 3600, 18000);
    expect(earlyTease.typingSide).not.toBe(null);

    const silentMiddle = resolveUnsentTimelineState(conv, 7200, 18000);
    expect(silentMiddle.typingSide).toBe(null);

    const anticipation = resolveUnsentTimelineState(conv, 10100, 18000);
    expect(anticipation.typingSide).toBe(conv[1].side);
  });

  test('Marks very long silent breaks with timestamp separators and keeps dedicated portrait/landscape CSS rules', () => {
    const spaced = buildUnsentConversation(
      [
        { timeMs: 1000, text: 'before break' },
        { timeMs: 24000, text: 'after long instrumental' },
      ],
      35000,
      'break-track'
    );
    expect(spaced[1].isTimeSeparatorBefore).toBe(true);

    const cssSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/visualizer/themes/UnsentTheme.module.css'),
      'utf8'
    );
    expect(cssSrc).toContain('max-aspect-ratio: 4 / 5');
    expect(cssSrc).toContain('animation-play-state: paused');
    expect(cssSrc).toContain('prefers-reduced-motion: reduce');
    expect(cssSrc).toContain('flex-shrink: 0');
    expect(fs.existsSync(path.join(process.cwd(), 'public/themes/previews/unsent.svg'))).toBe(true);

    const unsentSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/visualizer/themes/UnsentTheme.tsx'),
      'utf8'
    );
    expect(unsentSrc.includes('inner.scrollHeight - vp.clientHeight')).toBe(false);
    expect(unsentSrc.includes('(-scrollYRef.current)')).toBe(false);
  });
});
