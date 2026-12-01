import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { suite, test, expect } from '../helpers/test-harness.mjs';

try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered by run-all.mjs
}

const nexus = await import('@/engine/nexus');
const { MockNexusAdapter, makeTestTrack } = await import('@/engine/nexus/tests/nexusFixtures');
const { CatalogMatcher } = await import('@/engine/library/matching/CatalogMatcher');
const { hasAccountFeatureAccess, isFeatureEntitledForCurrentIdentity } = await import('@/lib/account/entitlements');
const { verifyOwnerRequestWithVerifier } = await import('@/lib/account/ownerAuth');
const { useIdentity } = await import('@/lib/account/session');
const { PlaybackCore } = await import('@/engine/playback');

const {
  BoundedCache,
  computeSafeStreamTtlMs,
  DEFAULT_NEXUS_POLICY,
  DiagnosticsStore,
  DiscoveryEngine,
  FailoverController,
  FlowPlanner,
  HealthMonitor,
  MonochromeQuarantinedAdapter,
  NexusProviderError,
  NexusProviderRegistry,
  PlaylistMigrator,
  RecordingMatcher,
  SourceRanker,
  SourceResolver,
  createDefaultNexusRegistry,
  redactSecretValues,
  validateExternalMediaUrl,
} = nexus;

function makeDescriptor(overrides = {}) {
  return {
    id: overrides.id ?? 'mock-audio',
    name: overrides.name ?? 'Mock Audio',
    roles: overrides.roles ?? ['discovery', 'audio'],
    approvalStatus: overrides.approvalStatus ?? 'APPROVED',
    upstreamDependency: 'Test Mock',
    licenseClass: 'Test License',
    allowedMediaHosts: overrides.allowedMediaHosts ?? ['discoveryprovider.audius.co', '*.audius.co', 'cdn.example.com'],
    enabledByDefault: true,
    rateLimit: { requestsPerMinute: 60, dailyQuota: null },
    capabilities: {
      supportsSearch: true,
      permitsFullStreaming: true,
      permitsBackgroundPlayback: true,
      permitsSeeking: true,
      permitsPreloading: true,
      permitsCrossfade: true,
      permitsGapless: true,
      permitsWebAudioPCM: true,
      supportsDirectCORS: true,
      supportsByteRangeSeeking: true,
      requiresVisibleMediaElement: false,
      requiresUserAuth: false,
      requiresAppCredentials: false,
      allowsCommercialUse: true,
      maxDurationSec: null,
      supportedFormats: ['audio/mpeg'],
      maxBitrateKbps: 320,
      expiresAfterMs: null,
      ...(overrides.capabilities ?? {}),
    },
  };
}

suite('Tier 1 (F86): PROJECT NEXUS Infrastructure, Recovery, Security & Migration (25 Scenarios)', () => {
  test('1. Monochrome total outage returns controlled PROVIDER_UNAVAILABLE quickly without hanging', async () => {
    const monitor = new HealthMonitor();
    const reg = new NexusProviderRegistry(monitor, DEFAULT_NEXUS_POLICY);
    reg.registerAdapter(new MonochromeQuarantinedAdapter());
    expect(monitor.getState('monochrome').state).toBe('OPEN');

    const resolver = new SourceResolver(reg, monitor);
    const t0 = Date.now();
    const res = await resolver.resolvePlayableStream(
      makeTestTrack({
        id: 'monochrome:999',
        provider: 'monochrome',
        audioSrc: 'https://tracks.monochrome.st/track/999',
      })
    );
    const elapsedMs = Date.now() - t0;
    expect(res.ok).toBe(false);
    expect(res.reasonCode).toBe('PROVIDER_UNAVAILABLE');
    expect(res.attempts).toBe(0);
    expect(elapsedMs < 200).toBe(true);
  });

  test('2. Circuit breaker handles 429 rate-limit, honors Retry-After, and recovers via HALF_OPEN', () => {
    const monitor = new HealthMonitor({ failureThreshold: 2, baseCooldownMs: 10_000, maxCooldownMs: 60_000 });
    const t0 = 1_000_000;
    monitor.register('audius', 'HEALTHY');
    monitor.recordFailure('audius', { category: 'rate_limited', retryAfterMs: 15_000, message: '429' }, t0);
    expect(monitor.getState('audius', t0).state).toBe('DEGRADED');

    monitor.recordFailure('audius', { category: 'rate_limited', retryAfterMs: 15_000, message: '429' }, t0 + 100);
    expect(monitor.getState('audius', t0 + 100).state).toBe('OPEN');
    expect(monitor.canAttempt('audius', t0 + 5_000)).toBe(false);

    // After Retry-After cooldown expires -> transitions HALF_OPEN for single probe
    expect(monitor.tryBeginAttempt('audius', t0 + 16_000)).toBe(true);
    expect(monitor.getState('audius', t0 + 16_000).state).toBe('HALF_OPEN');
    expect(monitor.tryBeginAttempt('audius', t0 + 16_001)).toBe(false);

    monitor.recordSuccess('audius', 120);
    expect(monitor.getState('audius', t0 + 16_100).state).toBe('HEALTHY');
  });

  test('3. Upstream timeouts and schema failures isolate degraded provider cleanly', async () => {
    const monitor = new HealthMonitor({ failureThreshold: 1 });
    const reg = new NexusProviderRegistry(monitor);
    reg.registerAdapter(
      new MockNexusAdapter(makeDescriptor({ id: 'flaky' }), async () => {
        throw new NexusProviderError('flaky', 'transient_timeout', '504 Gateway Timeout');
      })
    );
    reg.registerAdapter(
      new MockNexusAdapter(makeDescriptor({ id: 'healthy-demo' }), async () => [
        makeTestTrack({ id: 'healthy:1', provider: 'healthy-demo', audioSrc: 'https://cdn.example.com/1.mp3' }),
      ])
    );

    const discovery = new DiscoveryEngine(reg, monitor);
    const out = await discovery.search('test song');
    expect(out.tracks.length).toBe(1);
    expect(out.activeProviders.includes('healthy-demo')).toBe(true);
    expect(monitor.getState('flaky').state).toBe('OPEN');
  });

  test('4. Authentication revocation immediately opens circuit without spamming upstream', () => {
    const monitor = new HealthMonitor({ failureThreshold: 3, authRevokedCooldownMs: 120_000 });
    const now = 2_000_000;
    monitor.register('jamendo', 'HEALTHY');
    monitor.recordFailure('jamendo', { category: 'auth_revoked', message: 'Invalid Client Id' }, now);
    const state = monitor.getState('jamendo', now);
    expect(state.state).toBe('OPEN');
    expect(monitor.canAttempt('jamendo', now + 30_000)).toBe(false);
    expect(monitor.canAttempt('jamendo', now + 121_000)).toBe(true);
  });

  test('5. Unconfigured Jamendo adapter is excluded by policy & capability gate', () => {
    const monitor = new HealthMonitor();
    const reg = createDefaultNexusRegistry(monitor, { jamendoClientId: 'demo_client_id' });
    const audioAdapters = reg.getApprovedForRole('audio').map((a) => a.descriptor.id);
    expect(audioAdapters.includes('jamendo')).toBe(false);
    expect(audioAdapters.includes('monochrome')).toBe(false);
    expect(audioAdapters.includes('audius')).toBe(true);
    expect(audioAdapters.includes('demo')).toBe(true);
  });

  test('6. FailoverController enforces bounded retry limits & non-retryable auth stop', () => {
    const fc = new FailoverController({ maxRetriesPerTrack: 3, baseDelayMs: 1000, maxDelayMs: 5000 });
    const r0 = fc.computeNextRetry(0, 'transient_timeout', undefined, 0.5);
    const r2 = fc.computeNextRetry(2, 'transient_timeout', undefined, 0.5);
    const r3 = fc.computeNextRetry(3, 'transient_timeout', undefined, 0.5);
    const rAuth = fc.computeNextRetry(0, 'auth_revoked');

    expect(r0.shouldRetry).toBe(true);
    expect(r2.shouldRetry).toBe(true);
    expect(r2.delayMs > r0.delayMs).toBe(true);
    expect(r3.shouldRetry).toBe(false);
    expect(rAuth.shouldRetry).toBe(false);
  });

  test('7. Signed URL expiry margin prevents stale cached stream links past expiration', () => {
    const now = 5_000_000;
    expect(computeSafeStreamTtlMs(now + 120_000, 300_000, 30_000, now)).toBe(90_000);
    expect(computeSafeStreamTtlMs(now + 10_000, 300_000, 30_000, now)).toBe(0);
    expect(computeSafeStreamTtlMs(null, 240_000, 30_000, now)).toBe(240_000);
  });

  test('8. Playback failure captures resume timestamp, canonicalId, and failing over to backup provider', async () => {
    const monitor = new HealthMonitor({ failureThreshold: 1 });
    const reg = new NexusProviderRegistry(monitor);
    const fc = new FailoverController();

    const pausedState = fc.captureState({
      canonicalId: 'isrc:FRX201100123',
      currentTimeMs: 47_500,
      isPlaying: true,
      failedProviders: ['monochrome'],
    });
    expect(pausedState.resumePositionMs).toBe(47_500);
    expect(pausedState.wasPlaying).toBe(true);

    reg.registerAdapter(
      new MockNexusAdapter(
        makeDescriptor({ id: 'primary', allowedMediaHosts: ['cdn.example.com'] }),
        async () => [makeTestTrack({ id: 'primary:1', provider: 'primary', audioSrc: 'https://cdn.example.com/ok.mp3' })],
        async () => {
          throw new NexusProviderError('primary', 'upstream_down', 'Origin 503');
        }
      )
    );
    reg.registerAdapter(
      new MockNexusAdapter(makeDescriptor({ id: 'backup', allowedMediaHosts: ['cdn.example.com'] }), async () => [
        makeTestTrack({ id: 'backup:9', title: 'Midnight City', artist: 'M83', durationMs: 243_500, provider: 'backup', audioSrc: 'https://cdn.example.com/backup.mp3' }),
      ])
    );

    const resolver = new SourceResolver(reg, monitor);
    const outcome = await resolver.resolvePlayableStream(
      makeTestTrack({ id: 'primary:1', title: 'Midnight City', artist: 'M83', durationMs: 243_000, provider: 'primary' })
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.providerId).toBe('backup');
    expect(outcome.fallbackUsed).toBe(true);
    expect(outcome.stream.streamUrl).toBe('https://cdn.example.com/backup.mp3');
  });

  test('9. Metadata-only provider (MusicBrainz/30s preview) NEVER ranks as playable audio', () => {
    const monitor = new HealthMonitor();
    const reg = new NexusProviderRegistry(monitor);
    reg.registerAdapter(
      new MockNexusAdapter(
        makeDescriptor({
          id: 'metadata-only',
          roles: ['discovery', 'identity', 'metadata'],
          capabilities: { permitsFullStreaming: false, permitsWebAudioPCM: false },
        }),
        async () => [makeTestTrack({ id: 'meta:1', provider: 'metadata-only' })]
      )
    );
    const ranked = SourceRanker.rankAudioProviders(reg.listAdapters(), monitor);
    expect(ranked.length).toBe(0);
  });

  test('10. CORS requirement filters non-PCM sources while preserving non-DSP audio eligibility', () => {
    const monitor = new HealthMonitor();
    const reg = new NexusProviderRegistry(monitor);
    reg.registerAdapter(
      new MockNexusAdapter(
        makeDescriptor({
          id: 'nocors-audio',
          capabilities: { supportsDirectCORS: false, permitsWebAudioPCM: false, permitsCrossfade: false },
        }),
        async () => []
      )
    );
    expect(SourceRanker.rankAudioProviders(reg.listAdapters(), monitor, { requireCORSForWebAudio: false }).length).toBe(1);
    expect(SourceRanker.rankAudioProviders(reg.listAdapters(), monitor, { requireCORSForWebAudio: true }).length).toBe(0);
  });

  test('11. Strict recording matching blocks Live, Slowed+Reverb, Karaoke, Cover, and Tribute substitutions', () => {
    const target = { title: 'Tum Hi Ho', artist: 'Arijit Singh', album: 'Aashiqui 2', durationMs: 262_000 };
    const cover = RecordingMatcher.evaluate(target, makeTestTrack({ title: 'Tum Hi Ho (Fingerstyle Guitar Cover)', artist: 'Yulio', durationMs: 255_000 }));
    const slowed = RecordingMatcher.evaluate(target, makeTestTrack({ title: 'Tum Hi Ho (Slowed + Reverb)', artist: 'Arijit Singh', durationMs: 300_000 }));
    const tribute = RecordingMatcher.evaluate(target, makeTestTrack({ title: 'Tum Hi Ho', artist: 'Made Famous By Arijit Tribute', durationMs: 262_000 }));
    const exact = RecordingMatcher.evaluate(target, makeTestTrack({ title: 'Tum Hi Ho', artist: 'Arijit Singh', album: 'Aashiqui 2', durationMs: 262_500 }));

    expect(cover.accepted).toBe(false);
    expect(slowed.accepted).toBe(false);
    expect(tribute.accepted).toBe(false);
    expect(exact.accepted).toBe(true);
    expect(exact.confidence > 0.9).toBe(true);
  });

  test('12. Multilingual & South Asian transliteration normalization aligns regional spelling variations', () => {
    const eval1 = RecordingMatcher.evaluate(
      { title: 'Kesariyaa', artist: 'Pritam, Arijit Singh', durationMs: 268_000 },
      makeTestTrack({ title: 'Kesariya (From "Brahmastra")', artist: 'Pritam', durationMs: 268_200 })
    );
    expect(eval1.accepted).toBe(true);
    expect(eval1.confidence > 0.8).toBe(true);
  });

  test('13. Exact ISRC and MBID external IDs take Stage-1 precedence over noisy album differences', () => {
    const match = RecordingMatcher.evaluate(
      { title: 'Blinding Lights', artist: 'The Weeknd', durationMs: 200_000, isrc: 'USUG11904206' },
      Object.assign(makeTestTrack({ title: 'Blinding Lights [Radio Edit]', artist: 'The Weeknd', album: 'Greatest Hits', durationMs: 200_500 }), { isrc: 'usug11904206' })
    );
    expect(match.accepted).toBe(true);
    expect(match.stage).toBe('exact_id');
    expect(match.confidence).toBe(1);
  });

  test('14. Seeking requirements respect provider seeking capability & PlaybackCore clamps non-finite seek', async () => {
    const monitor = new HealthMonitor();
    const reg = new NexusProviderRegistry(monitor);
    reg.registerAdapter(
      new MockNexusAdapter(
        makeDescriptor({ id: 'unseekable', capabilities: { permitsSeeking: false } }),
        async () => []
      )
    );
    expect(SourceRanker.rankAudioProviders(reg.listAdapters(), monitor, { requireSeeking: true }).length).toBe(0);

    const mockEl = {
      currentTime: 0,
      duration: 120,
      addEventListener() {},
      removeEventListener() {},
      load() {},
      play: async () => {},
      pause() {},
    };
    const core = new PlaybackCore({ routeStream: async () => {}, state: { analysisAvailable: true }, setMasterVolume() {} }, mockEl, mockEl);
    await core.seekTo(Number.NaN);
    expect(core.snapshot.currentTimeMs).toBe(0);
  });

  test('15. AudioController protects legacy tracks.monochrome.st against preloading & dead primary stalls', () => {
    const ctrlSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/player/AudioController.tsx'), 'utf8');
    expect(ctrlSrc).toContain("nextSrc?.startsWith('https://tracks.monochrome.st')");
    expect(ctrlSrc).toContain('getNexusRuntime');
    expect(ctrlSrc).toContain('isQuarantinedLegacy');
  });

  test('16. Crossfade & gapless negotiation only enables harmonic_crossfade when BOTH decks allow PCM', () => {
    const fullCaps = makeDescriptor().capabilities;
    const iframeCaps = { ...fullCaps, permitsCrossfade: false, permitsWebAudioPCM: false, permitsGapless: false, requiresVisibleMediaElement: true };
    const t1 = makeTestTrack({ id: 'a', title: '295', artist: 'Sidhu Moose Wala' });
    const t2 = makeTestTrack({ id: 'b', title: 'Levels', artist: 'Sidhu Moose Wala' });

    const planBothPcm = FlowPlanner.planTransition(t1, t2, fullCaps, fullCaps);
    const planMixedIframe = FlowPlanner.planTransition(t1, t2, fullCaps, iframeCaps);

    expect(planBothPcm.mode).toBe('harmonic_crossfade');
    expect(planBothPcm.crossfadeMs > 0).toBe(true);
    expect(planMixedIframe.mode).toBe('clean_sequenced_cut');
    expect(planMixedIframe.crossfadeMs).toBe(0);
  });

  test('17. FLOW continuity selection ranks regional/mood compatibility while excluding duplicates', () => {
    const current = makeTestTrack({ id: 'cur', title: 'Khalasi', artist: 'Aditya Gadhvi', album: 'Coke Studio Bharat', vibeTag: 'Gujarati Folk' });
    const gujarati = makeTestTrack({ id: 'guj', title: 'Dakla', artist: 'Jignesh Barot', album: 'Gujarati Garba', vibeTag: 'Gujarati' });
    const heavyTrap = makeTestTrack({ id: 'trap', title: 'Club Drill', artist: 'Unknown', album: 'Drill Mix', vibeTag: 'Hard Drill Trap' });

    const picked = FlowPlanner.selectBestNext(current, [current, heavyTrap, gujarati]);
    expect(picked?.track.id).toBe('guj');
  });

  test('18. Lyrics subsystem remains independent of Monochrome catalog provider', () => {
    const lrclibSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/lrclib.ts'), 'utf8');
    const lyricsApiSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/api/lyrics/route.ts'), 'utf8');
    expect(lrclibSrc.includes('tracks.monochrome.st')).toBe(false);
    expect(lyricsApiSrc.includes('tracks.monochrome.st')).toBe(false);
  });

  test('19. Non-destructive playlist migration preserves unavailable Monochrome tracks with deletedTracks=0', async () => {
    const input = {
      tracks: [
        {
          id: 'monochrome:12345',
          title: 'Starboy',
          artist: 'The Weeknd',
          album: 'Starboy',
          durationMs: 230_000,
          provider: 'monochrome',
          audioSrc: 'https://tracks.monochrome.st/track/12345',
        },
      ],
      playlists: [{ id: 'pl-1', name: 'Late Night', trackIds: ['monochrome:12345'] }],
      favouriteTrackIds: ['monochrome:12345'],
    };

    const res = await PlaylistMigrator.migrate(input, { lookupCandidates: async () => [] });
    expect(res.report.deletedTracks).toBe(0);
    expect(res.report.preservedUnmatchedTracks).toBe(1);
    expect(res.migratedTracks.length).toBe(1);
    expect(res.migratedTracks[0].legacyProvider).toBe('monochrome');
    expect(res.migratedTracks[0].legacyTrackId).toBe('monochrome:12345');
    expect(res.migratedTracks[0].temporarilyUnplayable).toBe(true);
    expect(res.playlists[0].trackIds[0]).toBe('monochrome:12345');
  });

  test('20. Playlist migration is strictly idempotent across repeated invocations', async () => {
    const input = {
      tracks: [
        {
          id: 'monochrome:777',
          title: 'Midnight City',
          artist: 'M83',
          album: "Hurry Up, We're Dreaming",
          durationMs: 243_000,
          provider: 'monochrome',
        },
      ],
      playlists: [{ id: 'pl-1', name: 'Synth', trackIds: ['monochrome:777'] }],
    };

    const first = await PlaylistMigrator.migrate(input, {
      lookupCandidates: async () => [makeTestTrack({ id: 'audius:9', title: 'Midnight City', artist: 'M83', durationMs: 243_200, provider: 'audius' })],
    });
    expect(first.report.reboundTracks).toBe(1);

    const second = await PlaylistMigrator.migrate({
      tracks: first.migratedTracks,
      playlists: first.playlists,
    });
    expect(second.report.alreadyMigrated).toBe(1);
    expect(second.report.reboundTracks).toBe(0);
    expect(second.migratedTracks[0].canonicalId).toBe(first.migratedTracks[0].canonicalId);
  });

  test('21. Dry-run and rollback leave original library records completely unmodified', async () => {
    const input = {
      tracks: [
        {
          id: 'monochrome:888',
          title: 'Sunset',
          artist: 'Demo Artist',
          album: 'Album',
          durationMs: 200_000,
          provider: 'monochrome',
        },
      ],
      playlists: [{ id: 'pl-r', name: 'Originals', trackIds: ['monochrome:888'] }],
    };

    const dry = await PlaylistMigrator.migrate(input, {
      dryRun: true,
      lookupCandidates: async () => [makeTestTrack({ id: 'audius:88', title: 'Sunset', artist: 'Demo Artist', durationMs: 200_000, provider: 'audius' })],
    });
    expect(dry.report.dryRun).toBe(true);
    expect(dry.migratedTracks[0].provider).toBe('monochrome');
    expect(dry.migratedTracks[0].canonicalId).toBe(undefined);

    const rolledBack = PlaylistMigrator.rollback(dry.snapshot);
    expect(rolledBack.tracks[0].id).toBe('monochrome:888');
    expect(rolledBack.tracks[0].provider).toBe('monochrome');
  });

  test('22. PROJECT BLACKWALL blocks SSRF private IPs, unapproved hosts, protocols & redacts secrets', () => {
    const hosts = ['discoveryprovider.audius.co', '*.audius.co'];
    expect(validateExternalMediaUrl('https://discoveryprovider.audius.co/v1/tracks/1/stream', hosts).valid).toBe(true);
    expect(validateExternalMediaUrl('/demo/bathroom-vibes/redbone.mp3', ['self'], { allowRelativeDemo: true }).valid).toBe(true);

    // SSRF & protocol bypass checks
    expect(validateExternalMediaUrl('http://169.254.169.254/latest/meta-data', hosts).valid).toBe(false);
    expect(validateExternalMediaUrl('https://127.0.0.1/stream.mp3', hosts).valid).toBe(false);
    expect(validateExternalMediaUrl('https://10.0.0.5/internal.mp3', hosts).valid).toBe(false);
    expect(validateExternalMediaUrl('https://localhost:3000/api/stream', hosts).valid).toBe(false);
    expect(validateExternalMediaUrl('javascript:alert(1)', hosts).valid).toBe(false);
    expect(validateExternalMediaUrl('https://user:pass@discoveryprovider.audius.co/x', hosts).valid).toBe(false);
    expect(validateExternalMediaUrl('https://evil.attacker.com/stream.mp3', hosts).valid).toBe(false);
    expect(validateExternalMediaUrl('/../etc/passwd', ['self'], { allowRelativeDemo: true }).valid).toBe(false);

    const redacted = redactSecretValues({ apiKey: 'sk_live_abc', token: 'jwt_xyz', nested: { access_token: 'secret', ok: 'visible' } });
    expect(redacted.apiKey).toBe('[REDACTED]');
    expect(redacted.token).toBe('[REDACTED]');
    expect(redacted.nested.access_token).toBe('[REDACTED]');
    expect(redacted.nested.ok).toBe('visible');
  });

  test('23. Owner-only diagnostics restrict access strictly to saumyaparekh937@gmail.com', async () => {
    expect(hasAccountFeatureAccess('saumyaparekh937@gmail.com', 'nexusDiagnostics')).toBe(true);
    expect(hasAccountFeatureAccess('guest@example.com', 'nexusDiagnostics')).toBe(false);
    expect(hasAccountFeatureAccess(null, 'nexusDiagnostics')).toBe(false);

    const prevUser = useIdentity.getState().user;
    try {
      useIdentity.setState({ user: { id: 'o1', email: 'saumyaparekh937@gmail.com' } });
      expect(isFeatureEntitledForCurrentIdentity('nexusDiagnostics')).toBe(true);
      useIdentity.setState({ user: { id: 'o2', email: 'other@example.com' } });
      expect(isFeatureEntitledForCurrentIdentity('nexusDiagnostics')).toBe(false);
    } finally {
      useIdentity.setState({ user: prevUser });
    }

    // Server verifier tests (fail closed)
    const makeReq = (authHeader) => new Request('https://gatekeep.test/api/nexus/diagnostics', { headers: authHeader ? { Authorization: authHeader } : {} });
    const baseCfg = { accountsEnabled: true, supabaseUrl: 'https://sb.test', supabasePublishableKey: 'pub_key' };

    const unauth = await verifyOwnerRequestWithVerifier(makeReq(), { ...baseCfg, verifyToken: async () => null });
    expect(unauth.authorized).toBe(false);
    expect(unauth.status).toBe(401);

    const wrongEmail = await verifyOwnerRequestWithVerifier(makeReq('Bearer ' + 'a'.repeat(30)), {
      ...baseCfg,
      verifyToken: async () => ({ email: 'someone@gmail.com', isAnonymous: false, role: 'authenticated' }),
    });
    expect(wrongEmail.authorized).toBe(false);
    expect(wrongEmail.status).toBe(403);

    const devModeClosed = await verifyOwnerRequestWithVerifier(makeReq('Bearer ' + 'a'.repeat(30)), {
      ...baseCfg,
      accountsEnabled: false,
      verifyToken: async () => ({ email: 'saumyaparekh937@gmail.com', isAnonymous: false, role: 'authenticated' }),
    });
    expect(devModeClosed.authorized).toBe(false);
    expect(devModeClosed.status).toBe(401);

    const ownerOk = await verifyOwnerRequestWithVerifier(makeReq('Bearer ' + 'a'.repeat(30)), {
      ...baseCfg,
      verifyToken: async () => ({ email: 'SaumyaParekh937@gmail.com', isAnonymous: false, role: 'authenticated' }),
    });
    expect(ownerOk.authorized).toBe(true);
    expect(ownerOk.status).toBe(200);
  });

  test('24. Long-session memory bounds cap LRU cache and DiagnosticsStore ring buffer sizes', () => {
    const cache = new BoundedCache(3, 60_000);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    cache.get('a'); // Refresh 'a'
    cache.set('d', 4); // Evicts LRU 'b'
    expect(cache.stats().size).toBe(3);
    expect(cache.get('b')).toBe(undefined);
    expect(cache.get('a')).toBe(1);

    const store = new DiagnosticsStore(5, 3);
    for (let i = 0; i < 20; i++) {
      store.recordEvent({ timestamp: i, kind: 'search', providerId: 'audius', outcome: 'ok', latencyMs: 100 + i, detail: `ev ${i}` });
    }
    const snap = store.buildSnapshot([]);
    expect(snap.recentEvents.length).toBe(5);
    expect(snap.latencySummary.audius.count).toBe(3);
  });

  test('25. Concurrent search coalescing and CatalogMatcher multi-provider discovery behave cleanly', async () => {
    const monitor = new HealthMonitor();
    const reg = new NexusProviderRegistry(monitor);
    const mockAdapter = new MockNexusAdapter(
      makeDescriptor({ id: 'mock-fast' }),
      async (opts) => {
        await new Promise((r) => setTimeout(r, 15));
        return [makeTestTrack({ id: 'mock:1', title: opts.query, artist: 'Artist X', provider: 'mock-fast' })];
      }
    );
    reg.registerAdapter(mockAdapter);
    const discovery = new DiscoveryEngine(reg, monitor);

    const [r1, r2, r3] = await Promise.all([
      discovery.search('Afsanay'),
      discovery.search('Afsanay'),
      discovery.search('Afsanay'),
    ]);
    expect(mockAdapter.searchCalls).toBe(1);
    expect(r1.tracks.length).toBe(1);
    expect(r2.tracks.length).toBe(1);
    expect(r3.tracks.length).toBe(1);

    // Also verify CatalogMatcher still evaluates with injected provider cleanly
    const matcher = new CatalogMatcher({
      id: 'mock',
      name: 'Mock',
      capabilities: { supportsSearch: true, permitsFullStreaming: true, supportsDirectCORS: true, requiresAuthentication: false, supportsByteRangeSeeking: true },
      search: async () => ({
        tracks: [makeTestTrack({ id: 'audius:42', title: 'Midnight City', artist: 'M83', album: "Hurry Up, We're Dreaming", durationMs: 243_000 })],
        total: 1,
        offset: 0,
        limit: 8,
        providerId: 'mock',
        latencyMs: 5,
      }),
      getTrack: async () => null,
      resolveStream: async (t) => t.stream,
    });
    const matched = await matcher.matchTrack({ originalPosition: 0, title: 'Midnight City', artist: 'M83', album: "Hurry Up, We're Dreaming", durationMs: 243_200 });
    expect(matched.status).toBe('MATCHED');
    expect(matched.candidateTrack?.id).toBe('audius:42');
  });
});
