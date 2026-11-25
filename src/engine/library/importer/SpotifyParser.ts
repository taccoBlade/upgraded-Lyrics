/**
 * GATEKEEPENGINE V2 - Spotify Playlist Import Parser
 * Handles Spotify URLs, URIs, OAuth tokenized pagination, and developer mode restrictions.
 */

import type { RawImportPlaylist, RawImportTrack } from '../types';

export class SpotifyParser {
  /**
   * Extracts playlist ID from various Spotify URL / URI formats.
   * Examples:
   *  - https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc
   *  - spotify:playlist:37i9dQZF1DXcBWIGoYBM5M
   *  - 37i9dQZF1DXcBWIGoYBM5M
   */
  public static extractPlaylistId(input: string): string | null {
    if (!input || typeof input !== 'string') return null;
    const trimmed = input.trim();

    // URI format: spotify:playlist:XXXX
    const uriMatch = trimmed.match(/^spotify:playlist:([a-zA-Z0-9]{15,30})$/);
    if (uriMatch) return uriMatch[1];

    // URL format: https://open.spotify.com/playlist/XXXX
    const urlMatch = trimmed.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]{15,30})/);
    if (urlMatch) return urlMatch[1];

    // Raw ID format: 22 alphanumeric characters
    if (/^[a-zA-Z0-9]{22}$/.test(trimmed)) {
      return trimmed;
    }

    return null;
  }

  /**
   * Fetches playlist metadata and all tracks using an authorized access token.
   * Handles pagination (50 tracks per page) up to thousands of tracks.
   */
  public static async fetchPlaylistWithToken(
    playlistId: string,
    accessToken: string,
    signal?: AbortSignal
  ): Promise<RawImportPlaylist> {
    // 1. Fetch playlist metadata
    const metaRes = await fetch(
      `https://api.spotify.com/v1/playlists/${playlistId}?fields=name,images,tracks.total`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal,
      }
    );

    if (metaRes.status === 401) {
      throw new Error('Spotify authentication token has expired. Please re-authenticate.');
    }
    if (metaRes.status === 403) {
      throw new Error(
        'Spotify API developer mode restriction (403 Forbidden). Spotify prohibits third-party developer API access to private/restricted playlists without approved quota. Please use the Exportify CSV or Text Import option below.'
      );
    }
    if (!metaRes.ok) {
      throw new Error(`Failed to fetch playlist metadata: HTTP ${metaRes.status}`);
    }

    const meta = await metaRes.json();
    const playlistName = meta.name || 'Imported Spotify Playlist';
    const coverArt = Array.isArray(meta.images) && meta.images.length > 0 ? meta.images[0].url : '';
    const totalTracks = meta.tracks?.total || 0;

    // 2. Paginate items (up to 1000 items)
    const rawTracks: RawImportTrack[] = [];
    let nextUrl: string | null = `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=50&fields=items(track(id,name,artists(name),album(name),duration_ms,external_ids,explicit,is_local)),next`;
    let position = 0;

    while (nextUrl) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const pageRes: Response = await fetch(nextUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal,
      });

      if (!pageRes.ok) break;
      const pageData: any = await pageRes.json();
      const items = Array.isArray(pageData.items) ? pageData.items : [];

      for (const item of items) {
        const t = item.track;
        if (!t) continue; // Skip podcast episodes or deleted tracks

        const artists = Array.isArray(t.artists)
          ? t.artists.map((a: any) => a.name).filter(Boolean).join(', ')
          : 'Unknown Artist';

        rawTracks.push({
          originalPosition: position++,
          title: t.name || 'Untitled Track',
          artist: artists,
          album: t.album?.name || '',
          durationMs: t.duration_ms || 180000,
          isrc: t.external_ids?.isrc,
          spotifyId: t.id,
          isExplicit: Boolean(t.explicit),
        });
      }

      nextUrl = pageData.next;
    }

    return {
      name: playlistName,
      sourceUrl: `https://open.spotify.com/playlist/${playlistId}`,
      coverArt,
      tracks: rawTracks,
    };
  }

  /**
   * Fetches public playlist tracks via Spotify's public embed page
   * (does NOT require user authentication or developer API quota).
   */
  public static async fetchPublicPlaylistViaEmbed(
    playlistId: string,
    signal?: AbortSignal
  ): Promise<RawImportPlaylist> {
    const embedUrl = `https://open.spotify.com/embed/playlist/${playlistId}`;
    const res = await fetch(embedUrl, { signal });
    if (!res.ok) {
      throw new Error(`Failed to access Spotify playlist embed: HTTP ${res.status}`);
    }
    const html = await res.text();
    const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/);
    if (!match) {
      throw new Error('Could not parse public Spotify playlist metadata. Please connect Spotify or export as CSV.');
    }

    const nextData = JSON.parse(match[1]);
    const entity = nextData?.props?.pageProps?.entity;
    if (!entity) {
      throw new Error('Playlist data not found in Spotify embed response.');
    }

    const playlistName = entity.name || entity.title || 'Spotify Playlist';
    const coverArt = Array.isArray(entity.visualIdentity?.image) && entity.visualIdentity.image.length > 0
      ? entity.visualIdentity.image[0].url
      : '';

    const trackList = Array.isArray(entity.trackList) ? entity.trackList : [];
    const tracks: RawImportTrack[] = trackList.map((item: any, idx: number) => {
      const spotifyId = item.uri ? item.uri.replace('spotify:track:', '') : undefined;
      return {
        originalPosition: idx,
        title: item.title || 'Untitled Track',
        artist: item.subtitle || 'Unknown Artist',
        album: item.album || '',
        durationMs: typeof item.duration === 'number' ? item.duration : 180000,
        spotifyId,
        isExplicit: Boolean(item.isExplicit),
      };
    });

    return {
      name: playlistName,
      sourceUrl: `https://open.spotify.com/playlist/${playlistId}`,
      coverArt,
      tracks,
    };
  }

  /**
   * Fetches public playlist metadata via Spotify's oEmbed endpoint
   * (does not require OAuth token, but only provides playlist title & thumbnail).
   */
  public static async fetchPublicOembed(playlistId: string): Promise<{ name: string; coverArt: string } | null> {
    try {
      const url = `https://open.spotify.com/oembed?url=https://open.spotify.com/playlist/${playlistId}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      return {
        name: data.title || 'Spotify Playlist',
        coverArt: data.thumbnail_url || '',
      };
    } catch {
      return null;
    }
  }
}
