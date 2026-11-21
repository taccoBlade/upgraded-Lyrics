'use client';

import { useEffect, useRef, type RefObject } from 'react';
import type { CinematicThemeId } from '@/data/cinematicThemes';
import { resolveWordSyncState, type SyncedWord } from '@/lib/wordSyncEngine';
import { usePlayerStore } from '@/stores/usePlayerStore';
import styles from './CinematicLyrics.module.css';
import { riverValley, sortedPlate } from './sceneEnvironments';

const turn = Math.PI * 2;
const fraction = (value: number) => value - Math.floor(value);
const noise = (seed: number) => fraction(Math.sin(seed * 78.233 + 11.3) * 43758.5453);
type Brush = CanvasRenderingContext2D;
const sortedImages = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

function sakura(ctx: Brush, width: number, height: number, t: number, gust: number, seed: number, density: number, ink = false) {
  const count = Math.round((width < 650 ? 39 : 72) * density);
  for (let i = 0; i < count; i++) {
    const n = seed + i * 13;
    const depth = noise(n);
    const phase = t * (.55 + depth * .6) + n;
    const direction = !ink && i % 3 === 0 ? -1 : 1;
    const fall = fraction(noise(n + 1) + direction * t * (.035 + depth * .065));
    const drift = t * (.012 + depth * .018) + Math.sin(phase) * .022 + gust * (.035 + .065 * depth);
    const x = fraction(noise(n + 2) + drift) * (width + 40) - 20;
    const size = 2 + 7 * depth * depth;
    ctx.save();
    ctx.translate(x, fall * (height + 40) - 20);
    ctx.rotate(phase * .8 + gust * .6);
    ctx.scale(size * (.24 + .76 * Math.abs(Math.cos(phase))), size);
    ctx.fillStyle = ink ? '#ad8078' : i % 4 === 0 ? '#ffe3de' : '#ed91b0';
    ctx.globalAlpha = .38 + .54 * depth;
    // Two lobes and a notched tip, like a single cherry petal viewed edge-on.
    ctx.beginPath();
    ctx.moveTo(0, 1.4);
    ctx.bezierCurveTo(-1.55, .15, -.95, -1.6, -.25, -1.15);
    ctx.lineTo(0, -.85);
    ctx.bezierCurveTo(1.15, -1.85, 1.28, -.4, 0, 1.4);
    ctx.fill();
    ctx.restore();
  }
}

function inkCircle(ctx: Brush, width: number, height: number, progress: number, seed: number, wordAge: number) {
  if (wordAge < 0 || wordAge > 1300) return;
  const fade = 1 - wordAge / 1300;
  const x = width * (.31 + .38 * progress);
  const y = height * (.62 + .025 * Math.sin(seed));
  const radius = Math.min(width, height) * (.014 + .025 * (1 - fade));
  const ink = ctx.createRadialGradient(x, y, 0, x, y, radius);
  ink.addColorStop(0, `rgba(74,45,35,${.10 * fade})`);
  ink.addColorStop(1, 'rgba(74,45,35,0)');
  ctx.fillStyle = ink;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function splice(ctx: Brush, image: HTMLImageElement, width: number, height: number, age: number, seed: number, strength: number) {
  if (age < 0 || age > 360 || !image.naturalWidth) return;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const w = image.naturalWidth * scale;
  const h = image.naturalHeight * scale;
  const decay = (1 - age / 360) ** 2 * strength;
  const frame = Math.floor(age / 75);
  for (let i = 0; i < 5; i++) {
    const y = noise(seed + i * 13) * height;
    const strip = height * (.015 + noise(i + seed + 3) * .105);
    const shift = (noise(frame + seed + i) - .5) * width * .29 * decay;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, width, strip);
    ctx.clip();
    ctx.globalAlpha = Math.min(.92, decay * 1.8);
    let source: CanvasImageSource = image;
    if (i === 2 && strength > .6) {
      let plate = sortedImages.get(image);
      if (!plate) {
        plate = sortedPlate(image);
        sortedImages.set(image, plate);
      }
      source = plate;
    }
    ctx.drawImage(source, (width - w) / 2 + shift, (height - h) / 2, w, h);
    ctx.fillStyle = i % 2 ? '#ec5e6755' : '#9ac5ce44';
    ctx.fillRect(0, y, width, 2);
    ctx.restore();
  }
}

export function SceneMotion({ mode, words, index, lineTime, seed, imageRef }: {
  mode: CinematicThemeId; words: SyncedWord[]; index: number; lineTime?: number;
  seed: number; imageRef: RefObject<HTMLImageElement | null>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lastTime = NaN;
    let width = 0;
    let height = 0;
    let hasPaint = true;
    function paint(force = false) {
      if (!canvas || !ctx || document.hidden) return;
      const state = usePlayerStore.getState();
      const time = state.currentTimeMs + state.syncOffsetMs;
      if (!force && (reduced.matches || Math.abs(time - lastTime) < 30)) return;
      lastTime = time;
      if (hasPaint) ctx.clearRect(0, 0, width, height);
      hasPaint = false;
      if (reduced.matches || !width || !height) return;
      const sync = resolveWordSyncState(words, time);
      const age = lineTime === undefined ? Infinity : time - lineTime;
      const wordAge = sync.activeWord ? time - sync.activeWord.startMs : Infinity;
      const phraseSeed = seed + Math.max(0, index) * 17;
      if (mode === 'suiboku') {
        canvas.parentElement?.style.setProperty('--ink-edge', Math.round(sync.wordProgress * 100) + '%');
        riverValley(ctx, width, height, time / 1000, seed);
        sakura(ctx, width, height, time / 2300, 0, seed, .12, true);
        inkCircle(ctx, width, height, sync.progress, phraseSeed, wordAge);
        const washPhase = (Math.max(time, 0) / 1000 + seed % 16) % 48;
        if (washPhase < 4) {
          const wash = ctx.createLinearGradient(0, 0, width, height * .1);
          const opacity = .32 * Math.sin(Math.PI * washPhase / 4);
          wash.addColorStop(0, 'rgba(236,225,206,0)');
          wash.addColorStop(washPhase / 4, 'rgba(236,225,206,' + opacity + ')');
          wash.addColorStop(1, 'rgba(236,225,206,0)');
          ctx.fillStyle = wash;
          ctx.fillRect(0, 0, width, height);
        }
      } else if (imageRef.current) {
        const duration = Math.max(1, state.currentTrack.durationMs);
        const progress = Math.max(0, Math.min(1, state.currentTimeMs / duration));
        const chapterAge = (progress * 4 % 1) * duration / 4;
        const recovery = chapterAge < 950 && progress < 1;
        const cut = age < 360 && index % 3 === 0;
        const damageAge = cut ? age : wordAge;
        if (!recovery && (!cut && (sync.activeWordIndex + index) % 5 !== 0 || damageAge > 360)) return;
        if (recovery) {
          for (let i = 0; i < 28; i++) {
            const remaining = Math.max(0, 1 - chapterAge / (270 + noise(seed + i) * 680));
            ctx.fillStyle = 'rgba(9,7,10,' + remaining * .77 + ')';
            ctx.fillRect((i % 7) * width / 7, Math.floor(i / 7) * height / 4, width / 7 + 1, height / 4 + 1);
          }
        }
        splice(ctx, imageRef.current, width, height, recovery ? chapterAge / 3 : damageAge, phraseSeed + sync.activeWordIndex, recovery || cut ? .75 + progress * .25 : .28);
      }
      hasPaint = true;
    }
    function resize() {
      if (!canvas || !ctx) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(true);
    }
    const refresh = () => paint(true);
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    resize();
    const unsubscribe = usePlayerStore.subscribe(() => paint());
    const image = imageRef.current;
    image?.addEventListener('load', refresh);
    reduced.addEventListener('change', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      unsubscribe();
      resizeObserver.disconnect();
      reduced.removeEventListener('change', refresh);
      image?.removeEventListener('load', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [mode, words, index, lineTime, seed, imageRef]);
  return <canvas ref={ref} className={styles.motion} aria-hidden="true" />;
}
