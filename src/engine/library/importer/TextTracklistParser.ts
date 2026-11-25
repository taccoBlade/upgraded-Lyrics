/**
 * GATEKEEPENGINE V2 - Plain Text Tracklist Parser
 * Parses arbitrarily formatted text tracklists into structured import tracks.
 */

import type { RawImportPlaylist, RawImportTrack } from '../types';

export class TextTracklistParser {
  public static parseText(text: string, playlistName = 'Pasted Tracklist'): RawImportPlaylist {
    if (!text || typeof text !== 'string') {
      throw new Error('Tracklist text is empty.');
    }

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const tracks: RawImportTrack[] = [];
    let position = 0;

    for (const rawLine of lines) {
      // 1. Strip leading indices like "1.", "01 -", "[1]", "1)"
      let line = rawLine.replace(/^\s*(\d+[\.\)\-:]+|\[\d+\]|\#\d+)\s*/, '').trim();

      // Skip lines that look like markdown headers, table dividers, or empty labels
      if (!line || line.startsWith('---') || line.startsWith('===') || line.toLowerCase() === 'track - artist') {
        continue;
      }

      let title = '';
      let artist = 'Unknown Artist';

      // Pattern A: "Title" by Artist
      const byMatch = line.match(/^["']?([^"']+)["']?\s+by\s+([^(\[]+)/i);
      if (byMatch) {
        title = byMatch[1].trim();
        artist = byMatch[2].trim();
      } else {
        // Pattern B: Separator based (e.g. "Artist - Title" or "Title - Artist" or "Artist / Title")
        const separators = [' - ', ' – ', ' — ', ' | ', ' // ', ' / '];
        let foundSep: string | null = null;
        for (const sep of separators) {
          if (line.includes(sep)) {
            foundSep = sep;
            break;
          }
        }

        if (foundSep) {
          const parts = line.split(foundSep).map((p) => p.trim());
          if (parts.length >= 2) {
            // First part as artist, second as title (or vice-versa heuristic)
            // If second part has quotes or title keywords, prioritize
            artist = parts[0].replace(/^["']|["']$/g, '');
            title = parts[1].replace(/^["']|["']$/g, '');
          }
        } else {
          // Fallback: entire line as title
          title = line.replace(/^["']|["']$/g, '');
        }
      }

      let album: string | undefined = undefined;
      const bracketAlbumMatch = title.match(/\s*\[([^\]]+)\]$/);
      if (bracketAlbumMatch) {
        album = bracketAlbumMatch[1].trim();
        title = title.replace(/\s*\[([^\]]+)\]$/, '').trim();
      }

      if (title.trim()) {
        tracks.push({
          originalPosition: position++,
          title: title.trim(),
          artist: artist.trim(),
          album,
          durationMs: 180000,
        });
      }
    }

    return {
      name: playlistName,
      tracks,
    };
  }
}
