import { AtlasTheme } from '@/owner/worlds/AtlasTheme';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { SessionProvider } from 'next-auth/react';
import { EngineOrchestrator } from '@/engine/runtime/EngineOrchestrator';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import { ThemeTransitionOrchestrator } from '@/components/visualizer/ThemeTransitionOrchestrator';
import { KineticLyrics } from '@/components/visualizer/KineticLyrics';
import { ThemeBackgroundCover } from '@/components/visualizer/ThemeBackgroundCover';
import { ThemeTypographySync } from '@/components/visualizer/ThemeTypographySync';
import { HookPill, treatmentStyle, type Treatment } from '@/components/owner/CinemaHook';

type Track = {
  id: string; title: string; artist: string; album: string; albumArt: string; durationMs: number;
  lyrics: { timeMs: number; text: string }[];
};

// Isolated renderer. No transport components, remote audio, or queue.
const root = createRoot(document.getElementById('root')!);
const hook = createRoot(document.getElementById('hook')!);
const engine = EngineOrchestrator.getInstance();
let raf = 0;
const player = usePlayerStore.getState;
const stage = {
  load(track: Track, mode: VisualizerMode | 'atlas', startMs: number) {
    cancelAnimationFrame(raf);
    const { lyrics, ...metadata } = track;
    usePlayerStore.setState({
      currentTrack: { ...metadata, palette: ['#0A0B10', '#1B1C21', '#F3EDE3', '#FF1683'] },
      lyrics, lyricsStatus: 'loaded', currentTimeMs: -1, durationMs: track.durationMs,
      isPlaying: true, isBuffering: false, isHudVisible: false, syncOffsetMs: 0, visualizerMode: mode === 'atlas' ? 'void' : mode,
    });
    engine.syncCore.loadLyrics(lyrics, track.durationMs);
    player().setCurrentTimeMs(startMs);
    flushSync(() => {
      hook.render(null);
      root.render(<SessionProvider session={null} refetchOnWindowFocus={false}>
        <ThemeTransitionOrchestrator>
          <ThemeTypographySync />
          <main className="relative min-h-screen w-full overflow-hidden bg-[#050608] text-white">
            <ThemeBackgroundCover />
            <section id="lyrics-viewport" className="fixed inset-0 z-10 flex items-center justify-center">
              {mode === 'atlas' ? <AtlasTheme lyrics={lyrics} /> : <KineticLyrics mode={mode} />}
            </section>
          </main>
        </ThemeTransitionOrchestrator>
      </SessionProvider>);
    });
  },
  start(startMs: number, text: string, treatment: Treatment) {
    const start = performance.now();
    if (text) flushSync(() => hook.render(<HookPill live text={text} look={treatmentStyle(treatment)} />));
    const frame = () => {
      player().setCurrentTimeMs(startMs + performance.now() - start);
      raf = requestAnimationFrame(frame);
    };
    frame();
  },
};
engine.startLoop();
Object.assign(window, { batchStage: stage });
