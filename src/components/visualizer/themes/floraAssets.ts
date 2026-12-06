/**
 * Registry of separated, recolored, WebP-optimized botanical sprites stored in
 * `public/assets/flora/` (see `public/assets/flora/SOURCES.json` for URLs & licenses).
 * Used jointly by the SVG vine-growth engine (`FloraTakeoverOverlay`) and
 * the Type Garden lyric canvas (`TypeGardenTheme`) so every bloom and leaf belongs
 * to one cohesive velvet-crimson + cobalt-blue ecosystem.
 */

export type FloraRoseVariant = 'full' | 'half' | 'bud';

export interface FloraSpriteSpec {
  id: string;
  src: string;
  /** Render aspect ratio width / height */
  w: number;
  h: number;
  /** Normalized attachment point inside the sprite box (0..1) */
  anchorX: number;
  anchorY: number;
  /** Natural pointing direction of the asset in degrees (0 = right, -90 = up) */
  naturalAngleDeg: number;
}

export const FLORA_ROSE_SPRITES: Record<FloraRoseVariant, readonly FloraSpriteSpec[]> = {
  full: [
    {
      id: 'rose-full-engraved',
      src: '/assets/flora/rose-full-engraved.webp',
      w: 440,
      h: 405,
      anchorX: 0.5,
      anchorY: 0.52,
      naturalAngleDeg: 0,
    },
    {
      id: 'rose-full-redoute',
      src: '/assets/flora/rose-full-redoute.webp',
      w: 440,
      h: 404,
      anchorX: 0.5,
      anchorY: 0.52,
      naturalAngleDeg: 0,
    },
    {
      id: 'rose-full-woodcut',
      src: '/assets/flora/rose-full-woodcut.webp',
      w: 440,
      h: 422,
      anchorX: 0.5,
      anchorY: 0.52,
      naturalAngleDeg: 0,
    },
  ],
  half: [
    {
      id: 'rose-half-engraved',
      src: '/assets/flora/rose-half-engraved.webp',
      w: 360,
      h: 288,
      anchorX: 0.64,
      anchorY: 0.72,
      naturalAngleDeg: -135,
    },
  ],
  bud: [
    {
      id: 'bud-redoute-top',
      src: '/assets/flora/bud-redoute-top.webp',
      w: 220,
      h: 206,
      anchorX: 0.52,
      anchorY: 0.86,
      naturalAngleDeg: -90,
    },
    {
      id: 'bud-upright-a',
      src: '/assets/flora/bud-upright-a.webp',
      w: 147,
      h: 220,
      anchorX: 0.54,
      anchorY: 0.88,
      naturalAngleDeg: -90,
    },
    {
      id: 'bud-upright-b',
      src: '/assets/flora/bud-upright-b.webp',
      w: 164,
      h: 240,
      anchorX: 0.48,
      anchorY: 0.88,
      naturalAngleDeg: -85,
    },
    {
      id: 'bud-redoute-left',
      src: '/assets/flora/bud-redoute-left.webp',
      w: 220,
      h: 145,
      anchorX: 0.84,
      anchorY: 0.62,
      naturalAngleDeg: 175,
    },
  ],
};

export const FLORA_LEAF_SPRITES: readonly FloraSpriteSpec[] = [
  {
    id: 'leaf-engraved-single-a',
    src: '/assets/flora/leaf-engraved-single-a.webp',
    w: 193,
    h: 300,
    anchorX: 0.44,
    anchorY: 0.92,
    naturalAngleDeg: -82,
  },
  {
    id: 'leaf-engraved-single-b',
    src: '/assets/flora/leaf-engraved-single-b.webp',
    w: 280,
    h: 276,
    anchorX: 0.14,
    anchorY: 0.46,
    naturalAngleDeg: 18,
  },
  {
    id: 'leaf-engraved-single-c',
    src: '/assets/flora/leaf-engraved-single-c.webp',
    w: 214,
    h: 300,
    anchorX: 0.34,
    anchorY: 0.9,
    naturalAngleDeg: -68,
  },
  {
    id: 'leaf-single-redoute',
    src: '/assets/flora/leaf-single-redoute.webp',
    w: 260,
    h: 255,
    anchorX: 0.86,
    anchorY: 0.84,
    naturalAngleDeg: -135,
  },
];

export const FLORA_CLUSTER_LEAF_SPRITE: FloraSpriteSpec = {
  id: 'leaf-cluster-redoute',
  src: '/assets/flora/leaf-cluster-redoute.webp',
  w: 226,
  h: 340,
  anchorX: 0.28,
  anchorY: 0.86,
  naturalAngleDeg: -72,
};

export const FLORA_THORNY_STEMS: readonly FloraSpriteSpec[] = [
  {
    id: 'stem-thorny-engraved',
    src: '/assets/flora/stem-thorny-engraved.webp',
    w: 96,
    h: 280,
    anchorX: 0.42,
    anchorY: 0.92,
    naturalAngleDeg: -82,
  },
  {
    id: 'stem-redoute-thorny',
    src: '/assets/flora/stem-redoute-thorny.webp',
    w: 109,
    h: 260,
    anchorX: 0.25,
    anchorY: 0.92,
    naturalAngleDeg: -78,
  },
];

export function pickFloraRoseSprite(variant: FloraRoseVariant, keyIndex: number): FloraSpriteSpec {
  const pool = FLORA_ROSE_SPRITES[variant];
  return pool[Math.abs(keyIndex) % pool.length];
}

export function pickFloraLeafSprite(keyIndex: number): FloraSpriteSpec {
  return FLORA_LEAF_SPRITES[Math.abs(keyIndex) % FLORA_LEAF_SPRITES.length];
}

const loadedCache = new Map<string, HTMLImageElement>();

/**
 * Eagerly preloads and caches separated FLORA WebPs for HTML5 Canvas rendering.
 * Safe in SSR/Node tests (returns an empty map outside the browser).
 */
export function getLoadedFloraImage(src: string): HTMLImageElement | null {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  const cached = loadedCache.get(src);
  if (cached) {
    return cached.complete && cached.naturalWidth > 0 ? cached : null;
  }
  const img = new window.Image();
  img.decoding = 'async';
  img.src = src;
  void img.decode?.().catch(() => {});
  loadedCache.set(src, img);
  return null;
}

export function preloadAllFloraSprites(): void {
  if (typeof window === 'undefined') return;
  for (const group of Object.values(FLORA_ROSE_SPRITES)) {
    for (const s of group) getLoadedFloraImage(s.src);
  }
  for (const s of FLORA_LEAF_SPRITES) getLoadedFloraImage(s.src);
  getLoadedFloraImage(FLORA_CLUSTER_LEAF_SPRITE.src);
  for (const s of FLORA_THORNY_STEMS) getLoadedFloraImage(s.src);
}
