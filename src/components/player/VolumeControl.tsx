'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, MonitorSpeaker, Pause, Play, SkipBack, SkipForward, Smartphone, Volume1, Volume2, VolumeX, X } from 'lucide-react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { portableTrack } from '@/lib/devicePlayback';
import { useDevices } from './DevicePlayback';
import styles from './VolumeControl.module.css';

export function VolumeControl({ idle = false }: { idle?: boolean }) {
  const [open, setOpen] = useState(false);
  const [selected, select] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const { peers, status, command, message } = useDevices();
  const local = usePlayerStore(s => s.volume);
  const muted = usePlayerStore(s => s.isMuted);
  const current = usePlayerStore(s => s.currentTrack);
  const mode = usePlayerStore(s => s.mode);
  const remote = peers.find(d => d.id === selected);
  const volume = remote ? remote.volume : local;
  const silent = remote ? remote.muted : muted;
  const level = silent ? 0 : volume;
  const [seek, setSeek] = useState<number | null>(null);
  const seekTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [drag, setDrag] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shown = drag ?? level;
  const percent = Math.round(shown * 100);
  const Icon = shown === 0 ? VolumeX : shown < 0.5 ? Volume1 : Volume2;
  const canSend = mode === 'demo' && !!portableTrack(current);

  useEffect(() => {
    if (!remote && selected) select('');
  }, [remote, selected]);

  useEffect(() => {
    setDrag(null);
    setSeek(null);
    return () => { clearTimeout(timer.current); clearTimeout(seekTimer.current); };
  }, [selected]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  function change(value: number) {
    if (!remote) {
      usePlayerStore.getState().setVolume(value);
      return;
    }
    setDrag(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      command(remote.id, 'volume', value);
      timer.current = setTimeout(() => setDrag(null), 900);
    }, 90);
  }

  function scrub(value: number) {
    if (!remote) return;
    setSeek(value);
    clearTimeout(seekTimer.current);
    seekTimer.current = setTimeout(() => {
      command(remote.id, 'seek', value);
      seekTimer.current = setTimeout(() => setSeek(null), 900);
    }, 160);
  }

  function mute() {
    clearTimeout(timer.current);
    setDrag(null);
    if (volume === 0) { change(0.5); return; }
    if (remote) command(remote.id, silent ? 'unmute' : 'mute');
    else usePlayerStore.getState().toggleMute();
  }

  return (
    <div className={styles.wrap} ref={wrap} data-testid="volume-control-container">
      <button type="button" ref={trigger} aria-label="Volume and playback devices" title="Volume and playback devices"
        className={styles.trigger} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        {idle || remote ? <MonitorSpeaker size={18} /> : <Icon size={18} />}
        {peers.length > 0 && <i />}
      </button>
      {open && (
        <section role="dialog" aria-label="Audio output" className={styles.panel} data-idle={idle}>
          <header>
            <strong>Audio output</strong>
            <button type="button" aria-label="Close audio output" onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={16} /></button>
          </header>
          <div className={styles.targets}>
            <button type="button" aria-pressed={!remote} onClick={() => select('')}>
              <MonitorSpeaker size={17} /><span>This device<small>{current.title || 'Ready'}</small></span>
              {!remote && <Check size={15} />}
            </button>
            {peers.map(d => (
              <button type="button" key={d.id} aria-pressed={selected === d.id} onClick={() => select(d.id)}>
                {/Android|iPhone|iPad/.test(d.name) ? <Smartphone size={17} /> : <MonitorSpeaker size={17} />}
                <span>{d.name} · {d.id.slice(0, 4)}<small>{d.playing ? 'Playing · ' : ''}{d.title || 'Ready'}</small></span>
                {selected === d.id && <Check size={15} />}
              </button>
            ))}
          </div>
          {remote?.spotify ? <p>Use Spotify Connect for this player.</p> : <>
            <div className={styles.volume}>
              <button type="button" onClick={mute} aria-label={level ? 'Mute audio' : 'Unmute audio'}><Icon size={18} /></button>
              <input type="range" aria-label="Volume slider" min={0} max={100} step={1} value={percent}
                aria-valuetext={percent + '%'} style={{ '--fill': percent + '%' } as React.CSSProperties}
                onChange={e => change(e.target.valueAsNumber / 100)} />
              <output>{percent}%</output>
            </div>
            {remote && (
              <>
                {remote.title && remote.duration > 0 && (
                  <label className={styles.volume}>
                    <span>Seek</span>
                    <input type="range" min={0} max={1} step={0.001} aria-label="Remote playback position"
                      value={seek ?? Math.min(1, remote.position / remote.duration)}
                      style={{ '--fill': (seek ?? remote.position / remote.duration) * 100 + '%' } as React.CSSProperties}
                      onChange={e => scrub(e.target.valueAsNumber)} />
                  </label>
                )}
                {remote.title && <div className={styles.transport}>
                  <button type="button" aria-label="Previous on device" onClick={() => command(remote.id, 'previous')}><SkipBack size={16} /></button>
                  <button type="button" aria-label={remote.playing ? 'Pause device' : 'Play on device'}
                    onClick={() => command(remote.id, remote.playing ? 'pause' : 'play')}>
                    {remote.playing ? <Pause size={18} /> : <Play size={18} />}
                  </button>
                  <button type="button" aria-label="Next on device" onClick={() => command(remote.id, 'next')}><SkipForward size={16} /></button>
                </div>}
                {canSend && <button type="button" className={styles.move} onClick={() => command(remote.id, 'move')}>Move current track there</button>}
                {remote.transferable && mode === 'demo' && <button type="button" className={styles.pull} onClick={() => command(remote.id, 'pull')}>Bring their track here</button>}
                {!canSend && !!current.title && <p>This recording can only play from its original source.</p>}
              </>
            )}
          </>}
          {!peers.length && <p>{status === 'guest' ? 'Sign in to connect another device.' :
            status === 'offline' ? 'Device connection offline.' : status === 'connecting' ? 'Looking for players…' :
              'Open Gatekeep on another device with this account to move playback.'}</p>}
          {message && <p role="status">{message}</p>}
        </section>
      )}
    </div>
  );
}
