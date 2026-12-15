type Tone = { hue: number; saturation: number; rgb: number[] };
type CoverPalette = { primary: string; accent: string; muted: string };

export const neutralCover: CoverPalette = {
  primary: '#b4c2cf', accent: '#e1e7ef', muted: '#667384',
};

export function coverPalette(pixels: Uint8ClampedArray): CoverPalette {
  const buckets = new Map<number, Tone[]>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const range = max - min;
    if (max + min < 52 || max + min > 458 || range < 26) continue;
    const saturation = range / max;
    if (saturation < 0.18) continue;
    const sector = max === r ? (g - b) / range
      : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
    const hue = (sector * 60 + 360) % 360;
    const key = (Math.round(hue / 20) % 18) * 3 + Math.min(2, Math.floor(saturation * 3));
    const group = buckets.get(key) ?? [];
    group.push({ hue, saturation, rgb: [r, g, b] });
    buckets.set(key, group);
  }

  // Select a real pixel nearest the group mean so gradients retain their original hues.
  const tones = Array.from(buckets.values(), group => {
    const mean = [0, 0, 0];
    for (const { rgb } of group) for (let c = 0; c < 3; c++) mean[c] += rgb[c] / group.length;
    const distance = ({ rgb }: Tone) => rgb.reduce((d, v, c) => d + (v - mean[c]) ** 2, 0);
    const tone = group.reduce((a, b) => distance(a) <= distance(b) ? a : b);
    return { ...tone, count: group.length, color: 'rgb(' + tone.rgb.join(' ') + ')' };
  }).sort((a, b) => b.count - a.count);
  const primary = tones[0];
  if (!primary) return neutralCover;

  const candidates = tones.slice(1).filter(t => t.count >= Math.max(2, primary.count * 0.02));
  const score = (tone: typeof primary) => {
    const delta = Math.abs(tone.hue - primary.hue);
    return Math.min(delta, 360 - delta) * tone.saturation * Math.sqrt(tone.count);
  };
  const accent = candidates.sort((a, b) => score(b) - score(a))[0] ?? primary;
  const muted = candidates.filter(t => t !== accent).sort((a, b) => a.saturation - b.saturation)[0];
  return {
    primary: primary.color,
    accent: accent.color,
    muted: muted?.color ?? 'color-mix(in srgb, ' + primary.color + ' 56%, #36404c)',
  };
}

export function applyCoverPalette(image?: HTMLImageElement) {
  let colors = neutralCover;
  if (image) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 32;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(image, 0, 0, 32, 32);
        colors = coverPalette(ctx.getImageData(0, 0, 32, 32).data);
      }
    } catch {
      // An opaque response or a failed decode must not leave the previous track's tint.
    }
  }
  const style = document.documentElement.style;
  style.setProperty('--cover-primary', colors.primary);
  style.setProperty('--cover-accent', colors.accent);
  style.setProperty('--cover-muted', colors.muted);
}
