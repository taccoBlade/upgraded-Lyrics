// Lyric ink only. The origin of the 100-unit bloom is the stem tip.
const ROSE_OUTLINE =
  'M-47 2 C-52 -13 -41 -26 -29 -26 C-24 -43 -8 -46 4 -39 C18 -45 30 -36 34 -26 C50 -22 55 -5 46 7 C50 23 35 34 22 32 C10 46 -7 41 -15 36 C-33 41 -50 27 -47 14 Q-54 10 -47 2Z';
const ROSE_INK =
  'M-41 2 Q-25 -13 -8 -5 C10 4 13 -13 0 -13 C-16 -15 -22 1 -10 7 C8 17 25 3 21 -10 C16 -25 -10 -26 -23 -16 C-36 -5 -22 20 0 18 Q17 17 25 7 M5 0 Q22 -16 40 -4 M-28 20 Q-19 30 -8 23 Q2 32 13 23 Q23 29 32 17';
const LEAF_OUTLINE = 'M0 0 Q25 -42 100 -9 Q56 33 0 0Z';
const LEAF_VEIN = 'M0 0 Q32 -6 79 -7';

const FOREWING = 'M0 0 C5 -20 24 -23 22 -10 C21 -2 12 3 0 3Z';
const HINDWING = 'M1 2 C21 -3 17 14 9 13 Q2 12 1 2Z';

let shapes: ReturnType<typeof makeShapes> | undefined;
function makeShapes() {
  return {
    rose: new Path2D(ROSE_OUTLINE), ink: new Path2D(ROSE_INK),
    leaf: new Path2D(LEAF_OUTLINE), vein: new Path2D(LEAF_VEIN),
    forewing: new Path2D(FOREWING), hindwing: new Path2D(HINDWING),
    markings: new Path2D('M1 2 Q10 -2 16 -12 M1 2 Q8 2 10 9 M2 -4 Q4 -10 6 -10'),
  };
}

// Lazy construction keeps server rendering safe and avoids rebuilding paths per frame.
export function gardenPaths() {
  return shapes ??= makeShapes();
}

export interface Perch { x: number; y: number; radius: number; aboveText?: boolean }

export function drawButterfly(
  g: CanvasRenderingContext2D, time: number, x: number, y: number, size: number, side: number, flight: number
) {
  const paths = gardenPaths();
  const flap = (1 + Math.sin(time * 32 + side * 2)) * 0.5;
  const spread = 0.24 + flight * (0.15 + 0.61 * flap) + (1 - flight) * 0.38 * (1 + Math.sin(time * 4));
  g.save();
  g.translate(x, y);
  g.rotate(side * (0.2 + flight * 0.38 * Math.sin(time * 3)));
  g.scale(size / 44, size / 44);
  g.lineCap = 'round';
  for (const dir of [-1, 1]) {
    g.save();
    g.scale(dir * spread, 1);
    g.fillStyle = '#BBCBFF';
    g.fill(paths.hindwing);
    g.fillStyle = '#FFFDF3';
    g.fill(paths.forewing);
    g.lineWidth = 1.5;
    g.strokeStyle = '#385BFF';
    g.stroke(paths.markings);
    g.restore();
  }
  g.strokeStyle = '#8BA6FF';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(0, -5);
  g.lineTo(0, 9);
  g.stroke();
  g.restore();
}
