'use client';

import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

type Release = { build: string; android: { code: number; version: string } };
type Update = { id: string; href?: string; version?: string };

export function AppUpdates() {
  const dismissed = useRef('');
  const [update, setUpdate] = useState<Update | null>(null);
  useEffect(() => {
    const native = 'GatekeepAndroidPlayback' in window;
    if (!native && !matchMedia('(display-mode: standalone)').matches &&
        !(navigator as Navigator & { standalone?: boolean }).standalone) return;

    // 0.2.0 predates the version bridge and can only open external HTTPS links.
    const code = (window as Window & { gatekeepVersionCode?: number }).gatekeepVersionCode ?? 2;
    let checking = false;
    const controller = new AbortController();
    async function check() {
      if (document.hidden || checking) return;
      checking = true;
      try {
        const response = await fetch('/api/app-version', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const { build, android }: Release = await response.json();
        let next: Update | null = null;
        if (native && android.code > code && /^\d+\.\d+\.\d+$/.test(android.version)) {
          const base = code === 2 ? 'https://raw.githubusercontent.com/taccoBlade/upgraded-Lyrics/main/public' : '';
          next = { id: 'apk-' + android.code, version: android.version,
            href: base + '/downloads/Gatekeep-' + android.version + '.apk' };
        } else if (build && build !== process.env.NEXT_PUBLIC_GATEKEEP_BUILD) {
          next = { id: build };
        }
        if (!controller.signal.aborted) setUpdate(next?.id === dismissed.current ? null : next);
      } catch { /* Keep playback uninterrupted when offline. */ }
      finally { checking = false; }
    }
    window.addEventListener('online', check);
    void check();
    const timer = window.setInterval(check, 5 * 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('online', check);
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (update?.href && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [update]);
  if (update?.href) return (
    <dialog ref={dialog} aria-labelledby="required-update" onCancel={e => e.preventDefault()}
      className="m-auto max-w-sm rounded-2xl bg-neutral-950 p-6 text-white backdrop:bg-black/90">
      <h2 id="required-update" className="text-lg font-semibold">Update Gatekeep to continue</h2>
      <p className="my-4 text-sm text-neutral-300">Download version {update.version}, complete the Play Protect scan if prompted, then open the installed update.</p>
      <a href={update.href} className="inline-block rounded-full bg-white px-5 py-3 font-semibold text-black">Download update</a>
    </dialog>
  );
  if (!update) return null;
  const action = 'rounded-full bg-white px-4 py-2 text-sm font-medium text-black';
  return (
    <aside aria-label="App update" className="fixed inset-x-4 top-[calc(4.5rem+env(safe-area-inset-top,0px))] z-[1000] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-white/15 bg-neutral-950/95 p-3 text-sm text-white shadow-2xl">
      <RefreshCw size={16} aria-hidden className="shrink-0 text-neutral-400" />
      <span role="status" className="flex-1">Update ready. Reload stops playback.</span>
      <button type="button" className="py-2 text-neutral-300" onClick={() => { dismissed.current = update.id; setUpdate(null); }}>Later</button>
      <button type="button" className={action} onClick={() => location.reload()}>Reload</button>
    </aside>
  );
}
