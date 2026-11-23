import type { LyricWord } from './wordTimingEngine';
import type { StarNode } from './constellationGeometry';

export { getConstellationForSeed, getConstellationForWordCountAndSeed } from './celestialCatalog';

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
  if (!words?.length) return [];

  const bounds = computeLayoutBounds(width, height);
  // Mix the text into the seed so lines of equal length still trace different paths.
  let state = lineSeed | 0;
  for (const word of words) {
    for (const char of word.text) state = Math.imul(state ^ char.codePointAt(0)!, 16777619);
  }
  function random() {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  }

  const nodes: StarNode[] = [];
  const orbit = random() < .5;
  const phase = random() * Math.PI * 2;
  const sweep = Math.PI * (.85 + random() * 1.05);
  const tilt = (random() - .5) * Math.PI;
  const handedness = random() < .5 ? -1 : 1;
  const pitch = .48 + random() * .45;
  const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
  const minY = Math.min(bounds.centerY, Math.max(bounds.safeYMin, Math.min(135, height * .26)));
  const spanY = bounds.safeYMax - minY;
  const spanX = bounds.safeXMax - bounds.safeXMin;

  words.forEach((word, i) => {
    const t = words.length === 1 ? random() * .5 + .25 : i / (words.length - 1);
    const angle = phase + sweep * t;
    const u = orbit ? Math.cos(angle) * .86 : (t * 2 - 1) * .88;
    const v = Math.sin(angle * (orbit ? 1 : 1.65)) * pitch;
    const anchorX = bounds.centerX + handedness * (u * Math.cos(tilt) - v * Math.sin(tilt)) * spanX * .43;
    const anchorY = minY + spanY * (.5 + (u * Math.sin(tilt) + v * Math.cos(tilt)) * .43);
    const halfLabel = Math.min(width * .26, Math.max(22, Array.from(word.text).length * (width < 640 ? 9 : 13)));
    const marginX = Math.min(width * .45, Math.max(bounds.safeXMin, halfLabel + 8));

    // Try the path first, then sample progressively farther out if another label occupies it.
    let best = { x: anchorX, y: anchorY };
    let bestScore = -Infinity;
    for (let attempt = 0; attempt < 48; attempt++) {
      const spread = .09 + attempt / 48;
      const x = clamp(anchorX + (random() - .5) * spanX * spread, marginX, width - marginX);
      const y = clamp(anchorY + (random() - .5) * spanY * spread, minY, bounds.safeYMax);
      let clearance = Infinity;
      for (const other of nodes) {
        const labelGap = Math.max(84, halfLabel + Math.min(85, other.word.length * 5) + 12);
        clearance = Math.min(clearance, Math.max(Math.abs(x - other.x) / labelGap, Math.abs(y - other.y) / 65));
      }
      if (clearance > bestScore) {
        best = { x, y };
        bestScore = clearance;
      }
      if (clearance >= 1) break;
    }

    nodes.push({
      id: `word-node-${lineSeed}-${i}-${word.text}`,
      word: word.text,
      ...best,
      baseX: best.x, baseY: best.y,
      driftPhaseX: random() * Math.PI * 2, driftPhaseY: random() * Math.PI * 2,
      driftFreqX: .3 + random() * .3, driftFreqY: .3 + random() * .3,
      size: (bounds.isMobile ? 5 : 6) + random() * 2.5,
      opacity: 1, scaleFactor: 1,
      starName: `WordStar-${i + 1}`, starId: `word-star-${i + 1}`,
      color: '#FFFFFF', isElevated: best.y < (minY + bounds.safeYMax) / 2,
    });
  });
  return nodes;
}
