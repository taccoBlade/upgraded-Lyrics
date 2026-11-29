'use client';
import { useEffect } from 'react';
import { AudioController } from '@/components/player/AudioController';
import { usePlayerStore as store } from '@/stores/usePlayerStore';
import { getSharedSoundCore } from '@/engine/sound';
import { ThemeTransitionOrchestrator } from '@/components/visualizer/ThemeTransitionOrchestrator';
import DockThumbnailCover from '@/components/player/DockThumbnailCover';
export default function Page() {
  useEffect(() => {
    const lyrics = Array.from({ length: 28 }, (_, i) => ({
      timeMs: i * 1000,
      text: 'Marker ' + i,
    }));
    const track = (i) => ({
      id: 'ref' + i,
      title: '',
      album: 'ref' + i,
      artist: 'Reference',
      provider: 'demo',
      durationMs: 28000,
      audioSrc: '/reference.wav?t=' + i,
      albumArt: '/demo/covers/' + (i % 2 ? 'solaris' : 'neo-tokyo') + '.svg',
      palette: ['#111111', '#222222', '#333333', '#444444'],
    });
    const st = () => store.getState(),
      core = getSharedSoundCore();
    window.setup = () => {
      st().clearQueue();
      st().setSyncOffsetMs(0);
      st().playGatekeepTrack(track(0));
      for (let i = 1; i < 35; i++) st().addToQueue(track(i));
    };
    window.stats = () => ({
      id: st().currentTrack.id,
      idx: st().queueIndex,
      pos: st().currentTimeMs,
      source: core.getActiveElement()?.currentSrc,
      paused: core.getActiveElement()?.paused,
      clock: core.getActiveElement()?.currentTime,
      mix: !!st().crossfadeArtwork,
      fade: st().crossfadeOwner,
      both: [...document.querySelectorAll('audio')].filter((a) => !a.paused)
        .length,
      lyric: st().activeLineIndex,
      theme: st().visualizerMode,
      art: document.querySelector('img')?.getAttribute('src'),
    });
    window.jump = (seconds) => {
      store.setState({ crossfadeSeconds: seconds });
      st().seekTo((28 - (seconds || 1) - 0.75) * 1000);
    };
    window.errorsMs = [];
    window.events = [];
    window.controls = st;
    const unsub = store.subscribe((s, prev) => {
      if (s.currentTrack.id !== prev.currentTrack.id) {
        window.events.push([
          s.currentTrack.id,
          s.currentTimeMs,
          s.crossfadeOwner,
        ]);
        s.setLyrics(lyrics);
      }
      if (
        s.activeLineIndex === prev.activeLineIndex + 1 &&
        s.lyrics === prev.lyrics &&
        !s.seekTarget &&
        s.activeLineIndex > 0 &&
        core.getActiveElement() &&
        s.currentTimeMs - prev.currentTimeMs < 250
      )
        window.errorsMs.push(
          Math.abs(
            core.getActiveElement().currentTime * 1000 -
              s.activeLineIndex * 1000,
          ),
        );
    });
    return unsub;
  }, []);
  return (
    <>
      <AudioController />
      <ThemeTransitionOrchestrator>
        <DockThumbnailCover />
      </ThemeTransitionOrchestrator>
      <button onClick={() => window.setup()}>Start</button>
    </>
  );
}
