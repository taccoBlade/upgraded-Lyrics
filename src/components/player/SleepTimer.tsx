'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Moon, X } from 'lucide-react';
import { sleepFrame, startSleepTimer, type SleepChoice } from '@/lib/sleepTimer';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import styles from './PersistentPlaybackDock.module.css';

const options = [15, 30, 60, 'end'] as const;

function label(choice: SleepChoice) {
  return choice === 'end' ? 'End of track' : choice + 'm';
}

// Keep the timer alive when the HUD collapses. Use the wall clock for timed
// sessions and playback position for track-end sessions, including after seeks.
export function SleepController() {
  const timer = usePlayerStore(s => s.sleepTimer);
  const gain = usePlayerStore(s => s.sleepGain);
  useEffect(() => usePlayerStore.subscribe((s, prev) => {
    if (s.isPlaying && !prev.isPlaying && !s.sleepTimer && s.sleepGain === 0) {
      usePlayerStore.setState({ sleepGain: 1 });
    }
  }), []);

  useEffect(() => {
    if (!timer) return;
    let timeout: ReturnType<typeof setTimeout>;
    const tick = () => {
      clearTimeout(timeout);
      const state = usePlayerStore.getState();
      if (state.sleepTimer !== timer) return;
      const { gain, expired } = sleepFrame(timer, state);
      if (expired) {
        usePlayerStore.setState({ sleepGain: 0, sleepTimer: null, isPlaying: false, isBuffering: false });
        if (state.mode === 'spotify' && state.isPlaying) {
          void useSpotifyStore.getState().executePlaybackCommand('pause').then(ok => {
            if (!ok) void useSpotifyStore.getState().pollCurrentlyPlaying();
          });
        }
        return;
      }
      if (gain !== state.sleepGain) usePlayerStore.setState({ sleepGain: gain });
      timeout = setTimeout(tick, gain < 1 || timer.choice === 'end' ? 100 : 1000);
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [timer]);

  return <div style={{ opacity: 1 - gain }} aria-hidden="true" className={styles.sleepShade} />;
}

export function SleepButton() {
  const timer = usePlayerStore(s => s.sleepTimer);
  const [open, setOpen] = useState(false);
  const [countdown, setCountdown] = useState('');
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  useEffect(() => {
    if (!timer) { setCountdown(''); return; }
    const update = () => {
      const seconds = Math.ceil(sleepFrame(timer, usePlayerStore.getState()).remaining / 1000);
      setCountdown(Number.isFinite(seconds)
        ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
        : 'End of track');
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [timer]);

  function choose(choice?: SleepChoice) {
    usePlayerStore.setState({
      sleepTimer: choice ? startSleepTimer(choice, usePlayerStore.getState()) : null,
      sleepGain: 1,
    });
    setOpen(false);
    trigger.current?.focus();
  }

  const title = timer ? 'Sleep timer · ' + countdown : 'Sleep timer';
  return (
    <div ref={wrap} className={styles.sleepWrap}>
      <button type="button" ref={trigger} aria-label={title} title={title} aria-expanded={open}
        aria-haspopup="dialog" className={styles.moon} data-active={!!timer} onClick={() => setOpen(!open)}>
        <Moon size={16} strokeWidth={1.7} />
        {timer && <span>{countdown}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Sleep timer" className={styles.sleepPanel}>
          <div className="flex items-center justify-between">
            <strong className="text-sm font-medium">Sleep timer</strong>
            <button type="button" aria-label="Close sleep timer" className="p-1 text-neutral-400 hover:text-white"
              onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={15} /></button>
          </div>
          <p className="text-xs text-neutral-400 mb-4 mt-1">
            {timer ? countdown + ' remaining' : 'Fade out over the last 45 seconds.'}
          </p>
          <div className={styles.presets}>
            {options.map(option => (
              <button type="button" key={option} aria-pressed={timer?.choice === option} onClick={() => choose(option)}>
                {label(option)}
                {timer?.choice === option && <Check size={13} />}
              </button>
            ))}
          </div>
          {timer && <button type="button" className="w-full mt-3 py-2 text-xs text-neutral-300 hover:text-white"
            onClick={() => choose()}>Cancel timer</button>}
        </div>
      )}
    </div>
  );
}
