/**
 * Safely converts any color format (hex, rgb, rgba) to rgba with a specified alpha,
 * avoiding invalid syntax like 'rgba(244, 63, 94, 0.60)33' or 'rgba(...)cc'.
 */
export function colorWithAlpha(color: string, alpha: number | string): string {
  const numAlpha = typeof alpha === 'number'
    ? Math.max(0, Math.min(1, alpha))
    : parseInt(String(alpha), 16) / 255;
  const a = Number.isFinite(numAlpha) ? numAlpha : 1.0;

  if (!color) return `rgba(255, 255, 255, ${a})`;

  // Strip any accidental trailing hex/garbage (e.g. 'rgba(...)33' or 'rgba(...)cc')
  const clean = color.replace(/\)[0-9a-zA-Z]+$/, ')').trim();

  if (clean.startsWith('#')) {
    const raw = clean.slice(1);
    if (raw.length === 3) {
      const r = parseInt(raw[0] + raw[0], 16);
      const g = parseInt(raw[1] + raw[1], 16);
      const b = parseInt(raw[2] + raw[2], 16);
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    }
    if (raw.length >= 6) {
      const r = parseInt(raw.slice(0, 2), 16);
      const g = parseInt(raw.slice(2, 4), 16);
      const b = parseInt(raw.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    }
  }

  const match = clean.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (match) {
    return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${a})`;
  }

  return clean;
}

/**
 * Constellation Theme — Geometry & Celestial Mathematics V2
 * Pure Canvas 2D vector drawing routines for:
 * 1. Celestial 8-pointed / 4-pointed radiant starbursts (Reference 5)
 * 2. Luminous tapered shooting star heads & tails (Reference 4)
 * 3. Connecting constellation hairlines with subtle astronomical ticks
 *
 * NOTE: All circular reticles, targeting rings, and cardinal tick crosshairs
 * have been completely removed per user requirements.
 */

export interface StarNode {
  id: string;
  word: string;
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  driftPhaseX: number;
  driftPhaseY: number;
  driftFreqX: number;
  driftFreqY: number;
  size: number;
  opacity: number;
  // Bezier curve trajectory control points from previous node to this node (V3)
  cp1X?: number;
  cp1Y?: number;
  cp2X?: number;
  cp2Y?: number;
  // Subtle artistic font scale nuance (Part 11.B3)
  scaleFactor?: number;
  starName?: string;
  starId?: string;
  bayer?: string;
  color?: string;
  mag?: number;
  isElevated?: boolean;
}

export interface ConstellationEdge {
  fromIndex: number;
  toIndex: number;
  hasTicks?: boolean;
}

const starGlowSpriteCache = new Map<string, HTMLCanvasElement>();

function getStarGlowSprite(color: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  let sprite = starGlowSpriteCache.get(color);
  if (sprite) return sprite;

  if (starGlowSpriteCache.size > 32) {
    starGlowSpriteCache.clear();
  }

  sprite = document.createElement('canvas');
  sprite.width = 128;
  sprite.height = 128;
  const sctx = sprite.getContext('2d');
  if (!sctx) return null;

  const half = 64;
  const glowGrad = sctx.createRadialGradient(half, half, 0, half, half, half);
  glowGrad.addColorStop(0, '#FFFFFF');
  glowGrad.addColorStop(0.2, colorWithAlpha(color, 1.0));
  glowGrad.addColorStop(0.55, colorWithAlpha(color, 0.2));
  glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sctx.fillStyle = glowGrad;
  sctx.beginPath();
  sctx.arc(half, half, half, 0, Math.PI * 2);
  sctx.fill();

  starGlowSpriteCache.set(color, sprite);
  return sprite;
}

function appendCrossDiamonds(ctx: CanvasRenderingContext2D, len: number, width: number): void {
  ctx.moveTo(0, -len);
  ctx.lineTo(width, 0);
  ctx.lineTo(0, len);
  ctx.lineTo(-width, 0);
  ctx.closePath();

  ctx.moveTo(-len, 0);
  ctx.lineTo(0, width);
  ctx.lineTo(len, 0);
  ctx.lineTo(0, -width);
  ctx.closePath();
}

function appendDiagonalDiamonds(ctx: CanvasRenderingContext2D, len: number, width: number): void {
  const l = len * Math.SQRT1_2;
  const w = width * Math.SQRT1_2;

  ctx.moveTo(l, -l);
  ctx.lineTo(w, w);
  ctx.lineTo(-l, l);
  ctx.lineTo(-w, -w);
  ctx.closePath();

  ctx.moveTo(l, l);
  ctx.lineTo(-w, w);
  ctx.lineTo(-l, -l);
  ctx.lineTo(w, -w);
  ctx.closePath();
}

/**
 * Draw a brilliant celestial starburst (Reference 5: fd6268babe85cb23760517b6c7ed633b.jpg).
 * Features 4 primary elongated needle rays, 4 secondary diagonal rays,
 * a pure white central core, and a cached radial luminous halo.
 */
export function drawCelestialStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rayLength: number,
  color: string,
  isEightPoint = true,
  brightness = 1.0,
  rotation = 0
): void {
  if (rayLength <= 0 || brightness <= 0) return;

  ctx.save();
  ctx.translate(x, y);
  if (rotation !== 0) ctx.rotate(rotation);

  const clampedBrightness = Math.max(0, Math.min(1.5, brightness));

  // 1. Soft radial glow halo from cached offscreen sprite (avoids per-frame gradient allocation)
  const haloRadius = Math.max(8, rayLength * 0.9);
  ctx.globalAlpha = 0.65 * clampedBrightness;
  const glowSprite = getStarGlowSprite(color);
  if (glowSprite) {
    ctx.drawImage(glowSprite, -haloRadius, -haloRadius, haloRadius * 2, haloRadius * 2);
  }

  // 2. Primary 4 Cardinal Elongated Rays (North, South, East, West)
  ctx.globalAlpha = 0.9 * clampedBrightness;
  ctx.fillStyle = color;
  const cardinalWidth = Math.max(1.8, rayLength * 0.08);
  ctx.beginPath();
  appendCrossDiamonds(ctx, rayLength, cardinalWidth);
  ctx.fill();

  // Secondary 4 Diagonal Rays (45, 135, 225, 315 deg)
  if (isEightPoint) {
    const diagLen = rayLength * 0.52;
    const diagWidth = Math.max(1.2, cardinalWidth * 0.65);
    ctx.globalAlpha = 0.75 * clampedBrightness;
    ctx.beginPath();
    appendDiagonalDiamonds(ctx, diagLen, diagWidth);
    ctx.fill();
  }

  // 3. Inner White Brilliant Spine
  ctx.fillStyle = '#FFFFFF';
  ctx.globalAlpha = 0.95 * clampedBrightness;
  const coreRayLen = rayLength * 0.45;
  const coreRayWidth = Math.max(1.2, cardinalWidth * 0.45);
  ctx.beginPath();
  appendCrossDiamonds(ctx, coreRayLen, coreRayWidth);
  ctx.fill();

  // 4. Pure White Star Center Core
  const coreRadius = Math.max(2.0, rayLength * 0.12);
  ctx.beginPath();
  ctx.arc(0, 0, coreRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.globalAlpha = 1.0;
  ctx.fill();

  ctx.restore();
}

/**
 * Draw a tapered shooting star with a luminous fading trail
 * (Reference 4: istockphoto-2190843828-612x612.jpg).
 *
 * @param ctx Canvas context
 * @param headX Current position of the star head
 * @param headY Current position of the star head
 * @param originX Previous node coordinate (tail points back towards here)
 * @param originY Previous node coordinate
 * @param speed Normalized flight speed (0 to 1) for trail length
 * @param accentColor Theme accent color
 * @param rotation Rotation of the head starburst
 */
/**
 * Evaluate a Cubic Bezier curve at parameter t in [0, 1].
 * Returns coordinates (x, y), unit tangent vector (tx, ty), and tangent angle.
 */
export function evaluateCubicBezier(
  p0x: number, p0y: number,
  cp1x: number, cp1y: number,
  cp2x: number, cp2y: number,
  p3x: number, p3y: number,
  t: number
): { x: number; y: number; tx: number; ty: number; angle: number } {
  const u = Math.max(0, Math.min(1, t));
  const u2 = u * u;
  const u3 = u2 * u;
  const inv = 1 - u;
  const inv2 = inv * inv;
  const inv3 = inv2 * inv;

  const x = inv3 * p0x + 3 * inv2 * u * cp1x + 3 * inv * u2 * cp2x + u3 * p3x;
  const y = inv3 * p0y + 3 * inv2 * u * cp1y + 3 * inv * u2 * cp2y + u3 * p3y;

  // Tangent derivative: dB/du
  const dxdt = 3 * inv2 * (cp1x - p0x) + 6 * inv * u * (cp2x - cp1x) + 3 * u2 * (p3x - cp2x);
  const dydt = 3 * inv2 * (cp1y - p0y) + 6 * inv * u * (cp2y - cp1y) + 3 * u2 * (p3y - cp2y);
  const len = Math.hypot(dxdt, dydt) || 1;
  const tx = dxdt / len;
  const ty = dydt / len;
  const angle = Math.atan2(ty, tx);

  return { x, y, tx, ty, angle };
}

/**
 * Draw a dynamic curved shooting star following a cubic Bezier trajectory.
 * The luminous tail dynamically develops along the traversed portion of the curve behind the moving head.
 * Ahead of the head, the curve remains 100% invisible! (V3 Core Requirement)
 */
export function drawCurvedShootingStar(
  ctx: CanvasRenderingContext2D,
  p0x: number, p0y: number,
  cp1x: number, cp1y: number,
  cp2x: number, cp2y: number,
  p3x: number, p3y: number,
  flightProgress: number,
  accentColor: string,
  fadeOpacity = 1.0
): void {
  if (flightProgress <= 0 || fadeOpacity <= 0) return;

  const u = Math.max(0, Math.min(1, flightProgress));
  const head = evaluateCubicBezier(p0x, p0y, cp1x, cp1y, cp2x, cp2y, p3x, p3y, u);

  // Tail trailing span along parameter space (expands in mid-flight)
  const tailSpan = Math.min(0.42, Math.max(0.06, 0.38 * Math.sin(Math.PI * u)));
  const uTail = Math.max(0, u - tailSpan);

  // Sample points backwards along the traversed Bezier arc
  const sampleCount = 16;
  const points: Array<{ x: number; y: number; nx: number; ny: number; width: number; alpha: number }> = [];

  for (let i = 0; i < sampleCount; i++) {
    const s = i / (sampleCount - 1);
    const currT = u - (u - uTail) * s;
    const pt = evaluateCubicBezier(p0x, p0y, cp1x, cp1y, cp2x, cp2y, p3x, p3y, currT);
    const normalX = -pt.ty;
    const normalY = pt.tx;
    // Taper width from 4.8px at head down to 0.4px at tail tip
    const taper = 1.0 - s;
    const width = 0.4 + taper * 4.4;
    const alpha = Math.pow(taper, 1.3) * fadeOpacity;

    points.push({ x: pt.x, y: pt.y, nx: normalX, ny: normalY, width, alpha });
  }

  ctx.save();

  if (points.length >= 2) {
    // 1. Outer Soft Luminous Tail Glow Envelope
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const glowW = p.width * 2.4;
      const px = p.x + p.nx * glowW;
      const py = p.y + p.ny * glowW;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = points.length - 1; i >= 0; i--) {
      const p = points[i];
      const glowW = p.width * 2.4;
      ctx.lineTo(p.x - p.nx * glowW, p.y - p.ny * glowW);
    }
    ctx.closePath();

    const outerGrad = ctx.createLinearGradient(head.x, head.y, points[points.length - 1].x, points[points.length - 1].y);
    outerGrad.addColorStop(0, colorWithAlpha(accentColor, 0.8));
    outerGrad.addColorStop(0.35, colorWithAlpha(accentColor, 0.33));
    outerGrad.addColorStop(0.8, colorWithAlpha(accentColor, 0.1));
    outerGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = outerGrad;
    ctx.globalAlpha = 0.75 * fadeOpacity;
    ctx.fill();

    // 2. Inner Bright Tapered Spine (Pure White Core)
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const px = p.x + p.nx * p.width;
      const py = p.y + p.ny * p.width;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = points.length - 1; i >= 0; i--) {
      const p = points[i];
      ctx.lineTo(p.x - p.nx * p.width, p.y - p.ny * p.width);
    }
    ctx.closePath();

    const innerGrad = ctx.createLinearGradient(head.x, head.y, points[points.length - 1].x, points[points.length - 1].y);
    innerGrad.addColorStop(0, '#FFFFFF');
    innerGrad.addColorStop(0.2, '#FFFFFFee');
    innerGrad.addColorStop(0.6, colorWithAlpha(accentColor, 0.6));
    innerGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = innerGrad;
    ctx.globalAlpha = 0.95 * fadeOpacity;
    ctx.fill();
  }

  ctx.restore();

  // 3. Leading Celestial Starburst Head (Reference 5)
  const headRayLength = 24 + Math.sin(u * 14) * 3;
  drawCelestialStar(ctx, head.x, head.y, headRayLength, accentColor, true, 1.35 * fadeOpacity, head.angle);
}

/**
 * Draw shooting star along straight trajectory (backwards-compatibility helper).
 */
export function drawShootingStar(
  ctx: CanvasRenderingContext2D,
  headX: number,
  headY: number,
  originX: number,
  originY: number,
  flightProgress: number, // 0 to 1
  accentColor: string,
  rotation = 0
): void {
  const dx = headX - originX;
  const dy = headY - originY;
  const dist = Math.hypot(dx, dy);

  if (dist > 1) {
    const dirX = dx / dist;
    const dirY = dy / dist;

    // Tail extends opposite to motion vector
    // Tail length expands dynamically during flight, tapering smoothly
    const maxTailLen = Math.min(160, Math.max(45, dist * 0.75));
    const tailLen = maxTailLen * Math.min(1.0, flightProgress * 1.5);

    const tailEndX = headX - dirX * tailLen;
    const tailEndY = headY - dirY * tailLen;

    const normalX = -dirY;
    const normalY = dirX;

    const headHalfWidth = 4.5;

    ctx.save();

    // 1. Outer Soft Luminous Tail Glow
    const outerGrad = ctx.createLinearGradient(headX, headY, tailEndX, tailEndY);
    outerGrad.addColorStop(0, colorWithAlpha(accentColor, 0.73));
    outerGrad.addColorStop(0.3, colorWithAlpha(accentColor, 0.33));
    outerGrad.addColorStop(0.7, colorWithAlpha(accentColor, 0.1));
    outerGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.moveTo(headX + normalX * (headHalfWidth * 2.2), headY + normalY * (headHalfWidth * 2.2));
    ctx.lineTo(tailEndX, tailEndY);
    ctx.lineTo(headX - normalX * (headHalfWidth * 2.2), headY - normalY * (headHalfWidth * 2.2));
    ctx.closePath();
    ctx.fill();

    // 2. Inner Bright Tapered Spine (White / Intense Light)
    const innerGrad = ctx.createLinearGradient(headX, headY, tailEndX, tailEndY);
    innerGrad.addColorStop(0, '#FFFFFF');
    innerGrad.addColorStop(0.2, '#FFFFFFee');
    innerGrad.addColorStop(0.5, colorWithAlpha(accentColor, 0.66));
    innerGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.moveTo(headX + normalX * headHalfWidth, headY + normalY * headHalfWidth);
    ctx.lineTo(tailEndX, tailEndY);
    ctx.lineTo(headX - normalX * headHalfWidth, headY - normalY * headHalfWidth);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // 3. Leading Celestial Starburst Head (Reference 5)
  const headRayLength = 22 + Math.sin(rotation * 2) * 3;
  drawCelestialStar(ctx, headX, headY, headRayLength, accentColor, true, 1.25, rotation);
}

/**
 * Draw a static or resting star vertex for a lyric word node.
 */
export function drawStarVertex(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  isActive: boolean,
  twinkle = 1.0
): void {
  if (isActive) {
    drawCelestialStar(ctx, x, y, radius * 1.8, color, true, 1.15 * twinkle, 0);
  } else {
    // 4-pointed diamond star for inactive nodes
    const outerR = Math.max(5, radius * 0.9 * twinkle);
    const innerR = outerR * 0.24;
    const points = 4;
    const step = Math.PI / points;

    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = i * step - Math.PI / 2;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.7 * twinkle;
    ctx.fill();

    // Central bright point
    ctx.beginPath();
    ctx.arc(0, 0, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = 0.9;
    ctx.fill();

    ctx.restore();
  }
}

/**
 * Draw connecting constellation hairline between two star nodes.
 */
export function drawConstellationHairline(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  opacity: number,
  isHighlighted = false
): void {
  if (opacity <= 0) return;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
  ctx.strokeStyle = color;
  ctx.lineWidth = isHighlighted ? 1.8 : 1.0;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.restore();
}

/** Connect the vocal path and add short local chords where the figure folds back. */
export function buildConstellationEdges(nodes: StarNode[]): ConstellationEdge[] {
  const edges: ConstellationEdge[] = [];
  for (let i = 1; i < nodes.length; i++) {
    edges.push({ fromIndex: i - 1, toIndex: i });
    if (i < 2) continue;
    const distance = (j: number) => Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
    let closest = -1;
    let limit = distance(i - 1) * 1.45;
    for (let j = 0; j < i - 1; j++) {
      const gap = distance(j);
      if (gap < limit) {
        closest = j;
        limit = gap;
      }
    }
    if (closest >= 0) edges.push({ fromIndex: closest, toIndex: i });
  }
  return edges;
}
