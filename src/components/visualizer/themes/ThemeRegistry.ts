'use client';

import React from 'react';
import { LyricLine } from '@/lib/lrclib';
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
  previewImage: string;
}

export const VISUALIZER_THEMES: ThemeMeta[] = [
  {
    id: 'overworld',
    previewImage: '/themes/previews/overworld.webp',
    name: 'Last Save',
    category: 'Atmospheric',
    tagline: 'Pixel lyrics in a softly lit room overlooking the city',
    accentColor: '#55FF55',
    bgPreviewClass: 'bg-[#1a3c1a] border border-emerald-500/50',
  },
  {
    id: 'constellation',
    previewImage: '/themes/previews/constellation.webp',
    name: 'Heaven in Morse',
    category: 'Atmospheric',
    tagline: 'Kinetic star mapping, geometric word links and celestial drift',
    accentColor: '#E2B857',
    bgPreviewClass: 'bg-[#030308] border border-amber-400/30',
  },
  {
    id: 'spotify-card-3d',
    previewImage: '/themes/previews/spotify-card-3d.webp',
    name: 'Needle Kiss',
    category: 'Experimental',
    tagline: 'A foil record sleeve under an album-colored spotlight',
    accentColor: '#1DB954',
    bgPreviewClass: 'bg-[#121212] border border-emerald-500/40',
  },
  {
    id: 'swiss-editorial',
    previewImage: '/themes/previews/swiss-editorial.webp',
    name: 'Red Letter Day',
    category: 'Editorial',
    tagline: 'Asymmetric Modernist Grid, Vermillion Accent & Grotesk Type',
    accentColor: '#FF3B30',
    bgPreviewClass: 'bg-neutral-950 border border-neutral-700',
  },
  {
    id: 'js-terminal',
    previewImage: '/themes/previews/js-terminal.webp',
    name: 'Ghost in RAM',
    category: 'Experimental',
    tagline: 'V8 Execution Trace, AST Tokens & Live Developer Console',
    accentColor: '#00FF66',
    bgPreviewClass: 'bg-[#0D1117] border border-emerald-500/40',
  },
  {
    id: 'thermal-flir',
    previewImage: '/themes/previews/thermal-flir.webp',
    name: 'Fever Dream',
    category: 'Atmospheric',
    tagline: 'Ironbow Luma WebGL Shader & Dissipation Shockwaves',
    accentColor: '#FF7800',
    bgPreviewClass: 'bg-gradient-to-br from-red-950 via-purple-950 to-black',
  },
  {
    id: 'void',
    previewImage: '/themes/previews/void.webp',
    name: 'Lights Out',
    category: 'Minimal',
    tagline: 'Abyssal Black, Negative Space, Celestial Dust & Weightless Drift',
    accentColor: '#E2E8F0',
    bgPreviewClass: 'bg-black border border-white/10',
  },
  {
    id: 'riot-zone',
    previewImage: '/themes/previews/riot-zone.webp',
    name: 'Spit & Staples',
    category: 'Experimental',
    tagline: 'Punk DIY Fanzine, Torn Paper Cutouts, Tape & Rebel Collage',
    accentColor: '#E60000',
    bgPreviewClass: 'bg-[#181818] border border-red-600/40',
  },
  {
    id: 'xerox-89',
    previewImage: '/themes/previews/xerox-89.webp',
    name: 'Ash Negative',
    category: 'Retro',
    tagline: 'Typewriter ink, weathered paper and a taped album print',
    accentColor: '#F4F4F4',
    bgPreviewClass: 'bg-neutral-900',
  },
  {
    id: 'abyssal-trench',
    previewImage: '/themes/previews/abyssal-trench.webp',
    name: 'Abyssal Trench',
    category: 'Atmospheric',
    tagline: 'Mariana deep pelagic zone, comb jellies, siphonophores & bioluminescent pulses',
    accentColor: '#00F5FF',
    bgPreviewClass: 'bg-gradient-to-b from-[#020b18] via-[#010610] to-[#000205] border border-cyan-500/40',
  },
];

export const TESTING_VISUALIZER_THEMES: ThemeMeta[] = [];

export const ALL_VISUALIZER_THEMES: ThemeMeta[] = VISUALIZER_THEMES;

export function getThemeMeta(id: string): ThemeMeta | undefined {
  return ALL_VISUALIZER_THEMES.find((t) => t.id === id);
}
