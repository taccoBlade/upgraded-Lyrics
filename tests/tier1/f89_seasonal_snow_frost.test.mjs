import { suite, test, expect } from '../helpers/test-harness.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { usePlayerStore } from '../../src/stores/usePlayerStore.ts';

suite('Tier 1 (F89): Consolidated Seasonal Snow & Frosted UI Panels', () => {
  test('usePlayerStore manages isSnowVisible state via toggleSnow and setIsSnowVisible', () => {
    const initial = usePlayerStore.getState().isSnowVisible;
    expect(typeof initial).toBe('boolean');

    usePlayerStore.getState().toggleSnow();
    expect(usePlayerStore.getState().isSnowVisible).toBe(!initial);

    usePlayerStore.getState().setIsSnowVisible(true);
    expect(usePlayerStore.getState().isSnowVisible).toBe(true);

    usePlayerStore.getState().setIsSnowVisible(false);
    expect(usePlayerStore.getState().isSnowVisible).toBe(false);

    usePlayerStore.getState().setIsSnowVisible(initial);
  });

  test('Snow particle engine is consolidated into Snowfall.tsx and shared with OverworldSnow', () => {
    const root = process.cwd();
    const snowfallSrc = fs.readFileSync(
      path.join(root, 'src/components/seasonal/Snowfall.tsx'),
      'utf8'
    );
    const overworldSnowSrc = fs.readFileSync(
      path.join(root, 'src/components/visualizer/themes/Overworld/OverworldSnow.tsx'),
      'utf8'
    );

    expect(snowfallSrc).toContain('export function ParticleField');
    expect(snowfallSrc).toContain('export function SeasonalSnow');
    expect(snowfallSrc).toContain("visualizerMode !== 'overworld'");
    expect(overworldSnowSrc).toContain("@/components/seasonal/Snowfall");
    expect(
      fs.existsSync(path.join(root, 'src/components/visualizer/themes/Overworld/OverworldSnow.module.css'))
    ).toBe(false);
  });

  test('Frosted winter panels and snow toggle pill are wired without breaking OLED mode', () => {
    const root = process.cwd();
    const globalsCss = fs.readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
    const profileModalSrc = fs.readFileSync(path.join(root, 'src/components/modals/LoginGateModal.tsx'), 'utf8');
    const dockSrc = fs.readFileSync(path.join(root, 'src/components/player/PersistentPlaybackDock.tsx'), 'utf8');
    const pageSrc = fs.readFileSync(path.join(root, 'src/app/page.tsx'), 'utf8');

    expect(globalsCss).toContain('.winter-frost::before');
    expect(globalsCss).toContain('.winter-frost-subtle::after');
    expect(globalsCss).toContain("html[data-oled='true'] .winter-frost::before");
    expect(profileModalSrc).toContain('Seasonal snow');
    expect(profileModalSrc).toContain('toggleSnow');
    expect(dockSrc).toContain('winter-frost');
    expect(pageSrc).toContain('<SeasonalSnow />');
    expect(pageSrc).toContain('gatekeep_seasonal_snow_v1');
  });
});
