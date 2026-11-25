/**
 * GATEKEEPENGINE V2 - Exportify CSV Playlist Parser
 * Parses Exportify-compatible CSV files with robust header detection and fallback columns.
 */

import Papa from 'papaparse';
import type { RawImportPlaylist, RawImportTrack } from '../types';

export class ExportifyCsvParser {
  public static parseCsv(csvContent: string, playlistName = 'Exportify Playlist'): RawImportPlaylist {
    if (!csvContent || typeof csvContent !== 'string') {
      throw new Error('CSV file is empty or invalid.');
    }

    const parsed = Papa.parse<Record<string, string>>(csvContent, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });

    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new Error(`CSV parsing failed: ${parsed.errors[0].message}`);
    }

    const rows = parsed.data;
    const tracks: RawImportTrack[] = [];
    let position = 0;

    for (const row of rows) {
      // Find track title
      const title =
        row['Track Name'] ||
        row['Track name'] ||
        row['track_name'] ||
        row['Title'] ||
        row['title'] ||
        row['Name'] ||
        row['name'] ||
        '';

      if (!title.trim()) continue;

      // Find artist
      const artist =
        row['Artist Name(s)'] ||
        row['Artist Name'] ||
        row['artist_name'] ||
        row['Artist(s)'] ||
        row['Artist'] ||
        row['artist'] ||
        'Unknown Artist';

      // Find album
      const album =
        row['Album Name'] ||
        row['album_name'] ||
        row['Album'] ||
        row['album'] ||
        '';

      // Find duration
      const rawDur =
        row['Track Duration (ms)'] ||
        row['Duration (ms)'] ||
        row['duration_ms'] ||
        row['Duration'] ||
        '';
      let durationMs = parseInt(rawDur, 10);
      if (isNaN(durationMs) || durationMs <= 0) {
        durationMs = 180000;
      }

      // Find ISRC
      const isrc = (row['ISRC'] || row['isrc'] || '').trim() || undefined;

      // Find Spotify URI / ID
      const rawUri = row['Track URI'] || row['URI'] || row['Spotify ID'] || '';
      const spotifyId = rawUri.replace(/^spotify:track:/, '').trim() || undefined;

      // Explicit flag
      const rawExplicit = (row['Explicit'] || row['explicit'] || '').toLowerCase();
      const isExplicit = rawExplicit === 'true' || rawExplicit === '1' || rawExplicit === 'yes';

      tracks.push({
        originalPosition: position++,
        title: title.trim(),
        artist: artist.trim(),
        album: album.trim() || undefined,
        durationMs,
        isrc,
        spotifyId,
        isExplicit,
      });
    }

    return {
      name: playlistName,
      tracks,
    };
  }
}
