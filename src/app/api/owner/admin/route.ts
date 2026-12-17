import { getNexusRuntime, redactSecretValues } from '@/engine/nexus';
import { requireOwner } from '@/lib/account/requireOwner';
import { adminClient } from '@/lib/account/server';
import {
  buildAdminUserSummary,
  buildGlobalAnalytics,
  type AdminUserInput,
  type TelemetryLibraryHistoryEntry,
} from '@/lib/owner/adminAnalytics';
import { clearTelemetryEvents, readTelemetrySnapshot } from '@/lib/owner/telemetryStore';
import { fetchAllVaultRows, getOptionalSupabaseAdmin } from '@/lib/vault/supabaseAdmin';
import { GoogleDriveAdapter } from '@/lib/vault/googleDriveAdapter';
import { classifyVaultDriveError } from '@/lib/vault/googleDriveAuth';
import { musicCatalog } from '@/lib/youtubeMusicServer';

export const dynamic = 'force-dynamic';

interface LibraryRecordRow {
  owner_id: string;
  collection: string;
  id: string;
  data: Record<string, any>;
}

interface ProfileRow {
  owner_id: string;
  display_name: string;
  created_at: string;
}

interface VersionRow {
  owner_id: string;
  revision: number;
  window_start: string;
  write_count: number;
}

function safeHistoryEntry(raw: Record<string, any>): TelemetryLibraryHistoryEntry | null {
  const track = raw.track && typeof raw.track === 'object' ? raw.track : null;
  if (!track || !track.title) return null;
  return {
    trackId: String(raw.trackId ?? track.id ?? ''),
    title: String(track.title ?? 'Unknown'),
    artist: String(track.artist ?? 'Unknown Artist'),
    albumArt: String(track.albumArt ?? ''),
    provider: String(track.provider ?? 'youtube-music'),
    durationMs: Number(track.durationMs ?? 0),
    playedAt: Number(raw.playedAt ?? 0),
    durationPlayedMs: Number(raw.durationPlayedMs ?? 0),
    completed: Boolean(raw.completed),
  };
}

export async function GET(request: Request) {
  const denied = await requireOwner(request);
  if (denied) return denied;

  const tStart = performance.now();
  try {
    const admin = getOptionalSupabaseAdmin() ?? adminClient();
    const [usersPage, profilesRes, versionsRes, libraryRecords, telemetrySnapshot] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from('gk_profiles').select('owner_id, display_name, created_at'),
      admin.from('gk_library_versions').select('owner_id, revision, window_start, write_count'),
      fetchAllVaultRows<LibraryRecordRow>((from, to) =>
        admin
          .from('gk_library_records')
          .select('owner_id, collection, id, data')
          .in('collection', [
            'playlists',
            'playlistEntries',
            'favourites',
            'listeningHistory',
            'playbackSession',
            'preferences',
          ])
          .range(from, to)
      ).catch(() => [] as LibraryRecordRow[]),
      readTelemetrySnapshot(),
    ]);

    const authUsers = usersPage.data?.users ?? [];
    const profileMap = new Map<string, ProfileRow>(
      ((profilesRes.data ?? []) as ProfileRow[]).map((p) => [p.owner_id, p])
    );
    const versionMap = new Map<string, VersionRow>(
      ((versionsRes.data ?? []) as VersionRow[]).map((v) => [v.owner_id, v])
    );

    const recordsByUser = new Map<string, LibraryRecordRow[]>();
    for (const row of libraryRecords) {
      const list = recordsByUser.get(row.owner_id) ?? [];
      list.push(row);
      recordsByUser.set(row.owner_id, list);
    }

    const sessionsByUser = new Map<string, typeof telemetrySnapshot.sessions>();
    for (const session of telemetrySnapshot.sessions) {
      const list = sessionsByUser.get(session.userId) ?? [];
      list.push(session);
      sessionsByUser.set(session.userId, list);
    }

    const eventsByUser = new Map<string, typeof telemetrySnapshot.events>();
    for (const event of telemetrySnapshot.events) {
      if (!event.userId) continue;
      const list = eventsByUser.get(event.userId) ?? [];
      list.push(event);
      eventsByUser.set(event.userId, list);
    }

    const userInputs: AdminUserInput[] = authUsers.map((authUser) => {
      const profile = profileMap.get(authUser.id);
      const version = versionMap.get(authUser.id);
      const rows = recordsByUser.get(authUser.id) ?? [];

      let playlistCount = 0;
      let playlistEntryCount = 0;
      let favouriteCount = 0;
      let savedTheme = 'constellation';
      let savedVolume: number | null = null;
      let savedResume: AdminUserInput['savedResume'] = null;
      const history: TelemetryLibraryHistoryEntry[] = [];

      for (const row of rows) {
        const d = row.data ?? {};
        if (row.collection === 'playlists') playlistCount += 1;
        else if (row.collection === 'playlistEntries') playlistEntryCount += 1;
        else if (row.collection === 'favourites') favouriteCount += 1;
        else if (row.collection === 'listeningHistory') {
          const entry = safeHistoryEntry(d);
          if (entry) history.push(entry);
        } else if (row.collection === 'preferences') {
          if (row.id === 'visualizer' && typeof d.value === 'string') savedTheme = d.value;
          if (row.id === 'volume' && typeof d.value === 'number') savedVolume = d.value;
        } else if (row.collection === 'playbackSession' && row.id === 'resume' && d.value?.track) {
          const tr = d.value.track;
          savedResume = {
            trackId: String(tr.id ?? ''),
            title: String(tr.title ?? ''),
            artist: String(tr.artist ?? ''),
            albumArt: String(tr.albumArt ?? ''),
            provider: String(tr.provider ?? 'youtube-music'),
            positionMs: Number(d.value.position ?? 0),
            durationMs: Number(tr.durationMs ?? 0),
            queueLength: Array.isArray(d.value.queue) ? d.value.queue.length : 0,
            updatedAt: Number(d.updatedAt ?? 0),
          };
        }
      }

      const displayName =
        String(authUser.user_metadata?.full_name || authUser.user_metadata?.name || profile?.display_name || authUser.email || 'Listener')
          .trim()
          .slice(0, 80);

      return {
        id: authUser.id,
        email: String(authUser.email ?? ''),
        displayName,
        avatarUrl: String(authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || ''),
        authProvider: String(authUser.app_metadata?.provider || 'account'),
        emailVerified: Boolean(authUser.email_confirmed_at),
        createdAt: authUser.created_at,
        lastSignInAt: authUser.last_sign_in_at ?? null,
        cloudRevision: Number(version?.revision ?? 0),
        cloudWriteCount: Number(version?.write_count ?? 0),
        cloudUpdatedAt: version?.window_start ?? null,
        playlistCount,
        playlistEntryCount,
        favouriteCount,
        savedTheme,
        savedVolume,
        savedResume,
        history,
        sessions: sessionsByUser.get(authUser.id) ?? [],
        events: eventsByUser.get(authUser.id) ?? [],
      };
    });

    const statusPriority: Record<string, number> = {
      buffering: 0,
      playing: 1,
      paused: 2,
      idle: 3,
      offline: 4,
    };
    const users = userInputs
      .map((u) => buildAdminUserSummary(u))
      .sort((a, b) => {
        const diff = (statusPriority[a.liveStatus] ?? 9) - (statusPriority[b.liveStatus] ?? 9);
        if (diff !== 0) return diff;
        const aTime = Date.parse(a.nowPlaying?.updatedAt || a.lastSignInAt || a.createdAt) || 0;
        const bTime = Date.parse(b.nowPlaying?.updatedAt || b.lastSignInAt || b.createdAt) || 0;
        return bTime - aTime;
      });

    const analytics = buildGlobalAnalytics(users, telemetrySnapshot.sessions, telemetrySnapshot.events);
    const userDisplayMap = new Map(users.map((u) => [u.id, { displayName: u.displayName, email: u.email }]));

    const runtime = getNexusRuntime();
    const nexusSnapshot = runtime.getDiagnosticsSnapshot();
    const providers = runtime.registry.listAllDescriptors().map((desc) => ({
      id: desc.id,
      name: desc.name,
      roles: desc.roles,
      approvalStatus: desc.approvalStatus,
      upstreamDependency: desc.upstreamDependency,
      enabledByDefault: desc.enabledByDefault,
    }));

    const mem = process.memoryUsage();
    const system = {
      storageMode: telemetrySnapshot.storageMode,
      migrationRequired: telemetrySnapshot.migrationRequired,
      queryLatencyMs: Math.round(performance.now() - tStart),
      nodeVersion: process.version,
      uptimeSec: Math.round(process.uptime()),
      memoryMb: {
        rss: Math.round(mem.rss / (1024 * 1024)),
        heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
        heapTotal: Math.round(mem.heapTotal / (1024 * 1024)),
      },
      buildSha: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 12) || 'local',
      envReadiness: {
        supabaseConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
        accountsEnabled: process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED === 'true',
        telegramAlertsConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN && (process.env.TELEGRAM_ADMIN_CHAT_ID || process.env.TELEGRAM_CHAT_ID)),
        vaultConfigured: Boolean(process.env.VAULT_DRIVE_FOLDER_ID || process.env.GOOGLE_DRIVE_FOLDER_ID),
        spotifyConfigured: Boolean(process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID),
        youtubeApiConfigured: Boolean(process.env.YOUTUBE_API_KEY),
      },
      providers,
      nexus: nexusSnapshot,
    };

    const events = telemetrySnapshot.events.slice(0, 180).map((ev) => ({
      ...ev,
      displayName: userDisplayMap.get(ev.userId)?.displayName || 'Family Listener',
      email: userDisplayMap.get(ev.userId)?.email || '',
    }));

    return Response.json(
      redactSecretValues({
        generatedAt: new Date().toISOString(),
        users,
        analytics,
        events,
        sessions: telemetrySnapshot.sessions,
        system,
      }),
      { status: 200, headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to load owner admin telemetry.' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }
}

export async function POST(request: Request) {
  const denied = await requireOwner(request);
  if (denied) return denied;

  let body: { action?: unknown };
  try {
    body = (await request.json()) as { action?: unknown };
  } catch {
    return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  if (body.action === 'clear_events') {
    await clearTelemetryEvents();
    return Response.json({ ok: true }, { status: 200, headers: { 'Cache-Control': 'private, no-store' } });
  }

  if (body.action === 'probe_services') {
    const admin = getOptionalSupabaseAdmin() ?? adminClient();
    const probes: Array<{ id: string; name: string; ok: boolean; latencyMs: number; detail: string }> = [];

    const runProbe = async (id: string, name: string, fn: () => Promise<string>) => {
      const start = performance.now();
      try {
        const detail = await fn();
        probes.push({ id, name, ok: true, latencyMs: Math.round(performance.now() - start), detail });
      } catch (err) {
        probes.push({
          id,
          name,
          ok: false,
          latencyMs: Math.round(performance.now() - start),
          detail: err instanceof Error ? err.message.slice(0, 140) : 'Probe failed',
        });
      }
    };

    await Promise.all([
      runProbe('auth', 'Supabase Auth Admin', async () => {
        const res = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
        if (res.error) throw new Error(res.error.message);
        return `Reachable (${res.data.users.length} sample row)`;
      }),
      runProbe('library', 'Library Database', async () => {
        const res = await admin.from('gk_profiles').select('owner_id', { count: 'exact', head: true });
        if (res.error) throw new Error(res.error.message);
        return `${res.count ?? 0} registered profile(s)`;
      }),
      runProbe('telemetry', 'Telemetry Tables', async () => {
        const res = await admin.from('gk_telemetry_sessions').select('device_id', { count: 'exact', head: true });
        if (res.error) throw new Error(res.error.message);
        return `Postgres tables active (${res.count ?? 0} session(s))`;
      }),
      runProbe('ytmusic', 'YouTube Music Catalog', async () => {
        const res = await musicCatalog(new URLSearchParams({ q: 'Arijit Singh' }), AbortSignal.timeout(5000));
        if (!res.tracks.length) throw new Error('Returned 0 tracks');
        return `Catalog OK (${res.tracks.length} tracks returned)`;
      }),
      runProbe('vault', 'Vault Google Drive', async () => {
        try {
          const check = await Promise.race([
            new GoogleDriveAdapter().verifyAccess(),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Drive timeout')), 3500)),
          ]);
          return `Drive OK (${check.folderName || check.authMode})`;
        } catch (err) {
          const classified = classifyVaultDriveError(err);
          throw new Error(`${classified.code}: ${classified.detail}`);
        }
      }),
    ]);

    return Response.json(
      { ok: true, checkedAt: new Date().toISOString(), probes },
      { status: 200, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  return Response.json({ error: 'Unknown admin action.' }, { status: 400 });
}
