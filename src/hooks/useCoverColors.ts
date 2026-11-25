import { useEffect, useState } from 'react';

const neutral = { base: '#261b14', accent: '#b07746', light: '#d99257' };
type CoverColors = typeof neutral;
const cache = new Map<string, Promise<CoverColors>>();

function sampleCover(url: string): Promise<CoverColors> {
  const cached = cache.get(url);
  if (cached) return cached;
  const result = new Promise<CoverColors>((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onerror = () => resolve(neutral);
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 32;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(neutral);
        ctx.drawImage(image, 0, 0, 32, 32);
        const pixels = ctx.getImageData(0, 0, 32, 32).data;
        const bins = new Map<number, { count: number; r: number; g: number; b: number }>();
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] < 128) continue;
          const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
          const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
          const bin = bins.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
          bin.count++; bin.r += r; bin.g += g; bin.b += b;
          bins.set(key, bin);
        }
        const tones = Array.from(bins.values(), ({count,r,g,b}) => {
          const rgb = [r,g,b].map(channel => Math.round(channel / count));
          const brightness = Math.max(...rgb);
          const chroma = brightness - Math.min(...rgb);
          return { count, brightness, chroma, weight: count * (0.2 + (chroma / 255) * 4.0), color: 'rgb(' + rgb.join(' ') + ')' };
        }).sort((a,b) => b.count - a.count);
        if (!tones.length) return resolve(neutral);
        const chromatic = tones.filter(t => t.chroma > 22 && t.brightness > 40 && t.brightness < 245 && t.count >= 2).sort((a,b) => b.weight - a.weight);
        const lit = chromatic.length > 0 ? chromatic : tones.filter(t => t.brightness > 48 && t.count >= 2).sort((a,b) => b.weight - a.weight);
        const accent = (lit[0] ?? tones[0]).color;
        const base = (chromatic[1] ?? chromatic[0] ?? tones[0]).color;
        resolve({ base, accent, light: 'color-mix(in srgb,' + accent + ' 82%,white)' });
      } catch { resolve(neutral); }
    };
    image.src = url;
  });
  if (cache.size >= 32) cache.delete(cache.keys().next().value!);
  cache.set(url, result);
  return result;
}

export function useCoverColors(url?: string) {
  const [sample, setSample] = useState<{ url: string; colors: CoverColors }>();
  useEffect(() => {
    if (!url) return;
    let current = true;
    sampleCover(url).then(colors => { if (current) setSample({ url, colors }); });
    return () => { current = false; };
  }, [url]);
  return sample && sample.url === url ? sample.colors : neutral;
}
