export interface VaultDriveItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  md5Checksum?: string;
  modifiedTime?: string;
  parents?: string[];
  trashed?: boolean;
}

export interface VaultFolderCheck {
  ok: boolean;
  folderId: string;
  folderName: string;
  itemCountSample: number;
  authMode: 'oauth2' | 'service_account';
  apiCallsUsed: number;
}

export interface VaultChangeEntry {
  fileId: string;
  removed: boolean;
  file?: VaultDriveItem;
}

export interface VaultStorageAdapter {
  readonly providerId: string;
  verifyAccess(): Promise<VaultFolderCheck>;
  listFolder(
    folderId?: string,
    pageToken?: string,
    pageSize?: number
  ): Promise<{ items: VaultDriveItem[]; nextPageToken?: string }>;
  openStream(
    fileId: string,
    rangeHeader?: string | null,
    signal?: AbortSignal
  ): Promise<Response>;
  getChangesStartToken(): Promise<string>;
  listChanges(pageToken: string): Promise<{
    changes: VaultChangeEntry[];
    newStartPageToken?: string;
    nextPageToken?: string;
  }>;
}
