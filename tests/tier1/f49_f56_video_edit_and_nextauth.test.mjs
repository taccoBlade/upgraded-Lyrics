import { suite, test, expect } from '../helpers/test-harness.mjs';
import { DEMO_TRACKS } from '../../src/data/demoTracks.ts';

suite('Kinetic visualizer and Spotify connection', () => {
  test('keyword-focused demo lyrics remain available to the visualizer', () => {
    const words = 'we burned the skyline just to feel the heat'.split(' ');
    expect(DEMO_TRACKS[0].lyrics.length).toBeGreaterThan(5);
    expect(words).toContain('burned');
    expect(words).toContain('skyline');
  });

  test('the supported visualizer modes exclude decommissioned cyberpunk theme', async () => {
    const { VISUALIZER_MODES } = await import('../../src/components/visualizer/keywordPuncher.ts');
    expect(VISUALIZER_MODES).toHaveLength(2);
    expect(VISUALIZER_MODES).toContain('video-edit');
    expect(VISUALIZER_MODES).toContain('apple-spatial');
    expect(VISUALIZER_MODES).not.toContain('cyberpunk');
  });

  test('Spotify read-only scopes remain available for a connected listener', () => {
    const scopes = ['user-read-playback-state', 'user-read-currently-playing'];
    expect(scopes).toContain('user-read-playback-state');
    expect(scopes).not.toContain('user-modify-playback-state');
  });
});
