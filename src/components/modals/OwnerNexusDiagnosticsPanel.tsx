'use client';

import { useState } from 'react';
import { getLibraryDb } from '@/engine/library/db';
import {
  getNexusRuntime,
  PlaylistMigrator,
  type MigrationReport,
} from '@/engine/nexus';
import { accountClient } from '@/lib/account/client';
import styles from './Profile.module.css';

interface ServerDiagnosticsPayload {
  providers?: Array<{
    id: string;
    name: string;
    approvalStatus: string;
    upstreamDependency: string;
  }>;
  envReadiness?: Record<string, boolean>;
}

/**
 * Owner-only (`saumyaparekh937@gmail.com`) diagnostic panel inside Profile modal.
 * Never exposed to public users or non-owner accounts.
 */
export function OwnerNexusDiagnosticsPanel() {
  const runtime = getNexusRuntime();
  const [snapshot, setSnapshot] = useState(() => runtime.getDiagnosticsSnapshot());
  const [serverData, setServerData] = useState<ServerDiagnosticsPayload | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [migrationReport, setMigrationReport] = useState<MigrationReport | null>(null);

  const descriptors = runtime.registry.listAllDescriptors();

  async function refreshServerDiagnostics() {
    setServerError(null);
    setSnapshot(runtime.getDiagnosticsSnapshot());
    try {
      const { data } = await accountClient().auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setServerError('Active session token required for server diagnostics.');
        return;
      }
      const res = await fetch('/api/nexus/diagnostics', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setServerError(`Server diagnostics returned HTTP ${res.status}`);
        return;
      }
      setServerData(await res.json());
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Diagnostics request failed');
    }
  }

  async function runDryRunLibraryAudit() {
    const db = getLibraryDb();
    const [tracks, playlists, entries, favourites] = await Promise.all([
      db.tracks.toArray(),
      db.playlists.toArray(),
      db.playlistEntries.toArray(),
      db.favourites.toArray(),
    ]);
    const entriesByPlaylist = new Map<string, string[]>();
    for (const e of entries) {
      const list = entriesByPlaylist.get(e.playlistId) ?? [];
      list.push(e.trackId);
      entriesByPlaylist.set(e.playlistId, list);
    }

    const res = await PlaylistMigrator.migrate(
      {
        tracks: tracks.map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          album: t.album,
          albumArt: t.albumArt,
          durationMs: t.durationMs,
          audioSrc: t.audioSrc,
          provider: t.provider,
        })),
        playlists: playlists.map((p) => ({
          id: p.id,
          name: p.title,
          trackIds: entriesByPlaylist.get(p.id) ?? [],
        })),
        favouriteTrackIds: favourites.map((f) => f.trackId),
      },
      { dryRun: true }
    );
    setMigrationReport(res.report);
  }

  return (
    <div className="space-y-4 text-xs text-neutral-300">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={styles.row} onClick={refreshServerDiagnostics}>
          Refresh live &amp; server telemetry
        </button>
        <button type="button" className={styles.row} onClick={runDryRunLibraryAudit}>
          Run non-destructive library audit (dry-run)
        </button>
      </div>

      {serverError && <p className="text-amber-300">{serverError}</p>}

      {migrationReport && (
        <div className="rounded border border-white/10 bg-black/40 p-3 space-y-1">
          <div className="font-semibold text-white">Library Migration Dry-Run Report</div>
          <div>Total saved tracks: {migrationReport.totalTracks}</div>
          <div>Legacy Monochrome refs: {migrationReport.legacyMonochromeTracks}</div>
          <div>Preserved unmatched safely: {migrationReport.preservedUnmatchedTracks}</div>
          <div>Deleted tracks: {migrationReport.deletedTracks}</div>
        </div>
      )}

      <div className="rounded border border-white/10 bg-black/40 p-3 space-y-1.5">
        <div className="font-semibold text-white">Registered Providers &amp; Health</div>
        {descriptors.map((desc) => {
          const health = snapshot.providerHealth.find((h) => h.providerId === desc.id);
          const lat = snapshot.latencySummary[desc.id];
          return (
            <div key={desc.id} className="flex items-center justify-between border-b border-white/5 pb-1 last:border-b-0">
              <span>
                <span className="text-white font-medium">{desc.name}</span>
                <span className="block text-[11px] text-neutral-400">
                  {desc.approvalStatus} · {desc.upstreamDependency}
                </span>
              </span>
              <span className="text-right font-mono text-[11px]">
                {health?.state ?? 'NOT_LOADED'}
                {lat ? ` (${lat.medianMs}ms)` : ''}
              </span>
            </div>
          );
        })}
      </div>

      {serverData?.envReadiness && (
        <div className="rounded border border-white/10 bg-black/40 p-3 space-y-1">
          <div className="font-semibold text-white">Server Env Readiness (Booleans Only)</div>
          {Object.entries(serverData.envReadiness).map(([k, v]) => (
            <div key={k} className="flex justify-between font-mono text-[11px]">
              <span>{k}</span>
              <span>{v ? 'CONFIGURED' : 'NOT_SET'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
