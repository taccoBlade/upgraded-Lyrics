import type { Result, Take, startTake } from '@/owner/take';
import type { Song } from './cinemaQueue';

export type Control = 'stop' | 'skip' | 'retry' | 'pause' | 'continue';
export type Progress = { current: number; total: number; pause: boolean };

type Options = {
  start: typeof startTake;
  display?: Promise<MediaStream>;
  rows: (Song | undefined)[];
  batch: boolean;
  setup: (row?: Song) => Omit<Take, 'display' | 'done'>;
  receive: (result: Result, row?: Song) => void;
  progress: (info: Progress) => void;
  finish: (error: string, next?: Song) => void;
};

// A share is valid only for one run. A fresh encoder gets its own tracks per
// clip. Its onstop flushes before we advance or release the shared source.
export function runSequence(options: Options) {
  const { rows, display, batch } = options;
  let source: MediaStream | undefined;
  let cancel: (() => void) | undefined;
  let pending: Control | undefined;
  let pause = false;
  let index = 0;
  let closed = false;
  function report() {
    if (batch) options.progress({ current: index + 1, total: rows.length, pause });
  }
  function end(error = '') {
    if (closed) return;
    closed = true;
    source?.getTracks().forEach(t => t.stop());
    options.finish(error, rows[index]);
  }
  function next() {
    const row = rows[index];
    if (index >= rows.length || pending === 'stop') return end();
    if (source?.getVideoTracks()[0]?.readyState === 'ended') return end('Tab sharing ended.');
    pending = undefined;
    report();
    cancel = options.start({
      ...options.setup(row),
      display: source ? Promise.resolve(batch ? source.clone() : source) : undefined,
      done(result) {
        cancel = undefined;
        if (!closed && pending !== 'skip' && pending !== 'retry') options.receive(result, row);
        if (pending === 'stop' || (!pending && (result.error || result.interrupted || !result.taken))) {
          end(result.error);
          return;
        }
        if (pending !== 'retry') index++;
        if (pause || !batch || index >= rows.length) end();
        else queueMicrotask(next);
      },
    });
  }
  if (display) {
    display.then(stream => {
      source = stream;
      if (closed) stream.getTracks().forEach(t => t.stop());
      else next();
    }).catch(() => end('Sharing cancelled. Select This Tab and enable tab audio.'));
  } else next();
  return (action: Control) => {
    if (closed) return;
    if (action === 'pause' || action === 'continue') {
      pause = action === 'pause';
      report();
      return;
    }
    pending = action;
    if (cancel) cancel();
    else if (action === 'stop') end();
  };
}

// Fullscreen and rotation are best-effort website APIs. The stage still waits
// for the actual viewport to turn on phones that only allow manual rotation.
export function enterPhone(orientation: 'portrait' | 'landscape') {
  let closed = false;
  let entered = false;
  let locked = false;
  const release = () => {
    closed = true;
    if (locked) {
      try { screen.orientation.unlock(); } catch { /* The OS may have left fullscreen. */ }
      locked = false;
    }
    if (entered && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };
  async function request() {
    if (!document.fullscreenElement && document.fullscreenEnabled) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      entered = true;
    }
    if (closed) return release();
    const device = screen.orientation as ScreenOrientation & { lock?: (value: string) => Promise<void> };
    if (device?.lock) {
      await device.lock(orientation);
      locked = true;
      if (closed) release();
    }
  }
  void request().catch(() => {});
  return release;
}
