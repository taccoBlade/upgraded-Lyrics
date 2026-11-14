/**
 * Genuine Celestial Cartography Catalog
 * Real astronomical star coordinates (Right Ascension in hours/minutes, Declination in degrees),
 * apparent visual magnitude, spectral type color, and recognized stick-figure stick geometry.
 * Expanded with major recognizable constellations across the celestial sphere.
 */

export interface CelestialStar {
  id: string;
  name: string;
  bayer: string;
  raHours: number; // 0 to 24 hours
  decDeg: number;  // -90 to +90 degrees
  mag: number;     // Apparent magnitude (lower = brighter)
  color: string;   // Spectral classification tint
  spectral: string;
}

export interface CelestialConstellation {
  id: string;
  name: string;
  latinName: string;
  centerRa: number;
  centerDec: number;
  stars: CelestialStar[];
  lines: [string, string][]; // Pairs of star IDs representing authentic stick figure connections
}

export const REAL_CONSTELLATIONS: CelestialConstellation[] = [
  // 1. ORION (The Hunter) - The most recognizable constellation in the night sky
  {
    id: 'orion',
    name: 'Orion',
    latinName: 'Orionis',
    centerRa: 5.58,
    centerDec: 0.0,
    stars: [
      { id: 'betelgeuse', name: 'Betelgeuse', bayer: 'α Ori', raHours: 5.919, decDeg: 7.407, mag: 0.5, color: '#FFA07A', spectral: 'M2Iab' },
      { id: 'rigel', name: 'Rigel', bayer: 'β Ori', raHours: 5.242, decDeg: -8.201, mag: 0.12, color: '#B0E0E6', spectral: 'B8Ia' },
      { id: 'bellatrix', name: 'Bellatrix', bayer: 'γ Ori', raHours: 5.418, decDeg: 6.349, mag: 1.64, color: '#E0FFFF', spectral: 'B2III' },
      { id: 'saiph', name: 'Saiph', bayer: 'κ Ori', raHours: 5.795, decDeg: -9.669, mag: 2.07, color: '#AFEEEE', spectral: 'B0.5Ia' },
      { id: 'alnitak', name: 'Alnitak', bayer: 'ζ Ori', raHours: 5.679, decDeg: -1.942, mag: 1.74, color: '#E6F2FF', spectral: 'O9.5Ib' },
      { id: 'alnilam', name: 'Alnilam', bayer: 'ε Ori', raHours: 5.603, decDeg: -1.201, mag: 1.69, color: '#E6F2FF', spectral: 'B0Ia' },
      { id: 'mintaka', name: 'Mintaka', bayer: 'δ Ori', raHours: 5.533, decDeg: -0.299, mag: 2.25, color: '#E6F2FF', spectral: 'O9.5II' },
      { id: 'meissa', name: 'Meissa', bayer: 'λ Ori', raHours: 5.585, decDeg: 9.934, mag: 3.39, color: '#F0F8FF', spectral: 'O8III' },
    ],
    lines: [
      ['betelgeuse', 'bellatrix'],
      ['betelgeuse', 'alnitak'],
      ['bellatrix', 'mintaka'],
      ['mintaka', 'alnilam'],
      ['alnilam', 'alnitak'],
      ['alnitak', 'saiph'],
      ['mintaka', 'rigel'],
      ['saiph', 'rigel'],
      ['betelgeuse', 'meissa'],
      ['meissa', 'bellatrix'],
    ],
  },

  // 2. URSA MAJOR (The Great Bear / Big Dipper)
  {
    id: 'ursa-major',
    name: 'Ursa Major',
    latinName: 'Ursae Majoris',
    centerRa: 12.0,
    centerDec: 55.0,
    stars: [
      { id: 'dubhe', name: 'Dubhe', bayer: 'α UMa', raHours: 11.062, decDeg: 61.751, mag: 1.79, color: '#FFE4B5', spectral: 'K0III' },
      { id: 'merak', name: 'Merak', bayer: 'β UMa', raHours: 11.031, decDeg: 56.382, mag: 2.37, color: '#F0F8FF', spectral: 'A1V' },
      { id: 'phecda', name: 'Phecda', bayer: 'γ UMa', raHours: 11.897, decDeg: 53.694, mag: 2.44, color: '#F0FFFF', spectral: 'A0V' },
      { id: 'megrez', name: 'Megrez', bayer: 'δ UMa', raHours: 12.257, decDeg: 57.032, mag: 3.31, color: '#F0F8FF', spectral: 'A3V' },
      { id: 'alioth', name: 'Alioth', bayer: 'ε UMa', raHours: 12.900, decDeg: 55.959, mag: 1.77, color: '#F0F8FF', spectral: 'A1III' },
      { id: 'mizar', name: 'Mizar', bayer: 'ζ UMa', raHours: 13.398, decDeg: 54.925, mag: 2.23, color: '#FFFFFF', spectral: 'A2V' },
      { id: 'alkaid', name: 'Alkaid', bayer: 'η UMa', raHours: 13.792, decDeg: 49.313, mag: 1.86, color: '#E0FFFF', spectral: 'B3V' },
    ],
    lines: [
      ['dubhe', 'merak'],
      ['merak', 'phecda'],
      ['phecda', 'megrez'],
      ['megrez', 'dubhe'],
      ['megrez', 'alioth'],
      ['alioth', 'mizar'],
      ['mizar', 'alkaid'],
    ],
  },

  // 3. CASSIOPEIA (The Queen's W)
  {
    id: 'cassiopeia',
    name: 'Cassiopeia',
    latinName: 'Cassiopeiae',
    centerRa: 1.0,
    centerDec: 60.0,
    stars: [
      { id: 'caph', name: 'Caph', bayer: 'β Cas', raHours: 0.153, decDeg: 59.150, mag: 2.28, color: '#FDF5E6', spectral: 'F2III' },
      { id: 'schedar', name: 'Schedar', bayer: 'α Cas', raHours: 0.675, decDeg: 56.537, mag: 2.24, color: '#FFDAB9', spectral: 'K0IIIa' },
      { id: 'gamma-cas', name: 'Navi', bayer: 'γ Cas', raHours: 0.945, decDeg: 60.717, mag: 2.15, color: '#E0FFFF', spectral: 'B0.5IVe' },
      { id: 'ruchbah', name: 'Ruchbah', bayer: 'δ Cas', raHours: 1.430, decDeg: 60.235, mag: 2.68, color: '#F0F8FF', spectral: 'A5V' },
      { id: 'segin', name: 'Segin', bayer: 'ε Cas', raHours: 1.905, decDeg: 63.670, mag: 3.35, color: '#E6E6FA', spectral: 'B3V' },
    ],
    lines: [
      ['caph', 'schedar'],
      ['schedar', 'gamma-cas'],
      ['gamma-cas', 'ruchbah'],
      ['ruchbah', 'segin'],
    ],
  },

  // 4. CYGNUS (The Swan / Northern Cross)
  {
    id: 'cygnus',
    name: 'Cygnus',
    latinName: 'Cygni',
    centerRa: 20.5,
    centerDec: 42.0,
    stars: [
      { id: 'deneb', name: 'Deneb', bayer: 'α Cyg', raHours: 20.690, decDeg: 45.280, mag: 1.25, color: '#FFFFFF', spectral: 'A2Ia' },
      { id: 'sadr', name: 'Sadr', bayer: 'γ Cyg', raHours: 20.373, decDeg: 40.256, mag: 2.23, color: '#FFF8DC', spectral: 'F8Ib' },
      { id: 'albireo', name: 'Albireo', bayer: 'β Cyg', raHours: 19.512, decDeg: 27.960, mag: 3.08, color: '#FFD700', spectral: 'K3II' },
      { id: 'fawaris', name: 'Fawaris', bayer: 'δ Cyg', raHours: 19.749, decDeg: 45.130, mag: 2.87, color: '#F0F8FF', spectral: 'B9.5IV' },
      { id: 'gienah', name: 'Gienah', bayer: 'ε Cyg', raHours: 20.770, decDeg: 33.970, mag: 2.48, color: '#FFE4C4', spectral: 'K0III' },
    ],
    lines: [
      ['deneb', 'sadr'],
      ['sadr', 'albireo'],
      ['fawaris', 'sadr'],
      ['sadr', 'gienah'],
    ],
  },

  // 5. SCORPIUS (The Scorpion)
  {
    id: 'scorpius',
    name: 'Scorpius',
    latinName: 'Scorpii',
    centerRa: 16.8,
    centerDec: -32.0,
    stars: [
      { id: 'graffias', name: 'Graffias', bayer: 'β Sco', raHours: 16.091, decDeg: -19.805, mag: 2.62, color: '#E0FFFF', spectral: 'B1V' },
      { id: 'dschubba', name: 'Dschubba', bayer: 'δ Sco', raHours: 16.005, decDeg: -22.622, mag: 2.32, color: '#B0E0E6', spectral: 'B0.3IV' },
      { id: 'antares', name: 'Antares', bayer: 'α Sco', raHours: 16.490, decDeg: -26.432, mag: 1.06, color: '#FF4500', spectral: 'M1.5Iab' },
      { id: 'wei', name: 'Wei', bayer: 'ε Sco', raHours: 16.837, decDeg: -34.293, mag: 2.29, color: '#FFE4B5', spectral: 'K2.5III' },
      { id: 'sargas', name: 'Sargas', bayer: 'θ Sco', raHours: 17.622, decDeg: -42.998, mag: 1.87, color: '#FFF8DC', spectral: 'F0II' },
      { id: 'shaula', name: 'Shaula', bayer: 'λ Sco', raHours: 17.560, decDeg: -37.104, mag: 1.63, color: '#AFEEEE', spectral: 'B2IV' },
    ],
    lines: [
      ['graffias', 'dschubba'],
      ['dschubba', 'antares'],
      ['antares', 'wei'],
      ['wei', 'sargas'],
      ['sargas', 'shaula'],
    ],
  },

  // 6. LEO (The Lion / The Sickle)
  {
    id: 'leo',
    name: 'Leo',
    latinName: 'Leonis',
    centerRa: 10.7,
    centerDec: 15.0,
    stars: [
      { id: 'regulus', name: 'Regulus', bayer: 'α Leo', raHours: 10.139, decDeg: 11.967, mag: 1.36, color: '#B0E0E6', spectral: 'B7V' },
      { id: 'algieba', name: 'Algieba', bayer: 'γ Leo', raHours: 10.333, decDeg: 19.841, mag: 2.01, color: '#FFD700', spectral: 'K0III' },
      { id: 'denebola', name: 'Denebola', bayer: 'β Leo', raHours: 11.818, decDeg: 14.572, mag: 2.14, color: '#FFFFFF', spectral: 'A3V' },
      { id: 'zosma', name: 'Zosma', bayer: 'δ Leo', raHours: 11.235, decDeg: 20.524, mag: 2.56, color: '#F0F8FF', spectral: 'A4V' },
      { id: 'adhafera', name: 'Adhafera', bayer: 'ζ Leo', raHours: 10.278, decDeg: 23.417, mag: 3.44, color: '#FFF8DC', spectral: 'F0III' },
      { id: 'rasalas', name: 'Rasalas', bayer: 'μ Leo', raHours: 9.878, decDeg: 26.007, mag: 3.88, color: '#FFE4B5', spectral: 'K2III' },
    ],
    lines: [
      ['regulus', 'algieba'],
      ['algieba', 'adhafera'],
      ['adhafera', 'rasalas'],
      ['algieba', 'zosma'],
      ['zosma', 'denebola'],
      ['denebola', 'regulus'],
    ],
  },

  // 7. TAURUS (The Bull / Aldebaran & The V)
  {
    id: 'taurus',
    name: 'Taurus',
    latinName: 'Tauri',
    centerRa: 4.5,
    centerDec: 18.0,
    stars: [
      { id: 'aldebaran', name: 'Aldebaran', bayer: 'α Tau', raHours: 4.599, decDeg: 16.509, mag: 0.85, color: '#FF8C00', spectral: 'K5III' },
      { id: 'elnath', name: 'Elnath', bayer: 'β Tau', raHours: 5.438, decDeg: 28.607, mag: 1.65, color: '#B0E0E6', spectral: 'B7III' },
      { id: 'tianguan', name: 'Tianguan', bayer: 'ζ Tau', raHours: 5.627, decDeg: 21.143, mag: 2.97, color: '#E0FFFF', spectral: 'B2IV' },
      { id: 'ain', name: 'Ain', bayer: 'ε Tau', raHours: 4.477, decDeg: 19.180, mag: 3.53, color: '#FFD700', spectral: 'G9.5III' },
      { id: 'hyadum-i', name: 'Hyadum I', bayer: 'γ Tau', raHours: 4.330, decDeg: 15.626, mag: 3.65, color: '#FFE4B5', spectral: 'K0III' },
    ],
    lines: [
      ['aldebaran', 'ain'],
      ['ain', 'hyadum-i'],
      ['aldebaran', 'tianguan'],
      ['ain', 'elnath'],
    ],
  },

  // 8. PEGASUS (The Great Square)
  {
    id: 'pegasus',
    name: 'Pegasus',
    latinName: 'Pegasi',
    centerRa: 22.8,
    centerDec: 20.0,
    stars: [
      { id: 'markab', name: 'Markab', bayer: 'α Peg', raHours: 23.079, decDeg: 15.205, mag: 2.49, color: '#B0E0E6', spectral: 'B9V' },
      { id: 'scheat', name: 'Scheat', bayer: 'β Peg', raHours: 23.063, decDeg: 28.083, mag: 2.44, color: '#FFA07A', spectral: 'M2.5II' },
      { id: 'algenib', name: 'Algenib', bayer: 'γ Peg', raHours: 0.221, decDeg: 15.183, mag: 2.84, color: '#B0E0E6', spectral: 'B2IV' },
      { id: 'alpheratz', name: 'Alpheratz', bayer: 'α And', raHours: 0.139, decDeg: 29.090, mag: 2.07, color: '#B0E0E6', spectral: 'B8IV' },
      { id: 'enif', name: 'Enif', bayer: 'ε Peg', raHours: 21.736, decDeg: 9.875, mag: 2.38, color: '#FFD700', spectral: 'K2Ib' },
    ],
    lines: [
      ['markab', 'scheat'],
      ['scheat', 'alpheratz'],
      ['alpheratz', 'algenib'],
      ['algenib', 'markab'],
      ['markab', 'enif'],
    ],
  },

  // 9. AQUILLA (The Eagle / Altair)
  {
    id: 'aquila',
    name: 'Aquila',
    latinName: 'Aquilae',
    centerRa: 19.8,
    centerDec: 3.0,
    stars: [
      { id: 'altair', name: 'Altair', bayer: 'α Aql', raHours: 19.846, decDeg: 8.868, mag: 0.77, color: '#FFFFFF', spectral: 'A7V' },
      { id: 'tarazed', name: 'Tarazed', bayer: 'γ Aql', raHours: 19.771, decDeg: 10.613, mag: 2.72, color: '#FFE4B5', spectral: 'K3II' },
      { id: 'alshain', name: 'Alshain', bayer: 'β Aql', raHours: 19.922, decDeg: 6.407, mag: 3.71, color: '#FFF8DC', spectral: 'G8IV' },
      { id: 'denebokab', name: 'Deneb Okab', bayer: 'ζ Aql', raHours: 19.090, decDeg: 13.864, mag: 2.99, color: '#B0E0E6', spectral: 'B9V' },
    ],
    lines: [
      ['tarazed', 'altair'],
      ['altair', 'alshain'],
      ['altair', 'denebokab'],
    ],
  },
];

export function getConstellationForSeed(seed: number): CelestialConstellation {
  const idx = Math.abs(seed) % REAL_CONSTELLATIONS.length;
  return REAL_CONSTELLATIONS[idx];
}

/**
 * Projects celestial coordinates (RA hours, Dec degrees) onto 2D cartographic canvas coordinates.
 * Uses stereographic celestial projection centered on the constellation's midpoint.
 */
export function projectCelestialCoordinates(
  starRaHours: number,
  starDecDeg: number,
  centerRaHours: number,
  centerDecDeg: number,
  scale: number,
  canvasWidth: number,
  canvasHeight: number,
  driftAngle = 0
): { x: number; y: number } {
  // Convert RA hours (0..24) to radians (0..2PI)
  const ra = (starRaHours / 24) * Math.PI * 2;
  const dec = (starDecDeg * Math.PI) / 180;

  const cRa = (centerRaHours / 24) * Math.PI * 2;
  const cDec = (centerDecDeg * Math.PI) / 180;

  // Relative coordinates
  const deltaRa = ra - cRa;

  // Orthographic / Stereographic mapping
  const cosDec = Math.cos(dec);
  const sinDec = Math.sin(dec);
  const cosCDec = Math.cos(cDec);
  const sinCDec = Math.sin(cDec);
  const cosDeltaRa = Math.cos(deltaRa);

  // Inverted RA for celestial sphere viewed from inside Earth looking out
  let xRel = -cosDec * Math.sin(deltaRa);
  let yRel = sinDec * cosCDec - cosDec * sinCDec * cosDeltaRa;

  if (driftAngle !== 0) {
    const cosA = Math.cos(driftAngle);
    const sinA = Math.sin(driftAngle);
    const rx = xRel * cosA - yRel * sinA;
    const ry = xRel * sinA + yRel * cosA;
    xRel = rx;
    yRel = ry;
  }

  const cx = canvasWidth * 0.5;
  const cy = canvasHeight * 0.46;

  return {
    x: cx + xRel * scale,
    y: cy - yRel * scale,
  };
}

/**
 * Draw fine astronomical celestial grid (Right Ascension meridians and Declination parallels).
 */
export function drawCelestialGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  constellation: CelestialConstellation,
  scale: number,
  driftAngle = 0,
  opacity = 0.18
): void {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = '#4A607A';
  ctx.lineWidth = 0.75;
  ctx.setLineDash([2, 5]);

  // Declination parallels (-30, 0, +30, +60 deg)
  const decSteps = [-30, 0, 30, 60];
  for (const dec of decSteps) {
    ctx.beginPath();
    for (let h = -2; h <= 2; h += 0.2) {
      const pt = projectCelestialCoordinates(
        constellation.centerRa + h,
        dec,
        constellation.centerRa,
        constellation.centerDec,
        scale,
        width,
        height,
        driftAngle
      );
      if (h === -2) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
  }

  // Right Ascension hour circles
  const raSteps = [-2, -1, 0, 1, 2];
  for (const h of raSteps) {
    ctx.beginPath();
    for (let d = -40; d <= 70; d += 5) {
      const pt = projectCelestialCoordinates(
        constellation.centerRa + h,
        d,
        constellation.centerRa,
        constellation.centerDec,
        scale,
        width,
        height,
        driftAngle
      );
      if (d === -40) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

