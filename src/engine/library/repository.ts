/**
 * GATEKEEPENGINE V2 - Library Repository Interface & Dexie Implementation
 * Layer 2: Decoupled storage abstraction for future multi-backend extensibility.
 */

import { getLibraryDb, GatekeepDatabase } from './db';
import type {
  DbPlaylist,
  DbPlaylistEntry,
  DbHistoryItem,
  DbTrack,
  MatchStatus,
  MatchedImportTrack,
  GatekeepLibraryBackup,
} from './types';
import type { GatekeepTrack } from '../types/track';

export interface ILibraryRepository {
  saveImport(id: string, name: string, tracks: MatchedImportTrack[], sourceUrl?: string, coverArt?: string): Promise<void>;
  duplicatePlaylist(id: string): Promise<string>;
  saveTrack(track: GatekeepTrack): Promise<void>;
  getTrack(id: string): Promise<GatekeepTrack | null>;
  createPlaylist(
    title: string,
    description?: string,
    coverArt?: string,
    isImported?: boolean,
    sourceUrl?: string
  ): Promise<DbPlaylist>;
  movePlaylist(id: string, direction: -1 | 1): Promise<void>;
  getPlaylists(): Promise<DbPlaylist[]>;
  getPlaylist(id: string): Promise<DbPlaylist | null>;
  deletePlaylist(id: string): Promise<void>;
  renamePlaylist(id: string, newTitle: string): Promise<void>;
  addTracksToPlaylist(
    playlistId: string,
    items: {
      track: GatekeepTrack;
      originalTitle?: string;
      originalArtist?: string;
      originalAlbum?: string;
      matchStatus?: MatchStatus;
      matchConfidence?: number;
    }[]
  ): Promise<void>;
  removeTrackFromPlaylist(entryId: string): Promise<void>;
  reorderPlaylistTracks(playlistId: string, orderedEntryIds: string[]): Promise<void>;
  getPlaylistEntries(playlistId: string): Promise<(DbPlaylistEntry & { track: GatekeepTrack | null })[]>;
  toggleFavourite(track: GatekeepTrack): Promise<boolean>;
  getFavourites(): Promise<GatekeepTrack[]>;
  isFavourite(trackId: string): Promise<boolean>;
  recordListeningHistory(track: GatekeepTrack, durationPlayedMs: number, completed: boolean): Promise<void>;
  getListeningHistory(limit?: number): Promise<DbHistoryItem[]>;
  savePlaybackSession(session: Record<string, any>): Promise<void>;
  getPlaybackSession(): Promise<Record<string, any>>;
  exportBackup(): Promise<GatekeepLibraryBackup>;
  importBackup(backup: GatekeepLibraryBackup): Promise<{ importedPlaylists: number; importedFavourites: number }>;
  clearAllData(): Promise<void>;
}

export class DexieLibraryRepository implements ILibraryRepository {
  private readonly db: GatekeepDatabase;

  constructor(db: GatekeepDatabase = getLibraryDb()) {
    this.db = db;
  }

  private toDbTrack(track: GatekeepTrack): DbTrack {
    return {
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album || '',
      albumArt: track.albumArt || '',
      durationMs: track.durationMs || 0,
      palette: track.palette || ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
      provider: track.provider || 'monochrome',
      audioSrc: track.audioSrc,
      vibeTag: track.vibeTag,
      updatedAt: Date.now(),
    };
  }

  private toGatekeepTrack(dbTrack: DbTrack): GatekeepTrack {
    return {
      id: dbTrack.id,
      title: dbTrack.title,
      artist: dbTrack.artist,
      album: dbTrack.album,
      albumArt: dbTrack.albumArt,
      durationMs: dbTrack.durationMs,
      palette: dbTrack.palette,
      provider: dbTrack.provider,
      audioSrc: dbTrack.audioSrc,
      vibeTag: dbTrack.vibeTag,
      stream: dbTrack.audioSrc
        ? {
            streamUrl: dbTrack.audioSrc,
            format: dbTrack.audioSrc.endsWith('.mp3') ? 'audio/mpeg' : '',
            requiresCORS: true,
            isPermitted: true,
            providerId: dbTrack.provider,
          }
        : undefined,
    };
  }

  public async saveImport(id: string, title: string, matches: MatchedImportTrack[], sourceUrl?: string, coverArt?: string) {
    await this.db.transaction('rw', this.db.tracks, this.db.playlists, this.db.playlistEntries, async () => {
      if (await this.db.playlists.get(id)) {
        for(const [position,m] of matches.entries()) {
          if(m.status!=='MATCHED'||!m.candidateTrack||m.candidateTrack.stream?.isPermitted===false)continue;
          const entry=await this.db.playlistEntries.get(id+'/'+position);
          if(!entry || entry.trackId)continue;
          await this.db.tracks.put(this.toDbTrack(m.candidateTrack));
          await this.db.playlistEntries.update(entry.id,{trackId:m.candidateTrack.id,matchStatus:'MATCHED',matchConfidence:m.confidence});
        }
        return;
      }
      const now = Date.now();
      await this.db.playlists.add({ id, title, sourceUrl, coverArt, isImported: true, trackCount: matches.length, createdAt: now, updatedAt: now });
      for (const [position, m] of matches.entries()) {
        const track = m.status === 'MATCHED' && m.candidateTrack?.stream?.isPermitted!==false ? m.candidateTrack : null;
        if (track) await this.db.tracks.put(this.toDbTrack(track));
        await this.db.playlistEntries.add({ id: `${id}/${position}`, playlistId: id, position, trackId: track?.id || '',
          originalTitle: m.original.title, originalArtist: m.original.artist, originalAlbum: m.original.album,
          originalSpotifyId: m.original.spotifyId, originalIsrc: m.original.isrc, originalDurationMs: m.original.durationMs,
          matchStatus: m.status, matchConfidence: m.confidence, addedAt: now });
      }
    });
  }

  public async duplicatePlaylist(sourceId: string) {
    const id=crypto.randomUUID();
    await this.db.transaction('rw',this.db.playlists,this.db.playlistEntries,async()=>{
      const list=await this.db.playlists.get(sourceId);
      if(!list)throw new Error('Playlist no longer exists.');
      const rows=await this.db.playlistEntries.where('playlistId').equals(sourceId).sortBy('position');
      const now=Date.now();
      await this.db.playlists.add({...list,id,title:(list.title+' (copy)').slice(0,512),trackCount:rows.length,createdAt:now,updatedAt:now});
      await this.db.playlistEntries.bulkAdd(rows.map((row,position)=>({...row,id:id+'/'+position,playlistId:id,position})));
    });
    return id;
  }

  public async saveTrack(track: GatekeepTrack): Promise<void> {
    try {
      await this.db.tracks.put(this.toDbTrack(track));
    } catch (err) {
      console.warn('[DexieLibraryRepository] saveTrack error:', err);
    }
  }

  public async getTrack(id: string): Promise<GatekeepTrack | null> {
    try {
      const dbTrack = await this.db.tracks.get(id);
      return dbTrack ? this.toGatekeepTrack(dbTrack) : null;
    } catch {
      return null;
    }
  }

  public async createPlaylist(
    title: string,
    description = '',
    coverArt = '',
    isImported = false,
    sourceUrl = ''
  ): Promise<DbPlaylist> {
    const id = `pl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const playlist: DbPlaylist = {
      id,
      title: title.trim() || 'Untitled Playlist',
      description,
      coverArt,
      sourceUrl,
      isImported,
      trackCount: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    try {
      await this.db.playlists.add(playlist);
    } catch (err) {
      console.warn('[DexieLibraryRepository] createPlaylist error:', err);
    }
    return playlist;
  }

  public async movePlaylist(id: string, direction: -1 | 1): Promise<void> {
    await this.db.transaction('rw', this.db.playlists, async () => {
      const rows = await this.getPlaylists();
      const index = rows.findIndex(row => row.id === id);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= rows.length) return;
      [rows[index], rows[next]] = [rows[next], rows[index]];
      await this.db.playlists.bulkPut(rows.map((row, sortIndex) => ({...row, sortIndex})));
    });
  }

  public async getPlaylists(): Promise<DbPlaylist[]> {
    try {
      const rows = await this.db.playlists.orderBy('updatedAt').reverse().toArray();
      return rows.sort((a,b) => (a.sortIndex ?? Number.MAX_SAFE_INTEGER) - (b.sortIndex ?? Number.MAX_SAFE_INTEGER));
    } catch {
      return [];
    }
  }

  public async getPlaylist(id: string): Promise<DbPlaylist | null> {
    try {
      return (await this.db.playlists.get(id)) || null;
    } catch {
      return null;
    }
  }

  public async deletePlaylist(id: string): Promise<void> {
    try {
      await this.db.transaction('rw', this.db.playlists, this.db.playlistEntries, async () => {
        await this.db.playlists.delete(id);
        await this.db.playlistEntries.where('playlistId').equals(id).delete();
      });
    } catch (err) {
      console.warn('[DexieLibraryRepository] deletePlaylist error:', err);
    }
  }

  public async renamePlaylist(id: string, newTitle: string): Promise<void> {
    try {
      await this.db.playlists.update(id, {
        title: newTitle.trim(),
        updatedAt: Date.now(),
      });
    } catch (err) {
      console.warn('[DexieLibraryRepository] renamePlaylist error:', err);
    }
  }

  public async addTracksToPlaylist(
    playlistId: string,
    items: {
      track: GatekeepTrack;
      originalTitle?: string;
      originalArtist?: string;
      originalAlbum?: string;
      matchStatus?: MatchStatus;
      matchConfidence?: number;
    }[]
  ): Promise<void> {
    if (items.length === 0) return;
    try {
      await this.db.transaction('rw', this.db.tracks, this.db.playlists, this.db.playlistEntries, async () => {
        const existingEntries = await this.db.playlistEntries
          .where('playlistId')
          .equals(playlistId)
          .toArray();

        let nextPosition = existingEntries.length;
        const newEntries: DbPlaylistEntry[] = [];

        for (const item of items) {
          await this.db.tracks.put(this.toDbTrack(item.track));
          newEntries.push({
            id: `entry_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${nextPosition}`,
            playlistId,
            trackId: item.track.id,
            position: nextPosition++,
            originalTitle: item.originalTitle || item.track.title,
            originalArtist: item.originalArtist || item.track.artist,
            originalAlbum: item.originalAlbum || item.track.album,
            matchStatus: item.matchStatus || 'MATCHED',
            matchConfidence: item.matchConfidence ?? 1.0,
            addedAt: Date.now(),
          });
        }

        await this.db.playlistEntries.bulkAdd(newEntries);
        const total = existingEntries.length + newEntries.length;
        const firstArt = items[0]?.track.albumArt;

        await this.db.playlists.update(playlistId, {
          trackCount: total,
          coverArt: firstArt || undefined,
          updatedAt: Date.now(),
        });
      });
    } catch (err) {
      console.warn('[DexieLibraryRepository] addTracksToPlaylist error:', err);
    }
  }

  public async removeTrackFromPlaylist(entryId: string): Promise<void> {
    try {
      await this.db.transaction('rw', this.db.playlists, this.db.playlistEntries, async () => {
        const entry = await this.db.playlistEntries.get(entryId);
        if (!entry) return;
        await this.db.playlistEntries.delete(entryId);
        const remaining = await this.db.playlistEntries
          .where('playlistId')
          .equals(entry.playlistId)
          .sortBy('position');

        // Compact positions
        for (let i = 0; i < remaining.length; i++) {
          if (remaining[i].position !== i) {
            await this.db.playlistEntries.update(remaining[i].id, { position: i });
          }
        }

        await this.db.playlists.update(entry.playlistId, {
          trackCount: remaining.length,
          updatedAt: Date.now(),
        });
      });
    } catch (err) {
      console.warn('[DexieLibraryRepository] removeTrackFromPlaylist error:', err);
    }
  }

  public async reorderPlaylistTracks(playlistId: string, orderedEntryIds: string[]): Promise<void> {
    await this.db.transaction('rw',this.db.playlistEntries,this.db.playlists,async()=>{
      const ids=await this.db.playlistEntries.where('playlistId').equals(playlistId).primaryKeys();
      const requested=new Set(orderedEntryIds);
      if(ids.length!==orderedEntryIds.length || requested.size!==ids.length || !ids.every(id=>requested.has(id))) throw new Error('Playlist changed. Refresh and retry.');
      for(const [position,id] of orderedEntryIds.entries()) await this.db.playlistEntries.update(id,{position});
      await this.db.playlists.update(playlistId,{updatedAt:Date.now()});
    });
  }

  public async getPlaylistEntries(
    playlistId: string
  ): Promise<(DbPlaylistEntry & { track: GatekeepTrack | null })[]> {
    try {
      const entries = await this.db.playlistEntries
        .where('playlistId')
        .equals(playlistId)
        .sortBy('position');

      const trackIds = Array.from(new Set(entries.map((e) => e.trackId)));
      const dbTracks = await this.db.tracks.where('id').anyOf(trackIds).toArray();
      const trackMap = new Map<string, GatekeepTrack>();
      for (const t of dbTracks) {
        trackMap.set(t.id, this.toGatekeepTrack(t));
      }

      return entries.map((entry) => ({
        ...entry,
        track: trackMap.get(entry.trackId) || null,
      }));
    } catch {
      return [];
    }
  }

  public async toggleFavourite(track: GatekeepTrack): Promise<boolean> {
    try {
      const existing = await this.db.favourites.get(track.id);
      if (existing) {
        await this.db.favourites.delete(track.id);
        return false;
      } else {
        await this.db.transaction('rw', this.db.tracks, this.db.favourites, async () => {
          await this.db.tracks.put(this.toDbTrack(track));
          await this.db.favourites.put({
            trackId: track.id,
            track,
            addedAt: Date.now(),
          });
        });
        return true;
      }
    } catch {
      return false;
    }
  }

  public async getFavourites(): Promise<GatekeepTrack[]> {
    try {
      const favs = await this.db.favourites.orderBy('addedAt').reverse().toArray();
      return favs.map((f) => f.track);
    } catch {
      return [];
    }
  }

  public async isFavourite(trackId: string): Promise<boolean> {
    try {
      const found = await this.db.favourites.get(trackId);
      return Boolean(found);
    } catch {
      return false;
    }
  }

  public async recordListeningHistory(
    track: GatekeepTrack,
    durationPlayedMs: number,
    completed: boolean
  ): Promise<void> {
    try {
      const id = `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await this.db.transaction('rw', this.db.tracks, this.db.listeningHistory, async () => {
        await this.db.tracks.put(this.toDbTrack(track));
        await this.db.listeningHistory.add({
          id,
          trackId: track.id,
          track,
          playedAt: Date.now(),
          durationPlayedMs,
          completed,
        });

        // Retain only latest 100 history items
        const count = await this.db.listeningHistory.count();
        if (count > 120) {
          const oldest = await this.db.listeningHistory
            .orderBy('playedAt')
            .limit(count - 100)
            .toArray();
          const deleteIds = oldest.map((o) => o.id);
          await this.db.listeningHistory.bulkDelete(deleteIds);
        }
      });
    } catch (err) {
      console.warn('[DexieLibraryRepository] recordListeningHistory error:', err);
    }
  }

  public async getListeningHistory(limit = 50): Promise<DbHistoryItem[]> {
    try {
      return await this.db.listeningHistory.orderBy('playedAt').reverse().limit(limit).toArray();
    } catch {
      return [];
    }
  }

  public async savePlaybackSession(session: Record<string, any>): Promise<void> {
    try {
      const entries = Object.entries(session).map(([key, value]) => ({
        key,
        value,
        updatedAt: Date.now(),
      }));
      await this.db.playbackSession.bulkPut(entries);
    } catch (err) {
      console.warn('[DexieLibraryRepository] savePlaybackSession error:', err);
    }
  }

  public async getPlaybackSession(): Promise<Record<string, any>> {
    try {
      const entries = await this.db.playbackSession.toArray();
      const result: Record<string, any> = {};
      for (const entry of entries) {
        result[entry.key] = entry.value;
      }
      return result;
    } catch {
      return {};
    }
  }

  public async exportBackup(): Promise<GatekeepLibraryBackup> {
    const playlists = await this.getPlaylists();
    const playlistDetails = [];
    for (const pl of playlists) {
      const entries = await this.getPlaylistEntries(pl.id);
      playlistDetails.push({
        playlist: pl,
        entries,
      });
    }
    const favourites = await this.getFavourites();
    const history = await this.getListeningHistory(100);

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      playlists: playlistDetails,
      favourites,
      history,
    };
  }

  public async importBackup(
    backup: GatekeepLibraryBackup
  ): Promise<{ importedPlaylists: number; importedFavourites: number }> {
    if (!backup || typeof backup !== 'object' || !Array.isArray(backup.playlists)) {
      throw new Error('Invalid GATEKEEP library backup format.');
    }

    if(backup.playlists.length>15000 || (backup.favourites?.length||0)>15000)throw new Error('This backup exceeds the library limit.');
    return this.db.transaction('rw',this.db.tables,async()=>{
    let importedPlaylists = 0;
    let importedFavourites = 0;

    for (const item of backup.playlists) {
      if (!item.playlist || !item.playlist.title) continue;
      if(!Array.isArray(item.entries) || item.entries.length>10000)throw new Error('Invalid playlist entries.');
      const id=item.playlist.id || crypto.randomUUID();
      if(await this.db.playlists.get(id))continue;
      await this.db.playlists.add({...item.playlist,id,trackCount:item.entries.length});
      for(const [position,entry] of item.entries.entries()) {
        const {track,...metadata}=entry;
        if(track)await this.db.tracks.put(this.toDbTrack(track));
        await this.db.playlistEntries.add({...metadata,id:id+'/'+position,playlistId:id,trackId:track?.id||'',position});
      }
      importedPlaylists++;
    }

    if (Array.isArray(backup.favourites)) {
      for (const fav of backup.favourites) {
        if (fav && fav.id && fav.title) {
          await this.saveTrack(fav);
          await this.db.favourites.put({
            trackId: fav.id,
            track: fav,
            addedAt: Date.now(),
          });
          importedFavourites++;
        }
      }
    }

    for(const item of (backup.history||[]).slice(0,100))if(item.id && item.track?.id)await this.db.listeningHistory.put(item);
    const old=await this.db.listeningHistory.orderBy('playedAt').reverse().offset(100).primaryKeys();
    await this.db.listeningHistory.bulkDelete(old);
    return { importedPlaylists, importedFavourites };
    });
  }

  public async clearAllData(): Promise<void> {
    await this.db.transaction(
      'rw',
      [
        this.db.tracks,
        this.db.playlists,
        this.db.playlistEntries,
        this.db.queue,
        this.db.favourites,
        this.db.listeningHistory,
        this.db.importJobs,
        this.db.trackMatches,
        this.db.playbackSession,
      ],
      async () => {
        await Promise.all([
          this.db.tracks.clear(),
          this.db.playlists.clear(),
          this.db.playlistEntries.clear(),
          this.db.queue.clear(),
          this.db.favourites.clear(),
          this.db.listeningHistory.clear(),
          this.db.importJobs.clear(),
          this.db.trackMatches.clear(),
          this.db.playbackSession.clear(),
        ]);
      }
    );
  }
}

// Singleton repository
let repositoryInstance: ILibraryRepository | null = null;
let repositoryDb: GatekeepDatabase | null = null;

export function getLibraryRepository(): ILibraryRepository {
  const db = getLibraryDb();
  if (!repositoryInstance || repositoryDb !== db) {
    repositoryDb = db;
    repositoryInstance = new DexieLibraryRepository(db);
  }
  return repositoryInstance;
}
