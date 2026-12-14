/**
 * GATEKEEPENGINE V2 - Library & Migration Subsystem Types
 * Zero circular dependencies. Fully typed contracts for IndexedDB persistence,
 * playlist imports, catalog matching, and library restoration.
 */

import type { GatekeepTrack } from '../types/track';

export type MatchStatus = 'MATCHED' | 'NEEDS_REVIEW' | 'UNAVAILABLE';

export interface DbTrack {
  id: string; // e.g. 'monochrome:123'
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  durationMs: number;
  palette: [string, string, string, string];
  provider: string;
  audioSrc?: string;
  vibeTag?: string;
  updatedAt: number;
}

export interface DbPlaylist {
  id: string;
  title: string;
  description?: string;
  coverArt?: string;
  sourceUrl?: string;
  isImported: boolean;
  sortIndex?: number;
  trackCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface DbPlaylistEntry {
  id: string; // unique entry id (UUID) allowing duplicates of the same track in one playlist
  playlistId: string;
  trackId: string;
  position: number;
  originalTitle: string;
  originalArtist: string;
  originalAlbum?: string;
  originalSpotifyId?: string;
  originalIsrc?: string;
  originalDurationMs?: number;
  matchStatus: MatchStatus;
  matchConfidence: number; // 0.0 - 1.0
  addedAt: number;
}

export interface DbQueueItem {
  id: string;
  position: number;
  track: GatekeepTrack;
  addedAt: number;
}

export interface DbFavourite {
  trackId: string;
  track: GatekeepTrack;
  addedAt: number;
}

export interface DbHistoryItem {
  id: string;
  trackId: string;
  track: GatekeepTrack;
  playedAt: number;
  durationPlayedMs: number;
  completed: boolean;
}

export interface DbImportJob {
  id: string;
  playlistName: string;
  source: 'spotify_url' | 'spotify_uri' | 'spotify_account' | 'exportify_csv' | 'spotify_json' | 'text_list' | 'gatekeep_backup' | 'platform_url';
  sourceUrl?: string;
  totalTracks: number;
  matchedCount: number;
  reviewCount: number;
  unavailableCount: number;
  status: 'pending' | 'processing' | 'completed' | 'cancelled' | 'failed';
  createdAt: number;
  completedAt?: number;
}

export interface DbTrackMatch {
  id: string;
  sourceSignature: string; // hash of originalTitle + originalArtist
  providerTrackId: string;
  confidence: number;
  status: MatchStatus;
  matchedAt: number;
}

export interface DbPlaybackSession {
  key: string;
  value: any;
  updatedAt: number;
}

export interface DbPreference {
  key: string;
  value: any;
}

export interface DbFlowAnalysisProfile {
  cacheKey: string; // `${trackId}::${sourceVersion}`
  trackId: string;
  sourceVersion: string;
  extractorVersion: string;
  policyVersion: string;
  byteSize: number;
  lastAccessedAt: number;
  createdAtMs: number;
  expiresAtMs: number;
  profileJson: string;
}

export interface RawImportTrack {
  readonly originalPosition: number;
  readonly title: string;
  readonly artist: string;
  readonly album?: string;
  readonly durationMs?: number;
  readonly isrc?: string;
  readonly spotifyId?: string;
  readonly isExplicit?: boolean;
  readonly sourceUrl?: string;
}

export interface RawImportPlaylist {
  readonly name: string;
  readonly sourceUrl?: string;
  readonly coverArt?: string;
  readonly tracks: readonly RawImportTrack[];
}

export interface MatchedImportTrack {
  readonly original: RawImportTrack;
  readonly status: MatchStatus;
  readonly confidence: number;
  readonly candidateTrack: GatekeepTrack | null;
  readonly alternativeCandidates?: readonly GatekeepTrack[];
  readonly versionConflictReason?: string;
}

export interface GatekeepLibraryBackup {
  readonly version: number;
  readonly exportedAt: string;
  readonly playlists: readonly {
    playlist: DbPlaylist;
    entries: readonly (DbPlaylistEntry & { track?: GatekeepTrack | null })[];
  }[];
  readonly favourites: readonly GatekeepTrack[];
  readonly history: readonly DbHistoryItem[];
}
