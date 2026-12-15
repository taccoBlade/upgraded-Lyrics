import { linkedTheme } from '@/lib/remix';
import { liveQuery } from 'dexie';
import { getLibraryDb, type GatekeepDatabase } from '@/engine/library/db';
import { usePlayerStore, ALL_THEME_MODES, type VisualizerMode } from '@/stores/usePlayerStore';

export async function saveTheme(scope: 'song' | 'playlist' | 'global', theme: string) {
  if (theme && !ALL_THEME_MODES.includes(theme as VisualizerMode))
    throw new Error('Unknown visualizer.');
  const db = getLibraryDb(),
    s = usePlayerStore.getState();
  const id = scope === 'song' ? s.currentTrack.id : s.playingPlaylistId;
  if (scope !== 'global' && !id) throw new Error('Start a recording in that scope first.');
  await db.transaction('rw', db.preferences, async () => {
    if (scope === 'global') {
      await db.preferences.put({ key: 'visualizer', value: theme });
      return;
    }
    const value = { ...(await db.preferences.get('themeOverrides'))?.value };
    const key = scope + '/' + id;
    if (theme) value[key] = theme;
    else delete value[key];
    await db.preferences.put({ key: 'themeOverrides', value });
  });
}
export function observePreferences(db: GatekeepDatabase) {
  let global: VisualizerMode = 'constellation',
    overrides: Record<string, VisualizerMode> = {},
    applying = false,
    ready = false;
  function apply() {
    const s = usePlayerStore.getState();
    if (s.auditionOriginMode !== null || s.visualizerMode === linkedTheme()) return;
    const mode =
        overrides['song/' + s.currentTrack.id] ||
        (s.playingPlaylistId && overrides['playlist/' + s.playingPlaylistId]) ||
        global;
    if (ALL_THEME_MODES.includes(mode) && s.visualizerMode !== mode) {
      applying = true;
      s.setVisualizerMode(mode);
      applying = false;
    }
  }
  // Restore once. Cloud sync and other devices must never change live output gain.
  const initialVolume = usePlayerStore.getState().volume;
  void db.preferences.bulkGet(['deviceVolume', 'volume']).then(([local, legacy]) => {
    if (db !== getLibraryDb() || usePlayerStore.getState().volume !== initialVolume) return;
    const value = local?.value ?? legacy?.value;
    if (typeof value === 'number' && Number.isFinite(value)) usePlayerStore.getState().setVolume(value);
  }).catch(() => {});
  const watcher = liveQuery(() =>
    db.preferences.bulkGet(['visualizer', 'themeOverrides']),
  ).subscribe(([v, o]) => {
    if (db !== getLibraryDb()) return;
    global = ALL_THEME_MODES.includes(v?.value) ? v!.value : 'constellation';
    overrides = o?.value || {};
    ready = true;
    apply();
  });
  const unsub = usePlayerStore.subscribe((s, prev) => {
    if (!ready || applying || s.auditionOriginMode !== null) return;
    if (s.currentTrack.id !== prev.currentTrack.id || s.playingPlaylistId !== prev.playingPlaylistId) {
      apply();
      return;
    }
    const auditionCommitted =
      prev.auditionOriginMode !== null &&
      s.auditionOriginMode === null &&
      s.visualizerMode !== prev.auditionOriginMode;
    if (s.visualizerMode !== prev.visualizerMode || auditionCommitted) {
      if (s.visualizerMode === linkedTheme()) return;
      const scope = overrides['song/' + s.currentTrack.id]
        ? 'song'
        : s.playingPlaylistId && overrides['playlist/' + s.playingPlaylistId]
          ? 'playlist'
          : 'global';
      void saveTheme(scope, s.visualizerMode).catch(() => {});
    }
  });
  return () => {
    watcher.unsubscribe();
    unsub();
  };
}
