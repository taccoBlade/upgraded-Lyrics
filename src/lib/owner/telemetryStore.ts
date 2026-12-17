import 'server-only';
import { getOptionalSupabaseAdmin } from '@/lib/vault/supabaseAdmin';
import {
  sanitizeTelemetryString,
  type TelemetryEventKind,
  type TelemetryEventRecord,
  type TelemetryPlatform,
  type TelemetrySessionSnapshot,
  type TelemetrySeverity,
} from './adminAnalytics';

const MAX_MEMORY_SESSIONS = 250;
const MAX_MEMORY_EVENTS = 600;

const VALID_PLATFORMS = new Set<TelemetryPlatform>(['android-app', 'web-mobile', 'web-desktop']);
const VALID_SEVERITIES = new Set<TelemetrySeverity>(['info', 'warn', 'error']);
const VALID_KINDS = new Set<TelemetryEventKind>([
  'session_start',
  'playback_start',
  'track_completed',
  'track_skipped',
  'playback_error',
  'stream_stalled',
  'stream_recovered',
  'dj_transition',
  'voice_search',
  'client_error',
  'api_error',
]);

const memorySessions = new Map<string, TelemetrySessionSnapshot>();
const memoryEvents: TelemetryEventRecord[] = [];
let eventSeq = 1;
let knownMissingTable = false;

export interface TelemetryStorageResult {
  storageMode: 'postgres' | 'memory-fallback';
  migrationRequired: boolean;
  sessions: TelemetrySessionSnapshot[];
  events: TelemetryEventRecord[];
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('gk_telemetry_') || msg.includes('schema cache');
}

function safeArtUrl(raw: unknown): string {
  const s = sanitizeTelemetryString(raw, 600);
  if (!s) return '';
  if (s.startsWith('/demo/') || s.startsWith('/api/vault/artwork/')) return s;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' ? s : '';
  } catch {
    return '';
  }
}

function sanitizeMeta(raw: unknown): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string | number | boolean> = {};
  let count = 0;
  for (const [key, val] of Object.entries(raw)) {
    if (count >= 16) break;
    const cleanKey = sanitizeTelemetryString(key, 48).replace(/[^a-zA-Z0-9_.-]/g, '');
    if (!cleanKey) continue;
    if (typeof val === 'string') {
      out[cleanKey] = sanitizeTelemetryString(val, 180);
      count += 1;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      out[cleanKey] = val;
      count += 1;
    } else if (typeof val === 'boolean') {
      out[cleanKey] = val;
      count += 1;
    }
  }
  return out;
}

function clampInt(raw: unknown, min: number, max: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeIncomingSession(
  userId: string,
  input: Record<string, unknown>,
  nowIso = new Date().toISOString()
): TelemetrySessionSnapshot | null {
  const rawDeviceId = sanitizeTelemetryString(input.deviceId, 80).replace(/[^a-zA-Z0-9_-]/g, '');
  if (rawDeviceId.length < 8) return null;

  const platformRaw = sanitizeTelemetryString(input.platform, 24) as TelemetryPlatform;
  const platform: TelemetryPlatform = VALID_PLATFORMS.has(platformRaw) ? platformRaw : 'web-desktop';

  return {
    userId,
    deviceId: rawDeviceId,
    deviceLabel: sanitizeTelemetryString(input.deviceLabel, 80) || (platform === 'android-app' ? 'Android App' : 'Browser'),
    platform,
    appVersion: sanitizeTelemetryString(input.appVersion, 32) || 'web',
    userAgentShort: sanitizeTelemetryString(input.userAgentShort, 120),
    isPlaying: Boolean(input.isPlaying),
    isBuffering: Boolean(input.isBuffering),
    mode: sanitizeTelemetryString(input.mode, 24) || 'demo',
    trackId: sanitizeTelemetryString(input.trackId, 160),
    trackTitle: sanitizeTelemetryString(input.trackTitle, 180),
    trackArtist: sanitizeTelemetryString(input.trackArtist, 180),
    trackAlbumArt: safeArtUrl(input.trackAlbumArt),
    trackProvider: sanitizeTelemetryString(input.trackProvider, 40),
    positionMs: clampInt(input.positionMs, 0, 86_400_000),
    durationMs: clampInt(input.durationMs, 0, 86_400_000),
    visualizerMode: sanitizeTelemetryString(input.visualizerMode, 40),
    liteMode: Boolean(input.liteMode),
    flowPreset: sanitizeTelemetryString(input.flowPreset, 40),
    flowStatus: sanitizeTelemetryString(input.flowStatus, 32),
    queueLength: clampInt(input.queueLength, 0, 5000),
    repeatMode: sanitizeTelemetryString(input.repeatMode, 16) || 'off',
    volume: typeof input.volume === 'number' && Number.isFinite(input.volume) ? Math.max(0, Math.min(1, input.volume)) : 1,
    screenVisible: input.screenVisible !== false,
    networkType: sanitizeTelemetryString(input.networkType, 24),
    rttMs: clampInt(input.rttMs, 0, 60_000),
    stallCount: clampInt(input.stallCount, 0, 100_000),
    errorCount: clampInt(input.errorCount, 0, 100_000),
    lastError: sanitizeTelemetryString(input.lastError, 240),
    startedAt: sanitizeTelemetryString(input.startedAt, 40) || nowIso,
    lastSeenAt: nowIso,
    meta: sanitizeMeta(input.meta),
  };
}

export function normalizeIncomingEvents(
  userId: string,
  deviceId: string,
  rawEvents: unknown,
  nowIso = new Date().toISOString()
): TelemetryEventRecord[] {
  if (!Array.isArray(rawEvents)) return [];
  const out: TelemetryEventRecord[] = [];
  for (const item of rawEvents.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const kind = sanitizeTelemetryString(raw.kind, 32) as TelemetryEventKind;
    if (!VALID_KINDS.has(kind)) continue;
    const sevRaw = sanitizeTelemetryString(raw.severity, 16) as TelemetrySeverity;
    const severity: TelemetrySeverity = VALID_SEVERITIES.has(sevRaw)
      ? sevRaw
      : kind === 'playback_error' || kind === 'client_error' || kind === 'api_error'
        ? 'error'
        : kind === 'stream_stalled'
          ? 'warn'
          : 'info';

    out.push({
      id: `mem-${eventSeq++}`,
      userId,
      deviceId,
      kind,
      severity,
      trackId: sanitizeTelemetryString(raw.trackId, 160),
      trackTitle: sanitizeTelemetryString(raw.trackTitle, 180),
      trackArtist: sanitizeTelemetryString(raw.trackArtist, 180),
      provider: sanitizeTelemetryString(raw.provider, 40),
      durationMs: clampInt(raw.durationMs, 0, 86_400_000),
      latencyMs: clampInt(raw.latencyMs, 0, 120_000),
      message: sanitizeTelemetryString(raw.message, 320),
      details: sanitizeMeta(raw.details),
      createdAt: nowIso,
    });
  }
  return out;
}

function writeToMemory(session: TelemetrySessionSnapshot | null, events: TelemetryEventRecord[]) {
  if (session) {
    const key = `${session.userId}:${session.deviceId}`;
    const existing = memorySessions.get(key);
    memorySessions.set(key, {
      ...session,
      startedAt: existing?.startedAt || session.startedAt,
    });
    if (memorySessions.size > MAX_MEMORY_SESSIONS) {
      const oldest = [...memorySessions.entries()].sort(
        (a, b) => Date.parse(a[1].lastSeenAt) - Date.parse(b[1].lastSeenAt)
      );
      for (let i = 0; i < oldest.length - MAX_MEMORY_SESSIONS; i++) {
        memorySessions.delete(oldest[i][0]);
      }
    }
  }
  if (events.length > 0) {
    memoryEvents.unshift(...events);
    if (memoryEvents.length > MAX_MEMORY_EVENTS) {
      memoryEvents.length = MAX_MEMORY_EVENTS;
    }
  }
}

export async function recordClientTelemetry(
  userId: string,
  payload: Record<string, unknown>
): Promise<{ storageMode: 'postgres' | 'memory-fallback' }> {
  const nowIso = new Date().toISOString();
  const session = payload.session && typeof payload.session === 'object'
    ? normalizeIncomingSession(userId, payload.session as Record<string, unknown>, nowIso)
    : normalizeIncomingSession(userId, payload, nowIso);
  const deviceId = session?.deviceId ?? sanitizeTelemetryString(payload.deviceId, 80).replace(/[^a-zA-Z0-9_-]/g, '');
  const events = normalizeIncomingEvents(userId, deviceId, payload.events, nowIso);

  const admin = getOptionalSupabaseAdmin();
  if (!admin || knownMissingTable) {
    writeToMemory(session, events);
    return { storageMode: 'memory-fallback' };
  }

  try {
    if (session) {
      const { error } = await admin.from('gk_telemetry_sessions').upsert(
        {
          user_id: session.userId,
          device_id: session.deviceId,
          device_label: session.deviceLabel,
          platform: session.platform,
          app_version: session.appVersion,
          user_agent_short: session.userAgentShort,
          is_playing: session.isPlaying,
          is_buffering: session.isBuffering,
          mode: session.mode,
          track_id: session.trackId,
          track_title: session.trackTitle,
          track_artist: session.trackArtist,
          track_album_art: session.trackAlbumArt,
          track_provider: session.trackProvider,
          position_ms: session.positionMs,
          duration_ms: session.durationMs,
          visualizer_mode: session.visualizerMode,
          lite_mode: session.liteMode,
          flow_preset: session.flowPreset,
          flow_status: session.flowStatus,
          queue_length: session.queueLength,
          repeat_mode: session.repeatMode,
          volume: session.volume,
          screen_visible: session.screenVisible,
          network_type: session.networkType,
          rtt_ms: session.rttMs,
          stall_count: session.stallCount,
          error_count: session.errorCount,
          last_error: session.lastError,
          last_seen_at: session.lastSeenAt,
          meta: session.meta,
        },
        { onConflict: 'user_id,device_id' }
      );
      if (error) {
        if (isMissingTableError(error)) {
          knownMissingTable = true;
          writeToMemory(session, events);
          return { storageMode: 'memory-fallback' };
        }
        throw error;
      }
    }

    if (events.length > 0) {
      const { error } = await admin.from('gk_telemetry_events').insert(
        events.map((ev) => ({
          user_id: ev.userId,
          device_id: ev.deviceId,
          kind: ev.kind,
          severity: ev.severity,
          track_id: ev.trackId,
          track_title: ev.trackTitle,
          track_artist: ev.trackArtist,
          provider: ev.provider,
          duration_ms: ev.durationMs,
          latency_ms: ev.latencyMs,
          message: ev.message,
          details: ev.details,
          created_at: ev.createdAt,
        }))
      );
      if (error && isMissingTableError(error)) {
        knownMissingTable = true;
        writeToMemory(session, events);
        return { storageMode: 'memory-fallback' };
      }
    }

    return { storageMode: 'postgres' };
  } catch {
    writeToMemory(session, events);
    return { storageMode: 'memory-fallback' };
  }
}

export async function readTelemetrySnapshot(): Promise<TelemetryStorageResult> {
  const admin = getOptionalSupabaseAdmin();
  if (!admin) {
    return {
      storageMode: 'memory-fallback',
      migrationRequired: true,
      sessions: [...memorySessions.values()],
      events: [...memoryEvents],
    };
  }

  try {
    const [sessionsRes, eventsRes] = await Promise.all([
      admin
        .from('gk_telemetry_sessions')
        .select('*')
        .order('last_seen_at', { ascending: false })
        .limit(200),
      admin
        .from('gk_telemetry_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(400),
    ]);

    if (isMissingTableError(sessionsRes.error) || isMissingTableError(eventsRes.error)) {
      knownMissingTable = true;
      return {
        storageMode: 'memory-fallback',
        migrationRequired: true,
        sessions: [...memorySessions.values()],
        events: [...memoryEvents],
      };
    }

    knownMissingTable = false;
    const sessions: TelemetrySessionSnapshot[] = (sessionsRes.data ?? []).map((row: any) => ({
      userId: String(row.user_id),
      deviceId: String(row.device_id),
      deviceLabel: String(row.device_label ?? ''),
      platform: (VALID_PLATFORMS.has(row.platform) ? row.platform : 'web-desktop') as TelemetryPlatform,
      appVersion: String(row.app_version ?? 'web'),
      userAgentShort: String(row.user_agent_short ?? ''),
      isPlaying: Boolean(row.is_playing),
      isBuffering: Boolean(row.is_buffering),
      mode: String(row.mode ?? 'demo'),
      trackId: String(row.track_id ?? ''),
      trackTitle: String(row.track_title ?? ''),
      trackArtist: String(row.track_artist ?? ''),
      trackAlbumArt: String(row.track_album_art ?? ''),
      trackProvider: String(row.track_provider ?? ''),
      positionMs: Number(row.position_ms ?? 0),
      durationMs: Number(row.duration_ms ?? 0),
      visualizerMode: String(row.visualizer_mode ?? ''),
      liteMode: Boolean(row.lite_mode),
      flowPreset: String(row.flow_preset ?? ''),
      flowStatus: String(row.flow_status ?? ''),
      queueLength: Number(row.queue_length ?? 0),
      repeatMode: String(row.repeat_mode ?? 'off'),
      volume: Number(row.volume ?? 1),
      screenVisible: row.screen_visible !== false,
      networkType: String(row.network_type ?? ''),
      rttMs: Number(row.rtt_ms ?? 0),
      stallCount: Number(row.stall_count ?? 0),
      errorCount: Number(row.error_count ?? 0),
      lastError: String(row.last_error ?? ''),
      startedAt: String(row.started_at ?? row.last_seen_at),
      lastSeenAt: String(row.last_seen_at),
      meta: sanitizeMeta(row.meta),
    }));

    const events: TelemetryEventRecord[] = (eventsRes.data ?? []).map((row: any) => ({
      id: String(row.id),
      userId: String(row.user_id ?? ''),
      deviceId: String(row.device_id ?? ''),
      kind: (VALID_KINDS.has(row.kind) ? row.kind : 'playback_start') as TelemetryEventKind,
      severity: (VALID_SEVERITIES.has(row.severity) ? row.severity : 'info') as TelemetrySeverity,
      trackId: String(row.track_id ?? ''),
      trackTitle: String(row.track_title ?? ''),
      trackArtist: String(row.track_artist ?? ''),
      provider: String(row.provider ?? ''),
      durationMs: Number(row.duration_ms ?? 0),
      latencyMs: Number(row.latency_ms ?? 0),
      message: String(row.message ?? ''),
      details: sanitizeMeta(row.details),
      createdAt: String(row.created_at),
    }));

    return {
      storageMode: 'postgres',
      migrationRequired: false,
      sessions,
      events,
    };
  } catch {
    return {
      storageMode: 'memory-fallback',
      migrationRequired: knownMissingTable,
      sessions: [...memorySessions.values()],
      events: [...memoryEvents],
    };
  }
}

export async function clearTelemetryEvents(): Promise<void> {
  memoryEvents.length = 0;
  const admin = getOptionalSupabaseAdmin();
  if (!admin || knownMissingTable) return;
  try {
    await admin.from('gk_telemetry_events').delete().gte('id', 0);
  } catch {
    // Ignore if table not provisioned yet.
  }
}
