/**
 * Constellation Spatial Layout Engine V3
 * Real Celestial Cartography with authentic astronomical coordinates (RA/Dec),
 * recognized constellation stick-figure geometry (Orion, Ursa Major, Cassiopeia, Cygnus, Scorpius),
 * and curved Bezier lyric orbital trajectory computation.
 */

import { LyricWord } from './wordTimingEngine';
import { StarNode } from './constellationGeometry';
import {
  REAL_CONSTELLATIONS,
  projectCelestialCoordinates,
  CelestialConstellation,
  getConstellationForSeed,
} from './celestialCatalog';

export { getConstellationForSeed };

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

  // Header HUD clearance & Floating Player Bar clearance
  const safeYMin = height * 0.16;
  const safeYMax = isMobile ? height * 0.68 : height * 0.74;
  const safeXMin = isMobile ? width * 0.08 : width * 0.12;
  const safeXMax = isMobile ? width * 0.92 : width * 0.88;

  const centerX = width * 0.5;
  const centerY = (safeYMin + safeYMax) * 0.5;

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
  const constellation = getConstellationForSeed(lineSeed);
  const count = words.length;
  const nodes: StarNode[] = [];

  // Optimal celestial scale factor fitting the constellation inside the safe stage
  const baseDim = Math.min(bounds.stageXMax - bounds.stageXMin, bounds.stageYMax - bounds.stageYMin);
  const celestialScale = bounds.isMobile ? baseDim * 1.85 : baseDim * 2.35;

  // Pre-calculate real celestial projected coordinates for every star in the constellation
  const projectedStars = constellation.stars.map((star) => {
    const pt = projectCelestialCoordinates(
      star.raHours,
      star.decDeg,
      constellation.centerRa,
      constellation.centerDec,
      celestialScale,
      width,
      height
    );
    return {
      ...star,
      x: pt.x,
      y: pt.y,
    };
  });

  const starCount = projectedStars.length;

  for (let i = 0; i < count; i++) {
    const word = words[i];
    const starIndex = i % starCount;
    const star = projectedStars[starIndex];

    // Star magnitude maps to star radius: brighter magnitude (lower number) -> larger radius
    const starRadius = Math.max(3.2, Math.min(8.0, 7.5 - star.mag * 1.1));

    // Gentle micro-drift phase
    const driftPhaseX = (i * 1.618) % (Math.PI * 2);
    const driftPhaseY = (i * 2.718) % (Math.PI * 2);
    const driftFreqX = 0.5 + ((i % 3) * 0.25);
    const driftFreqY = 0.4 + (((i + 1) % 3) * 0.22);

    // Compute curved orbital trajectory control points from previous star node (i-1)
    let cp1X = star.x;
    let cp1Y = star.y;
    let cp2X = star.x;
    let cp2Y = star.y;

    if (i > 0) {
      const prevStar = nodes[i - 1];
      const dx = star.x - prevStar.baseX;
      const dy = star.y - prevStar.baseY;
      const hopDist = Math.hypot(dx, dy) || 1;

      // Normal perpendicular to motion vector for orbital curvature
      const normX = -dy / hopDist;
      const normY = dx / hopDist;

      // Deterministic orbital curvature
      const curveBow = Math.min(90, Math.max(35, hopDist * 0.28)) * ((i % 2 === 0) ? 1 : -1);

      cp1X = prevStar.baseX + dx * 0.35 + normX * curveBow;
      cp1Y = prevStar.baseY + dy * 0.35 + normY * curveBow;
      cp2X = prevStar.baseX + dx * 0.70 + normX * (curveBow * 0.85);
      cp2Y = prevStar.baseY + dy * 0.70 + normY * (curveBow * 0.85);
    }

    nodes.push({
      id: `${constellation.id}-${star.id}-${i}`,
      word: word.text,
      x: star.x,
      y: star.y,
      baseX: star.x,
      baseY: star.y,
      driftPhaseX,
      driftPhaseY,
      driftFreqX,
      driftFreqY,
      size: starRadius,
      opacity: 1.0,
      cp1X,
      cp1Y,
      cp2X,
      cp2Y,
      scaleFactor: 1.0,
    });
  }

  return nodes;
}
