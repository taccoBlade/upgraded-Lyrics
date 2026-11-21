export const CINEMATIC_THEMES = {
  'memory-exe': {
    name: 'Dead Air Replay',
    category: 'Experimental',
    tagline: 'A damaged archive briefly resolves into words',
    accentColor: '#FF8787',
    backdrop: '#141114',
    glyph: '▤',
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
