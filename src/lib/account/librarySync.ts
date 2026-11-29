import Dexie, { liveQuery } from 'dexie';
import { GatekeepDatabase, getLibraryDb } from '@/engine/library/db';
import type { Json } from './database.types';
import { accountClient } from './client';
import { useLibraryStore } from '@/stores/useLibraryStore';

const collections = [
  'tracks',
  'playlists',
  'playlistEntries',
  'favourites',
  'listeningHistory',
  'playbackSession',
  'preferences',
] as const;
type Collection = (typeof collections)[number];
export interface LibraryRecord {
  collection: Collection;
  id: string;
  data: Record<string, any>;
}
export type SyncStatus =
  | 'Loading'
  | 'Synced'
  | 'Offline changes stay on this device'
  | 'Conflicting edits'
  | 'Sync unavailable';
interface Cursor {
  revision: number;
  hash: string;
  operation?: string;
  pendingHash?: string;
}
const cursorKey = 'cloud:cursor';

function safeTrack(track: Record<string, any>) {
  const { id, title, artist, album, durationMs, palette, provider, updatedAt } = track;
  const out: Record<string, unknown> = {
    id,
    title,
    artist,
    album,
    durationMs,
    palette,
    provider,
    updatedAt,
  };
  const art = safeArt(track.albumArt);
  out.albumArt = art;
  if (typeof id === 'string' && /^monochrome:[a-zA-Z0-9_-]+$/.test(id))
    out.audioSrc = 'https://tracks.monochrome.st/track/' + id.slice(11);
  else if (typeof track.audioSrc === 'string' && /^\/demo\/[\w/-]+\.mp3$/.test(track.audioSrc))
    out.audioSrc = track.audioSrc;
  if (typeof track.spotifyUri === 'string' && /^spotify:track:[a-zA-Z0-9]{22}$/.test(track.spotifyUri))
    out.spotifyUri = track.spotifyUri;
  return out;
}
function safeArt(value: unknown) {
  if (typeof value !== 'string') return '';
  if (/^\/demo\/covers\/[\w.-]+$/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      /(^|\.)(tidal\.com|scdn\.co|mzstatic\.com|artistgrid\.cx|monochrome\.st)$/.test(url.hostname)
      ? url.origin + url.pathname
      : '';
  } catch {
    return '';
  }
}

async function records(db: GatekeepDatabase): Promise<LibraryRecord[]> {
  const groups = await Promise.all(
    collections.map(async (collection) => {
      const rows = await db.table(collection).toArray();
      return rows.flatMap((row) => {
        if (
          collection === 'preferences' &&
          !['visualizer', 'volume', 'themeOverrides', 'crossfadeSeconds'].includes(row.key)
        )
          return [];
        if (collection === 'playbackSession' && row.key !== 'resume') return [];
        let data = row;
        if (collection === 'tracks') data = safeTrack(row);
        if (collection === 'favourites' || collection === 'listeningHistory')
          data = { ...row, track: safeTrack(row.track) };
        if (collection === 'playlists')
          data = {
            ...row,
            coverArt: safeArt(row.coverArt),
            sourceUrl:
              typeof row.sourceUrl === 'string' &&
              /^https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]{22}$/.test(row.sourceUrl)
                ? row.sourceUrl
                : undefined,
          };
        if (collection === 'playbackSession')
          data = {
            key: 'resume',
            value: {
              track: row.value.track && safeTrack(row.value.track),
              position: row.value.position,
              queue: (row.value.queue || []).slice(0, 250).map(safeTrack),
            },
            updatedAt: row.updatedAt,
          };
        return [{ collection, id: String(row.id ?? row.trackId ?? row.key), data }];
      });
    }),
  );
  return groups
    .flat()
    .sort((a, b) => a.collection.localeCompare(b.collection) || a.id.localeCompare(b.id));
}
function serialize(value: unknown) {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}
async function hash(text: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    (v) => v.toString(16).padStart(2, '0'),
  ).join('');
}
function refreshLibrary() {
  const selected = useLibraryStore.getState().activePlaylist?.id;
  useLibraryStore.setState({ isInitialized: false });
  void useLibraryStore.getState().initLibrary();
  if (selected) void useLibraryStore.getState().loadPlaylistDetails(selected);
}

export function startLibrarySync(owner: string, report: (status: SyncStatus) => void) {
  const db = getLibraryDb();
  let stopped = false,
    busy = false,
    again = false;
  let timer: ReturnType<typeof setTimeout>;
  let resolution: 'device' | 'cloud' | undefined;
  const tables = collections.map((key) => db.table(key));
  function schedule() {
    if (!stopped) {
      clearTimeout(timer);
      timer = setTimeout(run, 650);
    }
  }
  async function run() {
    if (busy) {
      again = true;
      return;
    }
    if (stopped) return;
    busy = true;
    try {
      const local = await db.transaction('r', tables, () => records(db));
      const text = serialize(local),
        digest = await hash(text);
      const cursor: Cursor = (await db.preferences.get(cursorKey))?.value ?? {
        revision: 0,
        hash: await hash('[]'),
      };
      const rpc = accountClient();
      const { data, error } = await rpc.rpc('gk_read_library', {
        known_revision: cursor.revision,
        expected_owner: owner,
      });
      const remote = data as unknown as {
        revision: number;
        operation: string | null;
        records: LibraryRecord[] | null;
      } | null;
      if (error || !remote) throw new Error('Library unavailable');
      if (stopped) return;
      let version = Number(remote.revision);
      if (remote.records && remote.operation === cursor.operation && cursor.pendingHash) {
        cursor.hash = cursor.pendingHash;
        cursor.revision = version;
      } else if (remote.records) {
        if (digest !== cursor.hash && !resolution) {
          report('Conflicting edits');
          return;
        }
        if (resolution !== 'device') {
          const incoming: LibraryRecord[] = remote.records;
          await db.transaction('rw', tables, async () => {
            if (stopped || serialize(await records(db)) !== text) {
              again = true;
              return;
            }
            for (const collection of collections) {
              if (collection === 'preferences')
                await db.preferences
                  .where('key')
                  .anyOf('volume', 'visualizer', 'themeOverrides', 'crossfadeSeconds')
                  .delete();
              else await db.table(collection).clear();
              await db
                .table(collection)
                .bulkPut(incoming.filter((r) => r.collection === collection).map((r) => r.data));
            }
            const newHash = await Dexie.waitFor(hash(serialize(await records(db))));
            await db.preferences.put({ key: cursorKey, value: { revision: version, hash: newHash } });
          });
          resolution = undefined;
          if (!again && !stopped) {
            refreshLibrary();
            report('Synced');
          }
          return;
        }
      }
      resolution = undefined;
      if (
        digest !== cursor.hash ||
        (remote.records && !cursor.operation && version !== cursor.revision)
      ) {
        const op =
          cursor.pendingHash === digest && cursor.operation ? cursor.operation : crypto.randomUUID();
        await db.preferences.put({
          key: cursorKey,
          value: { ...cursor, operation: op, pendingHash: digest },
        });
        if (stopped) return;
        const result = await rpc.rpc('gk_commit_library', {
          expected_owner: owner,
          expected_revision: version,
          operation_id: op,
          records: local as unknown as Json,
        });
        if (result.error?.code === '40001') {
          if (!stopped) report('Conflicting edits');
          return;
        }
        if (result.error) throw new Error('Save failed');
        version = Number(result.data);
      }
      if (!stopped && (version !== cursor.revision || cursor.operation))
        await db.preferences.put({ key: cursorKey, value: { revision: version, hash: digest } });
      if (!stopped) report('Synced');
    } catch {
      if (!stopped)
        report(navigator.onLine ? 'Sync unavailable' : 'Offline changes stay on this device');
    } finally {
      busy = false;
      if (again) {
        again = false;
        schedule();
      }
    }
  }
  // Listen to content tables only. Sync cursor updates must not trigger another upload.
  const watch = liveQuery(() =>
    Promise.all(
      collections.map((c) =>
        c === 'preferences'
          ? db.preferences.where('key').anyOf('volume', 'visualizer', 'themeOverrides', 'crossfadeSeconds').toArray()
          : db.table(c).toArray(),
      ),
    ),
  ).subscribe(schedule);
  const active = () => {
    if (document.visibilityState === 'visible') schedule();
  };
  const interval = setInterval(active, 60000);
  window.addEventListener('online', schedule);
  window.addEventListener('focus', active);
  window.addEventListener('gatekeep:library-edited', schedule);
  schedule();
  return {
    retry: schedule,
    resolve(choice: 'cloud' | 'device') {
      resolution = choice;
      schedule();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      clearInterval(interval);
      watch.unsubscribe();
      window.removeEventListener('online', schedule);
      window.removeEventListener('focus', active);
      window.removeEventListener('gatekeep:library-edited', schedule);
    },
  };
}

export async function exportAccountData() {
  const db = getLibraryDb();
  const snapshot = await db.transaction('r', db.tables, () => records(db));
  if (db !== getLibraryDb()) throw new Error('Account changed. Export again.');
  const { data } = await accountClient().auth.getSession();
  const user = data.session?.user;
  if (!user || db !== getLibraryDb() || db.name !== 'gatekeep-account-' + user.id)
    throw new Error('Verify your account and retry.');
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: {
      id: user.id,
      name: user.user_metadata.full_name,
      email: user.email,
      createdAt: user.created_at,
    },
    records: snapshot,
  };
}

export async function mergeGuestLibrary() {
  const target = getLibraryDb();
  if (!target.name.startsWith('gatekeep-account-')) throw new Error('Sign in first.');
  const guest = new GatekeepDatabase();
  try {
    const lists = await guest.transaction('r', guest.tables, () => records(guest));
    let added = 0;
    await target.transaction('rw', target.tables, async () => {
      for (const row of lists) {
        if (row.collection === 'playbackSession' || row.collection === 'preferences') continue;
        const table = target.table(row.collection);
        if (await table.get(row.id)) continue;
        await table.add(row.data);
        added++;
      }
      const old = await target.listeningHistory.orderBy('playedAt').reverse().offset(100).primaryKeys();
      await target.listeningHistory.bulkDelete(old);
    });
    if (target === getLibraryDb()) refreshLibrary();
    return added;
  } finally {
    guest.close();
  }
}
