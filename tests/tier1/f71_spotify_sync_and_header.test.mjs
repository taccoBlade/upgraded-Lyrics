import { test, expect } from '../helpers/test-harness.mjs';
import { parseSpotifyUrl } from '../../src/lib/spotifyUrl.ts';
import { VISUALIZER_THEMES, getThemeMeta } from '../../src/components/visualizer/themes/ThemeRegistry.ts';
import { useSpotifyStore } from '../../src/stores/useSpotifyStore.ts';
import { usePlayerStore, DEFAULT_SYNC_OFFSET_MS } from '../../src/stores/usePlayerStore.ts';

test('parseSpotifyUrl: successfully extracts track IDs with localized intl paths', () => {
  const url1 = 'https://open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT?si=b303490710604b9c';
  const res1 = parseSpotifyUrl(url1);
  expect(res1).not.toBe(null);
  expect(res1.type).toBe('track');
  expect(res1.id).toBe('4cOdK2wGLETKBW3PvgPWqT');
  expect(res1.uri).toBe('spotify:track:4cOdK2wGLETKBW3PvgPWqT');
});

test('parseSpotifyUrl: successfully extracts playlist IDs with localized intl paths and query params', () => {
  const url = 'https://open.spotify.com/intl-fr/playlist/37i9dQZF1DXcBWIGoYBM5M?si=e7f02ecbe7384ec1';
  const res = parseSpotifyUrl(url);
  expect(res).not.toBe(null);
  expect(res.type).toBe('playlist');
  expect(res.id).toBe('37i9dQZF1DXcBWIGoYBM5M');
  expect(res.uri).toBe('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M');
});

test('parseSpotifyUrl: successfully extracts album IDs and standard web URLs', () => {
  const url = 'https://open.spotify.com/album/4SZko61aMnmgvEGfhgY7ig';
  const res = parseSpotifyUrl(url);
  expect(res).not.toBe(null);
  expect(res.type).toBe('album');
  expect(res.id).toBe('4SZko61aMnmgvEGfhgY7ig');
});

test('parseSpotifyUrl: successfully handles raw spotify: URI format', () => {
  const uri = 'spotify:track:7qiZfU4dY1lWllzX7mPBI3';
  const res = parseSpotifyUrl(uri);
  expect(res).not.toBe(null);
  expect(res.type).toBe('track');
  expect(res.id).toBe('7qiZfU4dY1lWllzX7mPBI3');
});

test('ThemeRegistry: total theme count is 13 and getThemeMeta correctly looks up metadata', () => {
  expect(VISUALIZER_THEMES).toHaveLength(13);
  const atlas = getThemeMeta('atlas');
  expect(atlas).not.toBe(undefined);
  expect(atlas.name).toBe('ATLAS');
  expect(atlas.accentColor).toBe('#FF3B2F');
  const vandal = getThemeMeta('vandal');
  expect(vandal).not.toBe(undefined);
  expect(vandal.name).toBe('PUNK');
  expect(vandal.accentColor).toBe('#FF1E8A');
  const unsent = getThemeMeta('unsent');
  expect(unsent).not.toBe(undefined);
  expect(unsent.name).toBe('LEFT ON READ');
  expect(unsent.accentColor).toBe('#2B7FFF');
  const depth = getThemeMeta('depth-flow');
  expect(depth).not.toBe(undefined);
  expect(depth.name).toBe('DEPTH');
  expect(depth.accentColor).toBe('#E2E8F0');
  const flora = getThemeMeta('type-garden');
  expect(flora).not.toBe(undefined);
  expect(flora.name).toBe('FLORA');
  expect(flora.accentColor).toBe('#FF1400');

  const overworld = getThemeMeta('overworld');
  expect(overworld).not.toBe(undefined);
  expect(overworld.name).toBe('CRAFT WORLD');
  expect(overworld.accentColor).toBe('#55FF55');

  const swiss = getThemeMeta('swiss-editorial');
  expect(swiss).not.toBe(undefined);
  expect(swiss.name).toBe('EDITORIAL');
  expect(swiss.accentColor).toBe('#FF3B30');

  const decommissioned = [
    'liquid-chrome',
    'newspaper',
    'vhs-memory',
    'cyberpunk',
    'bouncing-ball',
    'glitchcore',
    'heartbreak',
    'mirror-world',
    'video-edit',
    'apple-spatial',
    'emotional-damage',
    'riot-zone',
    'abyssal-trench',
  ];
  for (const id of decommissioned) {
    expect(getThemeMeta(id)).toBe(undefined);
  }
  expect(getThemeMeta('constellation')?.accentColor).toBe('#E2B857');
});

test('useSpotifyStore: initAuth automatically switches to spotify mode when credentials exist', () => {
  usePlayerStore.setState({ isPlaying: false, preferredPlaybackSource: 'auto' });
  useSpotifyStore.getState().setToken('mock_access_token_123', 3600);
  
  const player = usePlayerStore.getState();
  const spotify = useSpotifyStore.getState();
  expect(player.mode).toBe('spotify');
  expect(spotify.isAuthenticated).toBe(true);
  expect(spotify.isPolling).toBe(true);

  spotify.stopPolling();
});

test('ControlBar & Player Actions: HUD, Playback Toggle and Visual Intensity', () => {
  const player = usePlayerStore.getState();
  const initHud = player.isHudVisible;
  player.toggleHud();
  expect(usePlayerStore.getState().isHudVisible).toBe(!initHud);
  player.toggleHud(); // revert

  const initPlaying = player.isPlaying;
  player.togglePlay();
  expect(usePlayerStore.getState().isPlaying).toBe(!initPlaying);
  player.togglePlay(); // revert

  player.setVisualIntensity('high');
  expect(usePlayerStore.getState().visualIntensity).toBe('high');
  player.setVisualIntensity('medium'); // revert

  // Sync timing offset tests (clamping between -2000 and 2000)
  player.setSyncOffsetMs(-150);
  expect(usePlayerStore.getState().syncOffsetMs).toBe(-150);
  player.setSyncOffsetMs(3500); // Exceeds upper bound
  expect(usePlayerStore.getState().syncOffsetMs).toBe(2000);
  player.setSyncOffsetMs(-4000); // Exceeds lower bound
  expect(usePlayerStore.getState().syncOffsetMs).toBe(-2000);
  expect(DEFAULT_SYNC_OFFSET_MS).toBe(0);
  player.setSyncOffsetMs(DEFAULT_SYNC_OFFSET_MS); // Reset
  expect(usePlayerStore.getState().syncOffsetMs).toBe(0);
});

test('KRC Parser: successfully decrypts and parses word-level millisecond timestamps', async () => {
  const { parseKrc } = await import('../../src/lib/krcParser.ts');
  const sampleKrc = `
[ti:Somebody Else]
[ar:The 1975]
[offset:0]
[23187,7488]<0,260,0>So <260,270,0>I <530,2219,0>heard <2749,190,0>you <2939,2179,0>found <5118,410,0>somebody <5528,1960,0>else
[32865,6300]<0,200,0>And <200,130,0>at <330,2280,0>first <2610,190,0>I <2800,1720,0>thought <4520,200,0>it <4720,300,0>was <5020,190,0>a <5210,1090,0>lie
  `;

  const lines = parseKrc(sampleKrc);
  expect(lines).toHaveLength(2);

  // Line 1 checks
  expect(lines[0].timeMs).toBe(23187);
  expect(lines[0].text).toBe("So I heard you found somebody else");
  expect(lines[0].words).toHaveLength(7);
  expect(lines[0].words[0].text).toBe("So");
  expect(lines[0].words[0].startMs).toBe(23187);
  expect(lines[0].words[0].endMs).toBe(23187 + 260);
  expect(lines[0].words[0].isEstimated).toBe(false);

  // Word "heard" check
  expect(lines[0].words[2].text).toBe("heard");
  expect(lines[0].words[2].startMs).toBe(23187 + 530);
  expect(lines[0].words[2].endMs).toBe(23187 + 530 + 2219);
  expect(lines[0].words[2].isEstimated).toBe(false);

  // Line 2 checks
  expect(lines[1].timeMs).toBe(32865);
  expect(lines[1].words[0].text).toBe("And");
  expect(lines[1].words[0].startMs).toBe(32865);
});

test('Guest sessions have no visitor reporting endpoint or mounted tracker', async () => {
  const fs=await import('node:fs');
  expect(fs.existsSync(new URL('../../src/app/api/telemetry/session/route.ts',import.meta.url))).toBe(false);
  const layout=fs.readFileSync(new URL('../../src/app/layout.tsx',import.meta.url),'utf8');
  expect(layout.includes('TelemetryTracker')).toBe(false);
});
