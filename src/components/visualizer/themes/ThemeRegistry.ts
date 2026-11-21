'use client';

import React from 'react';
import { LyricLine } from '@/lib/lrclib';
import { CINEMATIC_THEME_IDS, CINEMATIC_THEMES, cinematicArtwork } from '@/data/cinematicThemes';
import type { VisualizerMode } from '@/stores/usePlayerStore';

export interface VisualizerThemeProps {
  lyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
  className?: string;
  isStoryMode?: boolean;
}

export type ThemeId = VisualizerMode;

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  category: 'Experimental' | 'Editorial' | 'Retro' | 'Minimal' | 'Atmospheric';
  tagline: string;
  accentColor: string;
  bgPreviewClass: string;
  previewImage?: string;
}

export const VISUALIZER_THEMES: ThemeMeta[] = [
  {
    id: 'overworld',
    name: 'The Overworld',
    category: 'Atmospheric',
    tagline: 'Cinematic 3D Minecraft Sunset, Living Campfire & Kinetic Lyrics',
    accentColor: '#55FF55',
    bgPreviewClass: 'bg-[#1a3c1a] border border-emerald-500/50',
  },
  {
    id: 'constellation',
    name: 'Constellation',
    category: 'Atmospheric',
    tagline: 'Kinetic star mapping, geometric word links and celestial drift',
    accentColor: '#E2B857',
    bgPreviewClass: 'bg-[#030308] border border-amber-400/30',
  },
  {
    id: 'spotify-card-3d',
    name: '3D Spotify Card',
    category: 'Experimental',
    tagline: 'Perspective Card Tilt, Specular Gloss & Real-Time Waveforms',
    accentColor: '#1DB954',
    bgPreviewClass: 'bg-[#121212] border border-emerald-500/40',
  },
  {
    id: 'swiss-editorial',
    name: 'Swiss Editorial',
    category: 'Editorial',
    tagline: 'Asymmetric Modernist Grid, Vermillion Accent & Grotesk Type',
    accentColor: '#FF3B30',
    bgPreviewClass: 'bg-neutral-950 border border-neutral-700',
  },
  {
    id: 'js-terminal',
    name: 'JavaScript Terminal',
    category: 'Experimental',
    tagline: 'V8 Execution Trace, AST Tokens & Live Developer Console',
    accentColor: '#00FF66',
    bgPreviewClass: 'bg-[#0D1117] border border-emerald-500/40',
  },
  {
    id: 'thermal-flir',
    name: 'Thermal FLIR',
    category: 'Atmospheric',
    tagline: 'Ironbow Luma WebGL Shader & Dissipation Shockwaves',
    accentColor: '#FF7800',
    bgPreviewClass: 'bg-gradient-to-br from-red-950 via-purple-950 to-black',
  },
  {
    id: 'void',
    name: 'Void',
    category: 'Minimal',
    tagline: 'Abyssal Black, Negative Space, Celestial Dust & Weightless Drift',
    accentColor: '#E2E8F0',
    bgPreviewClass: 'bg-black border border-white/10',
  },
  {
    id: 'riot-zone',
    name: 'Riot Zone',
    category: 'Experimental',
    tagline: 'Punk DIY Fanzine, Torn Paper Cutouts, Tape & Rebel Collage',
    accentColor: '#E60000',
    bgPreviewClass: 'bg-[#181818] border border-red-600/40',
  },
  {
    id: 'xerox-89',
    name: 'Xerox 89',
    category: 'Retro',
    tagline: '1-Bit Floyd-Steinberg Dither & Ransom Note Cutouts',
    accentColor: '#F4F4F4',
    bgPreviewClass: 'bg-neutral-900',
  },
  ...CINEMATIC_THEME_IDS.map((id) => ({
    id,
    ...CINEMATIC_THEMES[id],
    bgPreviewClass: 'bg-neutral-950',
    previewImage: cinematicArtwork(id, true),
  })),
];

export const TESTING_VISUALIZER_THEMES: ThemeMeta[] = [];

export const ALL_VISUALIZER_THEMES: ThemeMeta[] = VISUALIZER_THEMES;

export function getThemeMeta(id: string): ThemeMeta | undefined {
  return ALL_VISUALIZER_THEMES.find((t) => t.id === id);
}
