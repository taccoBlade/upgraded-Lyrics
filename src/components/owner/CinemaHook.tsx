import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MULTILINGUAL_FALLBACK_STACK } from '@/lib/typographyEngine';
import { VIDEO_HOOK_PRESETS } from './productionKit';
import styles from './OwnerCreative.module.css';

export const fonts = [
  { name: 'Neo Poster', face: 'Archivo', weight: 900, tracking: '-.04em', italic: true, upper: true },
  { name: 'Heavy Slab', face: 'Bowlby One SC', weight: 400, tracking: '-.02em' },
  { name: 'Street Marker', face: 'Permanent Marker', weight: 400, tilt: true },
  { name: 'Typewriter Noir', face: 'Special Elite', weight: 400 },
  { name: 'Pixel Arcade', face: 'Silkscreen', weight: 700, upper: true },
  { name: 'Editorial Serif', face: 'Playfair Display', weight: 700, tracking: '-.015em' },
  { name: 'Swiss Grotesk', face: 'Space Grotesk', weight: 700, tracking: '-.025em' },
  { name: 'Cyber HUD', face: 'Rajdhani', weight: 700, tracking: '.02em' },
  { name: 'Dev Terminal', face: 'JetBrains Mono', weight: 700, tracking: '.035em' },
  { name: 'Retro Terminal', face: 'Space Mono', weight: 700 },
  { name: 'Tape Archive', face: 'Courier Prime', weight: 700, italic: true },
  { name: 'Hardware Label', face: 'IBM Plex Mono', weight: 600, tracking: '.015em' },
  { name: 'Code Trace', face: 'Fira Code', weight: 600 },
  { name: 'Indie Clean', face: 'Plus Jakarta Sans', weight: 800, tracking: '-.03em' },
  { name: 'Modern Minimal', face: 'Manrope', weight: 800, tracking: '-.025em' },
  { name: 'Whisper Mono', face: 'DM Mono', weight: 500, italic: true },
];

const matches: Record<string, string> = {
  PUNK: 'Street Marker', FLORA: 'Editorial Serif', 'LEFT ON READ': 'Modern Minimal',
  TYPEWRITER: 'Typewriter Noir', 'JS TERMINAL': 'Dev Terminal', 'CRAFT WORLD': 'Pixel Arcade',
  THERMAL: 'Heavy Slab', EDITORIAL: 'Neo Poster', ATLAS: 'Swiss Grotesk', VINYL: 'Tape Archive',
  STELLAR: 'Whisper Mono', DEPTH: 'Whisper Mono', VOID: 'Indie Clean',
};

export const treatments = ['Gold', 'Ink', 'White', 'Glass'] as const;
export type Treatment = typeof treatments[number];
export type HookStyle = {
  treatment: Treatment;
  top: number;
  name: string;
  casing: 'none' | 'uppercase' | 'lowercase';
  italic: boolean;
  size: number;
};

export function preset(name: string, previous?: HookStyle): HookStyle {
  const font = fonts.find(f => f.name === name) ?? fonts[13];
  return {
    name: font.name, italic: !!font.italic, casing: font.upper ? 'uppercase' : 'none',
    treatment: previous?.treatment ?? 'Gold', top: previous?.top ?? 26, size: previous?.size ?? 100,
  };
}

export function treatmentStyle(treatment: Treatment): HookStyle {
  return {
    ...preset(treatment === 'Glass' ? 'Indie Clean' : 'Editorial Serif'),
    treatment, top: treatment === 'Glass' ? 12 : treatment === 'Gold' ? 26 : 21,
  };
}

export function matchFont(theme: string) {
  return matches[theme] ?? 'Indie Clean';
}

export const hookKey = 'gatekeep.cinema-hook.v1';
export function loadStyle(): HookStyle {
  try {
    const value = JSON.parse(localStorage.getItem(hookKey) || 'null');
    if (value && treatments.includes(value.treatment) && Number.isInteger(value.top) && value.top >= 8 && value.top <= 38 &&
        fonts.some(f => f.name === value.name) && ['none', 'uppercase', 'lowercase'].includes(value.casing) &&
        typeof value.italic === 'boolean' && Number.isInteger(value.size) && value.size >= 75 && value.size <= 135) return value;
  } catch { /* Private browsing may disable storage. */ }
  return treatmentStyle('Gold');
}

export function hookText(override: string | null, csv?: string, treatment: Treatment = 'Gold') {
  return override !== null ? override.trim() : csv?.trim() || VIDEO_HOOK_PRESETS[treatments.indexOf(treatment)];
}

export function HookPill({ text, look, live = false }: { text: string; look: HookStyle; live?: boolean }) {
  const [visible, setVisible] = useState(true);
  const wrapper = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = wrapper.current;
    const container = el?.parentElement;
    if (!el || !container || !visible) return;
    // Fit long custom copy without shrinking the stage or clipping the text.
    const fit = () => {
      el.style.removeProperty('font-size');
      const ceiling = (live ? window.innerHeight : container.clientHeight) * (1 - look.top / 100) - 12;
      let px = parseFloat(getComputedStyle(el).fontSize);
      while (el.offsetHeight > ceiling && px > 10) {
        px = Math.max(10, px * .92);
        el.style.fontSize = px + 'px';
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [text, look, live, visible]);
  useEffect(() => {
    if (!live) return;
    const timer = setTimeout(() => setVisible(false), 5200);
    return () => clearTimeout(timer);
  }, [live]);
  if (!text || !visible) return null;
  const font = fonts.find(f => f.name === look.name) ?? fonts[13];
  const face = font.face === 'JetBrains Mono' ? 'var(--font-mono, "JetBrains Mono")' : `"${font.face}"`;
  const glass = look.treatment === 'Glass';
  return (
    <div ref={wrapper} className={live ? styles.onAir : styles.proof} aria-hidden={live}
      data-treatment={look.treatment} style={{ top: live ? `max(${look.top}dvh, env(safe-area-inset-top, 0px))` : `${look.top}%` }}>
      <div className={glass ? styles.glass : styles.pov}>
        {glass && <span className={styles.eyebrow}>GATEKEEP.</span>}
        <span className={styles.hookText} dir="auto" style={{
          fontFamily: `${face}, ${MULTILINGUAL_FALLBACK_STACK}`,
          fontSize: `${look.size}%`, fontWeight: font.weight, fontStyle: look.italic ? 'italic' : 'normal',
          letterSpacing: font.tracking ?? 'normal', textTransform: look.casing,
          transform: font.tilt ? 'rotate(-1.5deg)' : undefined,
        }}>{text}</span>
      </div>
    </div>
  );
}
