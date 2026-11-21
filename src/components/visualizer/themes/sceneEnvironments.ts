// All phases are derived from song time so the scenery also follows a seek.
type Brush = CanvasRenderingContext2D;
const tau = Math.PI * 2;
const frac = (n: number) => n - Math.floor(n);
const noise = (n: number) => frac(Math.sin(n * 78.233 + 11.3) * 43758.5453);

export function railway(ctx: Brush, w: number, h: number, t: number, seed: number) {
  // Rain catches the light in the lower street while distant lights pulse slowly.
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 65; i++) {
    const depth = noise(i + 9);
    const y = frac(noise(i + seed) + t * (.22 + depth * .3)) * h;
    const x = frac(noise(i * 9) + y / Math.max(w, 1) * .045) * w;
    ctx.moveTo(x, y);
    ctx.lineTo(x + 1, y + 3 + depth * 8);
  }
  ctx.strokeStyle = 'rgba(233,215,225,.16)';
  ctx.lineWidth = .8;
  ctx.stroke();

  for (let i = 0; i < 9; i++) {
    const x = (.12 + noise(seed + i * 3) * .68) * w;
    const y = (.56 + noise(i + 3) * .21) * h;
    const glow = .14 + .15 * Math.max(0, Math.sin(t * .3 + i * 4));
    ctx.fillStyle = `rgba(255,171,159,${glow})`;
    ctx.fillRect(x, y, 2, 2);
    ctx.fillStyle = `rgba(235,155,150,${glow * .4})`;
    ctx.fillRect(x, h * .83 + noise(i + 8) * h * .12, 2, 6 + noise(i) * 10);
  }

  // The elevated track runs diagonally across the painted city.
  const scale = Math.max(w / 1672, h / 941);
  const left = (w - 1672 * scale) / 2;
  const top = (h - 941 * scale) / 2;
  const cycle = (t + seed % 7) % 58;
  if (cycle < 12) {
    const travel = cycle / 12;
    ctx.save();
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(680, 420, 570, 185);
    ctx.clip();
    const x = 1250 - travel * 760;
    const y = 454 + (1250 - x) * .245;
    ctx.translate(x, y);
    ctx.rotate(-.24);
    ctx.globalAlpha = Math.min(1, cycle / 1.3, (12 - cycle) / 1.3) * .82;
    for (let car = 0; car < 4; car++) {
      const offset = car * 39;
      ctx.fillStyle = '#48414b';
      ctx.fillRect(offset, -12, 37, 11);
      ctx.fillStyle = '#e9bc99';
      for (let window = 0; window < 5; window++) ctx.fillRect(offset + 3 + window * 6, -10, 4, 4);
      ctx.fillStyle = '#ab7472';
      ctx.fillRect(offset, -3, 37, 1);
    }
    ctx.restore();
  }
  ctx.restore();
}

export function riverValley(ctx: Brush, w: number, h: number, t: number, seed: number) {
  // Soft banks of mist sit at three different depths.
  ctx.save();
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(w * (.25 + i * .25 + .12 * Math.sin(t / 19 + i)), h * (.43 + i * .06));
    ctx.scale(w * .36, h * .065);
    const mist = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    mist.addColorStop(0, 'rgba(241,231,211,.29)');
    mist.addColorStop(1, 'rgba(241,231,211,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  for (let i = 0; i < 34; i++) {
    const depth = noise(i + seed);
    const x = w * (.34 + .35 * noise(i + 5)) + Math.sin(t * .6 + i) * 5;
    const y = h * (.72 + .24 * depth) + Math.sin(t + i) * .8;
    ctx.fillStyle = 'rgba(65,58,46,' + (.05 + .075 * (1 + Math.sin(t * .6 + i))) + ')';
    ctx.fillRect(x, y, w * (.006 + .038 * depth), 1);
  }
  // Sparse diluted ink grains settle slowly into the mist.
  for (let i = 0; i < 12; i++) {
    const drift = frac(noise(seed + i * 7) + t * .004);
    const x = w * (.18 + .64 * noise(i * 13 + seed)) + Math.sin(t / 9 + i) * 5;
    const y = h * (.24 + .50 * drift);
    ctx.beginPath();
    ctx.arc(x, y, .5 + noise(i + 9) * 1.3, 0, tau);
    ctx.fillStyle = `rgba(72,61,51,${.12 * Math.sin(Math.PI * drift)})`;
    ctx.fill();
  }
  ctx.restore();
}

// Make a small column-sorted version of the photograph once per location.
// The canvas compositor only exposes a handful of damaged bands from this plate.
export function sortedPlate(image: HTMLImageElement) {
  const plate = document.createElement('canvas');
  plate.width = 240;
  plate.height = Math.max(1, Math.round(240 * image.naturalHeight / image.naturalWidth));
  const brush = plate.getContext('2d');
  if (!brush) return plate;
  brush.drawImage(image, 0, 0, plate.width, plate.height);
  const pixels = brush.getImageData(0, 0, plate.width, plate.height);
  const data = pixels.data;
  for (let x = 0; x < plate.width; x++) {
    for (let start = 0; start < plate.height; start += 18) {
      const column: number[][] = [];
      for (let y = start; y < Math.min(start + 18, plate.height); y++) {
        const p = (y * plate.width + x) * 4;
        column.push([data[p], data[p + 1], data[p + 2]]);
      }
      column.sort((a, b) => a[1] - b[1]);
      column.forEach((rgb, i) => data.set(rgb, ((start + i) * plate.width + x) * 4));
    }
  }
  brush.putImageData(pixels, 0, 0);
  return plate;
}
