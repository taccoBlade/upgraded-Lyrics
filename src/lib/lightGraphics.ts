import { useSyncExternalStore } from 'react';

// Keep the full effects on desktop and higher-memory Android devices.
function deviceDefault() {
  if (typeof window === 'undefined' || !('GatekeepAndroidPlayback' in window)) return false;
  const native = (window as Window & { gatekeepLightGraphics?: boolean }).gatekeepLightGraphics;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return native ?? (memory !== undefined ? memory <= 2 : navigator.hardwareConcurrency <= 4);
}

const key = 'gatekeep.lite';
let preference: boolean | undefined;
let loaded = false;

export function lightGraphics() {
  if (typeof window === 'undefined') return false;
  if (!loaded) {
    loaded = true;
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) preference = stored === '1';
    } catch {}
  }
  return preference ?? deviceDefault();
}

export function setLiteMode(value: boolean) {
  loaded = true;
  preference = value;
  try { localStorage.setItem(key, value ? '1' : '0'); } catch {}
  window.dispatchEvent(new Event(key));
}

function subscribe(notify: () => void) {
  const sync = (e: StorageEvent) => {
    if (e.key === key) { loaded = false; preference = undefined; notify(); }
  };
  window.addEventListener(key, notify);
  window.addEventListener('storage', sync);
  return () => {
    window.removeEventListener(key, notify);
    window.removeEventListener('storage', sync);
  };
}

export function useLiteMode() {
  return useSyncExternalStore(subscribe, lightGraphics, () => false);
}
