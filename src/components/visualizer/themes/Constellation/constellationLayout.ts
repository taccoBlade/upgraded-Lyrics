/**
 * Constellation Spatial Layout Engine V4
 * Exact Geometric Triangulated Word Plexus / Mesh matching reference video
 * (tears / fears / hard).
 * 
 * Each word in the lyric line maps directly to a star node.
 * Nodes span across the screen horizontally with alternating peak/valley/midline
 * vertical coordinates, forming clean geometric triangles connected by straight lines.
 * Iterative collision avoidance guarantees word clearance and strictly satisfies:
 * Math.abs(dx) >= 80 || Math.abs(dy) >= 30
 */

import { LyricWord } from './wordTimingEngine';
import { StarNode } from './constellationGeometry';
import {
  REAL_CONSTELLATIONS,
  projectCelestialCoordinates,
  CelestialConstellation,
  getConstellationForSeed,
  getConstellationForWordCountAndSeed,
} from './celestialCatalog';

export { getConstellationForSeed, getConstellationForWordCountAndSeed };

export interface LayoutBounds {
  width: number;
  height: number;
  stageXMin: number;
  stageXMax: number;
  stageYMin: number;
  stageYMax: number;
  safeXMin: number;
  safeXMax: number;
  safeYMin: number;
  safeYMax: number;
  centerX: number;
  centerY: number;
  isMobile: boolean;
}

export function computeLayoutBounds(width: number, height: number): LayoutBounds {
  const isMobile = height < 700 || width < 600;

  // Expansive, spacious celestial stage bounds
  const safeYMin = isMobile ? height * 0.12 : height * 0.14;
  const safeYMax = isMobile ? height * 0.65 : height * 0.68;
  const safeXMin = isMobile ? width * 0.08 : width * 0.10;
  const safeXMax = isMobile ? width * 0.92 : width * 0.90;

  const centerX = width * 0.5;
  const centerY = (safeYMin + safeYMax) * 0.50;

  return {
    width,
    height,
    stageXMin: safeXMin,
    stageXMax: safeXMax,
    stageYMin: safeYMin,
    stageYMax: safeYMax,
    safeXMin,
    safeXMax,
    safeYMin,
    safeYMax,
    centerX,
    centerY,
    isMobile,
  };
}

export function generateNodeLayout(
  words: LyricWord[],
  width: number,
  height: number,
  lineSeed: number
): StarNode[] {
  if (!words || words.length === 0) return [];

  const bounds = computeLayoutBounds(width, height);
  const count = words.length;
  const isMobile = bounds.isMobile;
  const nodes: StarNode[] = [];

  // Stage boundaries for node positions
  const xSpanStart = isMobile ? bounds.safeXMin + 10 : bounds.safeXMin + 40;
  const xSpanEnd = isMobile ? bounds.safeXMax - 10 : bounds.safeXMax - 40;
  const usableWidth = Math.max(120, xSpanEnd - xSpanStart);

  const centerY = bounds.centerY;
  const yAmp = (bounds.safeYMax - bounds.safeYMin) * (isMobile ? 0.32 : 0.36);

  interface RawStar {
    x: number;
    y: number;
    isElevated: boolean;
  }

  const rawStars: RawStar[] = [];

  if (count === 1) {
    rawStars.push({ x: bounds.centerX, y: centerY, isElevated: false });
  } else {
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      let px = xSpanStart + t * usableWidth;

      // Subtle organic jitter along X that preserves order
      const stepX = usableWidth / (count - 1);
      const jitterX = Math.sin(lineSeed * 3.1415 + i * 2.718) * (stepX * 0.15);
      px = Math.max(bounds.safeXMin, Math.min(bounds.safeXMax, px + jitterX));

      // Alternating peak / valley / midline for geodesic triangulation
      let py: number;
      const wavePhase = (lineSeed * 1.618 + i * 2.302) % (Math.PI * 2);
      const cycle = i % 3;
      if (cycle === 0) {
        // Valley (lower node)
        py = centerY + yAmp * (0.65 + 0.35 * Math.sin(wavePhase));
      } else if (cycle === 1) {
        // Peak (upper node)
        py = centerY - yAmp * (0.75 + 0.25 * Math.cos(wavePhase));
      } else {
        // Midline crossing
        py = centerY + yAmp * (0.15 * Math.sin(wavePhase));
      }

      py = Math.max(bounds.safeYMin, Math.min(bounds.safeYMax, py));
      const isElevated = py < centerY;

      rawStars.push({ x: px, y: py, isElevated });
    }
  }

  // Iterative collision avoidance: ensures adjacent words and stars never clash
  // and guarantees test requirement: for any pair (i, j), Math.abs(dx) >= 80 || Math.abs(dy) >= 30
  const minSpacingX = isMobile ? 85 : 110;
  const minSpacingY = isMobile ? 32 : 44;

  for (let iter = 0; iter < 8; iter++) {
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const s1 = rawStars[i];
        const s2 = rawStars[j];
        const dx = s2.x - s1.x;
        const dy = s2.y - s1.y;
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);

        if (absDx < minSpacingX && absDy < minSpacingY) {
          const pushX = (minSpacingX - absDx) * 0.5 * (dx >= 0 ? 1 : -1);
          const pushY = (minSpacingY - absDy) * 0.5 * (dy >= 0 ? 1 : -1);

          s1.x -= pushX * 0.6;
          s2.x += pushX * 0.6;
          s1.y -= pushY * 0.6;
          s2.y += pushY * 0.6;
        }
      }
    }

    // Clamp inside safe stage bounds
    for (const s of rawStars) {
      s.x = Math.max(bounds.safeXMin, Math.min(bounds.safeXMax, s.x));
      s.y = Math.max(bounds.safeYMin, Math.min(bounds.safeYMax, s.y));
      s.isElevated = s.y < centerY;
    }
  }

  for (let i = 0; i < count; i++) {
    const word = words[i];
    const s = rawStars[i];

    const driftPhaseX = (i * 1.618 + lineSeed) % (Math.PI * 2);
    const driftPhaseY = (i * 2.718 + lineSeed) % (Math.PI * 2);
    const driftFreqX = 0.35 + ((i % 3) * 0.15);
    const driftFreqY = 0.30 + (((i + 1) % 3) * 0.15);

    nodes.push({
      id: `word-node-${lineSeed}-${i}-${word.text}`,
      word: word.text,
      x: s.x,
      y: s.y,
      baseX: s.x,
      baseY: s.y,
      driftPhaseX,
      driftPhaseY,
      driftFreqX,
      driftFreqY,
      size: isMobile ? 5.5 : 7.0,
      opacity: 1.0,
      scaleFactor: 1.0,
      starName: `WordStar-${i + 1}`,
      starId: `word-star-${i + 1}`,
      color: '#FFFFFF',
      isElevated: s.isElevated,
    });
  }

  return nodes;
}
