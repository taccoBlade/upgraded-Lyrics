import { getGoogleDriveAccessToken, type VaultAuthMode } from './googleDriveAuth';
import type {
  VaultChangeEntry,
  VaultDriveItem,
  VaultFolderCheck,
  VaultStorageAdapter,
} from './types';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const VALID_DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,128}$/;
const MAX_RETRIES = 3;

export function assertValidDriveId(id: string, label = 'Drive ID'): string {
  const trimmed = id.trim();
  if (!VALID_DRIVE_ID_RE.test(trimmed)) {
    throw new Error(`Invalid ${label} format.`);
  }
  return trimmed;
}

export function getVaultRootFolderIds(): string[] {
  const multi = process.env.GOOGLE_DRIVE_VAULT_FOLDER_IDS?.trim();
  const single = process.env.GOOGLE_DRIVE_VAULT_FOLDER_ID?.trim();
  const rawList = multi ? multi.split(',') : single ? [single] : [];
  const ids = rawList.map((s) => s.trim()).filter(Boolean);
  if (ids.length === 0) {
    throw new Error('GOOGLE_DRIVE_VAULT_FOLDER_ID (or _IDS) is not configured.');
  }
  return Array.from(new Set(ids.map((id) => assertValidDriveId(id, 'GOOGLE_DRIVE_VAULT_FOLDER_ID'))));
}

function getRootFolderId(): string {
  return getVaultRootFolderIds()[0];
}

function getDailyBudget(): number {
  const parsed = Number(process.env.VAULT_DAILY_API_BUDGET ?? 5000);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5000;
}

function mapDriveFile(raw: Record<string, unknown>): VaultDriveItem {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? ''),
    mimeType: String(raw.mimeType ?? 'application/octet-stream'),
    sizeBytes: Number(raw.size ?? 0),
    md5Checksum: typeof raw.md5Checksum === 'string' ? raw.md5Checksum : undefined,
    modifiedTime: typeof raw.modifiedTime === 'string' ? raw.modifiedTime : undefined,
    parents: Array.isArray(raw.parents) ? raw.parents.map(String) : undefined,
    trashed: Boolean(raw.trashed),
  };
}

export class GoogleDriveAdapter implements VaultStorageAdapter {
  public readonly providerId = 'google_drive';
  private apiCallsUsed = 0;

  public getApiCallsUsed(): number {
    return this.apiCallsUsed;
  }

  private async fetchDrive(
    pathAndQuery: string,
    init: { headers?: Record<string, string>; signal?: AbortSignal; isMediaStream?: boolean } = {}
  ): Promise<{ response: Response; authMode: VaultAuthMode }> {
    if (this.apiCallsUsed >= getDailyBudget()) {
      throw new Error('VAULT daily Google Drive API budget reached.');
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      if (init.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const { accessToken, mode } = await getGoogleDriveAccessToken();
      this.apiCallsUsed += 1;

      const connectTimeout = init.isMediaStream ? new AbortController() : null;
      const connectTimer = connectTimeout
        ? setTimeout(() => connectTimeout.abort(), 15_000)
        : null;
      const timeoutSignal =
        typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
          ? AbortSignal.timeout(15_000)
          : undefined;
      const canCombineSignals = typeof AbortSignal !== 'undefined' && 'any' in AbortSignal;
      const reqSignal = connectTimeout
        ? init.signal && canCombineSignals
          ? AbortSignal.any([init.signal, connectTimeout.signal])
          : connectTimeout.signal
        : init.signal && timeoutSignal && canCombineSignals
          ? AbortSignal.any([init.signal, timeoutSignal])
          : init.signal ?? timeoutSignal;

      let response: Response;
      try {
        response = await fetch(`${DRIVE_API_BASE}${pathAndQuery}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            ...init.headers,
          },
          signal: reqSignal,
          cache: 'no-store',
        });
      } finally {
        // Clear connect timeout once headers arrive so long audio streams aren't cut off mid-playback
        if (connectTimer) clearTimeout(connectTimer);
      }

      if (response.status !== 429 && response.status < 500) {
        return { response, authMode: mode };
      }

      lastError = new Error(`Google Drive API transient HTTP ${response.status}`);
      const backoffMs = 300 * 2 ** attempt + Math.floor(Math.random() * 150);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }

    throw lastError instanceof Error ? lastError : new Error('Google Drive API request failed.');
  }

  public async verifyAccess(): Promise<VaultFolderCheck> {
    const folderId = getRootFolderId();
    const { response: metaRes, authMode } = await this.fetchDrive(
      `/files/${folderId}?fields=id,name,mimeType,trashed&supportsAllDrives=true`
    );

    if (!metaRes.ok) {
      const text = await metaRes.text().catch(() => '');
      throw new Error(`Drive folder verification failed (${metaRes.status}): ${text.slice(0, 200)}`);
    }

    const meta = (await metaRes.json()) as Record<string, unknown>;
    if (meta.mimeType !== FOLDER_MIME) {
      throw new Error(`Target ID ${folderId} is not a Google Drive folder.`);
    }
    if (meta.trashed) {
      throw new Error(`Target folder ${folderId} is in Google Drive Trash.`);
    }

    const { items } = await this.listFolder(folderId, undefined, 10);
    return {
      ok: true,
      folderId,
      folderName: String(meta.name ?? 'GATEKEEP_VAULT'),
      itemCountSample: items.length,
      authMode,
      apiCallsUsed: this.apiCallsUsed,
    };
  }

  public async listFolder(
    folderId = getRootFolderId(),
    pageToken?: string,
    pageSize = 100
  ): Promise<{ items: VaultDriveItem[]; nextPageToken?: string }> {
    const safeId = assertValidDriveId(folderId, 'folderId');
    const q = `'${safeId}' in parents and trashed = false`;
    const params = new URLSearchParams({
      q,
      pageSize: String(Math.min(Math.max(1, pageSize), 1000)),
      fields: 'nextPageToken,files(id,name,mimeType,size,md5Checksum,modifiedTime,parents,trashed)',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const { response } = await this.fetchDrive(`/files?${params.toString()}`);
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Drive listFolder failed (${response.status}): ${text.slice(0, 200)}`);
    }

    const data = (await response.json()) as {
      files?: Array<Record<string, unknown>>;
      nextPageToken?: string;
    };

    return {
      items: (data.files ?? []).map(mapDriveFile),
      nextPageToken: data.nextPageToken,
    };
  }

  public async openStream(
    fileId: string,
    rangeHeader?: string | null,
    signal?: AbortSignal
  ): Promise<Response> {
    const safeId = assertValidDriveId(fileId, 'fileId');
    const headers: Record<string, string> = {};
    if (rangeHeader) {
      headers.Range = rangeHeader;
    }

    const { response } = await this.fetchDrive(
      `/files/${safeId}?alt=media&supportsAllDrives=true`,
      { headers, signal, isMediaStream: true }
    );
    return response;
  }

  public async getChangesStartToken(): Promise<string> {
    const { response } = await this.fetchDrive('/changes/startPageToken?supportsAllDrives=true');
    if (!response.ok) {
      throw new Error(`Drive getChangesStartToken failed (${response.status})`);
    }
    const data = (await response.json()) as { startPageToken?: string };
    if (!data.startPageToken) {
      throw new Error('Drive response missing startPageToken.');
    }
    return data.startPageToken;
  }

  public async listChanges(pageToken: string): Promise<{
    changes: VaultChangeEntry[];
    newStartPageToken?: string;
    nextPageToken?: string;
  }> {
    const params = new URLSearchParams({
      pageToken,
      pageSize: '200',
      fields:
        'nextPageToken,newStartPageToken,changes(fileId,removed,file(id,name,mimeType,size,md5Checksum,modifiedTime,parents,trashed))',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });

    const { response } = await this.fetchDrive(`/changes?${params.toString()}`);
    if (!response.ok) {
      throw new Error(`Drive listChanges failed (${response.status})`);
    }

    const data = (await response.json()) as {
      changes?: Array<{ fileId?: string; removed?: boolean; file?: Record<string, unknown> }>;
      newStartPageToken?: string;
      nextPageToken?: string;
    };

    return {
      changes: (data.changes ?? []).map((c) => ({
        fileId: String(c.fileId ?? ''),
        removed: Boolean(c.removed),
        file: c.file ? mapDriveFile(c.file) : undefined,
      })),
      newStartPageToken: data.newStartPageToken,
      nextPageToken: data.nextPageToken,
    };
  }
}
