'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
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

export function InstallPromptButton({ profile = false }: { profile?: boolean }) {
  const platform = useInstallPlatform();
  const [help, setHelp] = useState(false);

  if (!platform) return null;
  const label = platform === 'android' ? 'Download for Android'
    : platform === 'ios' ? 'Add to Home Screen' : 'Install on this computer';
  const className = profile ? styles.listRow
    : 'mt-5 flex min-h-11 w-full items-center justify-center gap-2 text-sm text-neutral-400 transition-colors hover:text-white';
  const content = profile ? (
    <span className={styles.rowLeft}>
      <span className={styles.rowIcon}><Download size={17} /></span>
      <span className={styles.rowTitle}>{label}</span>
    </span>
  ) : <><Download size={15} />{label}</>;

  if (platform === 'android') {
    return <a className={className} href={`/downloads/Gatekeep-${release.version}.apk`} download>{content}</a>;
  }
  async function install() {
    if (platform === 'desktop' && prompt) {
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
