export const CINEMATIC_THEMES = {
  'memory-exe': {
    name: 'Synapse Matrix',
    category: 'Experimental',
    tagline: '3D neural point clouds, electric axons & volumetric AI dreamscape',
    accentColor: '#00F0FF',
    backdrop: '#05040a',
    glyph: '✦',
  },
} as const;

export type CinematicThemeId = keyof typeof CINEMATIC_THEMES;
export const CINEMATIC_THEME_IDS = Object.keys(CINEMATIC_THEMES) as CinematicThemeId[];

export function isCinematicTheme(id: string): id is CinematicThemeId {
  return Object.prototype.hasOwnProperty.call(CINEMATIC_THEMES, id);
}

export function cinematicArtwork(id: CinematicThemeId, preview = false): string {
  return `/themes/cinematic/${id}${preview ? '-preview' : ''}.webp`;
}
