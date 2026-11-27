/**
 * EVERCHANGING — Daily Subtle Theme Variation Engine
 * Uses Pts.js geometric triangulation & deterministic daily seeding (YYYY-MM-DD)
 * so every theme evolves gently day to day without losing its artistic identity.
 */

import { Bound, Create, Pt } from 'pts';
import type { EverchangingVariation, EverchangingWeatherPreset, GeometricNodeEdge } from './types';

const WEATHER_PRESETS: readonly EverchangingWeatherPreset[] = [
  'calm-snow',
  'flurry',
  'crosswind',
  'mist',
];

const variationCache = new Map<string, EverchangingVariation>();

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashSeed(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates subtle, bounded daily theme variation backed by Pts.js Delaunay geometry.
 */
export function getDailyVariation(
  themeId: string,
  trackId = 'default',
  dateKey = getLocalDateKey()
): EverchangingVariation {
  const cacheKey = `${themeId}|${trackId}|${dateKey}`;
  const cached = variationCache.get(cacheKey);
  if (cached) return cached;

  const seed = hashSeed(cacheKey);
  const rng = createRng(seed);

  // Use Pts.js Create.delaunay to generate authentic normalized geometric wireframe edges
  const ptsList: Pt[] = [];
  for (let i = 0; i < 14; i++) {
    ptsList.push(new Pt(0.08 + rng() * 0.84, 0.08 + rng() * 0.84));
  }
  const bound = Bound.fromGroup([new Pt(0, 0), new Pt(1, 1)]);
  const delaunay = Create.delaunay(ptsList);
  const triangles = delaunay.delaunay(true) as Pt[][];
  const geometricEdges: GeometricNodeEdge[] = [];
  const seenEdges = new Set<string>();

  for (let t = 0; t < triangles.length && geometricEdges.length < 24; t++) {
    const tri = triangles[t];
    if (!Array.isArray(tri) || tri.length < 3) continue;
    for (let e = 0; e < 3; e++) {
      const a = tri[e];
      const b = tri[(e + 1) % 3];
      if (!bound || !a || !b) continue;
      const key = a.x < b.x || (a.x === b.x && a.y < b.y)
        ? `${a.x.toFixed(3)},${a.y.toFixed(3)}-${b.x.toFixed(3)},${b.y.toFixed(3)}`
        : `${b.x.toFixed(3)},${b.y.toFixed(3)}-${a.x.toFixed(3)},${a.y.toFixed(3)}`;
      if (!seenEdges.has(key)) {
        seenEdges.add(key);
        geometricEdges.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      }
    }
  }

  const variation: EverchangingVariation = {
    dateKey,
    seed,
    constellationSeedOffset: Math.floor(rng() * 10000),
    inkSpreadOffset: Number(((rng() - 0.5) * 0.1).toFixed(4)),
    scrapAngleOffsetDeg: Number(((rng() - 0.5) * 9).toFixed(2)),
    weatherPreset: WEATHER_PRESETS[Math.floor(rng() * WEATHER_PRESETS.length)],
    windBias: Number(((rng() - 0.5) * 0.45).toFixed(3)),
    cameraAngleDeg: Number(((rng() - 0.5) * 2.8).toFixed(3)),
    particleDriftBias: Number((0.82 + rng() * 0.38).toFixed(3)),
    spotlightAngleDeg: Number((147 + rng() * 12).toFixed(2)),
    rippleFreqBias: Number((0.9 + rng() * 0.2).toFixed(3)),
    sessionHex: `0x${seed.toString(16).padStart(8, '0').toUpperCase()}`,
    geometricEdges,
  };

  variationCache.set(cacheKey, variation);
  return variation;
}

export function clearDailyVariationCache(): void {
  variationCache.clear();
}
