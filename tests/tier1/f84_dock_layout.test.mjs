import { suite, test, expect } from '../helpers/test-harness.mjs';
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
    expect(floraSrc).toContain('coverSpecRef');
  });
});
