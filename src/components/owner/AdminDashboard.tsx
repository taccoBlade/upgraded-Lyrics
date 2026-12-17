'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Copy,
  Cpu,
  Database,
  Headphones,
  Lock,
  Mic,
  Monitor,
  Music2,
  Radio,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserRound,
  Wifi,
  X,
} from 'lucide-react';
import { accountClient, accountsEnabled, googleLogin } from '@/lib/account/client';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import { useIdentity } from '@/lib/account/session';
import type {
  AdminUserSummary,
  GlobalAdminAnalytics,
  TelemetryEventRecord,
  TelemetrySessionSnapshot,
} from '@/lib/owner/adminAnalytics';

interface EnrichedEvent extends TelemetryEventRecord {
  displayName: string;
  email: string;
}

interface AdminPayload {
  generatedAt: string;
  users: AdminUserSummary[];
  analytics: GlobalAdminAnalytics;
  events: EnrichedEvent[];
  sessions: TelemetrySessionSnapshot[];
  system: {
    storageMode: 'postgres' | 'memory-fallback';
    migrationRequired: boolean;
    queryLatencyMs: number;
    nodeVersion: string;
    uptimeSec: number;
    memoryMb: { rss: number; heapUsed: number; heapTotal: number };
    buildSha: string;
    envReadiness: Record<string, boolean>;
    providers: Array<{
      id: string;
      name: string;
      roles: string[];
      approvalStatus: string;
      upstreamDependency: string;
    }>;
    nexus?: Record<string, unknown>;
  };
}

interface ServiceProbeResult {
  id: string;
  name: string;
  ok: boolean;
  latencyMs: number;
  detail: string;
}

type AdminTab = 'live' | 'users' | 'events' | 'health';
type UserSort = 'activity' | 'plays' | 'minutes' | 'errors' | 'login';

const STATUS_STYLES: Record<AdminUserSummary['liveStatus'], string> = {
  playing: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  buffering: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  paused: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  idle: 'bg-zinc-700/40 text-zinc-300 border-zinc-600/40',
  offline: 'bg-zinc-800/60 text-zinc-400 border-zinc-700/40',
};

const TELEMETRY_SQL_SNIPPET = `supabase db push  -- applies supabase/migrations/202612170001_owner_telemetry.sql`;

function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const sec = Math.floor(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatTotalMinutes(ms: number): string {
  const mins = Math.round(Math.max(0, ms) / 60_000);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

function formatRelative(input: string | number | null | undefined): string {
  if (!input) return 'Never';
  const ts = typeof input === 'number' ? input : Date.parse(input);
  if (!Number.isFinite(ts) || ts <= 0) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function platformIcon(platform: string) {
  if (platform === 'android-app' || platform === 'web-mobile') {
    return <Smartphone className="h-3.5 w-3.5" />;
  }
  return <Monitor className="h-3.5 w-3.5" />;
}

export function AdminDashboard() {
  const user = useIdentity((s) => s.user);
  const ready = useIdentity((s) => s.ready);
  const isOwner = useAccountFeatureAccess('adminConsole');

  const [tab, setTab] = useState<AdminTab>('live');
  const [refreshSec, setRefreshSec] = useState<number>(15);
  const [data, setData] = useState<AdminPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userSort, setUserSort] = useState<UserSort>('activity');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [eventSeverity, setEventSeverity] = useState<'all' | 'error' | 'warn' | 'voice' | 'dj'>('all');
  const [eventUserFilter, setEventUserFilter] = useState<string>('all');
  const [probes, setProbes] = useState<{ checkedAt: string; items: ServiceProbeResult[] } | null>(null);
  const [probing, setProbing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const getToken = useCallback(async (): Promise<string | null> => {
    const { data: sess } = await accountClient().auth.getSession();
    return sess.session?.access_token ?? null;
  }, []);

  const fetchDashboard = useCallback(async () => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    try {
      const token = await getToken();
      if (!token) {
        setError('Active owner session required.');
        setLoading(false);
        return;
      }
      const res = await fetch('/api/owner/admin', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || `HTTP ${res.status}`);
        setLoading(false);
        return;
      }
      const payload = (await res.json()) as AdminPayload;
      setData(payload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach admin telemetry API.');
    } finally {
      setLoading(false);
    }
  }, [getToken, isOwner]);

  useEffect(() => {
    if (!ready) return;
    void fetchDashboard();
  }, [fetchDashboard, ready]);

  useEffect(() => {
    if (!ready || !isOwner || refreshSec <= 0) return;
    const timer = setInterval(() => {
      if (!document.hidden) void fetchDashboard();
    }, refreshSec * 1000);
    return () => clearInterval(timer);
  }, [fetchDashboard, isOwner, ready, refreshSec]);

  const runLiveProbes = useCallback(async () => {
    setProbing(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch('/api/owner/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'probe_services' }),
      });
      if (res.ok) {
        const body = (await res.json()) as { checkedAt: string; probes: ServiceProbeResult[] };
        setProbes({ checkedAt: body.checkedAt, items: body.probes });
      }
    } finally {
      setProbing(false);
    }
  }, [getToken]);

  const handleClearEvents = useCallback(async () => {
    setClearing(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch('/api/owner/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'clear_events' }),
      });
      if (res.ok) void fetchDashboard();
    } finally {
      setClearing(false);
    }
  }, [fetchDashboard, getToken]);

  const filteredUsers = useMemo(() => {
    const users = data?.users ?? [];
    const q = userSearch.trim().toLowerCase();
    const matched = q
      ? users.filter(
          (u) =>
            u.displayName.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            (u.nowPlaying?.title || '').toLowerCase().includes(q) ||
            (u.nowPlaying?.artist || '').toLowerCase().includes(q)
        )
      : users;

    return [...matched].sort((a, b) => {
      if (userSort === 'plays') return b.totalPlays - a.totalPlays;
      if (userSort === 'minutes') return b.totalListeningMs - a.totalListeningMs;
      if (userSort === 'errors') return b.errorCount24h + b.stallCount24h - (a.errorCount24h + a.stallCount24h);
      if (userSort === 'login') {
        return (Date.parse(b.lastSignInAt || b.createdAt) || 0) - (Date.parse(a.lastSignInAt || a.createdAt) || 0);
      }
      return 0;
    });
  }, [data?.users, userSearch, userSort]);

  const selectedUser = useMemo(
    () => (data?.users ?? []).find((u) => u.id === selectedUserId) ?? null,
    [data?.users, selectedUserId]
  );

  const filteredEvents = useMemo(() => {
    const events = data?.events ?? [];
    return events.filter((ev) => {
      if (eventUserFilter !== 'all' && ev.userId !== eventUserFilter) return false;
      if (eventSeverity === 'error') return ev.severity === 'error';
      if (eventSeverity === 'warn') return ev.severity === 'warn' || ev.severity === 'error';
      if (eventSeverity === 'voice') return ev.kind === 'voice_search';
      if (eventSeverity === 'dj') return ev.kind === 'dj_transition';
      return true;
    });
  }, [data?.events, eventSeverity, eventUserFilter]);

  if (!ready || (loading && !data && !error)) {
    return (
      <div className="min-h-screen bg-[#09090d] text-zinc-200 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-zinc-400">
          <RefreshCw className="h-4 w-4 animate-spin" />
          <span>Loading Gatekeep Owner Admin Console…</span>
        </div>
      </div>
    );
  }

  if (!accountsEnabled) {
    return (
      <div className="min-h-screen bg-[#09090d] text-zinc-200 flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-white/10 bg-[#121218] p-6 text-center space-y-3">
          <Lock className="h-8 w-8 mx-auto text-zinc-400" />
          <h1 className="text-lg font-semibold">Accounts Disabled</h1>
          <p className="text-xs text-zinc-400">Enable Supabase accounts (`NEXT_PUBLIC_ACCOUNTS_ENABLED=true`) to inspect family logins and live playback telemetry.</p>
          <Link href="/" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-xs font-medium hover:bg-white/15">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Player
          </Link>
        </div>
      </div>
    );
  }

  if (!user || !isOwner) {
    return (
      <div className="min-h-screen bg-[#09090d] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-white/10 bg-[#121218] p-7 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 border border-white/10">
            <ShieldCheck className="h-6 w-6 text-amber-300" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Owner Admin Console</h1>
          <p className="text-sm text-zinc-400">
            {user
              ? `Signed in as ${user.email}. Family analytics & development monitoring are restricted to the Gatekeep owner account.`
              : 'Sign in with your verified owner Google account to monitor family sessions and live health diagnostics.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {!user && (
              <button
                type="button"
                onClick={() => void googleLogin()}
                className="rounded-xl bg-white text-[#09090d] px-4 py-2 text-xs font-semibold hover:bg-zinc-200 transition"
              >
                Sign in with Google
              </button>
            )}
            <Link href="/" className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-medium hover:bg-white/15 transition">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Player
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const totals = data?.analytics.totals;
  const health = data?.analytics.health;
  const maxHourly = Math.max(1, ...(data?.analytics.hourlyActivity.map((b) => b.plays) ?? [1]));
  const maxDaily = Math.max(1, ...(data?.analytics.dailyActivity.map((b) => b.plays) ?? [1]));

  return (
    <div className="min-h-screen bg-[#09090d] text-zinc-100 pb-16">
      {/* Top Studio Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0c0c12]/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Player
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight">Gatekeep Family & Dev Monitor</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    health?.status === 'healthy'
                      ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                      : health?.status === 'degraded'
                        ? 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                        : 'border-amber-500/30 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {health?.status === 'healthy' ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                  {health?.status === 'healthy' ? 'All Systems Healthy' : health?.status === 'degraded' ? 'Degraded' : 'Attention'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Updated {data ? formatRelative(data.generatedAt) : 'now'}
                {data ? ` · Storage: ${data.system.storageMode === 'postgres' ? 'Postgres Telemetry' : 'Library Sync + Memory'} · ${data.system.queryLatencyMs}ms` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Live refresh interval"
              value={refreshSec}
              onChange={(e) => setRefreshSec(Number(e.target.value))}
              className="rounded-xl border border-white/10 bg-[#14141d] px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value={5}>Live · 5s</option>
              <option value={15}>Live · 15s</option>
              <option value={30}>Poll · 30s</option>
              <option value={0}>Manual only</option>
            </select>
            <button
              type="button"
              onClick={() => void fetchDashboard()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium hover:bg-white/10 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('health');
                void runLiveProbes();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-200 px-3 py-1.5 text-xs font-medium hover:bg-amber-400/25 transition"
            >
              <Activity className="h-3.5 w-3.5" /> {probing ? 'Probing…' : 'Probe Services'}
            </button>
            <Link
              href="/vault"
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10 transition"
            >
              Vault
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 pt-6 space-y-6">
        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {data?.system.migrationRequired && (
          <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <strong className="font-semibold">Optional Postgres Telemetry Migration Pending:</strong> Logins, cloud library history, and saved tracks are already stored in Postgres. Apply <code className="px-1 py-0.5 rounded bg-black/30">202612170001_owner_telemetry.sql</code> for persistent cross-instance live heartbeats & error history.
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(TELEMETRY_SQL_SNIPPET);
                setCopiedSql(true);
                setTimeout(() => setCopiedSql(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/30 bg-amber-400/15 px-2.5 py-1 text-[11px] font-medium hover:bg-amber-400/25"
            >
              <Copy className="h-3 w-3" /> {copiedSql ? 'Copied!' : 'Copy Push Cmd'}
            </button>
          </div>
        )}

        {/* 6 KPI Summary Cards */}
        {totals && (
          <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-2xl border border-white/10 bg-[#111118] p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 flex items-center justify-between">
                <span>Family Accounts</span>
                <UserRound className="h-3.5 w-3.5 text-zinc-500" />
              </div>
              <div className="mt-2 text-2xl font-semibold">{totals.totalUsers}</div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {totals.active24h} active today · {totals.active7d} / 7d
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111118] p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 flex items-center justify-between">
                <span>Live Right Now</span>
                <Radio className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold flex items-baseline gap-2">
                <span>{totals.playingNow}</span>
                <span className="text-xs font-normal text-zinc-400">/ {totals.liveDevices} devices</span>
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {totals.bufferingNow > 0 ? `${totals.bufferingNow} buffering` : 'Streams steady'}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111118] p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 flex items-center justify-between">
                <span>Total Listening</span>
                <Headphones className="h-3.5 w-3.5 text-sky-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold">{totals.totalPlays}</div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {formatTotalMinutes(totals.totalListeningMs)} played across family
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111118] p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 flex items-center justify-between">
                <span>Completion Rate</span>
                <Sparkles className="h-3.5 w-3.5 text-violet-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold">{totals.overallCompletionPct}%</div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {totals.djTransitions24h} DJ blends · {totals.voiceSearches24h} voice asks
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111118] p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 flex items-center justify-between">
                <span>Errors & Stalls</span>
                <AlertTriangle className={`h-3.5 w-3.5 ${totals.errors24h > 0 ? 'text-rose-400' : 'text-zinc-500'}`} />
              </div>
              <div className="mt-2 text-2xl font-semibold">{totals.errors24h}</div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {totals.stalls24h} buffer stalls in 24h
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111118] p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 flex items-center justify-between">
                <span>Server Health</span>
                <Server className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold">{data?.system.queryLatencyMs ?? 0}ms</div>
              <div className="mt-1 text-[11px] text-zinc-400">
                Heap {data?.system.memoryMb.heapUsed ?? 0}MB · {data?.system.buildSha}
              </div>
            </div>
          </section>
        )}

        {/* Section Tabs */}
        <nav className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3" aria-label="Admin sections">
          {(
            [
              ['live', 'Live Monitor & Analytics'],
              ['users', `Users & Logins (${data?.users.length ?? 0})`],
              ['events', `Event & Error Feed (${data?.events.length ?? 0})`],
              ['health', 'Dev Probes & Infrastructure'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                tab === id
                  ? 'bg-white text-[#09090d] font-semibold'
                  : 'bg-white/5 text-zinc-300 hover:bg-white/10 border border-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* TAB 1: LIVE MONITOR & ANALYTICS */}
        {tab === 'live' && data && (
          <div className="space-y-6">
            {/* Family Member Live Cards */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold tracking-tight">What Everyone Is Listening To</h2>
                <button type="button" onClick={() => setTab('users')} className="text-xs text-zinc-400 hover:text-zinc-200">
                  Full user table →
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {data.users.map((member) => {
                  const pct =
                    member.nowPlaying && member.nowPlaying.durationMs > 0
                      ? Math.min(100, Math.round((member.nowPlaying.positionMs / member.nowPlaying.durationMs) * 100))
                      : 0;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => setSelectedUserId(member.id)}
                      className="text-left rounded-2xl border border-white/10 bg-[#111118] hover:border-white/25 hover:bg-[#15151f] transition p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {member.avatarUrl ? (
                            <img src={member.avatarUrl} alt="" className="h-9 w-9 rounded-full object-cover border border-white/10 shrink-0" />
                          ) : (
                            <div className="h-9 w-9 rounded-full bg-white/10 flex items-center justify-center text-xs font-semibold shrink-0">
                              {member.displayName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{member.displayName}</div>
                            <div className="text-[11px] text-zinc-400 truncate">{member.email || member.authProvider}</div>
                          </div>
                        </div>
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_STYLES[member.liveStatus]}`}>
                          {member.liveStatus === 'playing' && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                          {member.liveStatus}
                        </span>
                      </div>

                      {member.nowPlaying ? (
                        <div className="rounded-xl bg-white/[0.04] border border-white/5 p-3 space-y-2">
                          <div className="flex items-center gap-3">
                            {member.nowPlaying.albumArt ? (
                              <img src={member.nowPlaying.albumArt} alt="" className="h-11 w-11 rounded-lg object-cover shrink-0 bg-zinc-900" />
                            ) : (
                              <div className="h-11 w-11 rounded-lg bg-zinc-800 flex items-center justify-center shrink-0">
                                <Music2 className="h-5 w-5 text-zinc-500" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold truncate">{member.nowPlaying.title}</div>
                              <div className="text-[11px] text-zinc-400 truncate">{member.nowPlaying.artist || 'Unknown Artist'}</div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                                <span className="rounded bg-white/10 px-1.5 py-0.5">{member.nowPlaying.provider || 'stream'}</span>
                                <span className="rounded bg-white/5 px-1.5 py-0.5">{member.nowPlaying.visualizerMode}</span>
                                {member.nowPlaying.flowPreset && (
                                  <span className="rounded bg-violet-500/15 text-violet-300 px-1.5 py-0.5">{member.nowPlaying.flowPreset}</span>
                                )}
                              </div>
                            </div>
                          </div>
                          {member.nowPlaying.durationMs > 0 && (
                            <div className="space-y-1">
                              <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                                <div className="h-full bg-emerald-400/80 rounded-full" style={{ width: `${pct}%` }} />
                              </div>
                              <div className="flex justify-between text-[10px] text-zinc-400 tabular-nums">
                                <span>{formatMs(member.nowPlaying.positionMs)}</span>
                                <span>{formatMs(member.nowPlaying.durationMs)}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-xl bg-white/[0.02] border border-white/5 px-3 py-4 text-xs text-zinc-500 text-center">
                          No recent track synced yet
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 pt-1">
                        <span className="inline-flex items-center gap-1">
                          {platformIcon(member.primaryPlatform)}
                          {member.primaryPlatform === 'unknown' ? 'No live device' : member.primaryPlatform}
                          {member.nowPlaying && !member.nowPlaying.screenVisible ? ' · Locked/BG' : ''}
                        </span>
                        <span>
                          {member.totalPlays} plays · {formatTotalMinutes(member.totalListeningMs)}
                          {(member.errorCount24h > 0 || member.stallCount24h > 0) && (
                            <span className="ml-1.5 text-rose-300 font-medium">
                              · {member.errorCount24h}e/{member.stallCount24h}s
                            </span>
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Activity Charts */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/10 bg-[#111118] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Last 24 Hours · Plays & Errors</h3>
                  <span className="text-[11px] text-zinc-400">Hourly buckets</span>
                </div>
                <div className="h-28 flex items-end gap-1 pt-2">
                  {data.analytics.hourlyActivity.map((b) => {
                    const hPct = Math.round((b.plays / maxHourly) * 100);
                    return (
                      <div key={b.label} className="flex-1 flex flex-col items-center gap-1 group" title={`${b.label}: ${b.plays} plays, ${b.errors} errors`}>
                        <div className="w-full h-24 flex items-end justify-center relative">
                          <div
                            className={`w-full rounded-t transition-all ${b.errors > 0 ? 'bg-rose-400/75' : 'bg-sky-400/70 group-hover:bg-sky-300'}`}
                            style={{ height: `${Math.max(b.plays > 0 || b.errors > 0 ? 8 : 3, hPct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex justify-between text-[10px] text-zinc-500">
                  <span>{data.analytics.hourlyActivity[0]?.label}</span>
                  <span>{data.analytics.hourlyActivity[12]?.label}</span>
                  <span>Now</span>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#111118] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Last 7 Days · Daily Activity</h3>
                  <span className="text-[11px] text-zinc-400">Plays & listening minutes</span>
                </div>
                <div className="h-28 flex items-end gap-2 pt-2">
                  {data.analytics.dailyActivity.map((d) => {
                    const hPct = Math.round((d.plays / maxDaily) * 100);
                    return (
                      <div key={d.label} className="flex-1 flex flex-col items-center gap-1">
                        <span className="text-[10px] text-zinc-400 tabular-nums">{d.plays}</span>
                        <div className="w-full h-16 flex items-end">
                          <div
                            className="w-full rounded-t bg-emerald-400/70"
                            style={{ height: `${Math.max(d.plays > 0 ? 10 : 4, hPct)}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-zinc-400">{d.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 4-Column Breakdowns */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { title: 'Platforms', rows: data.analytics.platformBreakdown },
                { title: 'Music Sources', rows: data.analytics.providerBreakdown },
                { title: 'Visualizer Themes', rows: data.analytics.themeBreakdown },
                { title: 'DJ Flow Presets', rows: data.analytics.flowPresetBreakdown },
              ].map((group) => {
                const top = Math.max(1, group.rows[0]?.count ?? 1);
                return (
                  <div key={group.title} className="rounded-2xl border border-white/10 bg-[#111118] p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">{group.title}</h3>
                    {group.rows.length === 0 ? (
                      <p className="text-xs text-zinc-500">No data recorded yet</p>
                    ) : (
                      group.rows.slice(0, 6).map((item) => (
                        <div key={item.key} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="truncate text-zinc-200">{item.key}</span>
                            <span className="text-zinc-400 tabular-nums">{item.count}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                            <div className="h-full rounded-full bg-white/40" style={{ width: `${Math.round((item.count / top) * 100)}%` }} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                );
              })}
            </section>

            {/* Top Tracks & Top Artists */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/10 bg-[#111118] p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Most Played Songs Across Family</h3>
                {data.analytics.topTracks.length === 0 ? (
                  <p className="text-xs text-zinc-500">No play history synced yet.</p>
                ) : (
                  <div className="divide-y divide-white/5">
                    {data.analytics.topTracks.slice(0, 8).map((t, i) => (
                      <div key={t.id + i} className="py-2 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium truncate">{i + 1}. {t.title}</div>
                          <div className="text-[11px] text-zinc-400 truncate">{t.artist} · {t.provider}</div>
                        </div>
                        <div className="text-right shrink-0 text-[11px] text-zinc-300 tabular-nums">
                          <div>{t.plays} plays</div>
                          <div className="text-zinc-500">{t.uniqueListeners} user · {t.completionPct}% done</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#111118] p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Top Artists & Recent Voice Commands</h3>
                {data.analytics.topArtists.length === 0 ? (
                  <p className="text-xs text-zinc-500">No artist stats yet.</p>
                ) : (
                  <div className="divide-y divide-white/5">
                    {data.analytics.topArtists.slice(0, 8).map((a, i) => (
                      <div key={a.artist} className="py-2 flex items-center justify-between gap-3 text-xs">
                        <span className="font-medium truncate">{i + 1}. {a.artist}</span>
                        <span className="text-[11px] text-zinc-400 tabular-nums shrink-0">
                          {a.plays} plays · {a.totalMinutes}m · {a.uniqueListeners} listener(s)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {data.analytics.recentVoiceSearches.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    <div className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                      <Mic className="h-3 w-3 text-emerald-300" /> Recent Android Voice Searches
                    </div>
                    {data.analytics.recentVoiceSearches.slice(0, 4).map((v, idx) => (
                      <div key={idx} className="text-[11px] text-zinc-400 flex justify-between gap-2">
                        <span className="truncate"><strong className="text-zinc-200">{v.displayName}:</strong> &ldquo;{v.query}&rdquo; → {v.resolvedTitle || v.action}</span>
                        <span className="shrink-0">{formatRelative(v.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: USERS DIRECTORY */}
        {tab === 'users' && data && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter users by name, email, or current song…"
                  className="w-full rounded-xl border border-white/10 bg-[#111118] pl-9 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>
              <select
                aria-label="Sort users"
                value={userSort}
                onChange={(e) => setUserSort(e.target.value as UserSort)}
                className="rounded-xl border border-white/10 bg-[#111118] px-3 py-2 text-xs text-zinc-200"
              >
                <option value="activity">Sort: Live / Recent</option>
                <option value="login">Sort: Newest Sign-In</option>
                <option value="plays">Sort: Most Plays</option>
                <option value="minutes">Sort: Most Time</option>
                <option value="errors">Sort: Errors & Stalls</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#111118]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Now / Last Track</th>
                    <th className="px-4 py-3">Last Login</th>
                    <th className="px-4 py-3">Plays / Time</th>
                    <th className="px-4 py-3">Library</th>
                    <th className="px-4 py-3">Sync / Health</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredUsers.map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => setSelectedUserId(u.id)}
                      className="hover:bg-white/[0.04] cursor-pointer transition"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-zinc-100">{u.displayName}</div>
                        <div className="text-[11px] text-zinc-400">{u.email} · {u.authProvider}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_STYLES[u.liveStatus]}`}>
                          {u.liveStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-[240px]">
                        {u.nowPlaying ? (
                          <div className="truncate">
                            <span className="font-medium text-zinc-200">{u.nowPlaying.title}</span>
                            <div className="text-[11px] text-zinc-400 truncate">{u.nowPlaying.artist}</div>
                          </div>
                        ) : (
                          <span className="text-zinc-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-zinc-300 whitespace-nowrap">
                        {formatRelative(u.lastSignInAt)}
                      </td>
                      <td className="px-4 py-3 text-zinc-300 whitespace-nowrap tabular-nums">
                        {u.totalPlays} · {formatTotalMinutes(u.totalListeningMs)} ({u.completionRatePct}%)
                      </td>
                      <td className="px-4 py-3 text-zinc-400 whitespace-nowrap tabular-nums">
                        {u.playlistCount} lists · {u.favouriteCount} likes
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-zinc-400">rev {u.cloudRevision}</span>
                        {(u.errorCount24h > 0 || u.stallCount24h > 0) && (
                          <span className="ml-2 text-rose-300 font-medium">{u.errorCount24h}e/{u.stallCount24h}s</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ChevronRight className="h-4 w-4 text-zinc-500 inline" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 3: LIVE TELEMETRY & ERRORS */}
        {tab === 'events' && data && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['all', 'All Events'],
                    ['error', 'Errors Only'],
                    ['warn', 'Warnings & Errors'],
                    ['voice', 'Voice Searches'],
                    ['dj', 'DJ Flow Transitions'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEventSeverity(key)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                      eventSeverity === key ? 'bg-white text-[#09090d]' : 'bg-white/5 text-zinc-300 border border-white/10'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Filter events by user"
                  value={eventUserFilter}
                  onChange={(e) => setEventUserFilter(e.target.value)}
                  className="rounded-xl border border-white/10 bg-[#111118] px-3 py-1.5 text-xs text-zinc-200"
                >
                  <option value="all">All Family Users</option>
                  {data.users.map((u) => (
                    <option key={u.id} value={u.id}>{u.displayName}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleClearEvents()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-rose-500/15 hover:text-rose-200 transition"
                >
                  <Trash2 className="h-3.5 w-3.5" /> {clearing ? 'Clearing…' : 'Clear Feed'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111118] divide-y divide-white/5">
              {filteredEvents.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-500">
                  No telemetry events matching this filter yet.
                </div>
              ) : (
                filteredEvents.map((ev) => (
                  <div key={ev.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-0.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            ev.severity === 'error'
                              ? 'bg-rose-500/20 text-rose-300'
                              : ev.severity === 'warn'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-white/10 text-zinc-300'
                          }`}
                        >
                          {ev.kind}
                        </span>
                        <span className="font-medium text-zinc-100">{ev.displayName}</span>
                        {ev.trackTitle && (
                          <span className="text-zinc-300 truncate">· {ev.trackTitle}{ev.trackArtist ? ` — ${ev.trackArtist}` : ''}</span>
                        )}
                      </div>
                      {ev.message && <div className="text-[11px] text-zinc-400 break-words">{ev.message}</div>}
                    </div>
                    <div className="text-right text-[11px] text-zinc-400 tabular-nums shrink-0">
                      {ev.latencyMs > 0 && <span className="mr-2 text-zinc-300">{ev.latencyMs}ms</span>}
                      <span>{formatRelative(ev.createdAt)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* TAB 4: DEV HEALTH & LIVE PROBES */}
        {tab === 'health' && data && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-white/10 bg-[#111118] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold">Live Service & Dependency Health Probes</h2>
                  <p className="text-xs text-zinc-400">
                    Tests Auth Admin, Library Database, Telemetry Tables, YouTube Music streaming catalog, and Vault Drive from the live server.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={probing}
                  onClick={() => void runLiveProbes()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white text-[#09090d] px-4 py-2 text-xs font-semibold hover:bg-zinc-200 transition"
                >
                  <Activity className="h-3.5 w-3.5" /> {probing ? 'Running Probes…' : 'Run Live Probes'}
                </button>
              </div>
              {probes ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {probes.items.map((p) => (
                    <div key={p.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">{p.name}</span>
                        <span className={`text-[11px] font-medium ${p.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
                          {p.ok ? `OK · ${p.latencyMs}ms` : `FAIL · ${p.latencyMs}ms`}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 break-words">{p.detail}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-zinc-500">Click &ldquo;Run Live Probes&rdquo; to benchmark live backend & provider connectivity.</div>
              )}
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/10 bg-[#111118] p-5 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-sky-400" /> Server Runtime & Environment Flags
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white/[0.03] p-3">
                    <div className="text-zinc-400 text-[11px]">Node & Uptime</div>
                    <div className="font-medium mt-0.5">{data.system.nodeVersion} · {Math.round(data.system.uptimeSec / 60)}m</div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] p-3">
                    <div className="text-zinc-400 text-[11px]">Memory (Heap / RSS)</div>
                    <div className="font-medium mt-0.5">{data.system.memoryMb.heapUsed}MB / {data.system.memoryMb.rss}MB</div>
                  </div>
                </div>
                <div className="space-y-1.5 pt-2">
                  {Object.entries(data.system.envReadiness).map(([k, enabled]) => (
                    <div key={k} className="flex items-center justify-between text-xs py-1 border-b border-white/5 last:border-0">
                      <span className="text-zinc-300">{k}</span>
                      <span className={enabled ? 'text-emerald-300 font-medium' : 'text-zinc-500'}>
                        {enabled ? 'Configured' : 'Off / Unset'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#111118] p-5 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                  <Database className="h-4 w-4 text-violet-400" /> Nexus Provider Governance & Connected Devices
                </h3>
                <div className="space-y-1.5">
                  {data.system.providers.map((prov) => (
                    <div key={prov.id} className="flex items-center justify-between text-xs py-1.5 border-b border-white/5 last:border-0">
                      <div>
                        <span className="font-medium text-zinc-200">{prov.name}</span>
                        <span className="ml-2 text-[11px] text-zinc-500">{prov.upstreamDependency}</span>
                      </div>
                      <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300">
                        {prov.approvalStatus}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="pt-2 text-[11px] text-zinc-400 flex items-center gap-1.5">
                  <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{data.sessions.length} active/recent device session(s) currently tracked</span>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Member Detail Inspector Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setSelectedUserId(null)}>
          <div
            className="max-w-3xl w-full max-h-[88vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#111118] p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                {selectedUser.avatarUrl ? (
                  <img src={selectedUser.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover border border-white/10" />
                ) : (
                  <div className="h-12 w-12 rounded-full bg-white/10 flex items-center justify-center text-sm font-semibold">
                    {selectedUser.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="text-lg font-semibold">{selectedUser.displayName}</h2>
                  <p className="text-xs text-zinc-400">
                    {selectedUser.email} · {selectedUser.authProvider} · Joined {formatRelative(selectedUser.createdAt)} · Last sign-in {formatRelative(selectedUser.lastSignInAt)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close member inspector"
                onClick={() => setSelectedUserId(null)}
                className="rounded-xl p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-white/[0.04] p-3">
                <div className="text-zinc-400 text-[11px]">Listening</div>
                <div className="font-semibold mt-0.5">{selectedUser.totalPlays} plays ({formatTotalMinutes(selectedUser.totalListeningMs)})</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-3">
                <div className="text-zinc-400 text-[11px]">Completion</div>
                <div className="font-semibold mt-0.5">{selectedUser.completionRatePct}% ({selectedUser.completedPlays} done / {selectedUser.skippedPlays} skipped)</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-3">
                <div className="text-zinc-400 text-[11px]">Library & Theme</div>
                <div className="font-semibold mt-0.5">{selectedUser.playlistCount} lists · {selectedUser.favouriteCount} likes · {selectedUser.savedTheme}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-3">
                <div className="text-zinc-400 text-[11px]">Cloud Sync & Health</div>
                <div className="font-semibold mt-0.5">Rev {selectedUser.cloudRevision} · {selectedUser.errorCount24h} err / {selectedUser.stallCount24h} stalls</div>
              </div>
            </div>

            {selectedUser.devices.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Devices & Network Health</h3>
                <div className="space-y-2">
                  {selectedUser.devices.map((dev) => (
                    <div key={dev.deviceId} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-medium text-zinc-200">{dev.deviceLabel} ({dev.appVersion})</span>
                        <span className="ml-2 text-zinc-400">{dev.networkType || 'net'} {dev.rttMs ? `${dev.rttMs}ms RTT` : ''}</span>
                        {dev.lastError && <div className="text-[11px] text-rose-300 mt-0.5">Last error: {dev.lastError}</div>}
                      </div>
                      <div className="text-right text-[11px] text-zinc-400">
                        <div>{dev.isPlaying ? 'Playing' : 'Paused'} · {dev.screenVisible ? 'Screen On' : 'Background/Locked'}</div>
                        <div>Stalls: {dev.stallCount} · Errors: {dev.errorCount} · {formatRelative(dev.lastSeenAt)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Recent Listening Timeline</h3>
              {selectedUser.recentHistory.length === 0 ? (
                <p className="text-xs text-zinc-500">No listening history synced yet.</p>
              ) : (
                <div className="max-h-56 overflow-y-auto divide-y divide-white/5 rounded-xl border border-white/10 bg-white/[0.02]">
                  {selectedUser.recentHistory.map((h, i) => (
                    <div key={`${h.trackId}-${h.playedAt}-${i}`} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{h.title}</div>
                        <div className="text-[11px] text-zinc-400 truncate">{h.artist} · {h.provider}</div>
                      </div>
                      <div className="text-right shrink-0 text-[11px] tabular-nums">
                        <span className={h.completed ? 'text-emerald-300' : 'text-zinc-400'}>
                          {formatMs(h.durationPlayedMs)} {h.completed ? '· Completed' : ''}
                        </span>
                        <div className="text-zinc-500">{formatRelative(h.playedAt)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedUser.recentEvents.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Recent User Events & Errors</h3>
                <div className="max-h-40 overflow-y-auto divide-y divide-white/5 rounded-xl border border-white/10 bg-white/[0.02]">
                  {selectedUser.recentEvents.slice(0, 20).map((ev) => (
                    <div key={ev.id} className="px-3 py-2 flex items-center justify-between gap-3 text-[11px]">
                      <span className={ev.severity === 'error' ? 'text-rose-300' : ev.severity === 'warn' ? 'text-amber-300' : 'text-zinc-300'}>
                        [{ev.kind}] {ev.message || ev.trackTitle}
                      </span>
                      <span className="text-zinc-500 shrink-0">{formatRelative(ev.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
