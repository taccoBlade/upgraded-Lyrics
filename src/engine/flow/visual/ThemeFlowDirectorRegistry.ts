import type { ThemeFlowDirectorSpec, ThemeFlowVariant } from './FlowVisualTypes';

/**
 * Authored Transition Directors for every active GATEKEEP visualizer theme.
 * Preserves each theme's color identity, motion language, mobile performance budget,
 * and reduced-motion accessibility fallback with zero generic fallback sharing.
 */
export const THEME_FLOW_DIRECTORS: Readonly<Record<string, ThemeFlowDirectorSpec>> = Object.freeze({
  constellation: {
    themeId: 'constellation',
    displayName: 'STELLAR',
    visualDna: 'Celestial starfield navigation, astronomical parallax, luminous gold/ivory stars on #030308 night.',
    accentColor: '#E2B857',
    artworkStyle: 'celestial-warp',
    lyricStyle: 'starlight-scatter',
    environmentStyle: 'starfield-convergence',
    manualSkipMs: 1_450,
    departureWindowMs: 5_800,
    arrivalWindowMs: 2_400,
    mobileBudgetMode: 'single-canvas',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'gravitational-convergence', label: 'Vanishing Convergence', cameraDirection: 'inward', maskAngleDeg: 0, warpBias: 1.0 },
      { id: 'nebula-drift', label: 'Lateral Sidereal Drift', cameraDirection: 'lateral', maskAngleDeg: 28, warpBias: 0.72 },
      { id: 'eclipse-emergence', label: 'Aperture Emergence', cameraDirection: 'outward', maskAngleDeg: -18, warpBias: 0.85 },
    ],
  },
  'type-garden': {
    themeId: 'type-garden',
    displayName: 'FLORA',
    visualDna: 'Dark editorial Rose Noir botanical typography on #030304 with crimson blooms and deep cobalt stems.',
    accentColor: '#C41620',
    artworkStyle: 'botanical-reclaim',
    lyricStyle: 'botanical-bloom',
    environmentStyle: 'nocturnal-canopy',
    manualSkipMs: 1_500,
    departureWindowMs: 5_600,
    arrivalWindowMs: 2_400,
    mobileBudgetMode: 'lean-gpu',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'petal-canopy-wipe', label: 'Canopy Shadow Reclaim', cameraDirection: 'vertical', maskAngleDeg: -12, warpBias: 0.8 },
      { id: 'botanical-iris-reclaim', label: 'Nocturnal Iris Veil', cameraDirection: 'inward', maskAngleDeg: 15, warpBias: 1.0 },
      { id: 'crimson-dew-reveal', label: 'Crimson Editorial Unfold', cameraDirection: 'outward', maskAngleDeg: 42, warpBias: 0.65 },
    ],
  },
  void: {
    themeId: 'void',
    displayName: 'VOID',
    visualDna: 'Monochrome pure-black negative space, austere editorial restraint, zero particle clutter.',
    accentColor: '#E2E8F0',
    artworkStyle: 'negative-space-eclipse',
    lyricStyle: 'tracking-silence',
    environmentStyle: 'hairline-stillness',
    manualSkipMs: 1_400,
    departureWindowMs: 5_400,
    arrivalWindowMs: 2_600,
    mobileBudgetMode: 'minimal-dom',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'negative-space-recede', label: 'Quiet Recession', cameraDirection: 'static', maskAngleDeg: 0, warpBias: 0.45 },
      { id: 'hairline-aperture', label: 'Hairline Horizon', cameraDirection: 'vertical', maskAngleDeg: 0, warpBias: 0.55 },
      { id: 'monochrome-eclipse', label: 'Monochrome Eclipse', cameraDirection: 'inward', maskAngleDeg: 90, warpBias: 0.5 },
    ],
  },
  unsent: {
    themeId: 'unsent',
    displayName: 'LEFT ON READ',
    visualDna: '2 AM intimate late-night thread in cobalt blue and slate ink over analog grain.',
    accentColor: '#2B7FFF',
    artworkStyle: 'conversational-portrait',
    lyricStyle: 'thread-chapter',
    environmentStyle: 'midnight-pulse',
    manualSkipMs: 1_300,
    departureWindowMs: 5_200,
    arrivalWindowMs: 2_100,
    mobileBudgetMode: 'minimal-dom',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'late-night-chapter', label: 'Quiet Chapter Turn', cameraDirection: 'vertical', maskAngleDeg: 0, warpBias: 0.6 },
      { id: 'typing-hesitation', label: 'Read & Typing Pause', cameraDirection: 'static', maskAngleDeg: 0, warpBias: 0.48 },
      { id: 'polaroid-memory-dissolve', label: 'Midnight Avatar Dissolve', cameraDirection: 'inward', maskAngleDeg: 14, warpBias: 0.52 },
    ],
  },
  'js-terminal': {
    themeId: 'js-terminal',
    displayName: 'JS TERMINAL',
    visualDna: 'V8 phosphor console trace (#00FF66) on deep charcoal CRT scanlines.',
    accentColor: '#00FF66',
    artworkStyle: 'crt-scan-slice',
    lyricStyle: 'stdout-flush',
    environmentStyle: 'phosphor-trace',
    manualSkipMs: 1_250,
    departureWindowMs: 4_800,
    arrivalWindowMs: 2_100,
    mobileBudgetMode: 'minimal-dom',
    reducedMotionMode: 'step-cut',
    variants: [
      { id: 'raster-beam-handoff', label: 'CRT Raster Sweep', cameraDirection: 'vertical', maskAngleDeg: 0, warpBias: 0.9 },
      { id: 'buffer-swap-slice', label: 'Scanline Buffer Swap', cameraDirection: 'lateral', maskAngleDeg: 90, warpBias: 0.78 },
    ],
  },
  'thermal-flir': {
    themeId: 'thermal-flir',
    displayName: 'THERMAL',
    visualDna: 'Ironbow infrared WebGL heat map cooling through violet into explosive amber-white heat.',
    accentColor: '#FF7800',
    artworkStyle: 'thermal-cool-bloom',
    lyricStyle: 'thermal-decay',
    environmentStyle: 'ironbow-convection',
    manualSkipMs: 1_400,
    departureWindowMs: 5_200,
    arrivalWindowMs: 2_250,
    mobileBudgetMode: 'single-canvas',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'infrared-quench-ignite', label: 'Thermal Quench & Bloom', cameraDirection: 'inward', maskAngleDeg: 0, warpBias: 1.0 },
      { id: 'isothermal-sweep', label: 'Isothermal Contour Wave', cameraDirection: 'lateral', maskAngleDeg: 35, warpBias: 0.82 },
    ],
  },
  'swiss-editorial': {
    themeId: 'swiss-editorial',
    displayName: 'EDITORIAL',
    visualDna: 'Asymmetric 12-column International Typographic grid with #FF3B30 vermillion Swiss rules.',
    accentColor: '#FF3B30',
    artworkStyle: 'editorial-shutter',
    lyricStyle: 'grid-reposition',
    environmentStyle: 'vermillion-grid',
    manualSkipMs: 1_250,
    departureWindowMs: 4_800,
    arrivalWindowMs: 2_050,
    mobileBudgetMode: 'minimal-dom',
    reducedMotionMode: 'step-cut',
    variants: [
      { id: 'vermillion-column-cut', label: 'Modular Column Shutter', cameraDirection: 'lateral', maskAngleDeg: 90, warpBias: 0.95 },
      { id: 'folio-rule-wipe', label: 'Vermillion Folios', cameraDirection: 'vertical', maskAngleDeg: 0, warpBias: 0.8 },
    ],
  },
  'spotify-card-3d': {
    themeId: 'spotify-card-3d',
    displayName: 'VINYL',
    visualDna: 'Warm listening room, turntable sleeve sheen under album-toned amber spotlight.',
    accentColor: '#1DB954',
    artworkStyle: 'vinyl-sleeve-pivot',
    lyricStyle: 'sleeve-echo',
    environmentStyle: 'amber-spotlight',
    manualSkipMs: 1_400,
    departureWindowMs: 5_000,
    arrivalWindowMs: 2_200,
    mobileBudgetMode: 'lean-gpu',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'sleeve-deck-exchange', label: 'Sleeve Exchange', cameraDirection: 'lateral', maskAngleDeg: 18, warpBias: 0.85 },
      { id: 'spotlight-foil-turn', label: 'Spotlight Foil Sweep', cameraDirection: 'inward', maskAngleDeg: -22, warpBias: 0.72 },
    ],
  },
  'xerox-89': {
    themeId: 'xerox-89',
    displayName: 'TYPEWRITER',
    visualDna: 'Archival typewriter paper texture, tungsten lamp exposure pass, monochrome halftone proof sheets.',
    accentColor: '#F4F4F4',
    artworkStyle: 'photocopier-halftone',
    lyricStyle: 'ink-fade',
    environmentStyle: 'tungsten-sweep',
    manualSkipMs: 1_350,
    departureWindowMs: 5_000,
    arrivalWindowMs: 2_150,
    mobileBudgetMode: 'minimal-dom',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'tungsten-scan-pass', label: 'Tungsten Lamp Pass', cameraDirection: 'vertical', maskAngleDeg: 0, warpBias: 0.88 },
      { id: 'archival-folio-turn', label: 'Archival Sheet Feed', cameraDirection: 'lateral', maskAngleDeg: 8, warpBias: 0.74 },
    ],
  },
  overworld: {
    themeId: 'overworld',
    displayName: 'CRAFT WORLD',
    visualDna: 'Pixel night cabin sky, gentle falling snow particles, glowing voxel block lyrics.',
    accentColor: '#55FF55',
    artworkStyle: 'horizon-veil',
    lyricStyle: 'pixel-drift',
    environmentStyle: 'dusk-mist',
    manualSkipMs: 1_400,
    departureWindowMs: 5_200,
    arrivalWindowMs: 2_250,
    mobileBudgetMode: 'single-canvas',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'horizon-mist-veil', label: 'Nocturnal Snow Veil', cameraDirection: 'lateral', maskAngleDeg: 0, warpBias: 0.8 },
      { id: 'cabin-sky-shift', label: 'Starlight Cabin Shift', cameraDirection: 'vertical', maskAngleDeg: 0, warpBias: 0.68 },
    ],
  },
  'depth-flow': {
    themeId: 'depth-flow',
    displayName: 'DEPTH',
    visualDna: 'Calm Z-axis 3D typography receding and sharpening over atmospheric upper-center bokeh cover.',
    accentColor: '#E2E8F0',
    artworkStyle: 'depth-refocus',
    lyricStyle: 'z-depth-dissolve',
    environmentStyle: 'optical-haze',
    manualSkipMs: 1_400,
    departureWindowMs: 5_200,
    arrivalWindowMs: 2_250,
    mobileBudgetMode: 'lean-gpu',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'optical-bokeh-pull', label: 'Optical Rack Focus', cameraDirection: 'inward', maskAngleDeg: 0, warpBias: 0.82 },
      { id: 'mist-horizon-descend', label: 'Upper Haze Emergence', cameraDirection: 'vertical', maskAngleDeg: 0, warpBias: 0.7 },
    ],
  },
  vandal: {
    themeId: 'vandal',
    displayName: 'PUNK',
    visualDna: 'Hot-pink graffiti, acid-lime checkerboard tape, xerox halftone grit & ransom-note paper cutouts.',
    accentColor: '#FF1E8A',
    artworkStyle: 'ripped-poster-collage',
    lyricStyle: 'ransom-slam',
    environmentStyle: 'spray-vandal-tear',
    manualSkipMs: 1_150,
    departureWindowMs: 4_800,
    arrivalWindowMs: 2_000,
    mobileBudgetMode: 'single-canvas',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'ripped-poster-tear', label: 'Ripped Poster Tear', cameraDirection: 'lateral', maskAngleDeg: -8, warpBias: 0.92 },
      { id: 'spray-bomb-wipe', label: 'Hot-Pink Spray Wipe', cameraDirection: 'outward', maskAngleDeg: 14, warpBias: 1.0 },
      { id: 'warning-tape-slam', label: 'Hazard Tape Slam', cameraDirection: 'vertical', maskAngleDeg: -4, warpBias: 0.86 },
    ],
  },
  atlas: {
    themeId: 'atlas',
    displayName: 'ATLAS',
    visualDna: 'Six strict 3-ink adaptive print & cinema worlds: RISO, NOIR, BLUE, ACID, DUSK & KINO.',
    accentColor: '#FF3B2F',
    artworkStyle: 'world-press-plate',
    lyricStyle: 'world-press-shift',
    environmentStyle: 'atlas-shutter-wipe',
    manualSkipMs: 1_200,
    departureWindowMs: 4_800,
    arrivalWindowMs: 2_000,
    mobileBudgetMode: 'single-canvas',
    reducedMotionMode: 'opacity-crossdissolve',
    variants: [
      { id: 'press-sheet-wipe', label: 'Press Sheet Wipe', cameraDirection: 'lateral', maskAngleDeg: -6, warpBias: 0.9 },
      { id: 'drum-registration-slip', label: 'Drum Registration Slip', cameraDirection: 'outward', maskAngleDeg: 10, warpBias: 0.84 },
      { id: 'reel-cut-shutter', label: 'Reel Cut Shutter', cameraDirection: 'vertical', maskAngleDeg: 0, warpBias: 0.95 },
    ],
  },
});

export function getThemeFlowDirector(themeId: string): ThemeFlowDirectorSpec {
  return THEME_FLOW_DIRECTORS[themeId] ?? THEME_FLOW_DIRECTORS.constellation;
}

/**
 * Selects a curated non-repeating variant for the given theme without using random incompatible mixes.
 */
export function selectNextThemeVariant(
  themeId: string,
  previousVariantIndex: number | null,
  seedHint: number
): { index: number; variant: ThemeFlowVariant } {
  const spec = getThemeFlowDirector(themeId);
  const count = spec.variants.length;
  if (count <= 1) {
    return { index: 0, variant: spec.variants[0] };
  }
  const normalizedSeed = Math.abs(Math.trunc(seedHint)) % count;
  if (previousVariantIndex !== null && normalizedSeed === previousVariantIndex) {
    const nextIdx = (normalizedSeed + 1) % count;
    return { index: nextIdx, variant: spec.variants[nextIdx] };
  }
  return { index: normalizedSeed, variant: spec.variants[normalizedSeed] };
}
