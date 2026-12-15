import type { VisualizerMode } from '@/stores/usePlayerStore';

// Shared by the editor, link decoder and the server. Never accept raw CSS.
export const themeNames: Record<VisualizerMode, string> = {
  constellation: 'Constellation', 'type-garden': 'Flora', 'depth-flow': 'Depth Flow',
  'spotify-card-3d': 'Spotify Card', 'js-terminal': 'JS Terminal', overworld: 'Overworld',
  'swiss-editorial': 'Swiss Editorial', void: 'Void', 'thermal-flir': 'Thermal',
  'xerox-89': 'Xerox 89', unsent: 'Unsent',
};
export function isTheme(value: unknown): value is VisualizerMode {
  return typeof value === 'string' && Object.hasOwn(themeNames, value);
}

export const controls = {
  bloom: ['Bloom / glow', 0, 150, 100],
  grain: ['Film grain', 0, 100, 0],
  motion: ['Motion intensity', 0, 200, 100],
  scale: ['Lyric scale', 80, 130, 100],
  contrast: ['Contrast', 70, 140, 100],
  saturation: ['Saturation', 0, 180, 100],
  vignette: ['Vignette', 0, 100, 0],
  impact: ['Bass impact', 0, 150, 100],
  dissolve: ['Particle density', 0, 150, 100],
  mercury: ['Mercury distortion', 0, 180, 100],
  tape: ['Tape tear', 0, 180, 100],
  ink: ['Ink spread', 0, 180, 100],
  flowers: ['Flower intensity', 0, 180, 100],
  petals: ['Drifting petals', 0, 200, 100],
  sway: ['Stem sway', 0, 180, 100],
  stars: ['Star density', 0, 175, 100],
  trails: ['Trail width', 0, 200, 100],
  drift: ['Star drift', 0, 200, 100],
} as const;
export type Knob = keyof typeof controls;
export type Remix = Record<Knob, number> & { tint: string };
export const knobs = Object.keys(controls) as Knob[];
export const authentic = { ...Object.fromEntries(knobs.map(k => [k, controls[k][3]])), tint: '' } as Remix;

export function parseRemix(input: unknown): Remix | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const result = { ...authentic };
  for (const [key, value] of Object.entries(input)) {
    if (key === 'tint') {
      if (typeof value !== 'string' || (value !== '' && !/^#[\da-f]{6}$/i.test(value))) return null;
      result.tint = value;
    } else {
      if (!Object.hasOwn(controls, key) || typeof value !== 'number' || !Number.isInteger(value)) return null;
      const k = key as Knob;
      if (value < controls[k][1] || value > controls[k][2]) return null;
      result[k] = value;
    }
  }
  return result;
}

export function overrides(config: Remix) {
  return Object.fromEntries(Object.entries(config).filter(([key, value]) => value !== authentic[key as keyof Remix]));
}

export function encodeRemix(config: Remix) {
  return btoa(JSON.stringify(overrides(config))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function decodeRemix(code: string | null) {
  if (!code || code.length > 512 || !/^[\w-]+$/.test(code)) return null;
  try {
    return parseRemix(JSON.parse(atob(code.replaceAll('-', '+').replaceAll('_', '/'))));
  } catch { return null; }
}

// Link previews must not overwrite a listener's saved song or playlist preference.
export function linkedTheme() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const theme = params.get('theme');
  return isTheme(theme) && decodeRemix(params.get('remix')) ? theme : null;
}
