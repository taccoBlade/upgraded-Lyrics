import fs from 'node:fs';
import path from 'node:path';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import { hasAccountFeatureAccess } from '../../src/lib/account/entitlements.ts';
import { verifyOwnerRequestWithVerifier } from '../../src/lib/account/ownerAuth.ts';
import {
  buildAdminUserSummary,
  buildGlobalAnalytics,
  sanitizeTelemetryString,
} from '../../src/lib/owner/adminAnalytics.ts';

const root = process.cwd();

suite('Tier 1 (F113): Owner Family Admin & Live Telemetry Console', () => {
  test('T1.F113.1 adminConsole entitlement and owner verification strictly reject non-owner family accounts', async () => {
    expect(hasAccountFeatureAccess('saumyaparekh937@gmail.com', 'adminConsole')).toBe(true);
    expect(hasAccountFeatureAccess('family@example.com', 'adminConsole')).toBe(false);
    expect(hasAccountFeatureAccess(null, 'adminConsole')).toBe(false);

    const familyReq = new Request('https://gatekeep.saumya.space/api/owner/admin', {
      headers: { Authorization: 'Bearer family_member_token_1234567890' },
    });
    const denied = await verifyOwnerRequestWithVerifier(familyReq, {
      accountsEnabled: true,
      supabaseUrl: 'https://example.supabase.co',
      supabasePublishableKey: 'anon',
      verifyToken: async () => ({ email: 'family@example.com', isAnonymous: false, role: 'authenticated' }),
    });
    expect(denied.authorized).toBe(false);
    expect(denied.status).toBe(403);

    const allowedReq = new Request('https://gatekeep.saumya.space/api/owner/admin', {
      headers: { Authorization: 'Bearer owner_session_token_1234567890' },
    });
    const allowed = await verifyOwnerRequestWithVerifier(allowedReq, {
      accountsEnabled: true,
      supabaseUrl: 'https://example.supabase.co',
      supabasePublishableKey: 'anon',
      verifyToken: async () => ({ email: 'saumyaparekh937@gmail.com', isAnonymous: false, role: 'authenticated' }),
    });
    expect(allowed.authorized).toBe(true);
    expect(allowed.status).toBe(200);
  });

  test('T1.F113.2 buildAdminUserSummary & buildGlobalAnalytics compute live listeners, health status, history, voice, and DJ stats', () => {
    const nowMs = Date.UTC(2026, 11, 17, 13, 0, 0);
    const recentIso = new Date(nowMs - 20_000).toISOString();
    const staleIso = new Date(nowMs - 600_000).toISOString();

    const userLive = buildAdminUserSummary(
      {
        id: 'u-1',
        email: 'sister@example.com',
        displayName: 'Sister',
        avatarUrl: '',
        authProvider: 'google',
        emailVerified: true,
        createdAt: new Date(nowMs - 10 * 86_400_000).toISOString(),
        lastSignInAt: recentIso,
        cloudRevision: 14,
        cloudWriteCount: 2,
        cloudUpdatedAt: recentIso,
        playlistCount: 4,
        playlistEntryCount: 42,
        favouriteCount: 19,
        savedTheme: 'constellation',
        savedVolume: 0.9,
        savedResume: null,
        history: [
          {
            trackId: 'ytmusic:trackA12345',
            title: 'Kesariya',
            artist: 'Arijit Singh',
            albumArt: '',
            provider: 'youtube-music',
            durationMs: 240_000,
            playedAt: nowMs - 1_800_000,
            durationPlayedMs: 210_000,
            completed: true,
          },
          {
            trackId: 'ytmusic:trackB12345',
            title: 'Chaleya',
            artist: 'Arijit Singh',
            albumArt: '',
            provider: 'youtube-music',
            durationMs: 200_000,
            playedAt: nowMs - 3_600_000,
            durationPlayedMs: 30_000,
            completed: false,
          },
        ],
        sessions: [
          {
            userId: 'u-1',
            deviceId: 'dev-android-01',
            deviceLabel: 'Android APK',
            platform: 'android-app',
            appVersion: '1.0.3',
            userAgentShort: 'GatekeepAndroid',
            isPlaying: true,
            isBuffering: false,
            mode: 'demo',
            trackId: 'ytmusic:trackA12345',
            trackTitle: 'Kesariya',
            trackArtist: 'Arijit Singh',
            trackAlbumArt: '',
            trackProvider: 'youtube-music',
            positionMs: 80_000,
            durationMs: 240_000,
            visualizerMode: 'constellation',
            liteMode: false,
            flowPreset: 'velvet_blend',
            flowStatus: 'ARMED',
            queueLength: 12,
            repeatMode: 'off',
            volume: 0.9,
            screenVisible: false,
            networkType: 'wifi',
            rttMs: 42,
            stallCount: 0,
            errorCount: 0,
            lastError: '',
            startedAt: recentIso,
            lastSeenAt: recentIso,
            meta: {},
          },
        ],
        events: [
          {
            id: 'ev-1',
            userId: 'u-1',
            deviceId: 'dev-android-01',
            kind: 'voice_search',
            severity: 'info',
            trackId: '',
            trackTitle: 'Modern Hindi Hits',
            trackArtist: '',
            provider: 'youtube-music',
            durationMs: 0,
            latencyMs: 320,
            message: 'modern hindi songs',
            details: { action: 'genre', handled: true },
            createdAt: recentIso,
          },
          {
            id: 'ev-2',
            userId: 'u-1',
            deviceId: 'dev-android-01',
            kind: 'dj_transition',
            severity: 'info',
            trackId: 'ytmusic:trackA12345',
            trackTitle: 'Kesariya',
            trackArtist: 'Arijit Singh',
            provider: 'youtube-music',
            durationMs: 0,
            latencyMs: 0,
            message: 'DJ Flow transition',
            details: { preset: 'velvet_blend' },
            createdAt: recentIso,
          },
        ],
      },
      nowMs
    );

    const userOffline = buildAdminUserSummary(
      {
        id: 'u-2',
        email: 'dad@example.com',
        displayName: 'Dad',
        avatarUrl: '',
        authProvider: 'google',
        emailVerified: true,
        createdAt: new Date(nowMs - 20 * 86_400_000).toISOString(),
        lastSignInAt: staleIso,
        cloudRevision: 6,
        cloudWriteCount: 1,
        cloudUpdatedAt: staleIso,
        playlistCount: 2,
        playlistEntryCount: 18,
        favouriteCount: 8,
        savedTheme: 'thermal-flir',
        savedVolume: 0.8,
        savedResume: {
          trackId: 'ytmusic:ghazal00001',
          title: 'Hoshwalon Ko Khabar Kya',
          artist: 'Jagjit Singh',
          albumArt: '',
          provider: 'youtube-music',
          positionMs: 95_000,
          durationMs: 300_000,
          queueLength: 8,
          updatedAt: nowMs - 600_000,
        },
        history: [],
        sessions: [],
        events: [
          {
            id: 'ev-3',
            userId: 'u-2',
            deviceId: 'dev-web-02',
            kind: 'playback_error',
            severity: 'error',
            trackId: 'ytmusic:ghazal00001',
            trackTitle: 'Hoshwalon Ko Khabar Kya',
            trackArtist: 'Jagjit Singh',
            provider: 'youtube-music',
            durationMs: 0,
            latencyMs: 0,
            message: 'Network timeout loading segment',
            details: {},
            createdAt: staleIso,
          },
        ],
      },
      nowMs
    );

    expect(userLive.liveStatus).toBe('playing');
    expect(userLive.completionRatePct).toBe(50);
    expect(userLive.nowPlaying?.screenVisible).toBe(false);
    expect(userOffline.liveStatus).toBe('offline');
    expect(userOffline.nowPlaying?.title).toBe('Hoshwalon Ko Khabar Kya');
    expect(userOffline.errorCount24h).toBe(1);

    const analytics = buildGlobalAnalytics(
      [userLive, userOffline],
      [...userLive.devices],
      [...userLive.recentEvents, ...userOffline.recentEvents],
      nowMs
    );

    expect(analytics.totals.totalUsers).toBe(2);
    expect(analytics.totals.playingNow).toBe(1);
    expect(analytics.totals.liveDevices).toBe(1);
    expect(analytics.totals.errors24h).toBe(1);
    expect(analytics.totals.voiceSearches24h).toBe(1);
    expect(analytics.totals.djTransitions24h).toBe(1);
    expect(analytics.health.status).toBe('attention');
    expect(analytics.recentVoiceSearches[0]?.query).toBe('modern hindi songs');
    expect(analytics.topArtists[0]?.artist).toBe('Arijit Singh');
    expect(sanitizeTelemetryString("Hello\u0007\u202EWorld   ", 20)).toBe('Hello World');
  });

  test('T1.F113.3 Client telemetry stays playback-isolated and server SQL revokes public access', () => {
    const clientSrc = fs.readFileSync(path.join(root, 'src/lib/account/clientTelemetry.ts'), 'utf8');
    const telemetryRoute = fs.readFileSync(path.join(root, 'src/app/api/account/telemetry/route.ts'), 'utf8');
    const adminRoute = fs.readFileSync(path.join(root, 'src/app/api/owner/admin/route.ts'), 'utf8');
    const sqlSrc = fs.readFileSync(path.join(root, 'supabase/migrations/202612170001_owner_telemetry.sql'), 'utf8');

    expect(clientSrc).not.toContain('usePlayerStore.setState');
    expect(clientSrc).toContain('keepalive: useBeacon');
    expect(telemetryRoute).toContain('supabase.auth.getUser(jwt)');
    expect(telemetryRoute).toContain('recordClientTelemetry(user.id, body)');
    expect(adminRoute).toContain('await requireOwner(request)');
    expect(adminRoute).toContain('redactSecretValues(');
    expect(sqlSrc).toContain('enable row level security');
    expect(sqlSrc).toContain('revoke all on public.gk_telemetry_sessions, public.gk_telemetry_events from public, anon, authenticated');
  });
});
