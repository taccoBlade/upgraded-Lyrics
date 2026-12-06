'use client';
import { useEffect, useRef, useState } from 'react';
import { usePlayerStore, EMPTY_TRACK } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import styles from '@/components/modals/Profile.module.css';

type Choice = 'import' | 'lyrics';

export function openSpotifyExperience(choice: Choice) {
  const player = usePlayerStore.getState();
  if (choice === 'import') {
    if (!player.isHudVisible) player.toggleHud();
    player.setIsSearchDrawerOpen(true);
    window.dispatchEvent(new Event('gatekeep:open-migrate'));
    return;
  }
  if (player.mode !== 'spotify') {
    player.setIsPlaying(false);
    usePlayerStore.setState({ currentTrack: EMPTY_TRACK, currentTimeMs: 0, durationMs: 0, activeLineIndex: -1, isBuffering: false });
    player.setLyrics([]);
    player.setMode('spotify');
  }
  const spotify = useSpotifyStore.getState();
  if (!spotify.isPolling) spotify.startPolling();
  if (!usePlayerStore.getState().isPlaying) spotify.openNoDeviceModal();
}

export function SpotifyWelcome({ owner }: { owner: string }) {
  const connected = useSpotifyStore(s => s.isAuthenticated);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const key = 'gatekeep.spotify-welcome.' + owner;
  useEffect(() => {
    if (new URLSearchParams(location.search).get('spotify') === 'connected') {
      if (!connected) return;
      const choice = sessionStorage.getItem(key + '.choice');
      sessionStorage.removeItem(key + '.choice');
      const url = new URL(location.href);
      url.searchParams.delete('spotify');
      history.replaceState(history.state, '', url);
      localStorage.setItem(key, 'seen');
      if (choice === 'import' || choice === 'lyrics') openSpotifyExperience(choice);
      return;
    }
    // Spotify is an optional integration (managed in Profile -> Connections), never interrupt startup or native music.
  }, [key, connected]);
  useEffect(() => {
    if (!open) return;
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, [open]);
  function dismiss() {
    localStorage.setItem(key, 'seen');
    setOpen(false);
  }
  function choose(choice: Choice) {
    setOpen(false);
    if (connected) {
      dismiss();
      openSpotifyExperience(choice);
    } else {
      sessionStorage.setItem(key + '.choice', choice);
      useSpotifyStore.getState().openSetupModal();
    }
  }
  return open && <dialog ref={dialog} className={styles.dialog} aria-labelledby="spotify-choice-title"
    onCancel={dismiss} onKeyDown={e => e.stopPropagation()}>
    <div className={styles.mast}>GATEKEEP.</div>
    <h1 id="spotify-choice-title">{connected ? 'Your Spotify connection' : 'Connect Spotify for a better experience'}</h1>
    <p>Import your playlists into your library, or set up Spotify to visualize live lyrics here.</p>
    <button className={styles.primary} onClick={() => choose('import')}>Import a Spotify playlist</button>
    <button className={styles.row} onClick={() => choose('lyrics')}>Setup Spotify to visualize lyrics</button>
    <button className={styles.row} onClick={dismiss}>Maybe later</button>
  </dialog>;
}
