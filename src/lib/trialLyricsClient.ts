'use client';

import { create } from 'zustand';
import { useIdentity } from '@/lib/account/session';
import { hasMusicAccess } from '@/lib/account/musicTrial';
import { musicRequestHeaders } from '@/lib/account/client';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { youtubeVideoId } from './youtubeMusic';
import type { LyricChoice } from './lrclib';

export const useTrialLyrics = create<{ key: string; choice: LyricChoice | null }>(() => ({
  key: '', choice: null,
}));

export async function fetchTrialLyrics(title: string, artist: string, duration?: number, signal?: AbortSignal): Promise<LyricChoice | null> {
  const owner = useIdentity.getState().user;
  const track = usePlayerStore.getState().currentTrack;
  if (!hasMusicAccess(owner) || !track.id || track.title !== title || track.artist !== artist) return null;
  const current = useTrialLyrics.getState();
  if (current.key === track.id && current.choice) return current.choice;
  useTrialLyrics.setState({ key: track.id, choice: null });
  const params = new URLSearchParams({ title, artist, album: track.album || '' });
  if (duration) params.set('duration', String(Math.round(duration)));
  const videoId = youtubeVideoId(track.id);
  if (videoId) params.set('videoId', videoId);
  try {
    const res = await fetch('/api/lyrics/sources?' + params, {
      signal, headers: await musicRequestHeaders(), cache: 'no-store',
    });
    if (!res.ok) return null;
    const { choices }: { choices: LyricChoice[] } = await res.json();
    if (!choices.length || signal?.aborted || usePlayerStore.getState().currentTrack.id !== track.id
      || owner?.id !== useIdentity.getState().user?.id) return null;
    useTrialLyrics.setState({ key: track.id, choice: choices[0] });
    return choices[0];
  } catch {
    return null;
  }
}
