/**
 * GATEKEEPENGINE V2 - IndexedDB Persistence Subsystem via Dexie.js
 * Database: 'gatekeep-library'
 * Strictly browser-local; zero cloud backends, zero external tracking.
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

  constructor() {
    super('gatekeep-library');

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
  }
}

// Singleton database instance
let dbInstance: GatekeepDatabase | null = null;

export function getLibraryDb(): GatekeepDatabase {
  if (!dbInstance) {
    dbInstance = new GatekeepDatabase();
  }
  return dbInstance;
}
