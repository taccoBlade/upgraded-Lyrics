'use client';

import { useEffect, useRef, type RefObject } from 'react';
import type { CinematicThemeId } from '@/data/cinematicThemes';
import { resolveWordSyncState, type SyncedWord } from '@/lib/wordSyncEngine';
import { usePlayerStore } from '@/stores/usePlayerStore';
import styles from './CinematicLyrics.module.css';
import { sortedPlate } from './sceneEnvironments';


const fraction = (value: number) => value - Math.floor(value);
const noise = (seed: number) => fraction(Math.sin(seed * 78.233 + 11.3) * 43758.5453);
type Brush = CanvasRenderingContext2D;
const sortedImages = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

function splice(ctx: Brush, image: HTMLImageElement, width: number, height: number, age: number, seed: number, strength: number, focus: number) {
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
    ctx.drawImage(source, (width - w) * focus + shift, (height - h) / 2, w, h);
    ctx.fillStyle = i % 2 ? '#ec5e6755' : '#9ac5ce44';
    ctx.fillRect(0, y, width, 2);
    ctx.restore();
  }
}

export function SceneMotion({ mode, words, index, lineTime, seed, imageRef, focus = .5 }: {
  mode: CinematicThemeId; words: SyncedWord[]; index: number; lineTime?: number;
  seed: number; imageRef: RefObject<HTMLImageElement | null>; focus?: number;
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
      if (imageRef.current) {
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
        splice(ctx, imageRef.current, width, height, recovery ? chapterAge / 3 : damageAge, phraseSeed + sync.activeWordIndex, recovery || cut ? .75 + progress * .25 : .28, focus);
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
  }, [mode, words, index, lineTime, seed, imageRef, focus]);
  return <canvas ref={ref} className={styles.motion} aria-hidden="true" />;
}
