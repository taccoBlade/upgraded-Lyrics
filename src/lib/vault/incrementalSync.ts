import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { detectAudioFormat, parseAudioMetadataFromBytes } from './audioMetadata';
import { getVaultRootFolderIds, GoogleDriveAdapter } from './googleDriveAdapter';
import { runVaultRecursiveIndex } from './indexer';
import { fetchAllVaultRows } from './supabaseAdmin';
import { runVaultFlowBackfill } from './flowAnalyzer';

export interface VaultIncrementalSyncReport {
  mode: 'full_bootstrap' | 'incremental_changes';
  changesProcessed: number;
  upsertedCount: number;
  markedUnavailableCount: number;
  duplicatesSkipped: number;
  apiCallsUsed: number;
  nextPageToken: string;
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\p{L}\p{N}]+/gu, ' ').trim();
}

function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error('Supabase configuration incomplete');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function runVaultIncrementalSync(): Promise<VaultIncrementalSyncReport> {
  const supabase = getSupabaseAdmin();
  const adapter = new GoogleDriveAdapter();
  const rootIds = getVaultRootFolderIds();
  const primaryRoot = rootIds[0];

  const { data: syncState } = await supabase
    .from('vault_sync_state')
    .select('changes_page_token')
    .eq('root_folder_id', primaryRoot)
    .maybeSingle();

  let pageToken = syncState?.changes_page_token as string | null | undefined;
  if (!pageToken) {
    const startToken = await adapter.getChangesStartToken();
    const full = await runVaultRecursiveIndex();
    await supabase.from('vault_sync_state').upsert({
      root_folder_id: primaryRoot,
      changes_page_token: startToken,
      last_sync_at: new Date().toISOString(),
      last_sync_status: 'ok',
      total_indexed: full.indexedCount,
      api_calls_last_sync: full.apiCallsUsed + adapter.getApiCallsUsed(),
      updated_at: new Date().toISOString(),
    });
    return {
      mode: 'full_bootstrap',
      changesProcessed: full.indexedCount,
      upsertedCount: full.indexedCount,
      markedUnavailableCount: 0,
      duplicatesSkipped: full.duplicatesDetected,
      apiCallsUsed: full.apiCallsUsed + adapter.getApiCallsUsed(),
      nextPageToken: startToken,
    };
  }

  let changesProcessed = 0;
  let upsertedCount = 0;
  let markedUnavailableCount = 0;
  let duplicatesSkipped = 0;
  let newStartPageToken = pageToken;

  // Build known folder set from indexed tracks + roots so changes outside GATEKEEP_VAULT are ignored
  const existingRows = await fetchAllVaultRows<{
    storage_file_id: string;
    storage_parent_id: string | null;
    md5_checksum: string | null;
  }>((from, to) =>
    supabase
      .from('vault_tracks')
      .select('storage_file_id, storage_parent_id, md5_checksum')
      .order('id', { ascending: true })
      .range(from, to)
  );
  const knownFileIds = new Set((existingRows ?? []).map((r) => r.storage_file_id));
  const knownFolders = new Set<string>([
    ...rootIds,
    ...(existingRows ?? []).map((r) => r.storage_parent_id).filter((x): x is string => Boolean(x)),
  ]);
  const knownMd5 = new Map<string, string>();
  for (const r of existingRows ?? []) {
    if (r.md5_checksum) knownMd5.set(r.md5_checksum, r.storage_file_id);
  }

  let cursor: string | undefined = pageToken;
  while (cursor) {
    const res = await adapter.listChanges(cursor);
    for (const ch of res.changes) {
      changesProcessed += 1;
      const isTrackedFile = knownFileIds.has(ch.fileId);
      const isUnderVault = ch.file?.parents?.some((p) => knownFolders.has(p)) ?? false;

      if (ch.removed || ch.file?.trashed) {
        if (isTrackedFile) {
          await supabase
            .from('vault_tracks')
            .update({ availability_status: 'unavailable', last_synced_at: new Date().toISOString() })
            .eq('storage_provider', 'google_drive')
            .eq('storage_file_id', ch.fileId);
          await supabase.from('vault_import_logs').insert({
            storage_file_id: ch.fileId,
            file_name: ch.file?.name ?? null,
            status: 'unavailable',
            detail: 'Removed or trashed in Google Drive (playlists preserved)',
          });
          markedUnavailableCount += 1;
        }
        continue;
      }

      if (!ch.file) continue;
      if (ch.file.mimeType === 'application/vnd.google-apps.folder' && isUnderVault) {
        knownFolders.add(ch.file.id);
        continue;
      }
      if (!isTrackedFile && !isUnderVault) continue;
      if (!detectAudioFormat(ch.file.name, ch.file.mimeType)) continue;

      const existingOwnerForMd5 = ch.file.md5Checksum ? knownMd5.get(ch.file.md5Checksum) : undefined;
      if (existingOwnerForMd5 && existingOwnerForMd5 !== ch.file.id) {
        duplicatesSkipped += 1;
        await supabase.from('vault_import_logs').insert({
          storage_file_id: ch.file.id,
          file_name: ch.file.name,
          status: 'duplicate',
          detail: `Matches MD5 of ${existingOwnerForMd5}`,
        });
        continue;
      }

      const end = ch.file.sizeBytes > 0 ? Math.min(ch.file.sizeBytes - 1, 131_071) : 131_071;
      const streamRes = await adapter.openStream(ch.file.id, `bytes=0-${end}`);
      const bytes = new Uint8Array(await streamRes.arrayBuffer());
      const metadata = parseAudioMetadataFromBytes(bytes, {
        fileName: ch.file.name,
        mimeType: ch.file.mimeType,
        sizeBytes: ch.file.sizeBytes,
      });

      const normArtist = normalizeKey(metadata.artist);
      let artistId: string | null = null;
      if (normArtist) {
        const { data: art } = await supabase
          .from('vault_artists')
          .upsert({ name: metadata.artist, normalized_name: normArtist }, { onConflict: 'normalized_name' })
          .select('id')
          .single();
        artistId = art?.id ?? null;
      }

      await supabase.from('vault_tracks').upsert(
        {
          artist_id: artistId,
          title: metadata.title,
          artist_name: metadata.artist,
          featured_artists: metadata.featuredArtists,
          album_title: metadata.album ?? null,
          duration_ms: metadata.durationMs ?? null,
          release_year: metadata.releaseYear ?? null,
          track_number: metadata.trackNumber ?? null,
          genre: metadata.genre ?? null,
          audio_format: metadata.audioFormat,
          bitrate_kbps: metadata.bitrateKbps ?? null,
          file_size_bytes: ch.file.sizeBytes,
          has_embedded_artwork: metadata.hasEmbeddedArtwork,
          isrc: metadata.isrc ?? null,
          storage_provider: 'google_drive',
          storage_file_id: ch.file.id,
          storage_parent_id: ch.file.parents?.[0] ?? null,
          md5_checksum: ch.file.md5Checksum ?? null,
          recording_version: metadata.recordingVersion,
          availability_status: 'available',
          metadata_confidence: metadata.metadataConfidence,
          search_text: normalizeKey(
            [metadata.title, metadata.artist, metadata.album ?? '', ...metadata.featuredArtists].join(' ')
          ),
          modified_time: ch.file.modifiedTime ?? null,
          last_synced_at: new Date().toISOString(),
        },
        { onConflict: 'storage_provider,storage_file_id' }
      );
      upsertedCount += 1;
    }

    if (res.newStartPageToken) newStartPageToken = res.newStartPageToken;
    cursor = res.nextPageToken;
  }

  if (upsertedCount > 0) {
    await runVaultFlowBackfill(supabase, { onlyPending: true });
  }

  const { count } = await supabase
    .from('vault_tracks')
    .select('id', { count: 'exact', head: true })
    .eq('availability_status', 'available');

  await supabase.from('vault_sync_state').upsert({
    root_folder_id: primaryRoot,
    changes_page_token: newStartPageToken,
    last_sync_at: new Date().toISOString(),
    last_sync_status: 'ok',
    total_indexed: count ?? 0,
    api_calls_last_sync: adapter.getApiCallsUsed(),
    updated_at: new Date().toISOString(),
  });

  return {
    mode: 'incremental_changes',
    changesProcessed,
    upsertedCount,
    markedUnavailableCount,
    duplicatesSkipped,
    apiCallsUsed: adapter.getApiCallsUsed(),
    nextPageToken: newStartPageToken,
  };
}
