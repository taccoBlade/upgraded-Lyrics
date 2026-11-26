'use client';
import Dexie from 'dexie';
import { restoreRedirectPlayback } from './redirectPlayback';
import { observePreferences } from './themes';
import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { accountClient, accountsEnabled } from './client';
import { startLibrarySync, type SyncStatus } from './librarySync';
import { selectLibraryOwner, getLibraryDb } from '@/engine/library/db';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { mapCurrentTrackToGatekeepTrack } from '@/engine/adapters';

export const useIdentity = create<{ user: User | null; status: SyncStatus; ready: boolean }>(() => ({
  user: null,
  status: 'Loading',
  ready: !accountsEnabled,
}));
let sync: ReturnType<typeof startLibrarySync> | undefined;
export const retrySync = () => sync?.retry();
export const resolveSync = (choice: 'device' | 'cloud') => sync?.resolve(choice);

export function listenForAccount() {
  if (!accountsEnabled) return () => {};
  let owner: string | null | undefined;
  let stopCheckpoint = () => {};
  const { data } = accountClient().auth.onAuthStateChange((_event, session) => {
    const id = session?.user.id ?? null;
    if (id === owner) return;
    const old = owner ?? localStorage.getItem('gatekeep.last-account');
    owner = id;
    sync?.stop();
    sync = undefined;
    stopCheckpoint();
    useLibraryStore.getState().cancelImport();
    selectLibraryOwner(id);
    useLibraryStore.setState({
      playlists: [],
      activePlaylist: null,
      favourites: [],
      history: [],
      matchedImport: null,
      importProgress: null,
      error: null,
      isInitialized: false,
    });
    if (id) localStorage.setItem('gatekeep.last-account', id);
    else localStorage.removeItem('gatekeep.last-account');
    if (old && old !== id) {
      const player = usePlayerStore.getState();
      player.clearQueue();
      usePlayerStore.setState({
        isPlaying: false,
        playingPlaylistId: null,
        currentTrack: usePlayerStore.getInitialState().currentTrack,
        lyrics: usePlayerStore.getInitialState().lyrics,
        currentTimeMs: 0,
        activeLineIndex: -1,
        seekTarget: null,
      });
      if (/^[a-f0-9-]{36}$/i.test(old)) void Dexie.delete('gatekeep-account-' + old).catch(() => {});
    }
    useIdentity.setState({ user: session?.user ?? null, status: 'Loading', ready: true });
    void useLibraryStore.getState().initLibrary();
    if (id) {
      restoreRedirectPlayback(id);
      sync = startLibrarySync(id, (status) => {
        if (id === owner) useIdentity.setState({ status });
      });
      const stopPlayback = observePlayback(id),
        stopPreferences = observePreferences(getLibraryDb());
      stopCheckpoint = () => {
        stopPlayback();
        stopPreferences();
      };
    }
  });
  return () => {
    data.subscription.unsubscribe();
    stopCheckpoint();
    sync?.stop();
    sync = undefined;
  };
}

function observePlayback(owner: string) {
  const db = getLibraryDb();
  let dirty = false,
    started = false;
  function checkpoint() {
    if (!dirty || useIdentity.getState().user?.id !== owner) return;
    dirty = false;
    const s = usePlayerStore.getState();
    if (s.mode !== 'demo') return;
    const track =
      s.queue.find((t) => t.id === s.currentTrack.id) ?? mapCurrentTrackToGatekeepTrack(s.currentTrack);
    void db.playbackSession
      .put({
        key: 'resume',
        value: { track, queue: s.queue.slice(0, 250), position: s.currentTimeMs },
        updatedAt: Date.now(),
      })
      .catch(() => {});
  }
  const unsub = usePlayerStore.subscribe((s, prev) => {
    if (s.volume !== prev.volume)
      void db.preferences.put({ key: 'volume', value: s.volume }).catch(() => {});
    if (
      s.queue !== prev.queue ||
      s.currentTrack.id !== prev.currentTrack.id ||
      s.isPlaying !== prev.isPlaying
    )
      started = true;
    if (
      started &&
      (s.queue !== prev.queue ||
        s.isPlaying !== prev.isPlaying ||
        s.currentTimeMs !== prev.currentTimeMs)
    )
      dirty = true;
    if (s.isPlaying !== prev.isPlaying && !s.isPlaying) checkpoint();
  });
  const timer = setInterval(checkpoint, 30000);
  const hidden = () => {
    if (document.visibilityState === 'hidden') checkpoint();
  };
  document.addEventListener('visibilitychange', hidden);
  return () => {
    unsub();
    clearInterval(timer);
    document.removeEventListener('visibilitychange', hidden);
  };
}
export async function resumeLibrarySession() {
  const db = getLibraryDb(),
    saved = await db.playbackSession.get('resume');
  if (!saved?.value.track?.audioSrc || db !== getLibraryDb())
    throw new Error('No resumable recording has been saved yet.');
  const { track, queue, position } = saved.value;
  const s = usePlayerStore.getState();
  s.clearQueue();
  for (const item of queue) if (item.audioSrc) s.addToQueue(item);
  s.playGatekeepTrack(track);
  s.seekTo(Math.min(track.durationMs, Math.max(0, Number(position) || 0)));
}
