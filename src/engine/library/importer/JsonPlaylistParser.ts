/**
 * GATEKEEPENGINE V2 - JSON Playlist & Backup Parser
 * Parses Spotify JSON exports and GATEKEEP backup files.
 */

import type { RawImportPlaylist, RawImportTrack, GatekeepLibraryBackup } from '../types';

export class JsonPlaylistParser {
  public static parseJson(jsonString: string, playlistName = 'JSON Playlist'): RawImportPlaylist {
    if (!jsonString || typeof jsonString !== 'string') {
      throw new Error('JSON content is empty.');
    }

    let parsed: any;
    try {
      parsed = JSON.parse(jsonString);
    } catch (err: any) {
      throw new Error(`Invalid JSON format: ${err?.message || 'Parse error'}`);
    }

    const tracks: RawImportTrack[] = [];
    let position = 0;
    let extractedName = playlistName;

    if (!parsed || typeof parsed !== 'object') throw new Error('Expected a playlist export.');
    if (!parsed.version && Array.isArray(parsed.playlists)) {
      if (parsed.playlists.length !== 1) throw new Error('Choose one playlist from the export.');
      const list = parsed.playlists[0];
      if (!Array.isArray(list?.items)) throw new Error('The playlist has no items.');
      for (const [originalPosition, item] of list.items.entries()) {
        const t = item?.track || item?.localTrack;
        if (!t?.trackName) continue;
        tracks.push({ originalPosition, title: String(t.trackName), artist: String(t.artistName || ''),
          album: String(t.albumName || ''), spotifyId: t.trackUri?.match(/^spotify:track:([a-zA-Z0-9]{22})$/)?.[1] });
      }
      return { name: list.name || playlistName, tracks };
    }

    // Format A: GATEKEEP Backup format
    if (parsed.version && Array.isArray(parsed.playlists)) {
      const backup = parsed as GatekeepLibraryBackup;
      if (backup.playlists.length > 0) {
        const first = backup.playlists[0];
        extractedName = first.playlist.title || playlistName;
        for (const entry of first.entries) {
          tracks.push({
            originalPosition: position++,
            title: entry.originalTitle || entry.track?.title || 'Untitled',
            artist: entry.originalArtist || entry.track?.artist || 'Unknown Artist',
            album: entry.originalAlbum || entry.track?.album,
            durationMs: entry.track?.durationMs || 180000,
          });
        }
      }
      return { name: extractedName, tracks };
    }

    // Format B: Spotify Extended Streaming History / YourLibrary.json
    if (Array.isArray(parsed.tracks)) {
      extractedName = parsed.name || playlistName;
      for (const item of parsed.tracks) {
        const title = item.track || item.trackName || item.name || item.title || '';
        const rawArtist = item.artist || item.artistName || item.artists || 'Unknown Artist';
        const artist = typeof rawArtist === 'string'
          ? rawArtist.trim()
          : Array.isArray(rawArtist)
          ? rawArtist
              .map((a: any) => (typeof a === 'string' ? a : a?.name || ''))
              .filter(Boolean)
              .join(', ')
          : typeof rawArtist === 'object' && rawArtist?.name
          ? rawArtist.name
          : 'Unknown Artist';
        const album = item.album || item.albumName || '';
        if (title) {
          tracks.push({
            originalPosition: position++,
            title: String(title).trim(),
            artist: artist || 'Unknown Artist',
            album: album ? String(album).trim() : undefined,
            durationMs: typeof item.durationMs === 'number' ? item.durationMs : 180000,
          });
        }
      }
      return { name: extractedName, tracks };
    }

    // Format C: Direct array of track objects
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const title = item.title || item.name || item.track || item.trackName;
        const artist = item.artist || item.artistName || item.artists || 'Unknown Artist';
        if (title) {
          tracks.push({
            originalPosition: position++,
            title: String(title).trim(),
            artist: typeof artist === 'string' ? artist.trim() : Array.isArray(artist) ? artist.join(', ') : 'Unknown Artist',
            album: item.album ? String(item.album).trim() : undefined,
            durationMs: typeof item.durationMs === 'number' ? item.durationMs : 180000,
          });
        }
      }
      return { name: extractedName, tracks };
    }

    throw new Error('Unsupported JSON playlist structure. Expected an array of tracks or a Spotify library object.');
  }
}
