// This module is built separately and only served by the primary-owner endpoint.
// The studio supplies the existing player and catalog. No second player or audio graph.
import type { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import type { GatekeepTrack } from '@/engine/types';
import type { Song } from '@/components/owner/cinemaQueue';

type Credit = { title: string; artist: string };
export type Status = { phase: 'loading' | 'preroll' | 'recording' | 'saving'; label: string };
export type Result = { error?: string; taken?: boolean; file?: File; audio?: boolean; interrupted?: boolean };
export type Take = {
  player: Pick<typeof usePlayerStore, 'getState' | 'subscribe'>;
  search: (query: string, signal: AbortSignal) => Promise<GatekeepTrack[]>;
  spotify: (command: 'play' | 'pause' | 'seek', ms?: number) => Promise<boolean>;
  suspendPrivate: (value: boolean) => void;
  display?: Promise<MediaStream>;
  orientation?: 'portrait' | 'landscape';
  encode: (stream: MediaStream) => MediaRecorder;
  song?: Song;
  title: string;
  theme: VisualizerMode;
  filename: string;
  full: boolean;
  start: number;
  preRoll: number;
  seconds: number | null;
  status: (state: Status) => void;
  done: (result: Result) => void;
};

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
}

export function score(track: Credit, requested: Credit) {
  const name = normalize(requested.title);
  const artist = normalize(requested.artist);
  const title = normalize(track.title.replace(/\s*[(\[](?:official (?:music )?(?:audio|video)|lyrics?)[)\]]$/i, ''));
  if (!name || !artist || title !== name) return 0;
  if (normalize(track.artist) === artist) return 2;
  // Accept a complete featured artist name, never a substring or a random first result.
  const split = (v: string) => v.split(/\s*(?:,|&|\bfeat\.? |\bft\.? | x )\s*/i).map(normalize);
  const credits = split(track.artist);
  return split(requested.artist).every(a => a && credits.includes(a)) ? 1 : 0;
}

export function bestMatch(tracks: GatekeepTrack[], requested: Credit) {
  let best: GatekeepTrack | undefined;
  let rank = 0;
  for (const track of tracks) {
    const value = score(track, requested);
    if (track.id && value > rank) { best = track; rank = value; }
  }
  return best;
}

function timer(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

// Check an actual video frame, not just a MIME support flag or an audio-only file.
function hasPicture(source: MediaStreamTrack | File, signal?: AbortSignal) {
  return new Promise<boolean>(resolve => {
    const video = document.createElement('video');
    const url = source instanceof File ? URL.createObjectURL(source) : null;
    let settled = false;
    const timeout = setTimeout(fail, 5000);
    function fail() { finish(false); }
    function finish(ok: boolean) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort', fail);
      video.onloadeddata = video.onerror = null;
      const detach = () => {
        video.pause();
        video.srcObject = null;
        video.removeAttribute('src');
        if (url) URL.revokeObjectURL(url);
      };
      // Keep the video-only sink alive until capture finishes. Some Chrome
      // builds suspend the first display stream between probe and encode.
      if (ok && signal && !signal.aborted) signal.addEventListener('abort', detach, { once:true });
      else detach();
      resolve(ok);
    }
    video.muted = true;
    video.playsInline = true;
    video.onloadeddata = () => finish(video.videoWidth > 0 && video.videoHeight > 0);
    video.onerror = fail;
    signal?.addEventListener('abort', fail, { once: true });
    if (source instanceof File) video.src = url!;
    else video.srcObject = new MediaStream([source]);
    void video.play().catch(fail);
  });
}

export function startTake(take: Take): () => void {
  const { player, song, status, done, seconds, title } = take;
  const read = player.getState;
  const controller = new AbortController();
  const { signal } = controller;
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let started = false;
  let finishing = false;
  let restored = false;
  let failure: string | undefined;
  let interrupted = false;
  let restore: (() => void) | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let recordedAt = 0;
  let lastTime = 0;
  let stalledAt = 0;
  let lastLabel = '';
  let target = '';
  let hasAudio = false;
  let retried = false;
  let requestedAt = 0;
  let alignedAt = 0;
  let alignedPosition = 0;
  let cued = false;
  let waitingForSeek = false;
  const preMs = Math.round(take.preRoll * 1000);
  const startMs = Math.round(take.start * 1000);
  const shouldSeek = !!song || take.full;
  const chunks: Blob[] = [];

  function update(phase: Status['phase'], label: string) {
    if (lastLabel !== label) status({ phase, label });
    lastLabel = label;
  }

  function release() {
    if (restored) return;
    restored = true;
    stream?.getTracks().forEach(track => track.stop());
    restore?.();
    if (failure) return done({ error: failure });
    if (!started) return done({});
    if (!recorder) return done({ taken: true, interrupted });
    if (!chunks.length) return done({ error: 'No video frames received. Check the shared tab.' });
    const mp4 = recorder.mimeType.startsWith('video/mp4');
    const file = new File(chunks, take.filename + (mp4 ? '.mp4' : '.webm'), {
      type: mp4 ? 'video/mp4' : 'video/webm',
    });
    void hasPicture(file).then(valid => done(valid ?
      { taken: true, file, audio: hasAudio, interrupted } :
      { error: 'The encoder returned no playable picture. Share this tab again and retry.' }));
  }

  function finish(error?: string) {
    if (finishing) return;
    finishing = true;
    failure = error;
    controller.abort();
    cancelAnimationFrame(frame);
    clearTimeout(deadline);
    // Once started, onstop alone owns the tracks, including encoder error and
    // browser "Stop sharing" paths. The final dataavailable event precedes it.
    if (recorder && started && recorder.state !== 'inactive') {
      try { recorder.requestData(); } catch { /* stop also flushes pending data */ }
      try { recorder.stop(); } catch { /* an ended stream can already be flushing */ }
    }
    if (restore) {
      const state = read();
      state.setIsPlaying(false);
      if (state.mode === 'spotify') void take.spotify('pause');
    }
    if (!recorder || !started) release();
    else update('saving', 'Saving clip…');
  }

  function armEncoder(display: MediaStream) {
    stream = display;
    const video = stream.getVideoTracks()[0];
    const surface = video?.getSettings().displaySurface;
    if (!video || video.readyState === 'ended' || (surface && surface !== 'browser')) {
      finish('Choose This Tab and enable tab audio.');
      return;
    }
    const audio = stream.getAudioTracks()[0];
    hasAudio = !!audio && audio.readyState === 'live';
    recorder = take.encode(stream);
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => {
      failure = 'Video encoding failed. Try a new take in Chrome.';
      finish(failure);
    };
    recorder.onstop = () => {
      finish();
      release();
    };
    video.addEventListener('ended', () => { interrupted = true; finish(); }, { signal });
    audio?.addEventListener('ended', () => { hasAudio = false; }, { signal });
  }

  function openStage() {
    const before = read();
    const root = document.documentElement;
    root.dataset.cinemaRecording = take.display ? 'pc' : 'ig';
    const resize = () => window.dispatchEvent(new Event('resize'));
    const unlock = player.subscribe(state => {
      if (finishing) return;
      if (state.visualizerMode !== take.theme) state.startAuditionTheme(take.theme);
      if (state.isHudVisible) state.setIsHudVisible(false);
    });
    restore = () => {
      unlock();
      delete root.dataset.cinemaRecording;
      const state = read();
      if (song || state.auditionOriginMode !== before.auditionOriginMode) {
        if (before.auditionOriginMode) state.startAuditionTheme(before.visualizerMode);
        else state.cancelAuditionTheme();
      }
      if (song) take.suspendPrivate(false);
      state.setIsHudVisible(before.isHudVisible);
      state.setIsHudDimmed(before.isHudDimmed);
      resize();
    };
    if (song) {
      take.suspendPrivate(true);
      // Audition prevents preference sync from replacing the CSV theme or saving it globally.
      before.startAuditionTheme(take.theme);
    }
    before.setIsHudVisible(false);
    resize();
    window.addEventListener('keydown', event => {
      if (event.key === 'Escape') { interrupted = true; finish(); }
      if (['t', 'h', 'm', '?', '/', 'f', 'Escape'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, { capture: true, signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) finish('Capture interrupted. Keep this tab visible.');
    }, { signal });
  }

  async function seek() {
    requestedAt = performance.now();
    cued = false;
    if (read().mode !== 'spotify') {
      read().seekTo(preMs);
      return;
    }
    waitingForSeek = true;
    const ok = await take.spotify('seek', preMs);
    waitingForSeek = false;
    if (!ok) finish('Spotify could not seek on this device.');
  }

  function start(now: number) {
    try {
      recorder?.start(1000);
    } catch {
      finish('Could not start the video encoder. Try a new take.');
      return;
    }
    started = true;
    recordedAt = now;
    clearTimeout(deadline);
    if (seconds !== null) deadline = setTimeout(() => finish(), seconds * 1000);
    lastTime = read().currentTimeMs;
    report(0);
  }

  function report(elapsed: number) {
    update('recording', `REC ${timer(elapsed)}${seconds === null ? '' : ' / ' + timer(seconds)}`);
  }

  function tick() {
    if (finishing) return;
    const now = performance.now();
    const state = read();
    const { currentTimeMs: position, isPlaying, isBuffering, seekTarget, durationMs } = state;
    const same = state.currentTrack.id === target;
    const ready = same && isPlaying && !isBuffering && seekTarget === null && !waitingForSeek;
    if (state.playbackError) return finish(`Playback failed for ${title}. Check music access.`);
    if (started) {
      const elapsed = (now - recordedAt) / 1000;
      if (isBuffering || seekTarget !== null) {
        stalledAt ||= now;
        if (now - stalledAt > 500) {
          interrupted = true;
          return finish();
        }
      } else stalledAt = 0;
      const ended = !same || (durationMs > 0 && position >= durationMs) || (lastTime > 1000 && position < lastTime - 1000);
      if (ended || !isPlaying || (seconds !== null && elapsed >= seconds)) {
        interrupted = seconds !== null ? elapsed + .05 < seconds : (!ended && !isPlaying && position < durationMs - 400);
        return finish();
      }
      lastTime = position;
      report(elapsed);
    } else if (ready) {
      if (!shouldSeek) start(now);
      else if ((!cued && Math.abs(position - preMs) > 500) ||
        (cued && (position < preMs - 500 || position > alignedPosition + (now - alignedAt) + 500))) {
        // A seek can momentarily echo its requested position before the provider
        // reports the actual one. Never jump from that echo to an old chorus.
        cued = false;
        update('loading', `Loading ${title}…`);
        if (!retried && now - requestedAt >= 1200) {
          retried = true;
          void seek();
        }
      } else {
        if (!cued) {
          alignedAt = now;
          alignedPosition = position;
        }
        cued = true;
        const remaining = (startMs - position) / 1000;
        if (remaining <= 0) start(now);
        else update('preroll', `CUE ${remaining.toFixed(1)}s`);
      }
    }
    if (!finishing) frame = requestAnimationFrame(tick);
  }

  async function prepare() {
    if (take.orientation) {
      const orientation = window.matchMedia(`(orientation: ${take.orientation})`);
      if (!orientation.matches) {
        update('loading', `Rotate phone to ${take.orientation}`);
        await new Promise<void>(resolve => {
          orientation.addEventListener('change', () => resolve(), { once: true, signal });
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
        if (finishing) return;
        update('loading', `Loading ${title}…`);
      }
      orientation.addEventListener('change', () => {
        if (!orientation.matches) finish('Orientation changed. Rotate the phone and retry.');
      }, { signal });
    }
    if (take.display) {
      const display = await take.display;
      if (finishing) {
        display.getTracks().forEach(track => track.stop());
        return;
      }
      armEncoder(display);
      if (finishing) return;
      if (!await hasPicture(display.getVideoTracks()[0], signal)) {
        return finish('No picture from the shared tab. Keep Chrome visible and try again.');
      }
      if (finishing) return;
    }
    deadline = setTimeout(() => finish(`Could not cue ${title} within 25s. Check the track and start time.`), 25_000);
    openStage();
    const initial = read();
    target = initial.currentTrack.id;
    if (song && (!target || !score(initial.currentTrack, song))) {
      const tracks = await take.search(`${song.title} ${song.artist}`, signal);
      if (finishing) return;
      const match = bestMatch(tracks, song);
      if (!match) return finish(`No catalog match for ${title}. Check the artist or load it manually.`);
      target = match.id;
      read().playGatekeepTrack(match);
    }
    const state = read();
    if (!target || state.currentTrack.id !== target) return finish('Choose a playable track first.');
    if (shouldSeek && state.durationMs > 0 && startMs >= state.durationMs) {
      return finish('The cue starts past the end of this track.');
    }
    if (state.mode === 'spotify' && !state.isPlaying) {
      const ok = await take.spotify('play');
      if (finishing) return;
      if (!ok) return finish('Spotify could not resume playback.');
    } else if (!state.isPlaying) state.setIsPlaying(true);
    if (shouldSeek) await seek();
    if (!finishing) frame = requestAnimationFrame(tick);
  }

  update('loading', `Loading ${title}…`);
  void prepare().catch(() => {
    if (!finishing) finish(!stream && take.display ? 'Sharing cancelled. Select This Tab to try again.' :
      !restore ? 'No compatible tab encoder. Try desktop Chrome.' : `Could not load ${title}. Check music access.`);
  });
  return () => { interrupted = true; finish(); };
}
