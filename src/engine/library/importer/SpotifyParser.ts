import type { RawImportPlaylist, RawImportTrack } from '../types';

const api = 'https://api.spotify.com/v1/playlists/';
const idPattern = /^[a-zA-Z0-9]{22}$/;

export class SpotifyParser {
  static extractPlaylistId(input: string): string | null {
    const value = typeof input === 'string' ? input.trim() : '';
    if (idPattern.test(value)) return value;
    if (value.startsWith('spotify:playlist:')) {
      const id = value.slice('spotify:playlist:'.length);
      return idPattern.test(id) ? id : null;
    }
    try {
      const url = new URL(value);
      if (url.origin !== 'https://open.spotify.com' || url.username || url.password) return null;
      return url.pathname.match(/^\/(?:intl-[\w-]+\/)?playlist\/([a-zA-Z0-9]{22})\/?$/)?.[1] || null;
    } catch {
      return null;
    }
  }

  static async fetchPlaylistWithToken(
    id: string,
    token: string,
    signal?: AbortSignal,
  ): Promise<RawImportPlaylist> {
    if (!idPattern.test(id)) throw new Error('Invalid Spotify playlist ID.');
    async function read(suffix: string) {
      const timeout = AbortSignal.timeout(20000);
      const res = await fetch(api + id + suffix, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
        cache: 'no-store',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (res.status === 401) throw new Error('Reconnect Spotify and retry the import.');
      if (res.status === 403)
        throw new Error(
          'Spotify denied access. Connect the owner or a collaborator, or upload your playlist export.',
        );
      if (res.status === 429)
        throw new Error(
          `Spotify is busy. Retry in ${Number(res.headers.get('Retry-After')) || 60} seconds.`,
        );
      if (!res.ok)
        throw new Error(
          `Spotify could not load the full playlist (HTTP ${res.status}). Retry or upload an export.`,
        );
      return res.json();
    }
    const meta = await read('?fields=name,images,snapshot_id');
    const tracks: RawImportTrack[] = [];
    let offset = 0;
    while (true) {
      const page = await read(`/items?limit=50&offset=${offset}`);
      if (!Array.isArray(page.items))
        throw new Error('Spotify returned an incomplete playlist. Retry the import.');
      for (const entry of page.items) {
        const originalPosition = offset++;
        const t = entry?.item ?? entry?.track;
        if (!t?.name || (t.type && t.type !== 'track')) continue;
        tracks.push({
          originalPosition,
          title: t.name,
          artist: (t.artists || []).map((a: { name: string }) => a.name).join(', '),
          album: t.album?.name,
          durationMs: t.duration_ms,
          spotifyId: t.id,
          isrc: t.external_ids?.isrc,
          isExplicit: t.explicit,
        });
      }
      if (!page.next) {
        if (typeof page.total === 'number' && offset !== page.total)
          throw new Error('Spotify returned a partial playlist. Retry the import.');
        break;
      }
      if (!page.items.length || offset >= 10000)
        throw new Error('Spotify pagination was incomplete. Import an account-data export.');
    }
    if (
      offset > 50 &&
      meta.snapshot_id &&
      (await read('?fields=snapshot_id')).snapshot_id !== meta.snapshot_id
    ) {
      throw new Error('The playlist changed during import. Retry to preserve its order.');
    }
    return {
      name: meta.name || 'Spotify playlist',
      sourceUrl: 'https://open.spotify.com/playlist/' + id,
      coverArt: meta.images?.[0]?.url || '',
      tracks,
    };
  }
}
