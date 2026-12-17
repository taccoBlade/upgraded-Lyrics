export type TelemetryPlatform = 'android-app' | 'web-mobile' | 'web-desktop';
export type TelemetrySeverity = 'info' | 'warn' | 'error';

export type TelemetryEventKind =
  | 'session_start'
  | 'playback_start'
  | 'track_completed'
  | 'track_skipped'
  | 'playback_error'
  | 'stream_stalled'
  | 'stream_recovered'
  | 'dj_transition'
  | 'voice_search'
  | 'client_error'
  | 'api_error';

export interface TelemetrySessionSnapshot {
  userId: string;
  deviceId: string;
  deviceLabel: string;
  platform: TelemetryPlatform;
  appVersion: string;
  userAgentShort: string;
  isPlaying: boolean;
  isBuffering: boolean;
  mode: string;
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  trackAlbumArt: string;
  trackProvider: string;
  positionMs: number;
  durationMs: number;
  visualizerMode: string;
  liteMode: boolean;
  flowPreset: string;
  flowStatus: string;
  queueLength: number;
  repeatMode: string;
  volume: number;
  screenVisible: boolean;
  networkType: string;
  rttMs: number;
  stallCount: number;
  errorCount: number;
  lastError: string;
  startedAt: string;
  lastSeenAt: string;
  meta: Record<string, string | number | boolean>;
}

export interface TelemetryEventRecord {
  id: string;
  userId: string;
  deviceId: string;
  kind: TelemetryEventKind;
  severity: TelemetrySeverity;
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  provider: string;
  durationMs: number;
  latencyMs: number;
  message: string;
  details: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface TelemetryLibraryHistoryEntry {
  trackId: string;
  title: string;
  artist: string;
  albumArt: string;
  provider: string;
  durationMs: number;
  playedAt: number;
  durationPlayedMs: number;
  completed: boolean;
}

export interface AdminUserInput {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  authProvider: string;
  emailVerified: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  cloudRevision: number;
  cloudWriteCount: number;
  cloudUpdatedAt: string | null;
  playlistCount: number;
  playlistEntryCount: number;
  favouriteCount: number;
  savedTheme: string;
  savedVolume: number | null;
  savedResume: {
    trackId: string;
    title: string;
    artist: string;
    albumArt: string;
    provider: string;
    positionMs: number;
    durationMs: number;
    queueLength: number;
    updatedAt: number;
  } | null;
  history: readonly TelemetryLibraryHistoryEntry[];
  sessions: readonly TelemetrySessionSnapshot[];
  events: readonly TelemetryEventRecord[];
}

export interface AdminUserSummary {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  authProvider: string;
  emailVerified: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  liveStatus: 'playing' | 'buffering' | 'paused' | 'idle' | 'offline';
  activeDeviceCount: number;
  primaryPlatform: TelemetryPlatform | 'unknown';
  appVersion: string;
  cloudRevision: number;
  cloudWriteCount: number;
  cloudUpdatedAt: string | null;
  playlistCount: number;
  playlistEntryCount: number;
  favouriteCount: number;
  savedTheme: string;
  totalPlays: number;
  totalListeningMs: number;
  completedPlays: number;
  skippedPlays: number;
  completionRatePct: number;
  stallCount24h: number;
  errorCount24h: number;
  nowPlaying: {
    trackId: string;
    title: string;
    artist: string;
    albumArt: string;
    provider: string;
    positionMs: number;
    durationMs: number;
    isPlaying: boolean;
    isBuffering: boolean;
    mode: string;
    visualizerMode: string;
    flowPreset: string;
    queueLength: number;
    screenVisible: boolean;
    updatedAt: string;
  } | null;
  topArtists: Array<{ artist: string; plays: number; ms: number }>;
  topTracks: Array<{ id: string; title: string; artist: string; plays: number }>;
  providerBreakdown: Record<string, number>;
  recentHistory: TelemetryLibraryHistoryEntry[];
  devices: TelemetrySessionSnapshot[];
  recentEvents: TelemetryEventRecord[];
}

export interface GlobalAdminAnalytics {
  totals: {
    totalUsers: number;
    verifiedUsers: number;
    active24h: number;
    active7d: number;
    liveDevices: number;
    playingNow: number;
    bufferingNow: number;
    totalPlays: number;
    totalListeningMs: number;
    overallCompletionPct: number;
    errors24h: number;
    stalls24h: number;
    voiceSearches24h: number;
    djTransitions24h: number;
  };
  health: {
    status: 'healthy' | 'attention' | 'degraded';
    reasons: string[];
  };
  hourlyActivity: Array<{ label: string; plays: number; errors: number }>;
  dailyActivity: Array<{ label: string; plays: number; minutes: number }>;
  platformBreakdown: Array<{ key: string; count: number }>;
  providerBreakdown: Array<{ key: string; count: number }>;
  themeBreakdown: Array<{ key: string; count: number }>;
  flowPresetBreakdown: Array<{ key: string; count: number }>;
  topTracks: Array<{
    id: string;
    title: string;
    artist: string;
    provider: string;
    plays: number;
    uniqueListeners: number;
    completionPct: number;
  }>;
  topArtists: Array<{
    artist: string;
    plays: number;
    uniqueListeners: number;
    totalMinutes: number;
  }>;
  recentVoiceSearches: Array<{
    userId: string;
    displayName: string;
    query: string;
    action: string;
    resolvedTitle: string;
    createdAt: string;
  }>;
}

const LIVE_SESSION_WINDOW_MS = 120_000;
const DAY_MS = 86_400_000;

export function sanitizeTelemetryString(raw: unknown, maxLen = 160): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function clampNonNegative(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function isLive(isoTime: string, nowMs: number): boolean {
  const ts = Date.parse(isoTime);
  return Number.isFinite(ts) && nowMs - ts <= LIVE_SESSION_WINDOW_MS;
}

function toTimestampMs(isoOrNull: string | null | undefined): number {
  if (!isoOrNull) return 0;
  const parsed = Date.parse(isoOrNull);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Merge cloud library records + auth metadata + real-time telemetry for a single family member. */
export function buildAdminUserSummary(input: AdminUserInput, nowMs = Date.now()): AdminUserSummary {
  const sortedSessions = [...input.sessions].sort(
    (a, b) => toTimestampMs(b.lastSeenAt) - toTimestampMs(a.lastSeenAt)
  );
  const liveSessions = sortedSessions.filter((s) => isLive(s.lastSeenAt, nowMs));
  const primarySession = liveSessions[0] ?? sortedSessions[0] ?? null;

  const sortedEvents = [...input.events].sort(
    (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
  );

  const history = [...input.history].sort((a, b) => b.playedAt - a.playedAt);
  const artistMap = new Map<string, { plays: number; ms: number }>();
  const trackMap = new Map<string, { id: string; title: string; artist: string; plays: number }>();
  const providerBreakdown: Record<string, number> = {};

  let totalListeningMs = 0;
  let completedPlays = 0;
  let skippedPlays = 0;

  for (const item of history) {
    totalListeningMs += clampNonNegative(item.durationPlayedMs);
    const ratio = item.durationMs > 0 ? item.durationPlayedMs / item.durationMs : 0;
    if (item.completed || ratio >= 0.72) completedPlays += 1;
    else if (item.durationPlayedMs > 0 && ratio < 0.35) skippedPlays += 1;

    const providerKey = item.provider || 'unknown';
    providerBreakdown[providerKey] = (providerBreakdown[providerKey] ?? 0) + 1;

    const artistKey = item.artist || 'Unknown Artist';
    const prevArtist = artistMap.get(artistKey) ?? { plays: 0, ms: 0 };
    artistMap.set(artistKey, {
      plays: prevArtist.plays + 1,
      ms: prevArtist.ms + clampNonNegative(item.durationPlayedMs),
    });

    const trackKey = `${item.title}::${artistKey}`.toLowerCase();
    const prevTrack = trackMap.get(trackKey);
    trackMap.set(trackKey, {
      id: item.trackId,
      title: item.title,
      artist: artistKey,
      plays: (prevTrack?.plays ?? 0) + 1,
    });
  }

  // Also include live telemetry completions/skips if IndexedDB history hasn't synced yet.
  const playbackStarts24h = sortedEvents.filter(
    (e) => e.kind === 'playback_start' && nowMs - toTimestampMs(e.createdAt) <= DAY_MS
  ).length;
  const totalPlays = Math.max(history.length, playbackStarts24h);
  const judgedPlays = completedPlays + skippedPlays;
  const completionRatePct = judgedPlays > 0 ? Math.round((completedPlays / judgedPlays) * 100) : history.length > 0 ? 100 : 0;

  let errorCount24h = 0;
  let stallCount24h = 0;
  for (const ev of sortedEvents) {
    if (nowMs - toTimestampMs(ev.createdAt) > DAY_MS) continue;
    if (ev.severity === 'error' || ev.kind === 'playback_error' || ev.kind === 'client_error' || ev.kind === 'api_error') {
      errorCount24h += 1;
    } else if (ev.kind === 'stream_stalled') {
      stallCount24h += 1;
    }
  }

  let liveStatus: AdminUserSummary['liveStatus'] = 'offline';
  if (liveSessions.some((s) => s.isBuffering && s.isPlaying)) liveStatus = 'buffering';
  else if (liveSessions.some((s) => s.isPlaying)) liveStatus = 'playing';
  else if (liveSessions.length > 0) liveStatus = primarySession?.trackTitle ? 'paused' : 'idle';

  const nowPlaying = primarySession && primarySession.trackTitle
    ? {
        trackId: primarySession.trackId,
        title: primarySession.trackTitle,
        artist: primarySession.trackArtist,
        albumArt: primarySession.trackAlbumArt,
        provider: primarySession.trackProvider,
        positionMs: primarySession.positionMs,
        durationMs: primarySession.durationMs,
        isPlaying: liveStatus === 'playing' || liveStatus === 'buffering',
        isBuffering: primarySession.isBuffering,
        mode: primarySession.mode,
        visualizerMode: primarySession.visualizerMode || input.savedTheme,
        flowPreset: primarySession.flowPreset,
        queueLength: primarySession.queueLength,
        screenVisible: primarySession.screenVisible,
        updatedAt: primarySession.lastSeenAt,
      }
    : input.savedResume?.title
      ? {
          trackId: input.savedResume.trackId,
          title: input.savedResume.title,
          artist: input.savedResume.artist,
          albumArt: input.savedResume.albumArt,
          provider: input.savedResume.provider,
          positionMs: input.savedResume.positionMs,
          durationMs: input.savedResume.durationMs,
          isPlaying: false,
          isBuffering: false,
          mode: 'demo',
          visualizerMode: input.savedTheme,
          flowPreset: '',
          queueLength: input.savedResume.queueLength,
          screenVisible: false,
          updatedAt: new Date(input.savedResume.updatedAt || Date.now()).toISOString(),
        }
      : null;

  return {
    id: input.id,
    email: input.email,
    displayName: input.displayName,
    avatarUrl: input.avatarUrl,
    authProvider: input.authProvider,
    emailVerified: input.emailVerified,
    createdAt: input.createdAt,
    lastSignInAt: input.lastSignInAt,
    liveStatus,
    activeDeviceCount: liveSessions.length,
    primaryPlatform: primarySession?.platform ?? 'unknown',
    appVersion: primarySession?.appVersion ?? 'web',
    cloudRevision: input.cloudRevision,
    cloudWriteCount: input.cloudWriteCount,
    cloudUpdatedAt: input.cloudUpdatedAt,
    playlistCount: input.playlistCount,
    playlistEntryCount: input.playlistEntryCount,
    favouriteCount: input.favouriteCount,
    savedTheme: primarySession?.visualizerMode || input.savedTheme || 'constellation',
    totalPlays,
    totalListeningMs,
    completedPlays,
    skippedPlays,
    completionRatePct,
    stallCount24h,
    errorCount24h,
    nowPlaying,
    topArtists: [...artistMap.entries()]
      .map(([artist, stats]) => ({ artist, plays: stats.plays, ms: stats.ms }))
      .sort((a, b) => b.plays - a.plays || b.ms - a.ms)
      .slice(0, 5),
    topTracks: [...trackMap.values()]
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 5),
    providerBreakdown,
    recentHistory: history.slice(0, 40),
    devices: sortedSessions.slice(0, 10),
    recentEvents: sortedEvents.slice(0, 50),
  };
}

function toSortedDistribution(counts: Map<string, number>): Array<{ key: string; count: number }> {
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
}

/** Aggregate family-wide playback analytics, system health indicators, and distributions. */
export function buildGlobalAnalytics(
  users: readonly AdminUserSummary[],
  sessions: readonly TelemetrySessionSnapshot[],
  events: readonly TelemetryEventRecord[],
  nowMs = Date.now()
): GlobalAdminAnalytics {
  const userNames = new Map(users.map((u) => [u.id, u.displayName || u.email]));
  const platformCounts = new Map<string, number>();
  const providerCounts = new Map<string, number>();
  const themeCounts = new Map<string, number>();
  const presetCounts = new Map<string, number>();

  const trackAgg = new Map<
    string,
    { id: string; title: string; artist: string; provider: string; plays: number; completed: number; listeners: Set<string> }
  >();
  const artistAgg = new Map<string, { plays: number; ms: number; listeners: Set<string> }>();

  let verifiedUsers = 0;
  let active24h = 0;
  let active7d = 0;
  let totalPlays = 0;
  let totalListeningMs = 0;
  let totalCompleted = 0;
  let totalJudged = 0;

  for (const user of users) {
    if (user.emailVerified) verifiedUsers += 1;
    const latestActivity = Math.max(
      toTimestampMs(user.lastSignInAt),
      toTimestampMs(user.nowPlaying?.updatedAt),
      user.recentHistory[0]?.playedAt ?? 0,
      toTimestampMs(user.devices[0]?.lastSeenAt)
    );
    if (latestActivity > 0) {
      if (nowMs - latestActivity <= DAY_MS) active24h += 1;
      if (nowMs - latestActivity <= 7 * DAY_MS) active7d += 1;
    }

    totalPlays += user.totalPlays;
    totalListeningMs += user.totalListeningMs;
    totalCompleted += user.completedPlays;
    totalJudged += user.completedPlays + user.skippedPlays;

    if (user.savedTheme) {
      themeCounts.set(user.savedTheme, (themeCounts.get(user.savedTheme) ?? 0) + 1);
    }

    for (const [prov, count] of Object.entries(user.providerBreakdown)) {
      providerCounts.set(prov, (providerCounts.get(prov) ?? 0) + count);
    }

    for (const item of user.recentHistory) {
      const tKey = `${item.title}::${item.artist}`.toLowerCase();
      const existingTrack = trackAgg.get(tKey) ?? {
        id: item.trackId,
        title: item.title,
        artist: item.artist,
        provider: item.provider || 'youtube-music',
        plays: 0,
        completed: 0,
        listeners: new Set<string>(),
      };
      existingTrack.plays += 1;
      const ratio = item.durationMs > 0 ? item.durationPlayedMs / item.durationMs : 0;
      if (item.completed || ratio >= 0.72) existingTrack.completed += 1;
      existingTrack.listeners.add(user.id);
      trackAgg.set(tKey, existingTrack);

      const artistName = item.artist || 'Unknown Artist';
      const existingArtist = artistAgg.get(artistName) ?? { plays: 0, ms: 0, listeners: new Set<string>() };
      existingArtist.plays += 1;
      existingArtist.ms += clampNonNegative(item.durationPlayedMs);
      existingArtist.listeners.add(user.id);
      artistAgg.set(artistName, existingArtist);
    }
  }

  const liveSessions = sessions.filter((s) => isLive(s.lastSeenAt, nowMs));
  const playingNow = liveSessions.filter((s) => s.isPlaying).length;
  const bufferingNow = liveSessions.filter((s) => s.isPlaying && s.isBuffering).length;
  for (const s of sessions) {
    platformCounts.set(s.platform, (platformCounts.get(s.platform) ?? 0) + 1);
    if (s.flowPreset) presetCounts.set(s.flowPreset, (presetCounts.get(s.flowPreset) ?? 0) + 1);
  }

  const hourBuckets = Array.from({ length: 24 }, (_, idx) => {
    const slotMs = nowMs - (23 - idx) * 3_600_000;
    const d = new Date(slotMs);
    return { label: `${d.getHours().toString().padStart(2, '0')}:00`, plays: 0, errors: 0 };
  });
  const dayBuckets = Array.from({ length: 7 }, (_, idx) => {
    const slotMs = nowMs - (6 - idx) * DAY_MS;
    const d = new Date(slotMs);
    return {
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      plays: 0,
      minutes: 0,
    };
  });

  for (const user of users) {
    for (const item of user.recentHistory) {
      const age = nowMs - item.playedAt;
      if (age >= 0 && age < 24 * 3_600_000) {
        const idx = 23 - Math.floor(age / 3_600_000);
        if (hourBuckets[idx]) hourBuckets[idx].plays += 1;
      }
      if (age >= 0 && age < 7 * DAY_MS) {
        const idx = 6 - Math.floor(age / DAY_MS);
        if (dayBuckets[idx]) {
          dayBuckets[idx].plays += 1;
          dayBuckets[idx].minutes += Math.round(clampNonNegative(item.durationPlayedMs) / 60_000);
        }
      }
    }
  }

  let errors24h = 0;
  let stalls24h = 0;
  let voiceSearches24h = 0;
  let djTransitions24h = 0;
  const recentVoiceSearches: GlobalAdminAnalytics['recentVoiceSearches'] = [];

  for (const ev of events) {
    const ts = toTimestampMs(ev.createdAt);
    const age = nowMs - ts;
    if (ev.kind === 'dj_transition') {
      const preset = String(ev.details?.preset || '').trim();
      if (preset) presetCounts.set(preset, (presetCounts.get(preset) ?? 0) + 1);
      if (age <= DAY_MS) djTransitions24h += 1;
    }
    if (ev.kind === 'voice_search') {
      if (age <= DAY_MS) voiceSearches24h += 1;
      if (recentVoiceSearches.length < 20) {
        recentVoiceSearches.push({
          userId: ev.userId,
          displayName: userNames.get(ev.userId) ?? 'Family Listener',
          query: ev.message,
          action: String(ev.details?.action || 'catalog'),
          resolvedTitle: ev.trackTitle,
          createdAt: ev.createdAt,
        });
      }
    }
    if (age <= DAY_MS) {
      if (ev.severity === 'error' || ev.kind === 'playback_error' || ev.kind === 'client_error' || ev.kind === 'api_error') {
        errors24h += 1;
        const hIdx = 23 - Math.floor(Math.max(0, age) / 3_600_000);
        if (hourBuckets[hIdx]) hourBuckets[hIdx].errors += 1;
      } else if (ev.kind === 'stream_stalled') {
        stalls24h += 1;
      }
    }
  }

  const reasons: string[] = [];
  if (errors24h >= 10) reasons.push(`${errors24h} playback/client errors in last 24h`);
  else if (errors24h > 0) reasons.push(`${errors24h} error(s) recorded in last 24h`);
  if (stalls24h >= 5) reasons.push(`${stalls24h} stream stalls detected in last 24h`);
  if (bufferingNow > 0) reasons.push(`${bufferingNow} active device(s) currently buffering`);

  const status: GlobalAdminAnalytics['health']['status'] =
    errors24h >= 10 ? 'degraded' : reasons.length > 0 ? 'attention' : 'healthy';

  return {
    totals: {
      totalUsers: users.length,
      verifiedUsers,
      active24h,
      active7d,
      liveDevices: liveSessions.length,
      playingNow,
      bufferingNow,
      totalPlays,
      totalListeningMs,
      overallCompletionPct: totalJudged > 0 ? Math.round((totalCompleted / totalJudged) * 100) : totalPlays > 0 ? 100 : 0,
      errors24h,
      stalls24h,
      voiceSearches24h,
      djTransitions24h,
    },
    health: { status, reasons },
    hourlyActivity: hourBuckets,
    dailyActivity: dayBuckets,
    platformBreakdown: toSortedDistribution(platformCounts),
    providerBreakdown: toSortedDistribution(providerCounts),
    themeBreakdown: toSortedDistribution(themeCounts),
    flowPresetBreakdown: toSortedDistribution(presetCounts),
    topTracks: [...trackAgg.values()]
      .map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        provider: t.provider,
        plays: t.plays,
        uniqueListeners: t.listeners.size,
        completionPct: t.plays > 0 ? Math.round((t.completed / t.plays) * 100) : 0,
      }))
      .sort((a, b) => b.plays - a.plays || b.uniqueListeners - a.uniqueListeners)
      .slice(0, 15),
    topArtists: [...artistAgg.entries()]
      .map(([artist, stats]) => ({
        artist,
        plays: stats.plays,
        uniqueListeners: stats.listeners.size,
        totalMinutes: Math.round(stats.ms / 60_000),
      }))
      .sort((a, b) => b.plays - a.plays || b.totalMinutes - a.totalMinutes)
      .slice(0, 15),
    recentVoiceSearches,
  };
}
