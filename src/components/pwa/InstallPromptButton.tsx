'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import styles from '../modals/Profile.module.css';
import release from './android-release';

type InstallPrompt = Event & { prompt(): Promise<void> };
type Platform = 'android' | 'ios' | 'desktop' | null;

let prompt: InstallPrompt | null = null;

export function useInstallPlatform() {
  const [platform, setPlatform] = useState<Platform>(null);
  useEffect(() => {
    const standalone = matchMedia('(display-mode: standalone)');
    const hide = () => { prompt = null; setPlatform(null); };
    const capture = (event: Event) => {
      event.preventDefault();
      prompt = event as InstallPrompt;
    };
    window.addEventListener('beforeinstallprompt', capture);
    const detect = () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if ('GatekeepAndroidPlayback' in window || standalone.matches ||
          (navigator as Navigator & { standalone?: boolean }).standalone) return hide();
      setPlatform(/Android/i.test(navigator.userAgent) ? 'android' : ios ? 'ios' : 'desktop');
    };
    detect();
    standalone.addEventListener?.('change', detect);
    window.addEventListener('appinstalled', hide);
    return () => {
      standalone.removeEventListener?.('change', detect);
      window.removeEventListener('appinstalled', hide);
      window.removeEventListener('beforeinstallprompt', capture);
    };
  }, []);
  return platform;
}

const hintKey = 'gatekeep.installHintUntil.v1';
const fiveMinutes = 5 * 60_000;

export function PlayerInstallHint() {
  const platform = useInstallPlatform();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!platform) return;
    const now = Date.now();
    let until = now + fiveMinutes;
    try {
      const saved = localStorage.getItem(hintKey);
      if (saved === null) localStorage.setItem(hintKey, String(until));
      else until = Math.min(until, Number(saved));
    } catch { /* Private browsing can limit persistence to this page. */ }
    if (!(until > now)) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), until - now);
    return () => clearTimeout(timer);
  }, [platform]);

  if (!visible || !platform) return null;
  function dismiss() {
    setVisible(false);
    try { localStorage.setItem(hintKey, '0'); } catch { /* Storage unavailable. */ }
  }
  return (
    <aside aria-label="Install Gatekeep" className="fixed left-1/2 top-[calc(3.75rem+env(safe-area-inset-top,0px))] z-[36] w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-3xl border border-white/15 bg-neutral-950/95 pr-10 text-white shadow-lg sm:top-[4.5rem]">
      <InstallPromptButton compact onDownload={dismiss} />
      <button type="button" onClick={dismiss} aria-label="Dismiss install suggestion"
        className="absolute right-0 top-0 grid h-10 w-10 place-items-center rounded-full text-neutral-400 hover:text-white">
        <X size={15} />
      </button>
    </aside>
  );
}

export function InstallPromptButton({ profile = false, compact = false, onDownload }: {
  profile?: boolean;
  compact?: boolean;
  onDownload?: () => void;
}) {
  const platform = useInstallPlatform();
  const choices = useRef<HTMLDialogElement>(null);
  const [help, setHelp] = useState(false);

  if (!platform) return null;
  const label = platform === 'android' ? 'Download for Android'
    : platform === 'ios' ? 'Add to Home Screen' : 'Install on this computer';
  const className = profile ? styles.listRow
    : compact ? 'flex min-h-10 items-center justify-center gap-2 rounded-full pl-4 pr-1 text-xs font-medium text-white hover:text-emerald-200'
    : 'mt-5 flex min-h-11 w-full items-center justify-center gap-2 text-sm text-neutral-400 transition-colors hover:text-white';
  const content = profile ? (
    <span className={styles.rowLeft}>
      <span className={styles.rowIcon}><Download size={17} /></span>
      <span className={styles.rowTitle}>{label}</span>
    </span>
  ) : <><Download size={15} />{label}</>;

  if (platform === 'android') {
    return <>
      <button type="button" className={className} aria-haspopup="dialog"
        onClick={() => { setHelp(false); choices.current?.showModal(); }}>{content}</button>
      <dialog ref={choices} aria-label="Gatekeep for Android"
        className="fixed inset-0 m-auto w-[min(23rem,calc(100vw-2rem))] max-h-[90dvh] overflow-auto rounded-3xl border border-white/15 bg-[#101114] p-5 text-left text-white shadow-2xl backdrop:bg-black/70">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">Gatekeep for Android</h2>
          <button type="button" aria-label="Close install options" onClick={() => choices.current?.close()}
            className="grid h-9 w-9 place-items-center rounded-full bg-white/5"><X size={17} /></button>
        </div>
        <button type="button" onClick={install} className="min-h-11 w-full rounded-full bg-white px-4 text-sm font-semibold text-black">
          Add to Home Screen
        </button>
        <p role="status" className="mt-2 text-sm leading-relaxed text-neutral-300">
          {help ? 'Open your browser menu and choose Add to Home screen or Install app.'
            : 'Open the web player from your Home Screen. No APK needed.'}
        </p>
        <div className="mt-5 border-t border-white/10 pt-4">
          <a className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-white underline underline-offset-4"
            href={`/downloads/Gatekeep-${release.version}.apk`} download
            onClick={() => { choices.current?.close(); if (onDownload) window.setTimeout(onDownload, 0); }}>
            <Download size={15} /> Download APK · v{release.version}
          </a>
          <p className="mt-1 text-sm leading-relaxed text-neutral-400">
            The standalone app includes Android playback controls. This file comes from Gatekeep outside the app store. If Android blocks it, use the web player above.
          </p>
        </div>
      </dialog>
    </>;
  }
  async function install() {
    if (platform !== 'ios' && prompt) {
      const event = prompt;
      prompt = null;
      try { await event.prompt(); return; } catch { /* show manual steps */ }
    }
    setHelp(value => !value);
  }
  return <>
    <button type="button" className={className} aria-expanded={help} onClick={install}>{content}</button>
    {help && <p role="status" className="px-4 pb-4 text-sm leading-relaxed text-neutral-400">
      {platform === 'ios'
        ? 'In Safari, tap Share, then Add to Home Screen. Tap Add to confirm.'
        : 'Open the browser menu and choose Install Gatekeep or Create shortcut. In Safari on Mac, use File → Add to Dock. You can also drag the address bar icon to your desktop.'}
    </p>}
  </>;
}
