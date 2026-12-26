import { suite, test, expect } from '../helpers/test-harness.mjs';
import { register } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered
}

const { verifyOwnerRequestWithVerifier } = await import('../../src/lib/account/ownerAuth.ts');
const { DEFAULT_OWNER_STUDIO_CONFIG, sanitizeOwnerStudioConfig } = await import(
  '../../src/lib/account/studioSettings.ts'
);
const { shouldSuppressHudDim } = await import(
  '../../src/components/navigation/HudActivityController.tsx'
);
const { usePlayerStore } = await import('../../src/stores/usePlayerStore.ts');
const { useSpotifyStore } = await import('../../src/stores/useSpotifyStore.ts');

const root = process.cwd();
const studioRouteSrc = fs.readFileSync(path.join(root, 'src/app/api/account/studio/route.ts'), 'utf8');
const dockSrc = fs.readFileSync(path.join(root, 'src/components/player/PersistentPlaybackDock.tsx'), 'utf8');
const audioCtrlSrc = fs.readFileSync(path.join(root, 'src/components/player/AudioController.tsx'), 'utf8');
const ytPlayerSrc = fs.readFileSync(path.join(root, 'src/components/player/YouTubeMusicPlayer.tsx'), 'utf8');
const liveMixSrc = fs.readFileSync(path.join(root, 'src/engine/flow/liveMix.ts'), 'utf8');
const controlBarSrc = fs.readFileSync(path.join(root, 'src/components/navigation/ControlBar.tsx'), 'utf8');
const welcomeSrc = fs.readFileSync(path.join(root, 'src/components/player/SpotifyWelcome.tsx'), 'utf8');
const upNextSrc = fs.readFileSync(path.join(root, 'src/components/player/UpNextBento.tsx'), 'utf8');
const queueDrawerSrc = fs.readFileSync(path.join(root, 'src/components/player/QueueDrawer.tsx'), 'utf8');
const profileSrc = fs.readFileSync(path.join(root, 'src/components/modals/LoginGateModal.tsx'), 'utf8');
const searchRouteSrc = fs.readFileSync(path.join(root, 'src/app/api/catalog/search/route.ts'), 'utf8');
const libStoreSrc = fs.readFileSync(path.join(root, 'src/stores/useLibraryStore.ts'), 'utf8');
const streamFallbackSrc = fs.readFileSync(path.join(root, 'src/engine/catalog/streamFallback.ts'), 'utf8');
const noDeviceSrc = fs.readFileSync(path.join(root, 'src/components/modals/NoDeviceModal.tsx'), 'utf8');
const setupModalSrc = fs.readFileSync(path.join(root, 'src/components/player/SpotifySetupModal.tsx'), 'utf8');
const pageSrc = fs.readFileSync(path.join(root, 'src/app/page.tsx'), 'utf8');

suite('Tier 1 (F97): UI Refinement, Zero-Control DJ Engine, Adaptive HUD & Owner Studio Security', () => {
  test('sanitizeOwnerStudioConfig validates & clamps server Studio payloads cleanly', () => {
    const clean = sanitizeOwnerStudioConfig({
      syncOffsetMs: 325,
      flowEnabled: false,
      flowPreset: 'cut_in_fade_out',
      flowBars: 8,
      flowSmartSkip: false,
    });
    expect(clean.syncOffsetMs).toBe(330);
    expect(clean.flowEnabled).toBe(true);
    expect(clean.flowPreset).toBe('cut_in_fade_out');
    expect(clean.flowBars).toBe(8);
    expect(clean.flowSmartSkip).toBe(false);

    const malicious = sanitizeOwnerStudioConfig({
      syncOffsetMs: 99999,
      flowPreset: '__invalid__',
      flowBars: 99,
      flowEnabled: 'yes',
    });
    expect(malicious.syncOffsetMs).toBe(2000);
    expect(malicious.flowPreset).toBe(DEFAULT_OWNER_STUDIO_CONFIG.flowPreset);
    expect(malicious.flowBars).toBe(DEFAULT_OWNER_STUDIO_CONFIG.flowBars);
    expect(malicious.flowEnabled).toBe(true);
  });

  test('/api/account/studio enforces requireOwner & ownerAuth rejects non-owners and unauthenticated tokens', async () => {
    expect(studioRouteSrc).toContain('requireOwner(request)');
    expect(studioRouteSrc).toContain('sanitizeOwnerStudioConfig');

    const anon = await verifyOwnerRequestWithVerifier(
      new Request('http://localhost:3000/api/account/studio', { method: 'GET' }),
      {
        accountsEnabled: true,
        supabaseUrl: 'https://demo.supabase.co',
        supabasePublishableKey: 'anon-key',
        verifyToken: async () => null,
      }
    );
    expect(anon.authorized).toBe(false);
    expect(anon.status).toBe(401);

    const nonOwner = await verifyOwnerRequestWithVerifier(
      new Request('http://localhost:3000/api/account/studio', {
        method: 'PUT',
        headers: { Authorization: 'Bearer valid_other_user_token_1234567890' },
      }),
      {
        accountsEnabled: true,
        supabaseUrl: 'https://demo.supabase.co',
        supabasePublishableKey: 'anon-key',
        verifyToken: async () => ({ email: 'other@gmail.com', isAnonymous: false, role: 'authenticated' }),
      }
    );
    expect(nonOwner.authorized).toBe(false);
    expect(nonOwner.status).toBe(403);

    const owner = await verifyOwnerRequestWithVerifier(
      new Request('http://localhost:3000/api/account/studio', {
        method: 'PUT',
        headers: { Authorization: 'Bearer valid_owner_token_123456789012' },
      }),
      {
        accountsEnabled: true,
        supabaseUrl: 'https://demo.supabase.co',
        supabasePublishableKey: 'anon-key',
        verifyToken: async () => ({
          email: 'saumyaparekh937@gmail.com',
          isAnonymous: false,
          role: 'authenticated',
        }),
      }
    );
    expect(owner.authorized).toBe(true);
    expect(owner.status).toBe(200);
  });

  test('Creative tools exclude every account except the primary authenticated owner', async () => {
    const request = new Request('https://gatekeep.saumya.space/api/owner/creative', {
      headers: { Authorization: 'Bearer test_token_with_enough_characters' },
    });
    const verify = (email, overrides = {}, primaryOnly = true) => verifyOwnerRequestWithVerifier(request, {
      accountsEnabled: true, primaryOnly, supabaseUrl: 'https://demo.supabase.co',
      supabasePublishableKey: 'anon-key',
      verifyToken: async () => ({ email, role: 'authenticated', ...overrides }),
    });
    const primary = 'saumyaparekh937@gmail.com';
    const secondary = 'techsam927@gmail.com';
    expect((await verify(primary)).authorized).toBe(true);
    expect((await verify(primary, { isAnonymous: true })).authorized).toBe(false);
    expect((await verify(primary, { role: 'anon' })).authorized).toBe(false);
    expect((await verify('listener@example.com')).status).toBe(403);
    expect((await verify(secondary)).status).toBe(403);
    expect((await verify(secondary, {}, false)).authorized).toBe(true);
  });

  test('Retired owner paper themes stay removed while INCURSION remains intact', async () => {
    const ownerThemesSrc = fs.readFileSync(path.join(root, 'src/owner/reading-room.mjs'), 'utf8');
    expect(ownerThemesSrc.toLowerCase()).not.toContain("'marginalia'");
    expect(ownerThemesSrc.toLowerCase()).not.toContain("'afterimage'");
    expect(ownerThemesSrc).toContain("id: 'incursion'");
    expect(ownerThemesSrc).toContain('export function mount()');
  });

  test('Both players use the same automatic DJ planner for owners and guests regardless of old Studio settings', () => {
    for (const player of [audioCtrlSrc, ytPlayerSrc]) {
      expect(player).toContain('createLiveMixPlanner(');
      expect(player).toContain('evaluateLiveMixFrame(');
    }
    for (const source of [audioCtrlSrc, ytPlayerSrc, liveMixSrc]) {
      expect(source).not.toContain('djFlowConsole');
      expect(source).not.toContain('isOwnerStudio');
      expect(source).not.toContain('flowPreset');
      expect(source).not.toContain('flowBars');
      expect(source).not.toContain('flowSmartSkip');
    }
    expect(liveMixSrc).not.toContain('useIdentity');

    expect(dockSrc).not.toContain('DjFlowDrawer');
    expect(dockSrc).not.toContain('DJ Mix (FLOW)');
    expect(dockSrc).not.toContain('Lyric Sync Timing');
    expect(dockSrc).not.toContain('setIsSyncPopoverOpen');
  });

  test('Studio reports the automatic decision without restoring overrides or subscribing to progress', () => {
    expect(profileSrc).toContain("view === 'studio' && hasOwnerStudio");
    expect(profileSrc).toContain('<DjFlowStatus />');
    expect(profileSrc).toContain('flowLiveTelemetry.plan?.strategyLabel');
    expect(profileSrc).toContain('flowLiveTelemetry.plan?.strategyReason');
    expect(profileSrc).not.toContain('flowLiveTelemetry.progress');
    expect(profileSrc).not.toContain('setFlowPreset');
    expect(profileSrc).not.toContain('setFlowBars');
    expect(profileSrc).not.toContain('setFlowSmartSkip');
    expect(profileSrc).toContain('setSyncOffsetMs(cfg.syncOffsetMs)');
    expect(profileSrc).toContain('...DEFAULT_OWNER_STUDIO_CONFIG');
    expect(DEFAULT_OWNER_STUDIO_CONFIG.flowPreset).toBe('auto');
    expect(DEFAULT_OWNER_STUDIO_CONFIG.flowBars).toBe('auto');
    expect(DEFAULT_OWNER_STUDIO_CONFIG.flowSmartSkip).toBe(true);
  });

  test('Idle dock is source-neutral, SpotifyWelcome never auto-opens, and Spotify logout never interrupts native music', () => {
    expect(dockSrc).toContain('Nothing playing.');
    expect(dockSrc).toContain('Choose a track to begin.');
    expect(dockSrc).not.toContain('Play song from Spotify');
    expect(dockSrc).not.toContain('Waiting for playback...');
    expect(welcomeSrc).not.toContain('if (!connected && !localStorage.getItem(key)) setOpen(true)');

    // Active GATEKEEP native track remains unaffected by Spotify disconnect
    const prevMode = usePlayerStore.getState().mode;
    const prevPlaying = usePlayerStore.getState().isPlaying;
    const prevTrack = usePlayerStore.getState().currentTrack;
    const prevPref = usePlayerStore.getState().preferredPlaybackSource;
    try {
      usePlayerStore.setState({
        mode: 'demo',
        isPlaying: true,
        currentTrack: {
          id: 'native-test-1',
          title: 'Native Song',
          artist: 'GATEKEEP',
          album: 'Library',
          albumArt: '',
          audioSrc: '/demo/test.mp3',
          durationMs: 180_000,
          palette: ['#000000', '#111111', '#222222', '#333333'],
        },
      });
      useSpotifyStore.getState().logout();
      expect(usePlayerStore.getState().mode).toBe('demo');
      expect(usePlayerStore.getState().isPlaying).toBe(true);
      expect(usePlayerStore.getState().currentTrack.id).toBe('native-test-1');

      // Playback source preference isolates native playback from Spotify token switching
      usePlayerStore.getState().setPreferredPlaybackSource('gatekeep');
      expect(usePlayerStore.getState().preferredPlaybackSource).toBe('gatekeep');
      useSpotifyStore.getState().setToken('dummy-spotify-token-0000000000', 3600, true);
      expect(usePlayerStore.getState().mode).toBe('demo');
    } finally {
      usePlayerStore.setState({
        mode: prevMode,
        isPlaying: prevPlaying,
        currentTrack: prevTrack,
        preferredPlaybackSource: prevPref,
      });
    }
  });

  test('Header, Up Next bento, Queue confirmation, Profile IA & mobile footer meet specification', () => {
    expect(controlBarSrc).not.toContain('SpotifyLoginButton');
    expect(controlBarSrc).not.toContain('Hide snow');
    expect(controlBarSrc).toContain('>Unreleased<');
    expect(controlBarSrc).toContain('>Music<');
    expect(dockSrc).toContain('Mobile navigation');
    expect(searchRouteSrc).toContain("if (!forceVault) return Response.json({ error: 'This catalog has been retired.' }");
    expect(libStoreSrc).toContain('getMusicPage({ q: opts.query }');

    expect(upNextSrc).toContain('Open Play Queue');
    expect(queueDrawerSrc).toContain('confirmClear');
    expect(queueDrawerSrc).toContain('Add songs');

    expect(profileSrc).toContain('CONNECTIONS');
    expect(profileSrc).toContain('Connect Spotify');
    expect(profileSrc).toContain('Disconnect Spotify');
    expect(profileSrc).toContain('SUPPORT');
    expect(profileSrc).toContain('STUDIO · OWNER ONLY');
    expect(pageSrc).toContain('hidden lg:flex');
    expect(pageSrc).toContain('<HudActivityController />');
  });

  test('Adaptive HUD dimming suppresses on paused/idle/errors/overlays and activates only on clean active play', () => {
    expect(
      shouldSuppressHudDim({
        isPlaying: false,
        hasSelectedTrack: true,
        isHudVisible: true,
        isSearchDrawerOpen: false,
        isQueueDrawerOpen: false,
        isMomentsDrawerOpen: false,
        isSetupModalOpen: false,
        hasPlaybackError: false,
      })
    ).toBe(true);

    expect(
      shouldSuppressHudDim({
        isPlaying: true,
        hasSelectedTrack: true,
        isHudVisible: true,
        isSearchDrawerOpen: false,
        isQueueDrawerOpen: false,
        isMomentsDrawerOpen: false,
        isSetupModalOpen: false,
        hasPlaybackError: true,
      })
    ).toBe(true);

    expect(
      shouldSuppressHudDim({
        isPlaying: true,
        hasSelectedTrack: true,
        isHudVisible: true,
        isSearchDrawerOpen: true,
        isQueueDrawerOpen: false,
        isMomentsDrawerOpen: false,
        isSetupModalOpen: false,
        hasPlaybackError: false,
      })
    ).toBe(true);

    expect(
      shouldSuppressHudDim({
        isPlaying: true,
        hasSelectedTrack: true,
        isHudVisible: true,
        isSearchDrawerOpen: false,
        isQueueDrawerOpen: false,
        isMomentsDrawerOpen: false,
        isSetupModalOpen: false,
        hasPlaybackError: false,
      })
    ).toBe(false);

    usePlayerStore.getState().setIsHudDimmed(true);
    expect(usePlayerStore.getState().isHudDimmed).toBe(true);
    usePlayerStore.getState().setIsHudVisible(true);
    expect(usePlayerStore.getState().isHudDimmed).toBe(false);
    expect(audioCtrlSrc).toContain('isMonochromeConnecting');
    expect(audioCtrlSrc).toContain('fastOnly: !constrained');
    expect(streamFallbackSrc).toContain('findExactAudiusFallback');
    expect(streamFallbackSrc).toContain('fastOnly');
    expect(noDeviceSrc).toContain('Open Spotify to start playing');
    expect(noDeviceSrc).toContain('Spotify Premium Account Required');
    expect(setupModalSrc).toContain('Spotify Client ID Required · Spotify Premium Only');
    expect(setupModalSrc).toContain('Add your Spotify Client ID');
    expect(dockSrc).toContain('isUnsentMobileLayout');
    expect(dockSrc).toContain('top-[3.35rem] right-3');
    expect(profileSrc).toContain('Filter GATEKEEP controls...');
    expect(profileSrc).not.toContain('Search settings');
  });
});
