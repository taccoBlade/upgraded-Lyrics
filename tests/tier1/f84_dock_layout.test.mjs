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
  test('Desktop player width expands cleanly to ~800px centered without hard 512px clamping', () => {
    expect(dockSrc).toContain('max-w-[800px]');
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
    expect(dockCss).toContain('flex: 1 1 180px');
    expect(dockCss).toContain('min-width: 150px');
    expect(dockCss).toContain('flex-shrink: 0');
  });

  test('Timestamps enforce tabular-nums and long titles animate strictly on hover or focus', () => {
    expect(dockSrc).toContain('tabular-nums');
    expect(dockCss).toContain('font-variant-numeric: tabular-nums');
    expect(dockCss).toContain('.trackText:hover');
    expect(dockCss).toContain('.trackText:focus-within');
    expect(dockCss).toContain('prefers-reduced-motion: no-preference');
  });
});
