import { youtubeVideoId } from '@/lib/youtubeMusic';
import { usePlayerStore, ALL_THEME_MODES } from '@/stores/usePlayerStore';
import { mapCurrentTrackToGatekeepTrack } from '@/engine/adapters';

const key = 'gatekeep.oauth-playback';
export function captureRedirectPlayback() {
  const s = usePlayerStore.getState();
  if (s.mode !== 'demo' || !s.currentTrack.id) return;
  const track =
    s.queue.find((t) => t.id === s.currentTrack.id) || mapCurrentTrackToGatekeepTrack(s.currentTrack);
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        at: Date.now(),
        owner: localStorage.getItem('gatekeep.last-account'),
        track,
        queue: s.queue.slice(0, 250),
        position: s.currentTimeMs,
        playing: s.isPlaying,
        theme: s.visualizerMode,
      }),
    );
  } catch {}
}
export function restoreRedirectPlayback(owner: string) {
  try {
    const data = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!data) return;
    const saved = JSON.parse(data);
    if (
      !Number.isFinite(saved.at) ||
      Date.now() - saved.at > 600000 ||
      (saved.owner && saved.owner !== owner) ||
      (!saved.track?.audioSrc && !youtubeVideoId(saved.track?.id)) ||
      !Array.isArray(saved.queue)
    )
      return;
    const s = usePlayerStore.getState();
    s.clearQueue();
    saved.queue.slice(0, 250).forEach(s.addToQueue);
    s.playGatekeepTrack(saved.track);
    s.setIsPlaying(saved.playing === true);
    s.seekTo(Number(saved.position) || 0);
    if (ALL_THEME_MODES.includes(saved.theme)) s.setVisualizerMode(saved.theme);
  } catch {
    /* A stale browser checkpoint is safe to discard. */
  }
}
