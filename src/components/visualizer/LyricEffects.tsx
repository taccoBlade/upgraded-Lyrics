import { useEffect, useId, useRef, type RefObject } from 'react';
import { useReducedMotion } from 'framer-motion';
import { getLyricAnalyser } from '@/lib/audioAnalysis';
import type { LyricLine } from '@/lib/lrclib';
import { LyricBands } from '@/lib/lyricBands';
import { lightGraphics } from '@/lib/lightGraphics';
import { usePlayerStore } from '@/stores/usePlayerStore';
import './lyricEffects.css';

type Dust = { x: number; y: number; vx: number; vy: number; life: number; color: string };

// Sample the actual letter shapes once per word, before the line unmounts.
function capture(word: HTMLElement, stage: HTMLElement, pen: CanvasRenderingContext2D, density: number) {
  const rect = word.getBoundingClientRect();
  const base = stage.getBoundingClientRect();
  const style = getComputedStyle(word);
  const text = word.textContent?.trim();
  if (!text || !rect.width || !rect.height) return [];
  pen.canvas.width = Math.min(512, Math.ceil(rect.width));
  pen.canvas.height = Math.min(128, Math.ceil(rect.height));
  const { width, height } = pen.canvas;
  pen.font = style.fontWeight + ' ' + height * 0.8 + 'px ' + style.fontFamily;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(style.textTransform === 'uppercase' ? text.toUpperCase() : text, width / 2, height / 2, width);
  const pixels = pen.getImageData(0, 0, width, height).data;
  const dots: Dust[] = [];
  for (let i = 0; i < 600 && dots.length < 0.96 * density; i++) {
    const x = Math.floor(Math.random() * width);
    const y = Math.floor(Math.random() * height);
    if (pixels[(y * width + x) * 4 + 3] < 100) continue;
    dots.push({
      x: rect.left - base.left + x * rect.width / width,
      y: rect.top - base.top + y * rect.height / height,
      vx: Math.random() * 60 - 22, vy: -12 - Math.random() * 58,
      life: 0.45 + Math.random() * 0.55, color: style.color,
    });
  }
  return dots;
}

export function LyricEffects({ stage, mode, lyrics, vocalStress, remixConfig }: {
  remixConfig: import('@/lib/remix').Remix;
  stage: RefObject<HTMLDivElement | null>;
  mode: string;
  lyrics: LyricLine[];
  vocalStress: { current: number };
}) {
  const playing = usePlayerStore(s => s.isPlaying);
  const reduced = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const displacement = useRef<SVGFEDisplacementMapElement>(null);
  const id = 'mercury' + useId().replace(/[^a-z0-9]/gi, '');

  useEffect(() => {
    const root = stage.current;
    const layer = canvas.current;
    const ctx = layer?.getContext('2d');
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!playing || reduced || !root || !layer || !ctx || !pen || lightGraphics()) return;
    const resize = new ResizeObserver(() => {
      layer.width = root.clientWidth;
      layer.height = root.clientHeight;
    });
    resize.observe(root);
    const intensity = remixConfig.motion / 100;
    const bloom = remixConfig.bloom / 100;
    const tape = remixConfig.tape > 0 && intensity > 0 && (mode === 'thermal-flir' || mode === 'js-terminal');
    const ink = remixConfig.ink > 0 && (mode === 'xerox-89' || mode === 'unsent');
    const chrome = remixConfig.mercury > 0 && (mode === 'void' || mode === 'depth-flow');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const lineWords = new Set<HTMLElement>();
    function restoreLine() {
      for (const el of lineWords) el.removeAttribute('data-dissolving');
      lineWords.clear();
    }
    let released = false;
    let bands = new LyricBands();
    let bins = new Uint8Array(0);
    let frame = 0;
    let last = performance.now();
    let hit = -Infinity;
    let tear = -Infinity;
    let sustained = 0;
    let word: HTMLElement | null = null;
    let line = usePlayerStore.getState().activeLineIndex;
    let pending: Dust[] = [];
    let dust: Dust[] = [];
    let punch: Animation | undefined;
    let glitch: Animation | undefined;

    function clearWord() {
      if (!word) return;
      glitch?.cancel();
      word.removeAttribute('data-stress');
      word.removeAttribute('data-liquid');
      for (const prop of ['--weight', '--width', '--shine', '--split', '--warp', '--grain']) word.style.removeProperty(prop);
      word = null;
      sustained = 0;
    }

    const reset = () => {
      clearWord();
      restoreLine();
      vocalStress.current = 0;
      punch?.cancel();
      pending = [];
      dust = [];
      ctx.clearRect(0, 0, layer.width, layer.height);
      bands = new LyricBands();
    };

    const draw = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      if (lightGraphics() || motion.matches) {
        reset();
        return;
      }
      frame = requestAnimationFrame(draw);
      const analyser = getLyricAnalyser();
      if (!analyser || analyser.context.state !== 'running') {
        if (bins.length) {
          reset();
          bins = new Uint8Array(0);
        }
        return;
      }
      if (bins.length !== analyser.frequencyBinCount) bins = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(bins);
      const { kick, attack } = bands.update(bins, analyser.context.sampleRate, dt);
      const { bass, mids, highs } = bands;
      vocalStress.current = Math.min(1, mids * 1.65);
      const state = usePlayerStore.getState();
      const next = state.activeLineIndex;
      if (next !== line) {
        if (!released) {
          dust = next === line + 1 || next < 0 ? pending : [];
          ctx.clearRect(0, 0, layer.width, layer.height);
        }
        restoreLine();
        released = false;
        pending = [];
        line = next;
      }
      // An instrumental can leave the same line selected after the last sung word.
      const words = lyrics[line]?.words;
      const end = words?.[words.length - 1]?.endMs ?? lyrics[line + 1]?.timeMs ?? state.durationMs;
      const remaining = end - state.currentTimeMs - state.syncOffsetMs;
      if (!released && end > 0 && remaining < 120 && pending.length) {
        dust = pending;
        pending = [];
        for (const el of lineWords) el.dataset.dissolving = '';
        released = true;
      } else if (released && remaining > 300) {
        restoreLine();
        released = false;
      }
      if (remixConfig.impact > 0 && intensity > 0 && kick && now - hit > 210) {
        hit = now;
        const px = Math.min(4, (2 + 2 * bass) * intensity * remixConfig.impact / 100);
        punch = root.animate([{ translate: '0 ' + px + 'px' }, { translate: '0 -1px' }, { translate: '0 0' }],
          { duration: 145, easing: 'ease-out' });
      }
      const current = released || mode === 'type-garden' || mode === 'constellation' ? null : root.querySelector<HTMLElement>('[data-lyric-word="true"]');
      if (current !== word) {
        clearWord();
        word = current;
        if (word) {
          word.dataset.stress = ink ? 'ink' : tape ? 'tape' : 'voice';
          lineWords.add(word);
          if (remixConfig.dissolve) pending.push(...capture(word, root, pen, remixConfig.dissolve));
          if (pending.length > 700) pending.splice(0, pending.length - 700);
        }
      }
      if (word) {
        const stress = vocalStress.current;
        const split = Math.max(0, 1 - (now - hit) / 115);
        word.style.setProperty('--weight', String(Math.round(480 + stress * 410)));
        word.style.setProperty('--width', String(Math.round(99 + stress * 10)));
        word.style.setProperty('--shine', ((mids * 12 + highs * 9 + split * 12) * bloom).toFixed(1) + 'px');
        word.style.setProperty('--split', (split * 2).toFixed(1) + 'px');
        if (tape) word.style.setProperty('--grain', (highs * 0.5).toFixed(2));
        if (chrome) {
          sustained = mids > 0.24 ? sustained + dt : Math.max(0, sustained - dt * 2);
          if (sustained > 340) {
            word.dataset.liquid = '';
            word.style.setProperty('--warp', 'url(#' + id + ')');
            displacement.current?.setAttribute('scale', String(remixConfig.mercury / 100 * intensity * stress * (6 + 3 * Math.sin(now / 160))));
          } else word.removeAttribute('data-liquid');
        }
        if (tape && attack > 0.19 && now - tear > 320) {
          tear = now;
          glitch = word.animate([
            { clipPath: 'inset(15% 0 45%)', translate: remixConfig.tape / 20 + 'px 0' },
            { clipPath: 'inset(55% 0 12%)', translate: -remixConfig.tape / 25 + 'px 0' },
            { clipPath: 'inset(0)', translate: '0 0' },
          ], { duration: 88, easing: 'steps(3)' });
        }
      }
      if (dust.length) {
        ctx.clearRect(0, 0, layer.width, layer.height);
        for (let i = dust.length - 1; i >= 0; i--) {
          const p = dust[i];
          p.life -= dt / 900;
          if (p.life <= 0) { dust.splice(i, 1); continue; }
          p.x += p.vx * dt * intensity * (1 + highs * 2) / 1000;
          p.y += p.vy * dt * intensity * (1 + highs * 2) / 1000;
          ctx.globalAlpha = p.life;
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, 1.6 + highs, 1.6 + highs);
        }
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      reset();
    };
  }, [stage, mode, playing, reduced, id, lyrics, vocalStress, remixConfig]);

  return <>
    <canvas aria-hidden ref={canvas} className="absolute inset-0 w-full h-full pointer-events-none z-30" />
    <svg aria-hidden width="0" height="0" className="absolute pointer-events-none">
      <filter id={id} x="-20%" y="-30%" width="140%" height="160%">
        <feTurbulence type="fractalNoise" baseFrequency=".016 .045" result="ripple" />
        <feGaussianBlur in="SourceGraphic" stdDeviation="1.1" />
        <feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 5 -1.5" result="metal" />
        <feDisplacementMap ref={displacement} in="metal" in2="ripple" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  </>;
}
