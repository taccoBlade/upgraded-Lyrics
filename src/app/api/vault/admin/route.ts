import { getSupabaseAdmin, fetchAllVaultRows } from '@/lib/vault/supabaseAdmin';
import { runVaultFlowBackfill } from '@/lib/vault/flowAnalyzer';
import { requireVaultOwner } from '@/lib/vault/ownerAuth';
import { runVaultIncrementalSync } from '@/lib/vault/incrementalSync';
import { runVaultRecursiveIndex } from '@/lib/vault/indexer';
import { GoogleDriveAdapter } from '@/lib/vault/googleDriveAdapter';
import { classifyVaultDriveError } from '@/lib/vault/googleDriveAuth';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface VaultAdminTrackRow {
  id: string;
  title: string;
  artist_name: string;
  album_title: string | null;
  file_size_bytes: number | null;
  availability_status: string;
  metadata_confidence: number | null;
  analysis_status: string;
  recording_version: string | null;
  created_at: string;
}

export async function GET(request: Request) {
  const denied = await requireVaultOwner(request);
  if (denied) return denied;

  try {
    const supabase = getSupabaseAdmin();
    const [tracks, { count: artistCount }, { count: albumCount }, { data: syncStates }, { data: logs }] =
      await Promise.all([
        fetchAllVaultRows<VaultAdminTrackRow>((from, to) =>
          supabase
            .from('vault_tracks')
            .select(
              'id, title, artist_name, album_title, file_size_bytes, availability_status, metadata_confidence, analysis_status, recording_version, created_at'
            )
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        supabase.from('vault_artists').select('id', { count: 'exact', head: true }),
        supabase.from('vault_albums').select('id', { count: 'exact', head: true }),
        supabase.from('vault_sync_state').select('*').order('updated_at', { ascending: false }).limit(5),
        supabase
          .from('vault_import_logs')
          .select('id, storage_file_id, file_name, status, detail, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
      ]);

    const rows = tracks ?? [];
    let totalBytes = 0;
    let availableCount = 0;
    let unavailableCount = 0;
    let unpublishedCount = 0;
    let missingMetadataCount = 0;
    let flowCompletedCount = 0;

    for (const r of rows) {
      totalBytes += Number(r.file_size_bytes ?? 0);
      if (r.availability_status === 'available') availableCount += 1;
      else if (r.availability_status === 'unavailable') unavailableCount += 1;
      else if (r.availability_status === 'unpublished') unpublishedCount += 1;
      if (Number(r.metadata_confidence ?? 0) < 0.8) missingMetadataCount += 1;
      if (r.analysis_status === 'completed') flowCompletedCount += 1;
    }

    const logRows = logs ?? [];
    const failedImports = logRows.filter((l) => l.status === 'failed');
    const duplicateFiles = logRows.filter((l) => l.status === 'duplicate');
    const sync = syncStates?.[0] ?? null;

    let driveAuth: {
      ok: boolean;
      mode?: string;
      folderName?: string;
      code?: string;
      detail?: string;
    };
    try {
      const check = await Promise.race([
        new GoogleDriveAdapter().verifyAccess(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Drive probe timeout')), 3500)),
      ]);
      driveAuth = { ok: check.ok, mode: check.authMode, folderName: check.folderName };
    } catch (driveErr) {
      const classified = classifyVaultDriveError(driveErr);
      driveAuth = { ok: false, code: classified.code, detail: classified.detail };
    }

    return Response.json(
      {
        health: driveAuth.ok && failedImports.length === 0 && unavailableCount === 0 ? 'healthy' : 'attention',
        driveAuth,
        totals: {
          songs: rows.length,
          available: availableCount,
          unavailable: unavailableCount,
          unpublished: unpublishedCount,
          artists: artistCount ?? 0,
          albums: albumCount ?? 0,
          storageBytes: totalBytes,
          missingMetadata: missingMetadataCount,
          flowAnalyzed: flowCompletedCount,
          failedImports: failedImports.length,
          duplicateFiles: duplicateFiles.length,
        },
        sync: sync
          ? {
              lastSyncAt: sync.last_sync_at,
              lastSyncStatus: sync.last_sync_status,
              apiCallsLastSync: sync.api_calls_last_sync,
              hasChangesToken: Boolean(sync.changes_page_token),
            }
          : null,
        recentTracks: rows.slice(0, 20),
        lowConfidenceTracks: rows.filter((r) => Number(r.metadata_confidence ?? 0) < 0.8).slice(0, 20),
        recentLogs: logRows.slice(0, 25),
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to load VAULT diagnostics.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const denied = await requireVaultOwner(request);
  if (denied) return denied;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.action ?? '');

    if (action === 'sync') {
      const report = await runVaultIncrementalSync();
      return Response.json({ ok: true, report });
    }

    if (action === 'retry_failed') {
      const report = await runVaultRecursiveIndex();
      return Response.json({ ok: true, report });
    }

    if (action === 'analyze_flow') {
      const supabase = getSupabaseAdmin();
      const report = await runVaultFlowBackfill(supabase, { onlyPending: !body.force });
      return Response.json({ ok: true, report });
    }

    const trackId = String(body.trackId ?? '').replace(/^vault:/, '').trim();
    if (!UUID_RE.test(trackId)) {
      return Response.json({ error: 'Valid trackId is required.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    if (action === 'unpublish' || action === 'publish') {
      const nextStatus = action === 'unpublish' ? 'unpublished' : 'available';
      const { error } = await supabase
        .from('vault_tracks')
        .update({ availability_status: nextStatus })
        .eq('id', trackId);
      if (error) return Response.json({ error: error.message }, { status: 400 });
      return Response.json({ ok: true, availability_status: nextStatus });
    }

    if (action === 'update_metadata') {
      const patch: Record<string, unknown> = { metadata_confidence: 1.0 };
      if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim();
      if (typeof body.artist_name === 'string' && body.artist_name.trim()) {
        patch.artist_name = body.artist_name.trim();
      }
      if (typeof body.album_title === 'string') patch.album_title = body.album_title.trim() || null;
      if (typeof body.genre === 'string') patch.genre = body.genre.trim() || null;
      if (typeof body.recording_version === 'string' && body.recording_version.trim()) {
        patch.recording_version = body.recording_version.trim();
      }
      const { error } = await supabase.from('vault_tracks').update(patch).eq('id', trackId);
      if (error) return Response.json({ error: error.message }, { status: 400 });
      return Response.json({ ok: true });
    }

    return Response.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'VAULT admin action failed.' },
      { status: 500 }
    );
  }
}
