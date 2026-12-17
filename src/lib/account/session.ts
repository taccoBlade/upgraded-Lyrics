'use client';
import Dexie from 'dexie';
import { youtubeVideoId } from '@/lib/youtubeMusic';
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
import { startClientTelemetry } from './clientTelemetry';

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
  let accessToken: string | null = null;
  let stopCheckpoint = () => {};
  const { data } = accountClient().auth.onAuthStateChange((event, session) => {
    accessToken = session?.access_token ?? null;
    const id = session?.user.id ?? null;
    if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && id && accessToken) {
      try {
        if (sessionStorage.getItem('gatekeep.notified-login') !== id) {
          sessionStorage.setItem('gatekeep.notified-login', id);
          void fetch('/api/account/activity', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'login', token: accessToken }),
          }).catch(() => {});
        }
      } catch {
        // Ignore storage restrictions
      }
    }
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
        stopPreferences = observePreferences(getLibraryDb()),
        stopSessionTimer = observeSessionTime(() => accessToken),
        stopTelemetry = startClientTelemetry(() => accessToken);
      stopCheckpoint = () => {
        stopPlayback();
        stopPreferences();
        stopSessionTimer();
        stopTelemetry();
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
      void db.preferences.put({ key: 'deviceVolume', value: s.volume }).catch(() => {});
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
  if (!saved?.value.track || (!saved.value.track.audioSrc && !youtubeVideoId(saved.value.track.id)) || db !== getLibraryDb())
    throw new Error('No resumable recording has been saved yet.');
  const { track, queue, position } = saved.value;
  const s = usePlayerStore.getState();
  s.clearQueue();
  for (const item of queue) if (item.audioSrc || youtubeVideoId(item.id)) s.addToQueue(item);
  s.playGatekeepTrack(track);
  s.seekTo(Math.min(track.durationMs, Math.max(0, Number(position) || 0)));
}

function observeSessionTime(getToken: () => string | null) {
  let startedAt: number | null = document.visibilityState === 'visible' ? Date.now() : null;
  function flush() {
    if (startedAt === null) return;
    const durationSec = Math.round((Date.now() - startedAt) / 1000);
    startedAt = null;
    const token = getToken();
    if (durationSec < 5 || !token) return;
    const payload = JSON.stringify({ type: 'session', token, durationSec });
    const sent =
      typeof navigator !== 'undefined' &&
      typeof navigator.sendBeacon === 'function' &&
      navigator.sendBeacon('/api/account/activity', new Blob([payload], { type: 'application/json' }));
    if (!sent) {
      void fetch('/api/account/activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  }
  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      if (startedAt === null) startedAt = Date.now();
    } else {
      flush();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', flush);
  return () => {
    flush();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', flush);
  };
}
