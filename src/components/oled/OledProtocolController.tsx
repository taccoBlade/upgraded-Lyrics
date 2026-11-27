'use client';

import { useEffect } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';

const OLED_SHIFT_INTERVAL_MS = 45000;
const OLED_IDLE_TIMEOUT_MS = 20000;

/**
 * OLED PROTOCOL Global Display Controller
 * Extends EREBOS into a pure-black, low-luminance global display profile with
 * periodic pixel-shifting of persistent HUD chrome and gradual idle dimming.
 * May help reduce persistent static content exposure on OLED screens,
 * though it cannot guarantee prevention of burn-in.
 */
export function OledProtocolController() {
  const isOledProtocol = usePlayerStore((s) => s.isOledProtocol);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;

    if (!isOledProtocol) {
      root.removeAttribute('data-oled');
      root.removeAttribute('data-oled-idle');
      root.style.removeProperty('--oled-shift-x');
      root.style.removeProperty('--oled-shift-y');
      return;
    }

    root.setAttribute('data-oled', 'true');

    // 1. Periodic subtle pixel-shift (±2.5px circular orbit) every 45s
    let step = 0;
    const applyShift = () => {
      const angle = (step * Math.PI) / 4;
      const dx = Math.cos(angle) * 2.5;
      const dy = Math.sin(angle) * 2.5;
      root.style.setProperty('--oled-shift-x', `${dx.toFixed(2)}px`);
      root.style.setProperty('--oled-shift-y', `${dy.toFixed(2)}px`);
      step = (step + 1) % 8;
    };
    applyShift();
    const shiftTimer = window.setInterval(applyShift, OLED_SHIFT_INTERVAL_MS);

    // 2. Gradual inactivity dimming after 20s idle
    let idleTimer: number | null = null;
    const resetIdle = () => {
      root.removeAttribute('data-oled-idle');
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        root.setAttribute('data-oled-idle', 'true');
      }, OLED_IDLE_TIMEOUT_MS);
    };

    resetIdle();
    const events: (keyof WindowEventMap)[] = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'wheel'];
    for (const ev of events) {
      window.addEventListener(ev, resetIdle, { passive: true });
    }

    return () => {
      window.clearInterval(shiftTimer);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      for (const ev of events) {
        window.removeEventListener(ev, resetIdle);
      }
      root.removeAttribute('data-oled');
      root.removeAttribute('data-oled-idle');
      root.style.removeProperty('--oled-shift-x');
      root.style.removeProperty('--oled-shift-y');
    };
  }, [isOledProtocol]);

  return null;
}
