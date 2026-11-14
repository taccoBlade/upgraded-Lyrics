/**
 * Gatekeep Album Art Direction & Theme Engine
 * 
 * Dynamically analyzes album artwork (via CORS-safe Canvas downsampling & color clustering)
 * and generates a cinematic, contrast-calibrated art-direction configuration.
 * Adapts palettes, lighting temperature, mood, and layout strategies (portrait, landscape, centered, abstract, typographic).
 */

export interface AlbumPalette {
  primary: string;       // Deep ambient atmospheric base (e.g. #0B3325)
  secondary: string;     // Midtone atmospheric shadow (e.g. #102018)
  accent: string;        // Vibrant luminescent accent for active words/trails (e.g. #28E878)
  highlight: string;     // Secondary sheen/flare tone (e.g. #D6C58A)
  background: string;    // Deep cinematic background void (e.g. #030A08)
  glow: string;          // Radiant glow rgba for light trails & active word drop-shadows
}

export type CompositionType = 'portrait' | 'centered' | 'landscape' | 'abstract' | 'typographic';

export interface AlbumArtConfig {
  palette: AlbumPalette;
  lighting: {
    temperature: 'warm' | 'cool' | 'neutral';
    intensity: number;      // 0.3 - 1.0
    luminance: number;      // 0.0 - 1.0
    saturation: number;     // 0.0 - 1.0
  };
  composition: {
    type: CompositionType;
    subjectPosition: 'right' | 'center' | 'left' | 'full';
    lyricAlignment: 'left' | 'center';
  };
  mood: 'euphoric' | 'moody' | 'monochrome' | 'warm-vintage' | 'radiant';
}

export const DEFAULT_ALBUM_CONFIG: AlbumArtConfig = {
  palette: {
    primary: '#0B3325',
    secondary: '#102018',
    accent: '#1ED760',
    highlight: '#00FFA3',
    background: '#040807',
    glow: 'rgba(30, 215, 96, 0.85)',
  },
  lighting: {
    temperature: 'cool',
    intensity: 0.65,
    luminance: 0.2,
    saturation: 0.75,
  },
  composition: {
    type: 'portrait',
    subjectPosition: 'right',
    lyricAlignment: 'left',
  },
  mood: 'radiant',
};

// Internal cache for extracted album artwork configurations
const configCache = new Map<string, AlbumArtConfig>();

/**
 * Converts RGB tuple to hex code #RRGGBB
 */
function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

/**
 * Converts RGB to HSL
 */
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return [h * 360, s, l];
}

/**
 * Creates an intensified, vibrant hex from HSL
 */
function hslToHex(h: number, s: number, l: number): string {
  h = (h % 360 + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;

  if (0 <= h && h < 60) {
    r = c; g = x; b = 0;
  } else if (60 <= h && h < 120) {
    r = x; g = c; b = 0;
  } else if (120 <= h && h < 180) {
    r = 0; g = c; b = x;
  } else if (180 <= h && h < 240) {
    r = 0; g = x; b = c;
  } else if (240 <= h && h < 300) {
    r = x; g = 0; b = c;
  } else if (300 <= h && h < 360) {
    r = c; g = 0; b = x;
  }

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

/**
 * Generates an AlbumArtConfig from provided fallback palette hexes
 */
export function deriveConfigFromPalette(palette: [string, string, string, string] | string[]): AlbumArtConfig {
  const p0 = palette[0] || '#030A08';
  const p1 = palette[1] || '#0B3325';
  const p2 = palette[2] || '#1ED760';
  const p3 = palette[3] || '#00FFA3';

  return {
    palette: {
      primary: p1,
      secondary: p0,
      accent: p2,
      highlight: p3,
      background: '#040706',
      glow: `${p2}CC`,
    },
    lighting: {
      temperature: 'cool',
      intensity: 0.7,
      luminance: 0.25,
      saturation: 0.8,
    },
    composition: {
      type: 'portrait',
      subjectPosition: 'right',
      lyricAlignment: 'left',
    },
    mood: 'radiant',
  };
}

/**
 * Analyzes an HTMLImageElement or ImageBitmap directly to build the full dynamic art-direction config.
 * Handles edge luminosity, subject position heuristics, and color mood classification.
 */
export function analyzeAlbumArtwork(
  img: HTMLImageElement,
  fallbackPalette?: [string, string, string, string]
): AlbumArtConfig {
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    return fallbackPalette ? deriveConfigFromPalette(fallbackPalette) : DEFAULT_ALBUM_CONFIG;
  }

  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallbackPalette ? deriveConfigFromPalette(fallbackPalette) : DEFAULT_ALBUM_CONFIG;

    const sampleW = 64;
    const sampleH = 64;
    canvas.width = sampleW;
    canvas.height = sampleH;
    ctx.drawImage(img, 0, 0, sampleW, sampleH);

    const imgData = ctx.getImageData(0, 0, sampleW, sampleH).data;
    const totalPixels = sampleW * sampleH;

    let totalR = 0, totalG = 0, totalB = 0;
    let totalSat = 0, totalLum = 0;

    // Collect weighted color clusters
    interface ColorSample {
      r: number;
      g: number;
      b: number;
      h: number;
      s: number;
      l: number;
      weight: number;
      x: number;
      y: number;
    }

    const samples: ColorSample[] = [];
    let leftLuminance = 0;
    let rightLuminance = 0;
    let centerLuminance = 0;
    let leftCount = 0;
    let rightCount = 0;
    let centerCount = 0;

    for (let y = 0; y < sampleH; y += 2) {
      for (let x = 0; x < sampleW; x += 2) {
        const i = (y * sampleW + x) * 4;
        const r = imgData[i];
        const g = imgData[i + 1];
        const b = imgData[i + 2];
        const a = imgData[i + 3];

        if (a < 128) continue;

        totalR += r;
        totalG += g;
        totalB += b;

        const [h, s, l] = rgbToHsl(r, g, b);
        totalSat += s;
        totalLum += l;

        // Spatial luminance tracking to detect subject offset
        if (x < sampleW * 0.38) {
          leftLuminance += l;
          leftCount++;
        } else if (x > sampleW * 0.62) {
          rightLuminance += l;
          rightCount++;
        } else {
          centerLuminance += l;
          centerCount++;
        }

        // Vibrant accent weighting: prefer saturated colors with moderate lightness
        const satWeight = s * 2.0;
        const lumWeight = 1.0 - Math.abs(l - 0.55) * 1.5;
        const weight = Math.max(0.05, satWeight * lumWeight);

        samples.push({ r, g, b, h, s, l, weight, x, y });
      }
    }

    const validCount = samples.length || 1;
    const avgLum = totalLum / validCount;
    const avgSat = totalSat / validCount;
    const avgR = totalR / validCount;
    const avgG = totalG / validCount;
    const avgB = totalB / validCount;

    // Determine temperature
    const isWarm = avgR > avgB + 15;
    const isCool = avgB > avgR + 15;
    const temperature: 'warm' | 'cool' | 'neutral' = isWarm ? 'warm' : isCool ? 'cool' : 'neutral';

    // Sort samples by accent vibrancy
    samples.sort((a, b) => b.weight - a.weight);

    // Pick top vibrant accent
    let accentHex = '#1ED760';
    let highlightHex = '#00FFA3';
    let primaryHex = '#0B3325';
    let secondaryHex = '#102018';
    let backgroundHex = '#030806';

    if (avgSat < 0.12) {
      // Monochromatic album
      accentHex = '#E5E7EB';
      highlightHex = '#FFFFFF';
      primaryHex = '#1F2937';
      secondaryHex = '#111827';
      backgroundHex = '#05070A';
    } else if (samples.length > 0) {
      const topVibrant = samples[0];
      // Boost accent saturation and tune brightness for typography readability
      const boostedAccentL = Math.max(0.48, Math.min(0.68, topVibrant.l));
      const boostedAccentS = Math.min(1.0, topVibrant.s * 1.35 + 0.25);
      accentHex = hslToHex(topVibrant.h, boostedAccentS, boostedAccentL);

      // Highlight: complementary or shifted analog hue with higher lightness
      const highlightH = (topVibrant.h + 25) % 360;
      highlightHex = hslToHex(highlightH, Math.min(1.0, boostedAccentS * 0.9), Math.min(0.85, boostedAccentL + 0.18));

      // Deep atmospheric primary and secondary shadows derived from dominant color
      const [domH] = rgbToHsl(avgR, avgG, avgB);
      primaryHex = hslToHex(domH, Math.min(0.6, avgSat + 0.1), 0.12);
      secondaryHex = hslToHex((domH + 15) % 360, Math.min(0.5, avgSat), 0.07);
      backgroundHex = hslToHex(domH, 0.4, 0.03);
    }

    // Heuristic composition detection
    const leftDensity = leftCount > 0 ? leftLuminance / leftCount : 0;
    const rightDensity = rightCount > 0 ? rightLuminance / rightCount : 0;
    const centerDensity = centerCount > 0 ? centerLuminance / centerCount : 0;

    let compositionType: CompositionType = 'portrait';
    let subjectPosition: 'right' | 'center' | 'left' | 'full' = 'right';
    let lyricAlignment: 'left' | 'center' = 'left';

    if (avgSat < 0.08 && avgLum > 0.4) {
      compositionType = 'typographic';
      subjectPosition = 'right';
    } else if (Math.abs(leftDensity - rightDensity) < 0.06 && centerDensity > leftDensity + 0.08) {
      compositionType = 'centered';
      subjectPosition = 'center';
    } else if (leftDensity > rightDensity + 0.12) {
      // Subject on left
      compositionType = 'portrait';
      subjectPosition = 'left';
    } else if (Math.abs(leftDensity - rightDensity) < 0.04 && Math.abs(centerDensity - rightDensity) < 0.04) {
      // Landscape or uniform abstract texture
      compositionType = 'abstract';
      subjectPosition = 'full';
    } else {
      // Classic portrait with subject on right
      compositionType = 'portrait';
      subjectPosition = 'right';
    }

    // Mood determination
    let mood: 'euphoric' | 'moody' | 'monochrome' | 'warm-vintage' | 'radiant' = 'radiant';
    if (avgSat < 0.14) {
      mood = 'monochrome';
    } else if (avgLum < 0.22) {
      mood = 'moody';
    } else if (isWarm && avgLum > 0.35) {
      mood = 'warm-vintage';
    } else if (avgSat > 0.65) {
      mood = 'euphoric';
    }

    return {
      palette: {
        primary: primaryHex,
        secondary: secondaryHex,
        accent: accentHex,
        highlight: highlightHex,
        background: backgroundHex,
        glow: `${accentHex}DD`,
      },
      lighting: {
        temperature,
        intensity: Math.max(0.4, Math.min(1.0, avgSat * 0.8 + 0.3)),
        luminance: avgLum,
        saturation: avgSat,
      },
      composition: {
        type: compositionType,
        subjectPosition,
        lyricAlignment,
      },
      mood,
    };
  } catch {
    return fallbackPalette ? deriveConfigFromPalette(fallbackPalette) : DEFAULT_ALBUM_CONFIG;
  }
}

/**
 * Hook or helper to get cached or extracted artwork config asynchronously
 */
export async function getAlbumArtConfig(
  albumArtUrl: string | undefined,
  fallbackPalette?: [string, string, string, string]
): Promise<AlbumArtConfig> {
  if (!albumArtUrl) {
    return fallbackPalette ? deriveConfigFromPalette(fallbackPalette) : DEFAULT_ALBUM_CONFIG;
  }

  if (configCache.has(albumArtUrl)) {
    return configCache.get(albumArtUrl)!;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const config = analyzeAlbumArtwork(img, fallbackPalette);
      configCache.set(albumArtUrl, config);
      resolve(config);
    };
    img.onerror = () => {
      const fallback = fallbackPalette ? deriveConfigFromPalette(fallbackPalette) : DEFAULT_ALBUM_CONFIG;
      configCache.set(albumArtUrl, fallback);
      resolve(fallback);
    };
    img.src = albumArtUrl;
  });
}
