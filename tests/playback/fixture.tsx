import { createRoot } from 'react-dom/client';
import { YouTubeMusicPlayer } from '@/components/player/YouTubeMusicPlayer';
import { MediaSessionSync } from '@/components/player/MediaSessionSync';
import { usePlayerStore as store } from '@/stores/usePlayerStore';
import { getSharedSoundCore } from '@/engine/sound';

const messages: string[] = [];
const core = getSharedSoundCore();
const mixDeck = core.setDeckDjState.bind(core);
const effects = { echo: 0, highpass: 0, bassCut: 0 };
core.setDeckDjState = (slot, frame) => {
  effects.echo = Math.max(effects.echo, frame.echoSend ?? 0);
  effects.highpass = Math.max(effects.highpass, frame.highpassHz ?? 0);
  effects.bassCut = Math.min(effects.bassCut, frame.bassGainDb ?? 0);
  mixDeck(slot, frame);
};
Object.assign(window, {
  GatekeepAndroidPlayback: { postMessage: (message: string) => messages.push(message) },
  setLastLine(timeMs: number) {
    store.getState().setLyrics([{ timeMs, text: 'Last sung phrase' }], 'loaded');
  },
  signalPeak() {
    const meter = core.getAnalyserNode();
    if (!meter) return 0;
    const samples = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(samples);
    return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
  },
  snapshot() {
    const state = store.getState();
    const streams = Array.from(document.querySelectorAll('audio')).filter(el => el.src.includes('/api/music/stream'));
    const audio = streams.find(el => el.src.includes(state.currentTrack.id.slice(8)));
    return {
      effects, duration: audio?.duration, mix: state.flowLiveTelemetry.status,
      strategy: state.flowLiveTelemetry.plan?.strategy,
      cueIn: state.flowLiveTelemetry.plan?.cueInMs,
      cueOut: state.flowLiveTelemetry.plan?.cueOutMs,
      frame: state.flowLiveTelemetry.frame, progress: state.flowLiveTelemetry.progress,
      activeStreams: streams.filter(el => !el.paused && el.currentTime > 0).length,
      transition: state.lastTransitionKind,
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

// Use the same local audio bytes under different metadata. No test sets a DJ preset.
const genre = new URLSearchParams(location.search).get('genre') || 'rap';
const track = (index: number) => ({
  ...store.getState().currentTrack,
  id: 'ytmusic:Fixture000' + index,
  artist: 'Gatekeep test',
  title: 'Track ' + index + ' (Live)',
  flowAnalysis: {
    genre,
    bpm: genre === 'synthpop' ? (index === 1 ? 110 : 128) : 120,
    musicalKey: genre === 'synthpop' ? (index === 1 ? '8A' : '3B') : '8A',
    energy: genre === 'acoustic' ? 0.34 : genre === 'house' && index === 1 ? 0.5 : 0.82,
  },
  durationMs: 120000,
  provider: 'demo' as const,
});

store.setState({ mode: 'demo', djMixEnabled: true });
store.getState().playGatekeepTrack(track(1));
store.getState().addToQueue(track(2));
createRoot(document.getElementById('app')!).render(<App />);
