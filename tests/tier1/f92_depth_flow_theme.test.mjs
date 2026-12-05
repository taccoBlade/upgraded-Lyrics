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
  buildDepthFlowWordTimeline,
  findDepthFlowActiveIndex,
  computeDepthFlowWordTargets,
} = await import('../../src/components/visualizer/themes/depthFlowMath.ts');

suite('Tier 1 (F92): DEPTH Relaxed 3D Flow & Mobile Shader Precision', () => {
  test('Word timeline flattens lines, resolves nextWordStartMs, and tags emotional keywords', () => {
    const timeline = buildDepthFlowWordTimeline(
      [
        {
          timeMs: 1000,
          text: 'And deserve me',
          words: [
            { text: 'And', startMs: 1000, endMs: 1300 },
            { text: 'deserve', startMs: 1350, endMs: 2100 },
            { text: 'me', startMs: 2120, endMs: 2400 },
          ],
        },
        {
          timeMs: 2500,
          text: 'coming home',
          words: [
            { text: 'coming', startMs: 2500, endMs: 2950 },
            { text: 'home', startMs: 2980, endMs: 3400 },
          ],
        },
      ],
      10000
    );

    expect(timeline).toHaveLength(5);
    expect(timeline[0].nextWordStartMs).toBe(1350);
    expect(timeline[0].isKeyword).toBe(false);
    expect(timeline[1].isKeyword).toBe(true);
    expect(timeline[2].nextWordStartMs).toBe(2500);
    expect(findDepthFlowActiveIndex(timeline, 1500)).toBe(1);
    expect(findDepthFlowActiveIndex(timeline, 500)).toBe(-1);
  });

  test('Incoming words glide gently from separated upper-depth planes and dissolve calmly without camera lunge', () => {
    const timeline = buildDepthFlowWordTimeline(
      [
        {
          timeMs: 1000,
          text: 'And fire burning bright',
          words: [
            { text: 'And', startMs: 1000, endMs: 1350 },
            { text: 'fire', startMs: 1400, endMs: 2000 },
            { text: 'burning', startMs: 2050, endMs: 2500 },
            { text: 'bright', startMs: 2550, endMs: 3000 },
          ],
        },
      ],
      10000
    );

    const duringFire = computeDepthFlowWordTargets(timeline, 1460, 820, false);
    const andDespawn = duringFire.find((t) => t.word.text === 'And');
    const fireActive = duringFire.find((t) => t.word.text === 'fire');
    const burningNext = duringFire.find((t) => t.word.text === 'burning');
    const brightLater = duringFire.find((t) => t.word.text === 'bright');

    expect(fireActive?.role).toBe('active');
    expect(fireActive?.word.isKeyword).toBe(true);
    expect(fireActive?.scale).toBe(1.09);
    expect(fireActive?.zPx).toBe(0);

    // Finished word softens quietly without lunging toward the camera
    expect(andDespawn?.role).toBe('despawning');
    expect((andDespawn?.zPx ?? 1) <= 0).toBe(true);
    expect((andDespawn?.scale ?? 2) < 1.05).toBe(true);

    // Upcoming words sit in calm separated lanes above & behind
    expect(burningNext?.role).toBe('incoming');
    expect((burningNext?.yPx ?? 0) <= -100).toBe(true);
    expect((burningNext?.zPx ?? 0) <= -120).toBe(true);

    expect(brightLater?.role).toBe('incoming');
    expect((brightLater?.yPx ?? 0) < (burningNext?.yPx ?? 0)).toBe(true);
    expect((brightLater?.zPx ?? 0) < (burningNext?.zPx ?? 0)).toBe(true);

    const settled = computeDepthFlowWordTargets(timeline, 1900, 820, false);
    expect(settled.some((t) => t.word.text === 'And')).toBe(false);
    expect(settled.find((t) => t.word.text === 'fire')?.blurPx).toBe(0);
  });

  test('Reduced motion disables Z travel and gaussian blur', () => {
    const timeline = buildDepthFlowWordTimeline(
      [
        {
          timeMs: 1000,
          text: 'mine',
          words: [{ text: 'mine', startMs: 1000, endMs: 1800 }],
        },
      ],
      10000
    );

    const targets = computeDepthFlowWordTargets(timeline, 1300, 820, true);
    expect(targets[0].zPx).toBe(0);
    expect(targets[0].blurPx).toBe(0);
  });

  test('DEPTH uses neutral white styling without colored halos and Thermal guards mobile fp16 precision', () => {
    const depthSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/visualizer/themes/DepthFlowTheme.tsx'),
      'utf8'
    );
    const thermalSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/visualizer/ThermalFlirLyrics.tsx'),
      'utf8'
    );

    expect(depthSrc).not.toContain('keywordHaloRef');
    expect(depthSrc).not.toContain('keywordStreakRef');
    expect(thermalSrc).toContain('GL_FRAGMENT_PRECISION_HIGH');
    expect(thermalSrc).toContain('precision highp float');
    expect(thermalSrc).not.toContain('43758.5453');
    expect(fs.existsSync(path.join(process.cwd(), 'public/themes/previews/depth-flow.svg'))).toBe(true);
  });
});
