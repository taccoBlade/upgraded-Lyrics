import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  createSnowShelf,
  depositSnowOnShelf,
  relaxAndDecaySnowShelf,
} from '../../src/components/seasonal/Snowfall.tsx';
import {
  appendSignedVaultMediaParams,
  buildCappedVaultRangeHeader,
  MAX_VAULT_STREAM_CHUNK_BYTES,
  verifyVaultMediaToken,
} from '../../src/lib/vault/mediaToken.ts';
import {
  cleanTrackTitle,
  isLikelyTrackMatch,
  restoreContractions,
} from '../../src/lib/lrclib.ts';
import { fetchAllVaultRows } from '../../src/lib/vault/supabaseAdmin.ts';
import { buildVaultFlowAnalysisRecord } from '../../src/lib/vault/flowAnalyzer.ts';
import { validateExternalMediaUrl } from '../../src/engine/nexus/security/urlValidator.ts';
import { MonochromeProvider } from '../../src/engine/catalog/MonochromeProvider.ts';
import { usePlayerStore } from '../../src/stores/usePlayerStore.ts';
import { isVaultTrackSource } from '../../src/components/player/AudioController.tsx';
import { MINI_WINDOW_CSS } from '../../src/components/mini/MiniLyricsPortal.tsx';
import { classifyVaultDriveError } from '../../src/lib/vault/googleDriveAuth.ts';
import { THEME_TYPOGRAPHY_CONFIG } from '../../src/lib/typographyEngine.tsx';

suite('Tier 1 (F94): Cozy UI-Stacking Snow & Vault Integrity', () => {
  test('UI snow shelf accumulates landings, relaxes into rounded drifts, clamps max depth, and melts gently', () => {
    const shelf = createSnowShelf({ left: 0, top: 200, width: 120, cornerPad: 10, maxDepth: 11 });
    expect(shelf.bins.length).toBeGreaterThan(5);

    for (let i = 0; i < 40; i++) {
      depositSnowOnShelf(shelf, 60, 2.2);
    }

    const centerBin = Math.floor(shelf.bins.length / 2);
    expect(shelf.bins[centerBin]).toBeGreaterThan(0);
    expect(shelf.bins[centerBin]).toBeLessThanOrEqual(11);
    expect(shelf.bins[centerBin - 1]).toBeGreaterThan(0);
    expect(shelf.bins[centerBin + 1]).toBeGreaterThan(0);

    const beforeMass = shelf.totalMass;
    relaxAndDecaySnowShelf(shelf, 0.5);
    expect(shelf.totalMass).toBeLessThan(beforeMass);
  });

  test('Vault HMAC media tokens validate stream/artwork URLs while rejecting tampered or expired requests', () => {
    const secret = 'test-vault-signing-secret-32chars!';
    const trackId = '11111111-2222-4333-8444-555555555555';
    const signedStream = appendSignedVaultMediaParams(
      `/api/vault/stream/${trackId}`,
      trackId,
      'stream',
      3600,
      secret
    );

    expect(signedStream.includes('exp=') && signedStream.includes('sig=')).toBe(true);
    expect(verifyVaultMediaToken(signedStream, trackId, 'stream', secret)).toBe(true);
    expect(verifyVaultMediaToken(signedStream, trackId, 'artwork', secret)).toBe(false);
    expect(verifyVaultMediaToken(signedStream, '99999999-2222-4333-8444-555555555555', 'stream', secret)).toBe(false);
    expect(verifyVaultMediaToken(`${signedStream}tamper`, trackId, 'stream', secret)).toBe(false);

    const futureCheck = Math.floor(Date.now() / 1000) + 99_999;
    expect(verifyVaultMediaToken(signedStream, trackId, 'stream', secret, futureCheck)).toBe(false);
  });

  test('fetchAllVaultRows paginates past PostgREST 1,000-row cap without truncation', async () => {
    const allRows = Array.from({ length: 1543 }, (_, idx) => ({ id: `row-${idx}` }));
    const collected = await fetchAllVaultRows(async (from, to) => ({
      data: allRows.slice(from, to + 1),
      error: null,
    }));

    expect(collected.length).toBe(1543);
    expect(collected[0].id).toBe('row-0');
    expect(collected[1542].id).toBe('row-1542');
  });

  test('validateExternalMediaUrl permits signed relative /api/vault/ paths only when allowRelativeVault is true', () => {
    expect(
      validateExternalMediaUrl(
        '/api/vault/stream/11111111-2222-4333-8444-555555555555?exp=999999&sig=abc_123',
        ['self'],
        { allowRelativeVault: true }
      ).valid
    ).toBe(true);

    expect(
      validateExternalMediaUrl('/api/vault/stream/../secrets', ['self'], { allowRelativeVault: true }).valid
    ).toBe(false);

    expect(
      validateExternalMediaUrl('/api/vault/stream/11111111-2222-4333-8444-555555555555', ['self']).valid
    ).toBe(false);
  });

  test('buildVaultFlowAnalysisRecord produces complete audio analysis profiles for Vault tracks', () => {
    const rageTrack = buildVaultFlowAnalysisRecord({
      id: 'aaaa1111-2222-4333-8444-555555555555',
      title: 'Night Rage 808',
      artist_name: 'Carti',
      album_title: 'Vault Tape',
      genre: 'Trap / Rage',
      recording_version: 'studio',
    });
    const slowedTrack = buildVaultFlowAnalysisRecord({
      id: 'bbbb1111-2222-4333-8444-555555555555',
      title: 'Moonlight (Slowed + Reverb)',
      artist_name: 'Frank',
      album_title: 'Vault Tape',
      recording_version: 'slowed_reverb',
    });

    expect(rageTrack.bpm).toBeGreaterThan(slowedTrack.bpm);
    expect(rageTrack.bass_energy).toBeGreaterThan(0.6);
    expect(slowedTrack.subgenre).toBe('Slowed + Reverb');
    expect(rageTrack.profile.source).toBe('vault_flow_v1');
  });

  test('usePlayerStore toggles isVaultLibraryEnabled cleanly and MonochromeProvider isolates source=vault queries & pagination', async () => {
    const prevVault = usePlayerStore.getState().isVaultLibraryEnabled;
    const prevFetch = globalThis.fetch;
    const requestedUrls = [];

    try {
      usePlayerStore.getState().setIsVaultLibraryEnabled(false);
      expect(usePlayerStore.getState().isVaultLibraryEnabled).toBe(false);
      usePlayerStore.getState().toggleVaultLibrary();
      expect(usePlayerStore.getState().isVaultLibraryEnabled).toBe(true);
      usePlayerStore.getState().setIsVaultLibraryEnabled(false);

      globalThis.fetch = async (url) => {
        const str = String(url);
        requestedUrls.push(str);
        const isVaultReq = str.includes('source=vault');
        return new Response(
          JSON.stringify({
            total: isVaultReq ? 1543 : 1,
            source: isVaultReq ? 'vault' : 'monochrome',
            tracks: [
              isVaultReq
                ? {
                    id: 'vault:11111111-2222-4333-8444-555555555555',
                    title: 'Owner Vault Anthem',
                    artist: 'Carti',
                    album: 'Vault Tape',
                    durationMs: 210000,
                    audioFormat: 'mp3',
                    provider: 'vault',
                    src: '/api/vault/stream/11111111-2222-4333-8444-555555555555',
                    flowAnalysis: { bpm: 142, mood: 'High Energy', musicalKey: 'C Minor' },
                  }
                : {
                    id: '98765',
                    title: 'Standard Online Track',
                    artist: 'Drake',
                    album: 'Online LP',
                    durationMs: 200000,
                  },
            ],
            releases: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const provider = new MonochromeProvider();
      const autoRes = await provider.search({ query: 'all', limit: 48, offset: 0 });
      expect(autoRes.tracks[0].provider).toBe('monochrome');
      expect(requestedUrls[0].includes('source=vault')).toBe(false);

      const vaultRes = await provider.search({ query: 'all', limit: 48, offset: 48, source: 'vault' });
      expect(requestedUrls[1].includes('source=vault')).toBe(true);
      expect(requestedUrls[1].includes('offset=48')).toBe(true);
      expect(vaultRes.total).toBe(1543);
      expect(vaultRes.tracks.length).toBe(1);
      expect(vaultRes.tracks[0].provider).toBe('vault');
      expect(vaultRes.tracks[0].stream?.requiresCORS).toBe(true);
      expect(vaultRes.tracks[0].vibeTag).toBe('142 BPM · High Energy');
      expect(isVaultTrackSource('vault', 'vault:1', '/api/vault/stream/1')).toBe(true);
      expect(isVaultTrackSource(undefined, 'vault:1', undefined)).toBe(true);
      expect(isVaultTrackSource('audius', 'audius:1', 'https://cdn.audius.co/1.mp3')).toBe(false);
    } finally {
      globalThis.fetch = prevFetch;
      usePlayerStore.setState({ isVaultLibraryEnabled: prevVault });
    }
  });

  test('MINI_WINDOW_CSS includes reactive spectrum, blurred backdrop, and seekable scrubber styling', () => {
    expect(MINI_WINDOW_CSS).toContain('.gk-mini-backdrop');
    expect(MINI_WINDOW_CSS).toContain('.gk-mini-spectrum');
    expect(MINI_WINDOW_CSS).toContain('.gk-mini-eq-bar');
    expect(MINI_WINDOW_CSS).toContain('.gk-mini-progress-rail');
  });

  test('buildCappedVaultRangeHeader keeps open-ended and oversized Range chunks within 2 MB', () => {
    expect(buildCappedVaultRangeHeader('bytes=0-', 9455656)).toBe(
      `bytes=0-${MAX_VAULT_STREAM_CHUNK_BYTES - 1}`
    );
    expect(buildCappedVaultRangeHeader(null, 9455656)).toBe(
      `bytes=0-${MAX_VAULT_STREAM_CHUNK_BYTES - 1}`
    );
    expect(buildCappedVaultRangeHeader('bytes=0-1023', 9455656)).toBe('bytes=0-1023');
    expect(buildCappedVaultRangeHeader('bytes=9000000-', 9455656)).toBe('bytes=9000000-9455655');
  });

  test('Vault title sanitization and track matching handle YouTube/Drive filenames cleanly', () => {
    expect(cleanTrackTitle('Aaj Zid - Song Video Aksar 2 Mithoon Zareen Khan Gautam Rode')).toBe('Aaj Zid');
    expect(cleanTrackTitle('silhouette official visualizer')).toBe('silhouette');
    expect(cleanTrackTitle('don t let me down official visualizer')).toBe("don't let me down");
    expect(cleanTrackTitle('12 to 12 Live From SNL')).toBe('12 to 12');
    expect(restoreContractions('i don t know you re mine')).toBe("i don't know you're mine");

    expect(
      isLikelyTrackMatch(
        'Aaj Zid - Song Video Aksar 2 Mithoon Zareen Khan Gautam Rode',
        'Arijit Singh',
        'Aaj Zid',
        'Arijit Singh'
      )
    ).toBe(true);
    expect(
      isLikelyTrackMatch('12 to 12 Live From SNL', 'sombr', 'sombr - 12 to 12', 'sombr')
    ).toBe(true);
    expect(
      isLikelyTrackMatch(
        'don t let me down official visualizer',
        'sombr',
        "don't let me down",
        'sombr'
      )
    ).toBe(true);
    expect(cleanTrackTitle('Admirin You Ikky Making Memories Latest Punjabi Songs 2023')).toBe(
      'Admirin You Ikky Making Memories'
    );
    expect(cleanTrackTitle('undressed + back to friends Live at The BRIT Awards 2026')).toBe(
      'undressed'
    );
    expect(
      isLikelyTrackMatch(
        'Admirin You Ikky Making Memories Latest Punjabi Songs 2023',
        'Karan Aujla',
        "Admirin' You",
        'Karan Aujla',
        215,
        215
      )
    ).toBe(true);
    expect(
      isLikelyTrackMatch(
        'Admirin You Ikky Making Memories Latest Punjabi Songs 2023',
        'Karan Aujla',
        "Admirin' You",
        'Different Artist',
        215,
        215
      )
    ).toBe(false);
    expect(
      isLikelyTrackMatch(
        'undressed + back to friends Live at The BRIT Awards 2026',
        'sombr',
        'undressed',
        'sombr'
      )
    ).toBe(true);
  });

  test('classifyVaultDriveError distinguishes missing env, OAuth token failures, and timeouts', () => {
    const missing = classifyVaultDriveError(
      new Error('Google Drive credentials are not configured. Set GOOGLE_OAUTH_* env vars.')
    );
    expect(missing.status).toBe(503);
    expect(missing.code).toBe('NO_DRIVE_ENV');

    const oauth = classifyVaultDriveError(
      new Error('Google OAuth2 token refresh failed (400): {"error":"invalid_grant"}')
    );
    expect(oauth.status).toBe(502);
    expect(oauth.code).toBe('DRIVE_TOKEN_FAILED');
    expect(oauth.detail).toBe('400:invalid_grant');

    const sa = classifyVaultDriveError(new Error('Google Service Account auth failed (401): bad'));
    expect(sa.status).toBe(502);
    expect(sa.code).toBe('DRIVE_TOKEN_FAILED');

    const timeout = classifyVaultDriveError(new DOMException('timed out', 'TimeoutError'));
    expect(timeout.status).toBe(504);
    expect(timeout.code).toBe('DRIVE_TIMEOUT');
  });

  test('Unsent, Echo (xerox-89), and Void themes resolve SF Pro, Miskan, and Grenze typography', () => {
    expect(THEME_TYPOGRAPHY_CONFIG.unsent?.lyricsFont).toBe('SF Pro');
    expect(THEME_TYPOGRAPHY_CONFIG['xerox-89']?.lyricsFont).toBe('Miskan');
    expect(THEME_TYPOGRAPHY_CONFIG.void?.lyricsFont).toBe('Grenze');
  });
});
