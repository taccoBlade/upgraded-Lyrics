export type BiomeId =
  | 'plains'
  | 'forest'
  | 'cherry_grove'
  | 'deep_dark'
  | 'nether'
  | 'the_end';

export type TimeOfDay = 'sunrise' | 'day' | 'sunset' | 'night' | 'auto';

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  tag: string;
  coords: { x: number; y: number; z: number };
  dimension: 'Overworld' | 'Nether' | 'The End';
  skyColors: {
    sunrise: [string, string, string];
    day: [string, string, string];
    sunset: [string, string, string];
    night: [string, string, string];
  };
  foliageColor: string;
  woodColor: string;
  dirtColor: string;
  waterColor: string;
  waterHighlight: string;
  ambientLight: {
    sunrise: number;
    day: number;
    sunset: number;
    night: number;
  };
  particleType: 'smoke' | 'leaves' | 'cherry_petals' | 'sculk' | 'ember' | 'ender_portal';
  accentColor: string;
}
