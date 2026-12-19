import { suite, test, expect } from '../helpers/test-harness.mjs';
import { startSleepTimer, sleepFrame } from '../../src/lib/sleepTimer.ts';
import fs from 'node:fs';
import path from 'node:path';

const dockSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/player/PersistentPlaybackDock.tsx'),
  'utf-8'
);
const dockCss = fs.readFileSync(
  path.join(process.cwd(), 'src/components/player/PersistentPlaybackDock.module.css'),
  'utf-8'
);

suite('Tier 1 (F84): Floating Playback Dock Responsive Layout & Proportion', () => {
  test('Desktop player width hugs content cleanly up to 640px without hard 512px clamping', () => {
    expect(dockSrc).toContain('640px');
    expect(dockSrc).not.toContain('sm:max-w-lg');
  });

  test('Uses CSS container queries for responsive width adaptation and overflow controls', () => {
    expect(dockCss).toContain('container-type: inline-size');
    expect(dockCss).toContain('@container dock (max-width: 720px)');
    expect(dockCss).toContain('@container dock (max-width: 579px)');
    expect(dockCss).toContain('@container dock (max-width: 460px)');
    expect(dockSrc).toContain('MoreHorizontal');
    expect(dockSrc).toContain('Floating Mini');
  });

  test('Track info uses flexible non-rigid sizing and controls prevent shrinking', () => {
    expect(dockCss).toContain('flex: 1 1 auto');
    expect(dockCss).toContain('min-width: 110px');
    expect(dockCss).toContain('flex-shrink: 0');
  });

  test('Timestamps enforce tabular-nums and long titles animate strictly on hover or focus', () => {
    expect(dockSrc).toContain('tabular-nums');
    expect(dockCss).toContain('font-variant-numeric: tabular-nums');
    expect(dockCss).toContain('.trackText:hover');
    expect(dockCss).toContain('.trackText:focus-within');
    expect(dockCss).toContain('prefers-reduced-motion: no-preference');
  });

  test('Dock collapse/expand avoids FLIP layout distortion, ControlBar renders Music label, and FLORA clears stale lyrics', () => {
    expect(dockSrc).not.toContain('layout={{');
    expect(dockSrc).not.toMatch(/<motion\.(aside|div)[^>]*\slayout[\s>]/);
    expect(dockSrc).toMatch(/ref=\{overflowRef\}[\s\S]*?aria-haspopup="menu"/);

    const controlBarSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/navigation/ControlBar.tsx'),
      'utf8'
    );
    expect(controlBarSrc).toContain('>Unreleased<');
    expect(controlBarSrc).toContain('>Music<');

    const floraSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/visualizer/themes/TypeGardenTheme.tsx'),
      'utf8'
    );
    expect(floraSrc).toContain('activeTrackKeyRef');
    expect(floraSrc).toContain('wallClockRef');
    expect(floraSrc).toContain('coverBoxRef');
    expect(floraSrc).toContain('gardenSpecRef.current = null');
    expect(floraSrc).toContain('blooms.clear()');
  });

  test('Places dual-deck crossfader MixToggleButton beside SleepButton on left side without Shuffle arrows', () => {
    expect(dockSrc).toMatch(/leftUtilityGroup[\s\S]*?<SleepButton\s*\/>\s*<MixToggleButton\s*\/>/);
    expect(dockSrc).toContain('function DjMixIcon(');
    expect(dockSrc).toContain('MIX_INTENSITY_OPTIONS');
    expect(dockSrc).toContain("id: 'crossfade'");
    expect(dockSrc).toContain("id: 'light'");
    expect(dockSrc).toContain("id: 'heavy'");
    expect(dockSrc).toContain('aria-label="DJ Mix intensity"');
    expect(dockSrc).toContain('<span>{shortLabel}</span>');
    expect(dockSrc).not.toMatch(/MixToggleButton[\s\S]*?Shuffle/);
    expect(dockCss).toContain('.leftUtilityGroup');
    expect(dockCss).toContain('.mixBtn');
    expect(dockCss).toContain('.mixPanel');
  });
});

suite('Sleep timer', () => {
  const clock = { currentTimeMs: 0, durationMs: 180000, currentTrack: { id: 'one' } };
  test('All presets use a wall deadline and fade smoothly to silence across songs', () => {
    for (const minutes of [15, 30, 60]) {
      const timer = startSleepTimer(minutes, clock, 100);
      const end = minutes * 60000 + 100;
      const next = { ...clock, currentTrack: { id: 'two' } };
      expect(sleepFrame(timer, next, end - 45000).gain).toBe(1);
      let last = 1;
      for (let ms = 45000; ms > 0; ms -= 100) {
        const frame = sleepFrame(timer, next, end - ms);
        expect(frame.gain <= last && frame.gain >= 0).toBe(true);
        last = frame.gain;
      }
      expect(last).toBe(0);
      expect(sleepFrame(timer, next, end + 30000).expired).toBe(true);
    }
  });

  test('End of track follows seeks, pauses and short remaining durations', () => {
    const short = { ...clock, currentTimeMs: 170000 };
    const timer = startSleepTimer('end', short, 0);
    expect(sleepFrame(timer, short, 100000).gain).toBe(1);
    expect(sleepFrame(timer, { ...short, currentTimeMs: 176000 }).gain < 0.5).toBe(true);
    expect(sleepFrame(timer, clock).gain).toBe(1);
    expect(sleepFrame(timer, { ...short, currentTimeMs: 180000 }).expired).toBe(true);
    expect(sleepFrame(timer, { ...clock, durationMs: 0 }).expired).toBe(false);
  });
});
