'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { accountsEnabled } from '@/lib/account/client';
import { useIdentity } from '@/lib/account/session';
import { OWNER_EMAIL } from '@/lib/account/ownerAuth';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { computeLineWordTimings } from '@/lib/wordSyncEngine';
import { getLyricAnalyser } from '@/lib/audioAnalysis';
import { youtubeVideoId } from '@/lib/youtubeMusic';
import { checkCreative, creativeToken, nativeCreative, postNative, useCreative } from './creativeAccess';
import styles from './OwnerCreative.module.css';

function close() { useCreative.setState({ panel: null }); }

type DoubleTapAction = 'play_pause' | 'next' | 'off';

export function OwnerCreative() {
  const user = useIdentity(s => s.user);
  const ready = useIdentity(s => s.ready);
  const id = user?.email?.trim().toLowerCase() === OWNER_EMAIL ? user.id : null;
  const isSignedIn = Boolean(user);
  const canUseWallpaper = Boolean(isSignedIn || !accountsEnabled);
  const { owner, panel } = useCreative();
  const [native, setNative] = useState(false);
  const [message, setMessage] = useState('');
  const [doubleTapAction, setDoubleTapAction] = useState<DoubleTapAction>('play_pause');
  const [proFft, setProFft] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const track = usePlayerStore(s => s.currentTrack);

  // Listen to Android native bridge replies for both Cinema authorization and Wallpaper prefs.
  useEffect(() => {
    if (!ready) return;
    const bridge = nativeCreative();
    if (!bridge) return;
    bridge.onmessage = event => {
      const payload = typeof event.data === 'string' ? event.data : '';
      if (payload === 'verified') {
        if (id && useCreative.getState().owner === id) setNative(true);
      } else if (payload === 'locked') {
        setNative(false);
      } else if (payload === 'fft:enabled') {
        setProFft(true);
        setMessage('Live Sub-Bass FFT enabled.');
      } else if (payload === 'fft:disabled') {
        setProFft(false);
        setMessage('');
      } else if (payload === 'fft:denied') {
        setProFft(false);
        setMessage('Microphone permission denied — using Beat-Grid sync.');
      } else if (payload.startsWith('prefs:')) {
        const [, tap, fft] = payload.split(':');
        if (tap === 'play_pause' || tap === 'next' || tap === 'off') {
          setDoubleTapAction(tap);
        }
        setProFft(fft === '1');
      } else if (payload) {
        setMessage(payload);
      }
    };
    return () => {
      if (bridge) bridge.onmessage = null;
    };
  }, [id, ready]);

  // Primary owner verification strictly for Gatekeep Cinema.
  useEffect(() => {
    if (!ready) return;
    const bridge = nativeCreative();
    function lockCinema() {
      const currPanel = useCreative.getState().panel;
      useCreative.setState({ owner: null, panel: currPanel === 'cinema' ? null : currPanel });
      setNative(false);
    }
    if (!id) {
      lockCinema();
      postNative(!isSignedIn && accountsEnabled ? 'logout' : 'lock');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let pending = false;
    let expiry: ReturnType<typeof setTimeout>;
    async function verify() {
      if (pending || !id) return;
      pending = true;
      try {
        await checkCreative(id, 'GET', signal);
        const token = bridge && await creativeToken(id);
        if (signal.aborted) return;
        clearTimeout(expiry);
        expiry = setTimeout(() => { lockCinema(); postNative('lock'); }, 180_000);
        useCreative.setState({ owner: id });
        if (token) postNative('authorize', { token });
      } catch {
        if (!signal.aborted) { lockCinema(); postNative('lock'); }
      } finally { pending = false; }
    }
    const resume = () => { if (!document.hidden) void verify(); };
    void verify();
    const interval = setInterval(verify, 90_000);
    document.addEventListener('visibilitychange', resume);
    return () => {
      controller.abort();
      clearInterval(interval);
      clearTimeout(expiry);
      document.removeEventListener('visibilitychange', resume);
      lockCinema();
      postNative(useIdentity.getState().user ? 'lock' : accountsEnabled ? 'logout' : 'lock');
    };
  }, [id, ready, isSignedIn]);

  useEffect(() => {
    setMessage('');
    if (panel === 'wallpaper' && nativeCreative()) {
      postNative('prefs', { query: true });
    }
    if (panel && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [panel]);

  if (!panel) return null;
  const cinema = panel === 'cinema';
  if (cinema && (!id || owner !== id)) return null;
  if (!cinema && !canUseWallpaper) return null;

  const hasAndroidBridge = Boolean(nativeCreative());

  return (
    <dialog className={styles.panel} ref={dialog} aria-labelledby="creative-heading"
      onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <section>
        <header>
          <div>
            <small>{cinema ? 'GATEKEEP  /  PRIVATE' : 'GATEKEEP  /  ANDROID'}</small>
            <h2 id="creative-heading">{cinema ? 'Gatekeep Cinema' : 'Living Lock Screen'}</h2>
          </div>
          <button aria-label="Close" onClick={close}><X size={18} /></button>
        </header>
        {cinema ? <Cinema key={track.id} id={id!} native={native} /> : <>
          <div className={styles.sleeve} style={{ background: 'radial-gradient(ellipse at center, ' + track.palette[2] + ', #090a10 78%)' }}>
            {track.albumArt && <img src={track.albumArt} alt="" />}
            <strong>{track.title || 'Gatekeep'}</strong>
            <span>{track.artist}</span>
          </div>
          {hasAndroidBridge ? <>
            <p>Beat-synced artwork, theme palette and live lyrics follow your playback across home and lock screens while music is active.</p>
            <p>Swipe home screens for 3D parallax · Single-tap empty space for lyrics or cover for Up Next.</p>
            <div className={styles.prefs}>
              <span className={styles.prefsLabel}>Double-tap gesture</span>
              <div className={styles.segmented} role="group" aria-label="Double-tap wallpaper action">
                {([
                  ['play_pause', 'Play / Pause'],
                  ['next', 'Next track'],
                  ['off', 'Off'],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={doubleTapAction === value}
                    className={doubleTapAction === value ? styles.activeChoice : undefined}
                    onClick={() => {
                      setDoubleTapAction(value);
                      postNative('prefs', { doubleTapAction: value });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className={styles.fftToggle}>
                <span>Live Sub-Bass FFT (Pro)</span>
                <input
                  type="checkbox"
                  checked={proFft}
                  onChange={e => postNative('prefs', { proFft: e.target.checked })}
                />
              </label>
              <p className={styles.prefsHint}>Optional: requests microphone access for Android Visualizer FFT bars; falls back to Beat-Grid if denied.</p>
            </div>
            <button className={styles.primary} onClick={() => postNative('preview')}>
              Preview wallpaper
            </button>
            <button onClick={() => postNative('disable')}>Turn off live wallpaper</button>
          </> : <p>Open Gatekeep in the updated Android app to preview and apply the live wallpaper.</p>}
        </>}
        {message && <p role="status">{message}</p>}
      </section>
    </dialog>
  );
}

type CinemaModule = {
  createScene: (canvas: HTMLCanvasElement, read: typeof usePlayerStore.getState,
    timing: typeof computeLineWordTimings) => () => void;
  record: (canvas: HTMLCanvasElement, audio: AnalyserNode | null, done: (clip: Blob) => void,
    fail: (reason: string) => void) => () => void;
};

function audioSource() {
  const s = usePlayerStore.getState();
  const audio = getLyricAnalyser();
  return s.mode === 'demo' && s.currentTrack.audioSrc && !youtubeVideoId(s.currentTrack.id) &&
    audio?.context.state === 'running' ? audio : null;
}

function Cinema({ id, native }: { id: string; native: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cancel = useRef<(() => void) | null>(null);
  const [engine, setEngine] = useState<CinemaModule>();
  const [clip, setClip] = useState<File>();
  const [url, setUrl] = useState('');
  const [seconds, setSeconds] = useState<number | null>(null);
  const [audio, setAudio] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const playing = usePlayerStore(s => s.isPlaying && !s.isBuffering);
  const enough = usePlayerStore(s => s.durationMs - s.currentTimeMs >= 15000);
  const recording = seconds !== null;
  const alive = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    alive.current = true;
    async function load() {
      const res = await checkCreative(id, 'POST', controller.signal);
      const source = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
      try {
        const renderer = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ source) as CinemaModule;
        if (!controller.signal.aborted) setEngine(renderer);
      } finally { URL.revokeObjectURL(source); }
    }
    void load().catch(() => { if (!controller.signal.aborted) setError('Could not open Cinema. Check your connection and sign in again.'); });
    return () => { alive.current = false; controller.abort(); cancel.current?.(); };
  }, [id]);

  useEffect(() => {
    if (clip) {
      const result = URL.createObjectURL(clip);
      setUrl(result);
      return () => URL.revokeObjectURL(result);
    }
    if (!engine || !canvas.current) return;
    try { return engine.createScene(canvas.current, usePlayerStore.getState, computeLineWordTimings); }
    catch { setError('Preview unavailable on this device.'); }
  }, [engine, clip]);

  function capture() {
    if (!canvas.current || !engine || cancel.current) return;
    const input = audio ? audioSource() : null;
    if (audio && !input) { setAudio(false); setError('Audio unavailable. Try a silent clip.'); return; }
    setError('');
    const start = performance.now();
    const initial = usePlayerStore.getState().currentTimeMs;
    function clear() {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      cancel.current = null;
      setSeconds(null);
    }
    function check() {
      const s = usePlayerStore.getState();
      const elapsed = performance.now() - start;
      if (document.hidden || !s.isPlaying || s.isBuffering || Math.abs(s.currentTimeMs - initial - elapsed) > 1500) {
        cancel.current?.();
        setError('Capture interrupted. Keep playback running and Cinema visible.');
      } else setSeconds(Math.max(0, Math.ceil(15 - elapsed / 1000)));
    }
    const timer = setInterval(check, 250);
    document.addEventListener('visibilitychange', check);
    setSeconds(15);
    try {
      const stop = engine.record(canvas.current, input, blob => {
        clear();
        const extension = blob.type === 'video/mp4' ? 'mp4' : 'webm';
        setClip(new File([blob], 'Gatekeep-Cinema.' + extension, { type: blob.type }));
      }, reason => { clear(); setError(reason); });
      cancel.current = () => { stop(); clear(); };
    } catch (e) {
      clear();
      setError(e instanceof Error ? e.message : 'Capture failed.');
    }
  }

  async function send(share: boolean) {
    if (!clip || sending) return;
    setSending(true);
    setError('');
    try {
      if (nativeCreative()) {
        if (clip.size > 24 * 1024 * 1024) { setError('This clip is too large for Android export.'); return; }
        if (!native) throw new Error();
        postNative('begin', { mime: clip.type, share });
        for (let i = 0; i < clip.size; i += 98304) {
          const bytes = new Uint8Array(await clip.slice(i, i + 98304).arrayBuffer());
          if (!alive.current || useCreative.getState().owner !== id) return;
          let binary = '';
          for (let j = 0; j < bytes.length; j += 8192) binary += String.fromCharCode(...bytes.subarray(j, j + 8192));
          postNative('chunk', { data: btoa(binary) });
        }
        postNative('finish');
      } else if (share) await navigator.share({ files: [clip] });
      else {
        const link = document.createElement('a');
        link.href = url;
        link.download = clip.name;
        link.click();
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError('Could not export this clip. Please try again.');
    } finally { setSending(false); }
  }

  return <>
    <div className={styles.frame}>
      {clip ? <video src={url} playsInline controls muted /> : <canvas ref={canvas} aria-label="Live clip preview" />}
    </div>
    {clip ? <>
      <div className={styles.row}>
        <button className={styles.primary} disabled={sending || !url} onClick={() => void send(false)}><Download size={16} />Save clip</button>
        {(nativeCreative() || navigator.canShare?.({ files: [clip] })) &&
          <button disabled={sending} onClick={() => void send(true)}><Share2 size={16} />Share</button>}
      </div>
      <button disabled={sending} onClick={() => { setClip(undefined); setUrl(''); setError(''); }}>New take</button>
    </> : <>
      <p>{recording ? 'Recording · ' + seconds + 's left' : !playing ? 'Start playback before recording.' :
        !enough ? 'Choose a point with at least 15 seconds left.' : 'Next 15 seconds · 720 × 1280 · 30 fps'}</p>
      {audioSource() || audio ? <label>
        <input type="checkbox" disabled={recording} checked={audio} onChange={e => setAudio(e.target.checked)} />
        Include audio I have permission to use
      </label> : <p>Silent video · Audio unavailable for this source</p>}
      <button className={styles.primary} disabled={!recording && (!engine || !playing || !enough)}
        onClick={() => recording ? cancel.current?.() : capture()}>
        {recording ? 'Cancel take' : 'Record 15 seconds'}
      </button>
    </>}
    {error && <p role="alert">{error}</p>}
  </>;
}
