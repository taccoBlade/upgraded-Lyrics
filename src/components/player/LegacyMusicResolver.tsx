'use client';

import { useEffect } from 'react';
import { getMusicPage } from '@/lib/youtubeMusic';
import { queueManager, usePlayerStore } from '@/stores/usePlayerStore';

function clean(value: string) {
  return value.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function LegacyMusicResolver({ trackId, title, artist, retry }: {
  trackId: string; title: string; artist: string; retry: boolean;
}) {
  useEffect(() => {
    if (!retry) return;
    const controller = new AbortController();
    usePlayerStore.setState({ isBuffering: true, playbackError: null });
    void getMusicPage({ q: `${title} ${artist}` }, controller.signal).then(page => {
      const store = usePlayerStore.getState();
      if (controller.signal.aborted || store.currentTrack.id !== trackId) return;
      const wantedTitle = clean(title.replace(/\s*[([]?\s*(?:feat\.?|ft\.?).*$/i, ''));
      const wantedArtist = clean(artist.split(/[,;&]/)[0]);
      const match = page.tracks.find(track => clean(track.title) === wantedTitle && clean(track.artist).includes(wantedArtist))
        ?? page.tracks.find(track => clean(track.title).includes(wantedTitle) && clean(track.artist).includes(wantedArtist));
      if (!match) throw new Error('No matching recording was found in the music catalog.');
      const queue = store.queue.map(track => track.id === trackId ? match : track);
      queueManager.setQueue(queue, Math.max(0, store.queueIndex));
      store.playGatekeepTrack(match, store.playingPlaylistId ?? undefined);
    }).catch(error => {
      if (controller.signal.aborted || usePlayerStore.getState().currentTrack.id !== trackId) return;
      usePlayerStore.setState({ isPlaying: false, isBuffering: false,
        playbackError: error instanceof Error ? error.message : 'Could not find this recording. Press Retry.' });
    });
    return () => controller.abort();
  }, [trackId, title, artist, retry]);
  return null;
}
