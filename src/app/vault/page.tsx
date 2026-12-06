'use client';

import { useCallback, useEffect, useState } from 'react';
import { accountClient, accountsEnabled } from '@/lib/account/client';

interface VaultDiagnostics {
  health: 'healthy' | 'attention';
  driveAuth?: {
    ok: boolean;
    mode?: string;
    folderName?: string;
    code?: string;
    detail?: string;
  };
  totals: {
    songs: number;
    available: number;
    unavailable: number;
    unpublished: number;
    artists: number;
    albums: number;
    storageBytes: number;
    missingMetadata: number;
    flowAnalyzed: number;
    failedImports: number;
    duplicateFiles: number;
  };
  sync: {
    lastSyncAt: string | null;
    lastSyncStatus: string | null;
    apiCallsLastSync: number;
    hasChangesToken: boolean;
  } | null;
  recentTracks: Array<{
    id: string;
    title: string;
    artist_name: string;
    album_title: string | null;
    availability_status: string;
    metadata_confidence: number;
    recording_version: string;
  }>;
  recentLogs: Array<{
    id: string;
    file_name: string | null;
    status: string;
    detail: string | null;
    created_at: string;
  }>;
}

function formatMb(bytes: number): string {
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
}

export default function VaultDiagnosticsPage() {
  const [data, setData] = useState<VaultDiagnostics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (!accountsEnabled) return { 'Content-Type': 'application/json' };
    const { data: sessionData } = await accountClient().auth.getSession();
    const token = sessionData.session?.access_token;
    return token
      ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
      : { 'Content-Type': 'application/json' };
  }, []);

  const load = useCallback(async () => {
    setError(null);
    const headers = await authHeaders();
    const res = await fetch('/api/vault/admin', { headers, cache: 'no-store' });
    if (!res.ok) {
      setError(
        res.status === 401
          ? 'Sign in with your owner account on / to access Vault admin controls.'
          : res.status === 403
            ? 'Forbidden: Owner access only.'
            : `HTTP ${res.status}`
      );
      return;
    }
    setData((await res.json()) as VaultDiagnostics);
  }, [authHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (payload: Record<string, unknown>, label: string) => {
    setBusy(label);
    try {
      const headers = await authHeaders();
      if (!headers) return;
      const res = await fetch('/api/vault/admin', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error || `Action failed (${res.status})`);
      } else {
        await load();
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="min-h-screen bg-black text-white px-6 py-10 max-w-5xl mx-auto font-sans">
      <div className="flex items-center justify-between border-b border-white/15 pb-4 mb-6">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-white/50">GATEKEEP // PRIVATE</p>
          <h1 className="text-2xl font-semibold mt-1">PROJECT VAULT Diagnostics</h1>
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void runAction({ action: 'sync' }, 'sync')}
            className="px-4 py-2 text-sm border border-[#3257FF] text-white hover:bg-[#3257FF]/20 disabled:opacity-40"
          >
            {busy === 'sync' ? 'Syncing...' : 'Incremental Sync'}
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void runAction({ action: 'analyze_flow' }, 'analyze')}
            className="px-4 py-2 text-sm border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/15 disabled:opacity-40"
          >
            {busy === 'analyze' ? 'Analyzing...' : 'Analyze FLOW'}
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void runAction({ action: 'retry_failed' }, 'reindex')}
            className="px-4 py-2 text-sm border border-white/25 text-white/90 hover:bg-white/10 disabled:opacity-40"
          >
            {busy === 'reindex' ? 'Scanning...' : 'Full Re-Index'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 border border-[#FF1400]/60 bg-[#FF1400]/10 text-sm mb-6">{error}</div>
      )}

      {data && (
        <>
          {data.driveAuth && (
            <div
              className={`p-4 border text-sm mb-6 ${
                data.driveAuth.ok
                  ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-[#FF1400]/60 bg-[#FF1400]/10 text-red-200'
              }`}
            >
              {data.driveAuth.ok ? (
                <span>
                  <strong>Google Drive Audio:</strong> Connected ({data.driveAuth.mode} ·{' '}
                  {data.driveAuth.folderName || 'Vault Folder'})
                </span>
              ) : (
                <span>
                  <strong>Google Drive Audio Error:</strong> {data.driveAuth.code} (
                  {data.driveAuth.detail}). Check <code>GOOGLE_OAUTH_CLIENT_ID</code>,{' '}
                  <code>GOOGLE_OAUTH_CLIENT_SECRET</code>, <code>GOOGLE_OAUTH_REFRESH_TOKEN</code>
                  , and <code>GOOGLE_DRIVE_VAULT_FOLDER_ID</code> in Vercel Environment Variables.
                </span>
              )}
            </div>
          )}

          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
            {[
              ['Library Health', data.health.toUpperCase()],
              ['Total Songs', `${data.totals.available} / ${data.totals.songs}`],
              ['Artists', String(data.totals.artists)],
              ['Audio Storage', formatMb(data.totals.storageBytes)],
              ['Missing Metadata', String(data.totals.missingMetadata)],
              ['Unavailable', String(data.totals.unavailable)],
              ['Failed / Dupes', `${data.totals.failedImports} / ${data.totals.duplicateFiles}`],
              ['FLOW Analyzed', `${data.totals.flowAnalyzed} / ${data.totals.songs}`],
            ].map(([label, value]) => (
              <div key={label} className="border border-white/12 p-3 bg-white/[0.02]">
                <div className="text-[11px] uppercase tracking-wider text-white/50">{label}</div>
                <div className="text-lg font-medium mt-1">{value}</div>
              </div>
            ))}
          </section>

          <section className="mb-8 text-xs text-white/70 border border-white/12 p-4">
            <div>
              <strong>Last Sync:</strong> {data.sync?.lastSyncAt ?? 'Never'} ·{' '}
              <strong>Status:</strong> {data.sync?.lastSyncStatus ?? 'n/a'} ·{' '}
              <strong>Drive API Calls (last sync):</strong> {data.sync?.apiCallsLastSync ?? 0} ·{' '}
              <strong>Changes Token:</strong> {data.sync?.hasChangesToken ? 'Active' : 'Bootstrap pending'}
            </div>
          </section>

          <section className="mb-8">
            <h2 className="text-sm uppercase tracking-wider text-white/60 mb-3">Recently Indexed</h2>
            <div className="border border-white/12 divide-y divide-white/10">
              {data.recentTracks.map((t) => (
                <div key={t.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div className="min-w-0 pr-4">
                    <div className="truncate font-medium">{t.title}</div>
                    <div className="text-xs text-white/55 truncate">
                      {t.artist_name} · {t.recording_version} · conf {(t.metadata_confidence * 100).toFixed(0)}%
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      void runAction(
                        {
                          action: t.availability_status === 'unpublished' ? 'publish' : 'unpublish',
                          trackId: t.id,
                        },
                        t.id
                      )
                    }
                    className="text-xs px-3 py-1 border border-white/20 hover:border-white/50 shrink-0"
                  >
                    {t.availability_status === 'unpublished' ? 'Republish' : 'Unpublish'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
