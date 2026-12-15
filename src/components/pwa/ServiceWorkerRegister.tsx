'use client';

import { useEffect } from 'react';

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const isLocalHost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    if (process.env.NODE_ENV !== 'production' || isLocalHost) {
      navigator.serviceWorker.getRegistrations?.().then((regs) => {
        regs.forEach((r) => {
          void r.unregister();
        });
      });
      if ('caches' in window) {
        caches.keys().then((keys) => {
          keys
            .filter((k) => k.startsWith('gatekeep-assets-') || k.startsWith('vibesync-cache-'))
            .forEach((k) => {
              void caches.delete(k);
            });
        });
      }
      return;
    }

    if (window.location.protocol.startsWith('http')) {
      const register = () => {
        navigator.serviceWorker
          .register('/sw.js')
          .catch((error) => {
            console.warn('[VibeSync PWA] ServiceWorker registration failed:', error);
          });
      };
      if (document.readyState === 'complete') register();
      else window.addEventListener('load', register, { once: true });
      return () => window.removeEventListener('load', register);
    }
  }, []);

  return null;
}
