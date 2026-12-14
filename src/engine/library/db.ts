/**
 * GATEKEEPENGINE V2 - IndexedDB Persistence Subsystem via Dexie.js
 * Database: 'gatekeep-library'
 * Guests and signed-in accounts use separate local database namespaces.
 */

import Dexie, { type Table } from 'dexie';
import type {
  DbTrack,
  DbPlaylist,
  DbPlaylistEntry,
  DbQueueItem,
  DbFavourite,
  DbHistoryItem,
  DbImportJob,
  DbTrackMatch,
  DbPlaybackSession,
  DbPreference,
  DbFlowAnalysisProfile,
} from './types';

export class GatekeepDatabase extends Dexie {
  public tracks!: Table<DbTrack, string>;
  public playlists!: Table<DbPlaylist, string>;
  public playlistEntries!: Table<DbPlaylistEntry, string>;
  public queue!: Table<DbQueueItem, string>;
  public favourites!: Table<DbFavourite, string>;
  public listeningHistory!: Table<DbHistoryItem, string>;
  public importJobs!: Table<DbImportJob, string>;
  public trackMatches!: Table<DbTrackMatch, string>;
  public playbackSession!: Table<DbPlaybackSession, string>;
  public preferences!: Table<DbPreference, string>;
  public flowAnalysisProfiles!: Table<DbFlowAnalysisProfile, string>;

  constructor(name = 'gatekeep-library') {
    super(name);

    // Schema Version 1
    this.version(1).stores({
      tracks: 'id, title, artist, album, provider, durationMs, updatedAt',
      playlists: 'id, title, isImported, trackCount, createdAt, updatedAt',
      playlistEntries: 'id, playlistId, trackId, position, matchStatus, addedAt',
      queue: 'id, position, trackId, addedAt',
      favourites: 'trackId, addedAt',
      listeningHistory: 'id, trackId, playedAt, completed',
      importJobs: 'id, status, createdAt',
      trackMatches: 'id, sourceSignature, providerTrackId, status, matchedAt',
      playbackSession: 'key, updatedAt',
      preferences: 'key',
    });

    // Schema Version 2 — GATEKEEP FLOW bounded analysis profile cache (metadata/MIR only, 20 MB LRU budget)
    this.version(2).stores({
      tracks: 'id, title, artist, album, provider, durationMs, updatedAt',
      playlists: 'id, title, isImported, trackCount, createdAt, updatedAt',
      playlistEntries: 'id, playlistId, trackId, position, matchStatus, addedAt',
      queue: 'id, position, trackId, addedAt',
      favourites: 'trackId, addedAt',
      listeningHistory: 'id, trackId, playedAt, completed',
      importJobs: 'id, status, createdAt',
      trackMatches: 'id, sourceSignature, providerTrackId, status, matchedAt',
      playbackSession: 'key, updatedAt',
      preferences: 'key',
      flowAnalysisProfiles: 'cacheKey, trackId, extractorVersion, policyVersion, lastAccessedAt, expiresAtMs',
    });
  }
}

// Singleton database instance
let dbInstance: GatekeepDatabase | null = null;

export function selectLibraryOwner(owner: string | null) {
  const name = owner ? 'gatekeep-account-' + owner : 'gatekeep-library';
  if (dbInstance?.name === name) return;
  dbInstance?.close();
  dbInstance = new GatekeepDatabase(name);
}

export function getLibraryDb(): GatekeepDatabase {
  if (!dbInstance) {
    dbInstance = new GatekeepDatabase();
  }
  return dbInstance;
}
