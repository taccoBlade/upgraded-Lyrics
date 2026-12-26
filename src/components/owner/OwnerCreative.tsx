'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Share2,
  Square,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { accountsEnabled } from '@/lib/account/client';
import { useIdentity } from '@/lib/account/session';
import { OWNER_EMAIL } from '@/lib/account/ownerAuth';
import { getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { computeLineWordTimings } from '@/lib/wordSyncEngine';
import { getLyricAnalyser } from '@/lib/audioAnalysis';
import { youtubeVideoId } from '@/lib/youtubeMusic';
import { checkCreative, creativeToken, nativeCreative, postNative, useCreative } from './creativeAccess';
import {
  CREATOR_DM_TEMPLATE,
  EXCEL_HANDOVER_PROMPT,
  REDDIT_DRAFTS,
  STORY_POLL_IDEAS,
  buildYouTubePack,
  type DurationPreset,
  type PlatformPreset,
} from './productionKit';
import styles from './OwnerCreative.module.css';

type StudioTab = 'record' | 'queue' | 'promote';

type CsvSong = {
  id: string;
  title: string;
  artist: string;
  startLabel: string;
  durationSec: number;
  themes: string;
  fullPost: string;
  done?: boolean;
};

const CHECKLIST_STORAGE_KEY = 'gatekeep.cinema-checklist.v1';

function close() {
  useCreative.setState({ panel: null });
}

function parseCsvSongs(text: string): CsvSong[] {
  const clean = text.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) records.push(row);
  if (records.length < 2) return [];

  const headers = records[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  return records
    .slice(1)
    .map((cells, idx) => {
      const get = (k: string) => {
        const i = headers.indexOf(k);
        return i >= 0 ? (cells[i] ?? '') : '';
      };
      const title = get('title') || get('song');
      if (!title) return null;
      const caption = get('ig_caption');
      const hashtags = get('ig_hashtags');
      const fullPost = get('ig_full_post') || [caption, hashtags].filter(Boolean).join('\n\n');
      return {
        id: get('id') || `song-${idx + 1}`,
        title,
        artist: get('artist'),
        startLabel: get('ig_audio_start') || (get('start_sec') ? `${get('start_sec')}s` : '0:00'),
        durationSec: Math.max(5, Number(get('duration_sec')) || 15),
        themes: get('themes') || get('theme') || '',
        fullPost,
      };
    })
    .filter((s): s is CsvSong => s !== null);
}

function slugFile(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'gatekeep-clip';
}

function fmtElapsed(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function pickRecorderMime(hasAudio: boolean) {
  const candidates = hasAudio
    ? [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ]
    : ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  return candidates.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) || '';
}

function triggerDownload(file: File) {
  const dlUrl = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = dlUrl;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
}

export function OwnerCreative() {
  const user = useIdentity((s) => s.user);
  const ready = useIdentity((s) => s.ready);
  const id = user?.email?.trim().toLowerCase() === OWNER_EMAIL ? user.id : null;
  const isSignedIn = Boolean(user);
  const { owner, panel } = useCreative();
  const [native, setNative] = useState(false);
  const [message, setMessage] = useState('');
  const [liveState, setLiveState] = useState<{ active: boolean; elapsedSec: number; stop: () => void } | null>(null);
  const liveStopRef = useRef<(() => void) | null>(null);
  const [pendingClip, setPendingClip] = useState<{ file: File; hasAudio: boolean; autoDownloaded: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  // Listen to Android native bridge replies for Cinema authorization.
  useEffect(() => {
    if (!ready) return;
    const bridge = nativeCreative();
    if (!bridge) return;
    bridge.onmessage = (event) => {
      const payload = typeof event.data === 'string' ? event.data : '';
      if (payload === 'verified') {
        if (id && useCreative.getState().owner === id) setNative(true);
      } else if (payload === 'locked') {
        setNative(false);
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
      liveStopRef.current?.();
      liveStopRef.current = null;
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
        const token = bridge && (await creativeToken(id));
        if (signal.aborted) return;
        clearTimeout(expiry);
        expiry = setTimeout(() => {
          lockCinema();
          postNative('lock');
        }, 180_000);
        useCreative.setState({ owner: id });
        if (token) postNative('authorize', { token });
      } catch {
        if (!signal.aborted) {
          lockCinema();
          postNative('lock');
        }
      } finally {
        pending = false;
      }
    }
    const resume = () => {
      if (!document.hidden) void verify();
    };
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

  // Clean up any active live capture only on unmount (not on elapsedSec ticks).
  useEffect(() => {
    return () => {
      liveStopRef.current?.();
      liveStopRef.current = null;
    };
  }, []);

  useEffect(() => {
    setMessage('');
    if (panel === 'cinema' && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [panel]);

  // Minimal floating stop pill while recording live tab with audio (keeps stage clean!).
  if (liveState?.active && id && owner === id) {
    return (
      <button
        type="button"
        className={styles.livePill}
        onClick={liveState.stop}
        aria-label="Stop recording"
      >
        <span className={styles.liveDot} aria-hidden="true" />
        <span>REC {fmtElapsed(liveState.elapsedSec)}</span>
        <Square size={12} fill="currentColor" />
      </button>
    );
  }

  if (panel !== 'cinema' || !id || owner !== id) return null;

  return (
    <dialog
      className={styles.panel}
      ref={dialog}
      aria-labelledby="creative-heading"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section>
        <header>
          <div>
            <small>GATEKEEP / PRODUCTION HOUSE</small>
            <h2 id="creative-heading">Gatekeep Cinema</h2>
          </div>
          <button aria-label="Close" onClick={close}>
            <X size={18} />
          </button>
        </header>
        <Cinema
          id={id}
          native={native}
          pendingClip={pendingClip}
          onClearPending={() => setPendingClip(null)}
          onLiveStart={(stop) => {
            liveStopRef.current = stop;
            setLiveState({ active: true, elapsedSec: 0, stop });
            close();
          }}
          onLiveTick={(elapsedSec) => {
            setLiveState((prev) => (prev ? { ...prev, elapsedSec } : prev));
          }}
          onLiveFinish={(file, hasAudio, autoDownloaded) => {
            liveStopRef.current = null;
            setLiveState(null);
            setPendingClip({ file, hasAudio, autoDownloaded });
            useCreative.setState({ panel: 'cinema' });
          }}
          onLiveError={(msg) => {
            liveStopRef.current = null;
            setLiveState(null);
            setMessage(msg);
            useCreative.setState({ panel: 'cinema' });
          }}
        />
        {message && <p role="status">{message}</p>}
      </section>
    </dialog>
  );
}

type CinemaModule = {
  createScene: (
    canvas: HTMLCanvasElement,
    read: typeof usePlayerStore.getState,
    timing: typeof computeLineWordTimings
  ) => () => void;
  record: (
    canvas: HTMLCanvasElement,
    audio: AnalyserNode | null,
    done: (clip: Blob) => void,
    fail: (reason: string) => void
  ) => () => void;
};

function audioSource() {
  const s = usePlayerStore.getState();
  const audio = getLyricAnalyser();
  return s.mode === 'demo' &&
    s.currentTrack.audioSrc &&
    !youtubeVideoId(s.currentTrack.id) &&
    audio?.context.state === 'running'
    ? audio
    : null;
}

function Cinema({
  id,
  native,
  pendingClip,
  onClearPending,
  onLiveStart,
  onLiveTick,
  onLiveFinish,
  onLiveError,
}: {
  id: string;
  native: boolean;
  pendingClip: { file: File; hasAudio: boolean; autoDownloaded: boolean } | null;
  onClearPending: () => void;
  onLiveStart: (stop: () => void) => void;
  onLiveTick: (elapsedSec: number) => void;
  onLiveFinish: (file: File, hasAudio: boolean, autoDownloaded: boolean) => void;
  onLiveError: (msg: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cancel = useRef<(() => void) | null>(null);
  const csvInput = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<StudioTab>('record');
  const [engine, setEngine] = useState<CinemaModule>();
  const [clip, setClip] = useState<File>();
  const [clipHasAudio, setClipHasAudio] = useState<boolean | null>(null);
  const [autoDownloadedFlag, setAutoDownloadedFlag] = useState(false);
  const [url, setUrl] = useState('');
  const [seconds, setSeconds] = useState<number | null>(null);
  const [platform, setPlatform] = useState<PlatformPreset>('ig');
  const [durationPreset, setDurationPreset] = useState<DurationPreset>('15');
  const [autoCrop916, setAutoCrop916] = useState(true);
  const [autoDownload, setAutoDownload] = useState(true);
  const [audio, setAudio] = useState(true);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [csvSongs, setCsvSongs] = useState<CsvSong[]>(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [csvIdx, setCsvIdx] = useState(0);
  const [csvFilter, setCsvFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [copied, setCopied] = useState('');

  const playing = usePlayerStore((s) => s.isPlaying && !s.isBuffering);
  const enough = usePlayerStore((s) => s.durationMs - s.currentTimeMs >= 15000);
  const trackTitle = usePlayerStore((s) => s.currentTrack.title);
  const trackArtist = usePlayerStore((s) => s.currentTrack.artist);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const activeThemeName = getThemeMeta(visualizerMode)?.name || visualizerMode;
  const recording = seconds !== null;
  const canLiveTab =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getDisplayMedia) &&
    typeof MediaRecorder !== 'undefined';
  const alive = useRef(true);

  const selectPlatform = (next: PlatformPreset) => {
    setPlatform(next);
    if (next === 'ig') {
      setDurationPreset('15');
      setAutoCrop916(true);
    } else if (next === 'youtube') {
      setDurationPreset('full');
    } else {
      setDurationPreset('30');
    }
  };

  useEffect(() => {
    try {
      if (csvSongs.length) localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(csvSongs));
      else localStorage.removeItem(CHECKLIST_STORAGE_KEY);
    } catch {}
  }, [csvSongs]);

  useEffect(() => {
    if (pendingClip) {
      setTab('record');
      setClip(pendingClip.file);
      setClipHasAudio(pendingClip.hasAudio);
      setAutoDownloadedFlag(pendingClip.autoDownloaded);
      setError(
        pendingClip.hasAudio
          ? ''
          : 'No audio track captured — next time check "Also share tab audio" in the browser picker.'
      );
      onClearPending();
    }
  }, [pendingClip, onClearPending]);

  useEffect(() => {
    const controller = new AbortController();
    alive.current = true;
    async function load() {
      const res = await checkCreative(id, 'POST', controller.signal);
      const source = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
      try {
        const renderer = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ source)) as CinemaModule;
        if (!controller.signal.aborted) setEngine(renderer);
      } finally {
        URL.revokeObjectURL(source);
      }
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError('Could not open Cinema. Check your connection and sign in again.');
    });
    return () => {
      alive.current = false;
      controller.abort();
      cancel.current?.();
    };
  }, [id]);

  useEffect(() => {
    if (clip) {
      const result = URL.createObjectURL(clip);
      setUrl(result);
      return () => URL.revokeObjectURL(result);
    }
    if (tab !== 'record' || !engine || !canvas.current) return;
    try {
      return engine.createScene(canvas.current, usePlayerStore.getState, computeLineWordTimings);
    } catch {
      setError('Preview unavailable on this device.');
    }
  }, [engine, clip, tab]);

  const copyText = useCallback(async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      setError('Clipboard permission denied.');
    }
  }, []);

  async function startLiveTabCapture() {
    if (!canLiveTab) {
      setError('Live tab capture needs desktop Chrome, Edge, or Brave.');
      return;
    }
    setError('');
    let displayStream: MediaStream;
    try {
      const displayOpts = {
        video: {
          frameRate: { ideal: 60, max: 60 },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        systemAudio: 'include',
      } as DisplayMediaStreamOptions;
      displayStream = await navigator.mediaDevices.getDisplayMedia(displayOpts);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setError('Screen capture was canceled or denied.');
      }
      return;
    }

    const hasAudio = displayStream.getAudioTracks().length > 0;
    const mimeType = pickRecorderMime(hasAudio);
    if (!mimeType) {
      displayStream.getTracks().forEach((t) => t.stop());
      setError('No compatible HD video encoder in this browser.');
      return;
    }

    // Optional live 9:16 center-crop for IG Reels when recording from a landscape desktop tab.
    let recordStream = displayStream;
    let cropRaf = 0;
    let cropVideo: HTMLVideoElement | null = null;
    let cropStream: MediaStream | null = null;
    const rawVideoTrack = displayStream.getVideoTracks()[0];
    const vSettings = rawVideoTrack?.getSettings();
    const srcW = vSettings?.width ?? 0;
    const srcH = vSettings?.height ?? 0;
    const shouldCrop = platform === 'ig' && autoCrop916 && srcW > 0 && srcH > 0 && srcW / srcH > 0.72;

    if (shouldCrop) {
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = 1080;
      cropCanvas.height = 1920;
      const ctx = cropCanvas.getContext('2d', { alpha: false });
      cropVideo = document.createElement('video');
      cropVideo.srcObject = new MediaStream([rawVideoTrack]);
      cropVideo.muted = true;
      cropVideo.playsInline = true;
      await cropVideo.play().catch(() => {});
      const drawCrop = () => {
        if (!cropVideo || !ctx) return;
        const vw = cropVideo.videoWidth || srcW;
        const vh = cropVideo.videoHeight || srcH;
        const cropW = Math.min(vw, (vh * 9) / 16);
        const sx = Math.max(0, (vw - cropW) / 2);
        ctx.drawImage(cropVideo, sx, 0, cropW, vh, 0, 0, 1080, 1920);
        cropRaf = requestAnimationFrame(drawCrop);
      };
      drawCrop();
      cropStream = cropCanvas.captureStream(60);
      recordStream = new MediaStream([
        ...cropStream.getVideoTracks(),
        ...displayStream.getAudioTracks(),
      ]);
    }

    const chunks: BlobPart[] = [];
    const startTrackId = usePlayerStore.getState().currentTrack.id;
    const startWall = performance.now();
    const limitSec = durationPreset === '15' ? 15 : durationPreset === '30' ? 30 : null;
    const ext = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
    const platTag = platform === 'ig' ? 'ig-reel' : platform === 'youtube' ? 'youtube' : 'reddit';
    const labelName = csvSongs[csvIdx]?.title || trackTitle || 'gatekeep';
    const fileName = `${slugFile(labelName)}-${slugFile(activeThemeName)}-${platTag}.${ext}`;

    const recorder = new MediaRecorder(recordStream, {
      mimeType,
      videoBitsPerSecond: 12_000_000,
      ...(hasAudio ? { audioBitsPerSecond: 192_000 } : {}),
    });

    let stopped = false;
    let tickTimer: ReturnType<typeof setInterval>;

    function cleanupMedia() {
      cancelAnimationFrame(cropRaf);
      if (cropVideo) {
        cropVideo.pause();
        cropVideo.srcObject = null;
        cropVideo = null;
      }
      cropStream?.getTracks().forEach((t) => t.stop());
      displayStream.getTracks().forEach((t) => t.stop());
    }

    function stopAll() {
      if (stopped) return;
      stopped = true;
      clearInterval(tickTimer);
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
          return;
        }
      } catch {}
      cleanupMedia();
    }

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => {
      stopAll();
      onLiveError('Live recording failed while encoding.');
    };
    recorder.onstop = () => {
      clearInterval(tickTimer);
      cleanupMedia();
      if (!chunks.length) {
        onLiveError('No video data was captured.');
        return;
      }
      const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
      const file = new File([blob], fileName, { type: blob.type });
      let didDownload = false;
      if (autoDownload && !nativeCreative()) {
        try {
          triggerDownload(file);
          didDownload = true;
        } catch {}
      }
      onLiveFinish(file, hasAudio, didDownload);
    };

    rawVideoTrack?.addEventListener('ended', stopAll, { once: true });
    recorder.start(1000);
    onLiveStart(stopAll);

    tickTimer = setInterval(() => {
      const elapsedSec = (performance.now() - startWall) / 1000;
      onLiveTick(elapsedSec);
      const s = usePlayerStore.getState();
      if (limitSec !== null && elapsedSec >= limitSec) {
        stopAll();
        return;
      }
      if (durationPreset === 'full' && elapsedSec > 3) {
        const trackChanged = Boolean(startTrackId && s.currentTrack.id && s.currentTrack.id !== startTrackId);
        const trackEnded = s.durationMs > 0 && s.currentTimeMs >= s.durationMs - 400;
        if (trackChanged || trackEnded) stopAll();
      }
    }, 250);
  }

  function captureCanvas() {
    if (!canvas.current || !engine || cancel.current) return;
    const input = audio ? audioSource() : null;
    if (audio && !input) {
      setAudio(false);
      setError('Audio unavailable on Canvas mode — use Record Live Tab (HD + Audio).');
      return;
    }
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
      const stop = engine.record(
        canvas.current,
        input,
        (blob) => {
          clear();
          const extension = blob.type === 'video/mp4' ? 'mp4' : 'webm';
          const file = new File([blob], `${slugFile(trackTitle || 'Gatekeep-Cinema')}.${extension}`, { type: blob.type });
          setClipHasAudio(Boolean(input));
          setAutoDownloadedFlag(false);
          setClip(file);
        },
        (reason) => {
          clear();
          setError(reason);
        }
      );
      cancel.current = () => {
        stop();
        clear();
      };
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
        if (clip.size > 48 * 1024 * 1024) {
          setError('This clip is too large for Android export.');
          return;
        }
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
    } finally {
      setSending(false);
    }
  }

  const activeCsvSong = csvSongs[csvIdx];
  const ytPack = buildYouTubePack(activeCsvSong?.title || trackTitle, activeCsvSong?.artist || trackArtist, activeThemeName);

  return (
    <>
      <div className={styles.tabs} role="tablist" aria-label="Production House tabs">
        {([
          ['record', 'Record'],
          ['queue', `Queue${csvSongs.length ? ` (${csvSongs.filter((s) => s.done).length}/${csvSongs.length})` : ''}`],
          ['promote', 'Promote'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? styles.tabActive : ''}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'record' && (
        <>
          <div className={styles.frame}>
            {clip ? <video src={url} playsInline controls /> : <canvas ref={canvas} aria-label="Live clip preview" />}
          </div>

          {clip ? (
            <>
              <p>
                {clip.name} · {(clip.size / 1024 / 1024).toFixed(1)} MB ·{' '}
                {clipHasAudio ? 'Audio ✓' : 'Silent'}
                {autoDownloadedFlag ? ' · Auto-saved' : ''}
              </p>
              <div className={styles.row}>
                <button className={styles.primary} disabled={sending || !url} onClick={() => void send(false)}>
                  <Download size={16} />
                  {autoDownloadedFlag ? 'Save again' : 'Save clip'}
                </button>
                {(nativeCreative() || navigator.canShare?.({ files: [clip] })) && (
                  <button disabled={sending} onClick={() => void send(true)}>
                    <Share2 size={16} />
                    Share
                  </button>
                )}
              </div>
              {platform === 'ig' && activeCsvSong?.fullPost && (
                <button type="button" onClick={() => void copyText('after-ig', activeCsvSong.fullPost)}>
                  <Copy size={14} />
                  {copied === 'after-ig' ? 'IG Caption Copied!' : 'Copy IG Caption + 5 Hashtags'}
                </button>
              )}
              {platform === 'youtube' && (
                <button type="button" onClick={() => void copyText('after-yt', ytPack)}>
                  <Copy size={14} />
                  {copied === 'after-yt' ? 'YouTube Pack Copied!' : 'Copy YouTube Title + Description'}
                </button>
              )}
              <button
                disabled={sending}
                onClick={() => {
                  setClip(undefined);
                  setClipHasAudio(null);
                  setAutoDownloadedFlag(false);
                  setUrl('');
                  setError('');
                }}
              >
                New take
              </button>
            </>
          ) : (
            <>
              <div className={styles.platformRow} role="group" aria-label="Target platform">
                {([
                  ['ig', 'IG Reel · 9:16'],
                  ['youtube', 'YouTube · 16:9'],
                  ['reddit', 'Reddit · 30s'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={platform === val ? styles.presetActive : ''}
                    disabled={recording}
                    onClick={() => selectPlatform(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className={styles.presets} role="group" aria-label="Recording duration">
                {([
                  ['15', '15s'],
                  ['30', '30s'],
                  ['full', 'Full song'],
                  ['manual', 'Manual'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={durationPreset === val ? styles.presetActive : ''}
                    disabled={recording}
                    onClick={() => setDurationPreset(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className={styles.checksRow}>
                {platform === 'ig' && (
                  <label>
                    <input
                      type="checkbox"
                      checked={autoCrop916}
                      onChange={(e) => setAutoCrop916(e.target.checked)}
                    />
                    Auto-crop 9:16
                  </label>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={autoDownload}
                    onChange={(e) => setAutoDownload(e.target.checked)}
                  />
                  Auto-download
                </label>
              </div>

              {canLiveTab && (
                <>
                  <button
                    className={styles.primary}
                    disabled={recording}
                    onClick={() => void startLiveTabCapture()}
                  >
                    <Video size={16} />
                    Record {platform === 'ig' ? 'IG Reel' : platform === 'youtube' ? 'YouTube Full' : 'Reddit Clip'} (HD + Audio)
                  </button>
                  <p className={styles.hint}>
                    Pick <strong>This Tab</strong> + check <strong>Also share tab audio</strong>. 12 Mbps HD + 192 kbps
                    real music; auto-saves on stop.
                  </p>
                </>
              )}

              <p>
                {recording
                  ? `Recording ${activeThemeName} · ${seconds}s left`
                  : !playing
                    ? 'Start playback before recording.'
                    : !enough
                      ? 'Choose a point with at least 15 seconds left.'
                      : `${activeThemeName} · Canvas fallback · 15s · 720 × 1280`}
              </p>
              {audioSource() || !canLiveTab ? (
                <label>
                  <input
                    type="checkbox"
                    disabled={recording}
                    checked={audio}
                    onChange={(e) => setAudio(e.target.checked)}
                  />
                  Include audio I have permission to use
                </label>
              ) : null}
              <button
                className={!canLiveTab ? styles.primary : ''}
                disabled={!recording && (!engine || !playing || !enough)}
                onClick={() => (recording ? cancel.current?.() : captureCanvas())}
              >
                {recording ? 'Cancel take' : 'Quick Canvas Take (15s)'}
              </button>
            </>
          )}
        </>
      )}

      {tab === 'queue' && (
        <div className={styles.csvBox}>
          <div className={styles.csvTopRow}>
            <input
              ref={csvInput}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const parsed = parseCsvSongs(await file.text());
                if (!parsed.length) {
                  setError('No valid rows found in CSV.');
                  return;
                }
                setCsvSongs((prev) => {
                  const doneMap = new Map(prev.map((s) => [s.id, Boolean(s.done)]));
                  return parsed.map((s) => ({ ...s, done: doneMap.get(s.id) ?? false }));
                });
                setCsvIdx(0);
                setError('');
              }}
            />
            <button type="button" onClick={() => csvInput.current?.click()}>
              <Upload size={14} />
              {csvSongs.length ? 'Replace CSV' : 'Load Song CSV'}
            </button>
            <button type="button" onClick={() => void copyText('prompt', EXCEL_HANDOVER_PROMPT)}>
              <Copy size={14} />
              {copied === 'prompt' ? 'Prompt copied!' : 'Copy Excel Prompt'}
            </button>
          </div>

          {csvSongs.length > 0 ? (
            <>
              <div className={styles.csvToolbar}>
                <span>
                  {csvSongs.filter((s) => s.done).length} / {csvSongs.length} done
                </span>
                <div className={styles.csvFilters}>
                  {(['all', 'pending', 'done'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={csvFilter === f ? styles.presetActive : ''}
                      onClick={() => setCsvFilter(f)}
                    >
                      {f === 'all' ? 'All' : f === 'pending' ? 'Left' : 'Done'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setCsvSongs([]);
                      setCsvIdx(0);
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>

              {activeCsvSong && (
                <div className={styles.csvHead}>
                  <strong>
                    {csvIdx + 1} / {csvSongs.length}: {activeCsvSong.title}
                  </strong>
                  <span>
                    {activeCsvSong.artist} · {activeCsvSong.startLabel}
                    {activeCsvSong.themes ? ` · ${activeCsvSong.themes}` : ''}
                  </span>
                </div>
              )}

              <div className={styles.csvTableWrap}>
                {csvSongs
                  .map((song, idx) => ({ song, idx }))
                  .filter(({ song }) =>
                    csvFilter === 'all' ? true : csvFilter === 'done' ? Boolean(song.done) : !song.done
                  )
                  .map(({ song, idx }) => (
                    <div
                      key={song.id}
                      className={`${styles.csvRow} ${idx === csvIdx ? styles.csvRowActive : ''} ${song.done ? styles.csvRowDone : ''}`}
                      onClick={() => setCsvIdx(idx)}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(song.done)}
                        aria-label={`Mark ${song.title} done`}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          setCsvSongs((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, done: e.target.checked } : item))
                          )
                        }
                      />
                      <div className={styles.csvMeta}>
                        <strong>{song.title}</strong>
                        <span>
                          {song.artist} · {song.startLabel}
                        </span>
                      </div>
                      <div className={styles.csvActions} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => void copyText(`q-${song.id}`, `${song.title} ${song.artist}`)}
                        >
                          {copied === `q-${song.id}` ? '✓' : 'Song'}
                        </button>
                        {song.fullPost && (
                          <button type="button" onClick={() => void copyText(`c-${song.id}`, song.fullPost)}>
                            {copied === `c-${song.id}` ? '✓' : 'Cap'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>

              <div className={styles.row}>
                <button type="button" onClick={() => setCsvIdx((i) => Math.max(0, i - 1))} disabled={csvIdx === 0}>
                  <ChevronLeft size={15} />
                  Prev
                </button>
                <button type="button" className={styles.primary} onClick={() => setTab('record')}>
                  Record selected
                </button>
                <button
                  type="button"
                  onClick={() => setCsvIdx((i) => Math.min(csvSongs.length - 1, i + 1))}
                  disabled={csvIdx >= csvSongs.length - 1}
                >
                  Next
                  <ChevronRight size={15} />
                </button>
              </div>
            </>
          ) : (
            <p className={styles.hint}>
              Upload your 30-song CSV to track checked songs, copy titles, and copy IG captions + 5 hashtags in one
              place. Checkmarks stay saved in this browser.
            </p>
          )}
        </div>
      )}

      {tab === 'promote' && (
        <div className={styles.promoteList}>
          <div className={styles.promoCard}>
            <div className={styles.csvHead}>
              <strong>YouTube Title + Description</strong>
              <span>Auto-filled for {activeCsvSong?.title || trackTitle || 'active track'} ({activeThemeName})</span>
            </div>
            <button type="button" onClick={() => void copyText('yt-pack', ytPack)}>
              <Copy size={13} />
              {copied === 'yt-pack' ? 'Copied!' : 'Copy YouTube Pack'}
            </button>
          </div>

          <div className={styles.promoCard}>
            <div className={styles.csvHead}>
              <strong>Reddit Launch Posts (space 3+ days apart)</strong>
              <span>Watch 60-min comment velocity · reply fast to every comment</span>
            </div>
            {REDDIT_DRAFTS.map((r) => (
              <div key={r.id} className={styles.redditRow}>
                <div className={styles.csvMeta}>
                  <strong>{r.sub}</strong>
                  <span>{r.timing}</span>
                </div>
                <div className={styles.csvActions}>
                  <button type="button" onClick={() => void copyText(`rt-${r.id}`, r.title)}>
                    {copied === `rt-${r.id}` ? '✓' : 'Title'}
                  </button>
                  <button type="button" onClick={() => void copyText(`rb-${r.id}`, r.body)}>
                    {copied === `rb-${r.id}` ? '✓' : 'Body'}
                  </button>
                  <button type="button" onClick={() => void copyText(`rc-${r.id}`, r.firstComment)}>
                    {copied === `rc-${r.id}` ? '✓' : '1st'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className={styles.promoCard}>
            <div className={styles.csvHead}>
              <strong>Creator DM (5k–100k lyric-edit pages)</strong>
              <span>Attach a 10s custom clip of a song they posted</span>
            </div>
            <button type="button" onClick={() => void copyText('dm', CREATOR_DM_TEMPLATE)}>
              <Copy size={13} />
              {copied === 'dm' ? 'Copied!' : 'Copy DM Template'}
            </button>
          </div>

          <div className={styles.promoCard}>
            <div className={styles.csvHead}>
              <strong>IG Story Polls (target &gt;2–3% shares+saves/view)</strong>
              <span>1-click copy ideas</span>
            </div>
            <div className={styles.pollList}>
              {STORY_POLL_IDEAS.map((idea, idx) => (
                <button key={idea} type="button" onClick={() => void copyText(`poll-${idx}`, idea)}>
                  {copied === `poll-${idx}` ? 'Copied! ' : ''}
                  {idea}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {error && <p role="alert">{error}</p>}
    </>
  );
}
