import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  detectAudioFormat,
  parseAudioMetadataFromBytes,
  type ParsedAudioMetadata,
} from './audioMetadata';
import { getVaultRootFolderIds, GoogleDriveAdapter } from './googleDriveAdapter';
import type { VaultDriveItem } from './types';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const HEADER_SLICE_BYTES = 131_071; // 128 KB Range fetch

export interface IndexedTrackRecord {
  storageFileId: string;
  storageParentId: string;
  storagePath: string;
  fileName: string;
  sizeBytes: number;
  md5Checksum?: string;
  modifiedTime?: string;
  metadata: ParsedAudioMetadata;
  duplicateOfFileId?: string;
}

export interface VaultIndexReport {
  rootsScanned: number;
  foldersVisited: number;
  audioFilesFound: number;
  indexedCount: number;
  duplicatesDetected: number;
  failedCount: number;
  apiCallsUsed: number;
  persistedToSupabase: boolean;
  sampleTracks: IndexedTrackRecord[];
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\p{L}\p{N}]+/gu, ' ').trim();
}

function getOptionalSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function fetchMetadataSlice(
  adapter: GoogleDriveAdapter,
  item: VaultDriveItem
): Promise<Uint8Array> {
  const end = item.sizeBytes > 0 ? Math.min(item.sizeBytes - 1, HEADER_SLICE_BYTES) : HEADER_SLICE_BYTES;
  const res = await adapter.openStream(item.id, `bytes=0-${end}`);
  if (!res.ok && res.status !== 206) {
    throw new Error(`Range header fetch failed (${res.status}) for ${item.name}`);
  }
  const head = new Uint8Array(await res.arrayBuffer());
  // For M4A files where moov atom sits at the tail, fetch the last 128 KB if moov wasn't in head
  const ext = item.name.split('.').pop()?.toLowerCase();
  if ((ext === 'm4a' || ext === 'mp4') && item.sizeBytes > HEADER_SLICE_BYTES + 1) {
    const hasMoov = Buffer.from(head).includes('moov');
    if (!hasMoov) {
      const tailStart = Math.max(0, item.sizeBytes - 524_288);
      const tailRes = await adapter.openStream(item.id, `bytes=${tailStart}-${item.sizeBytes - 1}`);
      if (tailRes.ok || tailRes.status === 206) {
        return new Uint8Array(await tailRes.arrayBuffer());
      }
    }
  }
  return head;
}

export async function runVaultRecursiveIndex(options: {
  dryRun?: boolean;
  limit?: number;
} = {}): Promise<VaultIndexReport> {
  const adapter = new GoogleDriveAdapter();
  const rootIds = getVaultRootFolderIds();
  const queue: Array<{ folderId: string; pathParts: string[] }> = rootIds.map((id) => ({
    folderId: id,
    pathParts: [],
  }));

  let foldersVisited = 0;
  const discovered: Array<{ item: VaultDriveItem; pathParts: string[]; parentId: string }> = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    foldersVisited += 1;
    let pageToken: string | undefined;
    do {
      const page = await adapter.listFolder(current.folderId, pageToken, 200);
      for (const item of page.items) {
        if (item.trashed) continue;
        if (item.mimeType === FOLDER_MIME) {
          queue.push({ folderId: item.id, pathParts: [...current.pathParts, item.name] });
        } else if (detectAudioFormat(item.name, item.mimeType)) {
          discovered.push({ item, pathParts: current.pathParts, parentId: current.folderId });
        }
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
  }

  const toProcess = options.limit ? discovered.slice(0, options.limit) : discovered;
  const seenMd5 = new Map<string, string>();
  const records: IndexedTrackRecord[] = [];
  let duplicatesDetected = 0;
  let failedCount = 0;

  for (const entry of toProcess) {
    try {
      const dupOf = entry.item.md5Checksum ? seenMd5.get(entry.item.md5Checksum) : undefined;
      if (entry.item.md5Checksum && !dupOf) {
        seenMd5.set(entry.item.md5Checksum, entry.item.id);
      }
      if (dupOf) duplicatesDetected += 1;

      const bytes = await fetchMetadataSlice(adapter, entry.item);
      const folderArtistHint = entry.pathParts[0];
      const metadata = parseAudioMetadataFromBytes(bytes, {
        fileName: entry.item.name,
        mimeType: entry.item.mimeType,
        folderArtistHint,
        sizeBytes: entry.item.sizeBytes,
      });

      records.push({
        storageFileId: entry.item.id,
        storageParentId: entry.parentId,
        storagePath: [...entry.pathParts, entry.item.name].join('/'),
        fileName: entry.item.name,
        sizeBytes: entry.item.sizeBytes,
        md5Checksum: entry.item.md5Checksum,
        modifiedTime: entry.item.modifiedTime,
        metadata,
        duplicateOfFileId: dupOf,
      });
    } catch {
      failedCount += 1;
    }
  }

  let persistedToSupabase = false;
  const supabase = options.dryRun ? null : getOptionalSupabaseAdmin();
  if (supabase && records.length > 0) {
    persistedToSupabase = await persistRecordsToSupabase(supabase, rootIds[0], records, adapter.getApiCallsUsed());
  }

  return {
    rootsScanned: rootIds.length,
    foldersVisited,
    audioFilesFound: discovered.length,
    indexedCount: records.length,
    duplicatesDetected,
    failedCount,
    apiCallsUsed: adapter.getApiCallsUsed(),
    persistedToSupabase,
    sampleTracks: records.slice(0, 15),
  };
}

async function persistRecordsToSupabase(
  supabase: SupabaseClient,
  primaryRootId: string,
  records: IndexedTrackRecord[],
  apiCallsUsed: number
): Promise<boolean> {
  const artistIdByNorm = new Map<string, string>();
  for (const rec of records) {
    const norm = normalizeKey(rec.metadata.artist);
    if (!norm || artistIdByNorm.has(norm)) continue;
    const { data } = await supabase
      .from('vault_artists')
      .upsert({ name: rec.metadata.artist, normalized_name: norm }, { onConflict: 'normalized_name' })
      .select('id')
      .single();
    if (data?.id) artistIdByNorm.set(norm, data.id);
  }

  const rows = records
    .filter((r) => !r.duplicateOfFileId)
    .map((r) => ({
      artist_id: artistIdByNorm.get(normalizeKey(r.metadata.artist)) ?? null,
      title: r.metadata.title,
      artist_name: r.metadata.artist,
      featured_artists: r.metadata.featuredArtists,
      album_title: r.metadata.album ?? null,
      album_artist: r.metadata.albumArtist ?? null,
      duration_ms: r.metadata.durationMs ?? null,
      release_year: r.metadata.releaseYear ?? null,
      track_number: r.metadata.trackNumber ?? null,
      genre: r.metadata.genre ?? null,
      language: r.metadata.language ?? null,
      audio_format: r.metadata.audioFormat,
      bitrate_kbps: r.metadata.bitrateKbps ?? null,
      file_size_bytes: r.sizeBytes,
      has_embedded_artwork: r.metadata.hasEmbeddedArtwork,
      isrc: r.metadata.isrc ?? null,
      storage_provider: 'google_drive',
      storage_file_id: r.storageFileId,
      storage_parent_id: r.storageParentId,
      storage_path: r.storagePath,
      md5_checksum: r.md5Checksum ?? null,
      recording_version: r.metadata.recordingVersion,
      availability_status: 'available',
      metadata_confidence: r.metadata.metadataConfidence,
      search_text: normalizeKey(
        [r.metadata.title, r.metadata.artist, r.metadata.album ?? '', ...r.metadata.featuredArtists].join(' ')
      ),
      modified_time: r.modifiedTime ?? null,
      last_synced_at: new Date().toISOString(),
    }));

  if (rows.length > 0) {
    const { error } = await supabase
      .from('vault_tracks')
      .upsert(rows, { onConflict: 'storage_provider,storage_file_id' });
    if (error) throw new Error(`Supabase vault_tracks upsert failed: ${error.message}`);
  }

  await supabase.from('vault_sync_state').upsert({
    root_folder_id: primaryRootId,
    last_sync_at: new Date().toISOString(),
    last_sync_status: 'ok',
    total_indexed: rows.length,
    api_calls_last_sync: apiCallsUsed,
    updated_at: new Date().toISOString(),
  });

  return true;
}
