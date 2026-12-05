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
  exhibitionNote: string;
  accentColor: string;
  bgPreviewClass: string;
  previewImage: string;
}

export const VISUALIZER_THEMES: ThemeMeta[] = [
  {
    id: 'constellation',
    previewImage: '/themes/previews/constellation.webp',
    name: 'STELLAR',
    category: 'Atmospheric',
    tagline: 'Kinetic star mapping & celestial drift',
    exhibitionNote: 'Written in the stars.',
    accentColor: '#E2B857',
    bgPreviewClass: 'bg-[#030308] border border-amber-400/30',
  },
  {
    id: 'js-terminal',
    previewImage: '/themes/previews/js-terminal.webp',
    name: 'GHOST',
    category: 'Experimental',
    tagline: 'V8 execution trace & live developer console',
    exhibitionNote: 'A signal that refuses to die.',
    accentColor: '#00FF66',
    bgPreviewClass: 'bg-[#0D1117] border border-emerald-500/40',
  },
  {
    id: 'thermal-flir',
    previewImage: '/themes/previews/thermal-flir.webp',
    name: 'PYRAXIS',
    category: 'Atmospheric',
    tagline: 'Ironbow Luma WebGL shader & dissipation shockwaves',
    exhibitionNote: 'Sound under extreme heat.',
    accentColor: '#FF7800',
    bgPreviewClass: 'bg-gradient-to-br from-red-950 via-purple-950 to-black',
  },
  {
    id: 'swiss-editorial',
    previewImage: '/themes/previews/swiss-editorial.webp',
    name: 'AXIOM',
    category: 'Editorial',
    tagline: 'Asymmetric Modernist grid & vermillion accent',
    exhibitionNote: 'Precision in every word.',
    accentColor: '#FF3B30',
    bgPreviewClass: 'bg-neutral-950 border border-neutral-700',
  },
  {
    id: 'void',
    previewImage: '/themes/previews/void.webp',
    name: 'VOID',
    category: 'Minimal',
    tagline: 'Abyssal black, negative space & celestial dust',
    exhibitionNote: 'Nothing but the words.',
    accentColor: '#E2E8F0',
    bgPreviewClass: 'bg-black border border-white/10',
  },
  {
    id: 'riot-zone',
    previewImage: '/themes/previews/riot-zone.webp',
    name: 'RIOT',
    category: 'Experimental',
    tagline: 'Punk DIY fanzine & rebel collage',
    exhibitionNote: 'Language without restraint.',
    accentColor: '#E60000',
    bgPreviewClass: 'bg-[#181818] border border-red-600/40',
  },
  {
    id: 'spotify-card-3d',
    previewImage: '/themes/previews/spotify-card-3d.webp',
    name: 'EUPHONIA',
    category: 'Experimental',
    tagline: 'Foil record sleeve under album spotlight',
    exhibitionNote: 'The space between feelings.',
    accentColor: '#1DB954',
    bgPreviewClass: 'bg-[#121212] border border-emerald-500/40',
  },
  {
    id: 'xerox-89',
    previewImage: '/themes/previews/xerox-89.webp',
    name: 'ECHO',
    category: 'Retro',
    tagline: 'Typewriter ink & weathered paper archive',
    exhibitionNote: 'Sound, preserved in memory.',
    accentColor: '#F4F4F4',
    bgPreviewClass: 'bg-neutral-900',
  },
  {
    id: 'overworld',
    previewImage: '/themes/previews/overworld.webp',
    name: 'DREAM',
    category: 'Atmospheric',
    tagline: 'Pixel lyrics overlooking the city',
    exhibitionNote: 'Somewhere between sleep and sound.',
    accentColor: '#55FF55',
    bgPreviewClass: 'bg-[#1a3c1a] border border-emerald-500/50',
  },
  {
    id: 'abyssal-trench',
    previewImage: '/themes/previews/abyssal-trench.webp',
    name: 'ABYSS',
    category: 'Atmospheric',
    tagline: 'Mariana deep pelagic zone — siphonophores & bioluminescent pulses',
    exhibitionNote: 'A signal from the depths.',
    accentColor: '#00F5FF',
    bgPreviewClass: 'bg-gradient-to-b from-[#020b18] via-[#010610] to-[#000205] border border-cyan-500/40',
  },
  {
    id: 'type-garden',
    previewImage: '/themes/previews/type-garden.svg',
    name: 'FLORA',
    category: 'Minimal',
    tagline: 'Playfair lyrics blooming word by word with stems & crimson roses',
    exhibitionNote: 'Where words come to life.',
    accentColor: '#FF1400',
    bgPreviewClass: 'bg-black border border-red-500/35',
  },
  {
    id: 'depth-flow',
    previewImage: '/themes/previews/depth-flow.svg',
    name: 'DEPTH',
    category: 'Atmospheric',
    tagline: '60fps 3D Z-axis lyric flow over progressive blurred cover art',
    exhibitionNote: 'Focus out of the haze.',
    accentColor: '#E2E8F0',
    bgPreviewClass: 'bg-[#050508] border border-white/25',
  },
  {
    id: 'unsent',
    previewImage: '/themes/previews/unsent.svg',
    name: 'UNSENT.',
    category: 'Minimal',
    tagline: 'Late-night synced messages unfolding through lyrics & silence',
    exhibitionNote: 'Some words were never sent.',
    accentColor: '#2B7FFF',
    bgPreviewClass: 'bg-[#04050A] border border-blue-500/35',
  },
];

export const TESTING_VISUALIZER_THEMES: ThemeMeta[] = [];

export const ALL_VISUALIZER_THEMES: ThemeMeta[] = VISUALIZER_THEMES;

export function getThemeMeta(id: string): ThemeMeta | undefined {
  return ALL_VISUALIZER_THEMES.find((t) => t.id === id);
}
