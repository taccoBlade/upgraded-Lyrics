import { createRoot } from 'react-dom/client';
import { YouTubeMusicPlayer } from '@/components/player/YouTubeMusicPlayer';
import { MediaSessionSync } from '@/components/player/MediaSessionSync';
import { usePlayerStore as store } from '@/stores/usePlayerStore';

const messages: string[] = [];
Object.assign(window, {
  GatekeepAndroidPlayback: { postMessage: (message: string) => messages.push(message) },
  snapshot() {
    const state = store.getState();
    const audio = Array.from(document.querySelectorAll('audio')).find(el => el.src.includes('/api/music/stream'));
    return {
      id: state.currentTrack.id, playing: state.isPlaying, ms: state.currentTimeMs,
      time: audio?.currentTime ?? 0, paused: audio?.paused, src: audio?.src,
      native: JSON.parse(messages.at(-1) || '{}'),
    };
  },
});

function App() {
  const id = store(s => s.currentTrack.id);
  return <>
    <YouTubeMusicPlayer videoId={id.slice(8)} />
    <MediaSessionSync />
  </>;
}

const track = (index: number) => ({
  ...store.getState().currentTrack,
  id: 'ytmusic:Fixture000' + index,
  artist: 'Gatekeep test',
  title: 'Track ' + index + ' (Live)',
  durationMs: 120000,
  provider: 'demo' as const,
});

store.setState({ mode: 'demo', isFlowEnabled: false });
store.getState().playGatekeepTrack(track(1));
store.getState().addToQueue(track(2));
createRoot(document.getElementById('app')!).render(<App />);
